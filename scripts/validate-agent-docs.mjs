#!/usr/bin/env node
/*
 * Guards AI-assistant configuration against changes that would make a file
 * stop being readable by an agent, or inconsistently formatted. The goal is
 * narrow and deliberate: every rule, skill, command, settings, and MCP file
 * must keep PARSING and LOADING. This is a structural gate, NOT a content or
 * quality audit.
 *
 * IN SCOPE — a file must never silently break or become unloadable:
 *   - prettier formatting (also catches files prettier can no longer parse)
 *   - JSON / YAML / frontmatter parse correctness
 *   - unterminated frontmatter blocks
 *   - required frontmatter keys (skills/commands need `name` + `description`)
 *   - cross-agent frontmatter field shapes (paths/applyTo), and no Cursor keys
 *   - a rule's `paths` (Claude) and `applyTo` (Copilot) name the same globs,
 *     so neither agent loads it everywhere while the other scopes it
 *   - every `.claude/skills/<name>/` has its `.agents/skills/<name>` link,
 *     without which Codex and opencode cannot load the skill, and every rule
 *     with `applyTo` its `.github/instructions` link, without which Copilot
 *     never reads it; every link in both folders names its target exactly and
 *     the target exists. Git-ignored (local, private) skills, rules and links
 *     are skipped: they never reach a clean checkout or CI
 *   - duplicate Claude skill names (one would silently shadow the other)
 *   - broken `@file` references in docs
 *   - hidden/invisible characters — bidi controls, zero-width chars, BOM, and
 *     U+FFFD from invalid UTF-8 — that corrupt parsing or silently alter text
 *   - floating MCP package versions (`@latest`) that break reproducibility
 *   - `npx nx` instead of `npm exec nx` in project-owned instructions
 *   - Tailwind breakpoints in source match tools/tailwind/theme.css (full scan only)
 *   - committed secrets (known token shapes) in any config file, and
 *     approval-gate-disabling permissions in .claude/settings.json. These are
 *     OBJECTIVE security facts (a leaked key, a `*` grant), not quality opinions.
 *
 * OUT OF SCOPE — by design; do NOT add these here. They are subjective quality
 * judgements that belong to the separate agent-config audit skill, not to this
 * load-bearing gate:
 *   - skill/command length, dedup, or "unique value" verdicts
 *   - whether referenced MCP/tool names exist or are worth keeping
 *   - command/skill content drift (vendor-generated files own their own sync)
 *   - freshness / ownership / staleness opinions
 *
 * Shared by three callers: the CI gate and the .githooks/pre-commit gate both
 * run it with no args (full scan), and the Claude PostToolUse hook runs it with
 * the single edited file as an argument. Behaviour is covered by
 * scripts/validate-agent-docs.spec.mjs (`npm run validate:agent-docs:test`).
 *
 * Usage: node scripts/validate-agent-docs.mjs <file...>
 *        node scripts/validate-agent-docs.mjs
 * Exit 0 = clean. Exit 1 = problems listed on stderr.
 *
 * With no file arguments, every tracked agent-config location is validated.
 */

import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  readlinkSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, extname, resolve } from 'node:path';
import { parse } from 'yaml';
import * as prettier from 'prettier';

const errors = [];
const fail = (file, msg) => errors.push(`${file}: ${msg}`);

const AGENT_CONFIG_DIRECTORIES = [
  '.agents/skills',
  '.github/instructions',
  '.claude/commands',
  '.claude/rules',
  '.claude/skills',
];
const AGENT_CONFIG_FILES = [
  '.claude/settings.json',
  '.mcp.json',
  'AGENTS.md',
  'CLAUDE.md',
  'openspec/config.yaml',
];
const IGNORED_DIRECTORIES = new Set([
  '.git',
  '.nx',
  'coverage',
  'dist',
  'node_modules',
  'tmp',
]);

const listFiles = (directory) => {
  if (!existsSync(directory)) return [];

  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory() && IGNORED_DIRECTORIES.has(entry.name)) return [];

    const path = `${directory}/${entry.name}`;
    return entry.isDirectory() ? listFiles(path) : [path];
  });
};

const allAgentConfigFiles = () => [
  ...AGENT_CONFIG_FILES.filter(existsSync),
  ...AGENT_CONFIG_DIRECTORIES.flatMap(listFiles).filter(
    (file) => extname(file) === '.md',
  ),
];

const lineNumberAt = (src, index) => src.slice(0, index).split(/\r?\n/).length;

const classify = (f) =>
  f.endsWith('.json')
    ? 'json'
    : f.endsWith('config.yaml')
      ? 'config'
      : f.includes('/.claude/skills/') ||
          f.includes('.claude/skills/') ||
          f.includes('/.agents/skills/') ||
          f.includes('.agents/skills/')
        ? 'skill'
        : f.includes('/.claude/commands/') || f.includes('.claude/commands/')
          ? 'command'
          : f.includes('/.claude/rules/') || f.includes('.claude/rules/')
            ? 'rule'
            : 'doc'; // AGENTS.md / CLAUDE.md

/*
 * Returns the parsed frontmatter object, null when there is none (valid for
 * rules/docs), or undefined when the block is malformed (error already recorded).
 */
const frontmatter = (src, file) => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(src);
  if (!match) {
    if (src.startsWith('---')) {
      fail(file, 'unterminated frontmatter block');
      return undefined;
    }
    return null; // no frontmatter at all — fine for rules/docs
  }
  try {
    return parse(match[1]) ?? {};
  } catch (e) {
    fail(file, `frontmatter YAML: ${e.message}`);
    return undefined;
  }
};

const checkFormatting = async (src, file) => {
  const info = await prettier.getFileInfo(file, {
    ignorePath: '.prettierignore',
    resolveConfig: true,
  });
  if (info.ignored || !info.inferredParser) return; // prettier wouldn't format it
  const config = (await prettier.resolveConfig(file)) ?? {};
  let formatted = false;
  try {
    formatted = await prettier.check(src, { ...config, filepath: file });
  } catch (e) {
    fail(file, `prettier could not parse: ${e.message}`);
    return;
  }
  if (!formatted) fail(file, 'prettier --check failed (run `npm run format`)');
};

/*
 * Invisible characters that would not survive a careful human review: bidi
 * controls (used to hide or reorder text), zero-width characters, the BOM, and
 * U+FFFD (which only appears when a file was decoded from invalid UTF-8). Any of
 * these can corrupt frontmatter parsing or silently change what an instruction
 * says, so they must never reach an agent-config file.
 */
const HIDDEN_CHARACTERS = new Map(
  [
    [0x200b, 'ZERO WIDTH SPACE'],
    [0x200c, 'ZERO WIDTH NON-JOINER'],
    [0x200d, 'ZERO WIDTH JOINER'],
    [0x200e, 'LEFT-TO-RIGHT MARK'],
    [0x200f, 'RIGHT-TO-LEFT MARK'],
    [0x202a, 'LEFT-TO-RIGHT EMBEDDING'],
    [0x202b, 'RIGHT-TO-LEFT EMBEDDING'],
    [0x202c, 'POP DIRECTIONAL FORMATTING'],
    [0x202d, 'LEFT-TO-RIGHT OVERRIDE'],
    [0x202e, 'RIGHT-TO-LEFT OVERRIDE'],
    [0x2066, 'LEFT-TO-RIGHT ISOLATE'],
    [0x2067, 'RIGHT-TO-LEFT ISOLATE'],
    [0x2068, 'FIRST STRONG ISOLATE'],
    [0x2069, 'POP DIRECTIONAL ISOLATE'],
    [0xfeff, 'BYTE ORDER MARK / ZERO WIDTH NO-BREAK SPACE'],
    [0xfffd, 'REPLACEMENT CHARACTER (invalid UTF-8)'],
  ].map(([code, name]) => [String.fromCodePoint(code), name]),
);
const HIDDEN_CHARACTER_PATTERN = new RegExp(
  `[${[...HIDDEN_CHARACTERS.keys()].join('')}]`,
  'gu',
);

const checkHiddenCharacters = (src, file) => {
  for (const match of src.matchAll(HIDDEN_CHARACTER_PATTERN)) {
    const codePoint = match[0]
      .codePointAt(0)
      .toString(16)
      .toUpperCase()
      .padStart(4, '0');
    fail(
      file,
      `line ${lineNumberAt(src, match.index)} contains hidden character U+${codePoint} (${HIDDEN_CHARACTERS.get(match[0])})`,
    );
  }
};

const checkFileReferences = (src, file) => {
  for (const match of src.matchAll(/^@([^\s]+)\s*$/gm)) {
    const referencedPath = match[1];
    if (!existsSync(resolve(referencedPath))) {
      fail(
        file,
        `line ${lineNumberAt(src, match.index)} references missing file \`${referencedPath}\``,
      );
    }
  }
};

const checkNxCommands = (src, file) => {
  /*
   * `.agents/skills` is managed by the Nx plugin and intentionally keeps its
   * package-manager-neutral examples. Enforce the repository convention only
   * in project-owned instructions.
   */
  if (file.includes('.agents/skills/')) return;

  for (const match of src.matchAll(/\bnpx nx\b/g)) {
    fail(
      file,
      `line ${lineNumberAt(src, match.index)} uses \`npx nx\`; use \`npm exec nx\``,
    );
  }
};

const checkMcpVersions = (config, file) => {
  for (const [name, server] of Object.entries(config.mcpServers ?? {})) {
    for (const argument of server.args ?? []) {
      if (typeof argument === 'string' && argument.endsWith('@latest')) {
        fail(
          file,
          `MCP server \`${name}\` uses floating package version \`${argument}\`; pin an exact version`,
        );
      }
    }
  }
};

/*
 * A committed credential must never reach an agent-config file. Match only
 * well-known token shapes — deterministic, near-zero false positives. Generic
 * high-entropy detection is intentionally omitted: in a docs-heavy repo it
 * floods on hashes, ids, and base64 examples. Obvious placeholders (xxxx,
 * <...>, your-, example, redacted, sample) are allowed so a doc can show a fake
 * key without tripping the gate.
 */
const SECRET_PATTERNS = [
  ['Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{16,}/g],
  ['OpenAI API key', /\bsk-[A-Za-z0-9]{20,}/g],
  ['GitHub token', /\b(?:ghp|gho|ghs|ghr)_[A-Za-z0-9]{20,}/g],
  ['GitHub fine-grained token', /\bgithub_pat_[A-Za-z0-9_]{20,}/g],
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/g],
  ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['private key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/g],
];
const PLACEHOLDER_PATTERN =
  /x{4,}|\.\.\.|<[^>]*>|your[-_]|example|placeholder|redacted|dummy|sample|\*{3,}/i;

const checkSecrets = (src, file) => {
  for (const [label, pattern] of SECRET_PATTERNS) {
    for (const match of src.matchAll(pattern)) {
      if (PLACEHOLDER_PATTERN.test(match[0])) continue;
      fail(
        file,
        `line ${lineNumberAt(src, match.index)} looks like a committed ${label}; remove it and rotate the credential`,
      );
    }
  }
};

/*
 * Permission grants that effectively disable the approval gate. Only
 * `.claude/settings.json` carries these; `.mcp.json` secrets are caught by
 * checkSecrets. A healthy entry is scoped, e.g. `Bash(npm run test:*)`; the
 * danger is a bare sensitive tool or a pure-wildcard argument.
 */
const SENSITIVE_BARE_TOOL = /^(?:Bash|Write|Edit|MultiEdit)$/;
const WILDCARD_GRANT = /^[A-Za-z]+\(\s*:?\*\s*\)$/;

const checkSettingsSecurity = (config, src, file) => {
  const permissions = config.permissions ?? {};
  for (const entry of permissions.allow ?? []) {
    if (typeof entry !== 'string') continue;
    const value = entry.trim();
    if (value === '*') {
      fail(file, 'permissions.allow grants every tool with `*`');
    } else if (SENSITIVE_BARE_TOOL.test(value)) {
      fail(
        file,
        `permissions.allow grants the entire \`${value}\` tool; scope it like \`${value}(...)\``,
      );
    } else if (WILDCARD_GRANT.test(value)) {
      fail(
        file,
        `permissions.allow entry \`${entry}\` is a wildcard grant; scope it to specific commands`,
      );
    }
  }
  if (permissions.defaultMode === 'bypassPermissions') {
    fail(
      file,
      'permissions.defaultMode `bypassPermissions` disables the approval gate',
    );
  }
  if (src.includes('--dangerously-skip-permissions')) {
    fail(
      file,
      'contains `--dangerously-skip-permissions`, which bypasses all approvals',
    );
  }
};

const readTailwindBreakpoints = () => {
  const themePath = 'tools/tailwind/theme.css';
  if (!existsSync(themePath)) return new Set();

  /* The named bands are `@custom-variant` declarations in the shared theme. */
  const src = readFileSync(themePath, 'utf8');
  return new Set(
    [...src.matchAll(/^@custom-variant\s+([A-Za-z][\w-]*)\s/gm)].map(
      (match) => match[1],
    ),
  );
};

const checkSourceBreakpoints = () => {
  const allowedBreakpoints = readTailwindBreakpoints();
  if (allowedBreakpoints.size === 0) return 0;

  const sourceFiles = ['apps', 'libs']
    .flatMap(listFiles)
    .filter((file) =>
      ['.css', '.js', '.jsx', '.scss', '.ts', '.tsx'].includes(extname(file)),
    );
  const projectBreakpointPattern =
    /\b(mobile|desktop|[A-Za-z][\w-]*(?:_tablet|_desktop)):/g;

  for (const file of sourceFiles) {
    const src = readFileSync(file, 'utf8');
    for (const match of src.matchAll(projectBreakpointPattern)) {
      if (!allowedBreakpoints.has(match[1])) {
        fail(
          file,
          `line ${lineNumberAt(src, match.index)} uses unknown Tailwind breakpoint \`${match[1]}:\``,
        );
      }
    }
  }

  return sourceFiles.length;
};

/*
 * Claude reads `paths`, Copilot reads `applyTo`. A rule with only one of them
 * is global for the other agent — `applyTo` alone makes Claude load the rule in
 * every session — and two lists that differ scope one rule two ways. A rule
 * with neither key is deliberately global for both.
 */
const splitApplyTo = (applyTo) =>
  applyTo
    .split(',')
    .map((glob) => glob.trim())
    .filter(Boolean);

const checkRuleScope = (fm, file) => {
  const hasPaths = Array.isArray(fm.paths);
  const hasApplyTo = typeof fm.applyTo === 'string';
  if (!hasPaths && !hasApplyTo) return;

  if (!hasPaths) {
    fail(
      file,
      '`applyTo` without `paths`: Claude loads this rule in every session — add the same globs as `paths`',
    );
    return;
  }
  if (!hasApplyTo) {
    fail(
      file,
      '`paths` without `applyTo`: add the same globs as a comma-separated `applyTo` for Copilot',
    );
    return;
  }
  if (fm.paths.some((glob) => /[{}]/.test(glob))) {
    fail(
      file,
      '`paths` uses a `{a,b}` brace set, which a comma-separated `applyTo` cannot repeat — list each glob',
    );
    return;
  }

  const paths = [...fm.paths].sort();
  const applyTo = splitApplyTo(fm.applyTo).sort();
  if (paths.join('\n') !== applyTo.join('\n')) {
    fail(
      file,
      `\`paths\` and \`applyTo\` list different globs (paths: ${paths.join(', ')}; applyTo: ${applyTo.join(', ')})`,
    );
  }
};

/*
 * A link's target text. Git checks a symlink out as a plain file holding that
 * text when `core.symlinks` is false (the Windows default), so read either form.
 * Returns null when nothing is there and undefined for a real directory.
 */
const linkTarget = (path) => {
  let stat;
  try {
    stat = lstatSync(path);
  } catch {
    return null;
  }
  if (stat.isSymbolicLink()) return readlinkSync(path).replaceAll('\\', '/');
  if (stat.isFile()) return readFileSync(path, 'utf8');
  return undefined;
};

/*
 * The target must match byte for byte: a trailing newline still opens as text
 * on Windows but makes a symlink that resolves nowhere on Linux and macOS. An
 * exact target must also exist: a link to a local, git-excluded skill resolves
 * nowhere on a clean checkout.
 */
const checkLinkTarget = (file, link, expected) => {
  const target = linkTarget(link);
  if (target === undefined || target === null) return;
  if (target !== expected) {
    fail(
      file,
      `\`${link}\` points to ${JSON.stringify(target)}, not ${JSON.stringify(expected)}; the link resolves nowhere on Linux and macOS`,
    );
    return;
  }
  if (!existsSync(resolve(dirname(link), target))) {
    fail(
      file,
      `\`${link}\` points to ${JSON.stringify(target)}, which is not in the repository — delete the link or commit its target`,
    );
  }
};

/*
 * Paths git ignores: a contributor's private skill or rule, or a generated
 * link such as `.github/instructions/nx.instructions.md`. They never reach a
 * clean checkout or CI, so the link checks skip them instead of blocking a
 * commit. One `git check-ignore` call answers every candidate; without git,
 * nothing counts as ignored.
 */
const gitIgnoredPaths = (paths) => {
  if (paths.length === 0) return new Set();
  const result = spawnSync('git', ['check-ignore', '--stdin'], {
    input: paths.join('\n'),
    encoding: 'utf8',
  });
  if (result.error || result.status > 1) return new Set();
  return new Set(
    result.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .map((path) => path.replaceAll('\\', '/')),
  );
};
let ignoredPaths = new Set();
const isGitIgnored = (path) => ignoredPaths.has(path);

/*
 * `.claude/skills` is canonical; `.agents/skills/<name>` is a link to it, so
 * Codex and opencode load the same skill. Without the link the skill is
 * invisible to them. Nx-plugin skills live only under `.agents/skills`, so only
 * this direction is checked.
 */
const CLAUDE_SKILL_FILE = /^(.*?)\.claude\/skills\/([^/]+)\/SKILL\.md$/;

const checkAgentsSkillLink = (file) => {
  const match = CLAUDE_SKILL_FILE.exec(file);
  if (!match || isGitIgnored(file)) return;

  const [, root, name] = match;
  const link = `${root}.agents/skills/${name}`;
  if (linkTarget(link) === null) {
    fail(
      file,
      `no \`.agents/skills/${name}\` link, so Codex and opencode cannot load this skill — add a symlink to ../../.claude/skills/${name}`,
    );
    return;
  }
  checkLinkTarget(file, link, `../../.claude/skills/${name}`);
};

// `.github/instructions/<rule>.instructions.md` links a Claude rule for Copilot.
const COPILOT_INSTRUCTION_FILE =
  /^(?:.*\/)?\.github\/instructions\/([^/]+)\.instructions\.md$/;

const checkCopilotInstructionLink = (file) => {
  if (isGitIgnored(file)) return;
  const [, rule] = COPILOT_INSTRUCTION_FILE.exec(file);
  checkLinkTarget(file, file, `../../.claude/rules/${rule}.md`);
};

/*
 * A rule with `applyTo` reaches Copilot only through its
 * `.github/instructions/<rule>.instructions.md` link.
 */
const CLAUDE_RULE_FILE = /^(.*?)\.claude\/rules\/([^/]+)\.md$/;
const copilotLinkOf = ([, root, rule]) =>
  `${root}.github/instructions/${rule}.instructions.md`;

const checkCopilotLinkForRule = (fm, file) => {
  const match = CLAUDE_RULE_FILE.exec(file);
  if (!match || typeof fm.applyTo !== 'string' || isGitIgnored(file)) return;
  if (linkTarget(copilotLinkOf(match)) !== null) return;
  const rule = match[2];
  fail(
    file,
    `no \`.github/instructions/${rule}.instructions.md\` link, so Copilot never reads this rule or its \`applyTo\` — add a symlink to ../../.claude/rules/${rule}.md`,
  );
};

/*
 * `.agents/skills/<name>` is a link to `../../.claude/skills/<name>`, or a
 * real directory for an Nx-plugin skill. Dot-files (`.openspec-target`) are
 * tool markers, not links.
 */
const AGENTS_SKILL_LINK = /^(?:.*\/)?\.agents\/skills\/([^/.][^/]*)$/;

const checkAgentsSkillsLink = (link) => {
  if (isGitIgnored(link)) return;
  const [, name] = AGENTS_SKILL_LINK.exec(link);
  checkLinkTarget(link, link, `../../.claude/skills/${name}`);
};

const agentsSkillsLinks = () =>
  existsSync('.agents/skills')
    ? readdirSync('.agents/skills')
        .map((name) => `.agents/skills/${name}`)
        .filter((path) => AGENTS_SKILL_LINK.test(path))
    : [];

const checkUniqueClaudeSkillNames = (skillNames) => {
  const seen = new Map();
  for (const { file, name } of skillNames) {
    if (!file.includes('.claude/skills/')) continue;

    const previousFile = seen.get(name);
    if (previousFile) {
      fail(file, `skill name \`${name}\` duplicates ${previousFile}`);
    } else {
      seen.set(name, file);
    }
  }
};

/*
 * Explicit files (hook, tests) validate only those files. The repo-wide
 * Tailwind breakpoint scan is a full-scan concern (CI), so it is skipped here:
 * editing a config file cannot introduce a source breakpoint regression.
 */
const explicitFiles = process.argv.length > 2;
// Windows passes `\` separators; every check below matches `/` paths.
const files = (
  explicitFiles
    ? process.argv.slice(2)
    : [...allAgentConfigFiles(), ...agentsSkillsLinks()]
).map((file) => file.replaceAll('\\', '/'));
const skillNames = [];
let checkedConfigFiles = 0;

// Every path a link check looks up, answered by one `git check-ignore`.
ignoredPaths = gitIgnoredPaths(
  files.flatMap((file) => {
    const rule = CLAUDE_RULE_FILE.exec(file);
    return rule ? [file, copilotLinkOf(rule)] : [file];
  }),
);

for (const file of files) {
  if (AGENTS_SKILL_LINK.test(file)) {
    // A real directory is an Nx-plugin skill, validated through its SKILL.md.
    if (linkTarget(file) !== undefined) {
      checkedConfigFiles += 1;
      checkAgentsSkillsLink(file);
    }
    continue;
  }
  if (COPILOT_INSTRUCTION_FILE.test(file)) {
    // Its content is the rule, which is validated under .claude/rules.
    checkedConfigFiles += 1;
    checkCopilotInstructionLink(file);
    continue;
  }
  let src;
  try {
    src = readFileSync(file, 'utf8');
  } catch {
    continue; // deleted/missing path — nothing to validate
  }
  checkedConfigFiles += 1;

  await checkFormatting(src, file);
  checkHiddenCharacters(src, file);
  checkSecrets(src, file);

  const kind = classify(file);

  if (kind === 'json') {
    try {
      const config = JSON.parse(src);
      if (file.endsWith('.mcp.json')) checkMcpVersions(config, file);
      if (file.endsWith('.claude/settings.json'))
        checkSettingsSecurity(config, src, file);
    } catch (e) {
      fail(file, `JSON: ${e.message}`);
    }
    continue;
  }

  if (kind === 'config') {
    try {
      parse(src);
    } catch (e) {
      fail(file, `YAML: ${e.message}`);
    }
    continue;
  }

  checkFileReferences(src, file);
  checkNxCommands(src, file);

  const fm = frontmatter(src, file);
  if (fm === undefined) continue; // malformed — already reported
  if (fm === null) continue; // no frontmatter — valid for rules/docs

  if (kind === 'skill') {
    if (!fm.name) fail(file, 'skill frontmatter missing `name`');
    if (!fm.description) fail(file, 'skill frontmatter missing `description`');
    if (fm.name) skillNames.push({ file, name: fm.name });
    checkAgentsSkillLink(file);
  }

  if (kind === 'command') {
    if (!fm.name) fail(file, 'command frontmatter missing `name`');
    if (!fm.description)
      fail(file, 'command frontmatter missing `description`');
  }

  /*
   * Claude (`paths`) and Copilot (`applyTo`) read their scoping keys from one
   * shared frontmatter block; we enforce each shape so the two stay in sync.
   * Cursor is not supported, so its keys are rejected rather than left to drift.
   */
  if (fm.paths !== undefined && !Array.isArray(fm.paths)) {
    fail(file, '`paths` (Claude) must be a list'); // YAML list of globs
  }
  if (fm.applyTo !== undefined && typeof fm.applyTo !== 'string') {
    fail(file, '`applyTo` (Copilot) must be a comma-separated string');
  }
  if (kind === 'rule') {
    checkRuleScope(fm, file);
    checkCopilotLinkForRule(fm, file);
  }
  for (const key of ['globs', 'alwaysApply']) {
    if (fm[key] !== undefined) {
      fail(
        file,
        `\`${key}\` is a Cursor key; Cursor is not supported, remove it`,
      );
    }
  }
}

checkUniqueClaudeSkillNames(skillNames);
const checkedSourceFiles = explicitFiles ? 0 : checkSourceBreakpoints();
const summary = `${checkedConfigFiles} config files, ${checkedSourceFiles} source files`;

if (errors.length) {
  console.error(
    `Agent-config validation failed (${summary}):\n` +
      errors.map((e) => `  ${e}`).join('\n'),
  );
  process.exit(1);
}

console.log(`Agent-config validation passed (${summary}).`);
console.log(
  'Checks: formatting, JSON/YAML/frontmatter, rule scope parity, hidden characters, secrets, settings permissions, file references, Nx commands, skill names, .agents skill links, MCP versions, Tailwind breakpoints.',
);
