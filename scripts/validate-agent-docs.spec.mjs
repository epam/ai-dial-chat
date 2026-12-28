/*
 * Tests the agent-config validator against fixtures that are intentionally
 * broken in exactly one way each, proving the gate actually rejects them (and
 * accepts a clean file). Fixtures are written to a throwaway temp dir under
 * scripts/ at runtime (not committed); that dir is matched by .prettierignore
 * so the validator only exercises the specific structural check under test —
 * prettier formatting never fires on a deliberately-malformed fixture.
 * Run: npm run validate:agent-docs:test
 */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = dirname(here);
const script = join(here, 'validate-agent-docs.mjs');

/*
 * Each fixture is one intentionally-broken (or clean) config file, keyed by the
 * relative path the validator keys its checks off (`.claude/skills/.../SKILL.md`,
 * `.mcp.json`, etc.). U+200B is the zero-width space the hidden-char check flags.
 */
const FIXTURES = {
  'broken/.claude/skills/bad-yaml/SKILL.md':
    '---\nname: bad-yaml\ndescription: "open quote\nbroken: [unclosed\n---\n\nBody.\n',
  'broken/.claude/skills/unterminated/SKILL.md':
    '---\nname: unterminated\ndescription: no closing fence\n',
  'broken/.claude/skills/missing-name/SKILL.md':
    '---\ndescription: has a description but no name\n---\n\nBody.\n',
  'broken/.claude/rules/hidden-char.md':
    '# Rule\n\nThis line has a hidden​character.\n',
  'broken/.claude/settings.json': '{ "permissions": { "allow": [ }\n',
  'broken/.mcp.json':
    '{\n  "mcpServers": {\n    "demo": {\n      "command": "npx",\n      "args": [\n        "-y",\n        "some-package@latest"\n      ]\n    }\n  }\n}\n',
  'broken/.claude/rules/npx-nx.md':
    '# Rule\n\nRun `npx nx build app` to build.\n',
  // Cursor is not supported, so its scoping keys must not come back.
  'broken/.claude/rules/cursor-keys.md':
    "---\npaths:\n  - '**/*.tsx'\napplyTo: '**/*.tsx'\nglobs: '**/*.tsx'\nalwaysApply: false\n---\n\n# Rule\n",
  // Claude reads `paths`, Copilot reads `applyTo`: each alone leaves the rule
  // global for the other agent, and the two lists must name the same globs.
  'broken/.claude/rules/apply-to-only.md':
    "---\napplyTo: '**/*.ts'\n---\n\n# Rule\n",
  'broken/.claude/rules/paths-only.md':
    "---\npaths:\n  - '**/*.ts'\n---\n\n# Rule\n",
  'broken/.claude/rules/scope-mismatch.md':
    "---\npaths:\n  - 'apps/**/*.ts'\napplyTo: '**'\n---\n\n# Rule\n",
  'broken/.claude/rules/brace-paths.md':
    "---\npaths:\n  - 'apps/**/*.{ts,tsx}'\napplyTo: 'apps/**/*.ts,apps/**/*.tsx'\n---\n\n# Rule\n",
  /*
   * A Claude skill with no `.agents/skills/<name>` link is invisible to Codex.
   * A link target with a trailing newline opens on Windows and resolves
   * nowhere on Linux; git stored several links that way.
   */
  'broken-target/.claude/skills/newline/SKILL.md':
    '---\nname: sample-newline-link-skill\ndescription: Skill fixture whose .agents link ends in a newline.\n---\n\nBody.\n',
  'broken-target/.agents/skills/newline': '../../.claude/skills/newline\n',
  'broken-target/.github/instructions/sample.instructions.md':
    '../../.claude/rules/sample.md\n',
  'valid/.github/instructions/sample.instructions.md':
    '../../.claude/rules/sample.md',
  'valid/.claude/rules/sample.md': '# Rule\n',
  /*
   * An exact target that is not there: a link to a local, git-excluded skill
   * or rule resolves nowhere on a clean checkout.
   */
  'broken-missing/.agents/skills/ghost': '../../.claude/skills/ghost',
  'broken-missing/.github/instructions/ghost.instructions.md':
    '../../.claude/rules/ghost.md',
  // A rule with `applyTo` and no `.github/instructions` link never reaches Copilot.
  'broken-copilot/.claude/rules/unlinked.md':
    "---\npaths:\n  - '**/*.ts'\napplyTo: '**/*.ts'\n---\n\n# Rule\n",
  /*
   * Git-ignored paths never reach a clean checkout, so no link check applies:
   * a private skill without its link, a private scoped rule without its link,
   * and links whose targets are missing.
   */
  'ignored/.gitignore':
    '/.claude/skills/local/\n/.claude/rules/local.md\n/.agents/skills/local\n/.github/instructions/local.instructions.md\n',
  'ignored/.claude/skills/local/SKILL.md':
    '---\nname: sample-local-skill\ndescription: Git-ignored skill fixture without its .agents link.\n---\n\nBody.\n',
  'ignored/.claude/rules/local.md':
    "---\npaths:\n  - '**/*.ts'\napplyTo: '**/*.ts'\n---\n\n# Rule\n",
  'ignored/.agents/skills/local': '../../.claude/skills/missing',
  'ignored/.github/instructions/local.instructions.md':
    '../../.claude/rules/missing.md',
  'broken-link/.claude/skills/unlinked/SKILL.md':
    '---\nname: sample-unlinked-skill\ndescription: Skill fixture without its .agents link.\n---\n\nBody.\n',
  'broken/.claude/skills/dup-a/SKILL.md':
    '---\nname: duplicate-name\ndescription: first skill with this name\n---\n\nBody.\n',
  'broken/.claude/skills/dup-b/SKILL.md':
    '---\nname: duplicate-name\ndescription: second skill with this name\n---\n\nBody.\n',
  /*
   * AWS keys and private-key headers never appear as examples, so they are
   * unambiguous. `AKIA` + 16 uppercase/digits is the access-key-id shape.
   */
  'broken/.claude/rules/aws-key.md':
    '# Rule\n\nUse the key `AKIA1234567890ABCDEF` for the upload.\n',
  'broken/.claude/rules/private-key.md':
    '# Rule\n\n```\n-----BEGIN RSA PRIVATE KEY-----\n-----END RSA PRIVATE KEY-----\n```\n',
  /*
   * settings.json security: a wildcard Bash grant and the skip-permissions flag
   * each disable the approval gate. Kept on distinct paths so they don't collide
   * with the invalid-JSON fixture's `broken/.claude/settings.json` slot.
   */
  'broken-perms/.claude/settings.json':
    '{ "permissions": { "allow": ["Bash(*)"] } }\n',
  'broken-skip/.claude/settings.json':
    '{ "permissions": { "allow": [] }, "extra": "--dangerously-skip-permissions" }\n',
  // Placeholder credential — MUST pass (proves no false positive on docs).
  'valid/.claude/rules/placeholder-key.md':
    '# Rule\n\nSet your key, e.g. `sk-ant-xxxxxxxxxxxxxxxxxxxx`, in the env.\n',
  // Same globs in a different order is still one scope.
  'valid/.claude/rules/scoped.md':
    "---\npaths:\n  - '**/*.tsx'\n  - '**/*.ts'\napplyTo: '**/*.ts,**/*.tsx'\n---\n\n# Rule\n",
  'valid/.github/instructions/scoped.instructions.md':
    '../../.claude/rules/scoped.md',
  /*
   * The link's content stands in for the symlink target (git on Windows
   * checks a symlink out as a text file like this one).
   */
  'valid/.agents/skills/good': '../../.claude/skills/good',
  'valid/.claude/skills/good/SKILL.md':
    '---\nname: sample-good-skill\ndescription: Minimal valid skill fixture for the validator test suite.\n---\n\nValid body.\n',
};

let fixturesRoot;
const fixture = (relPath) => join(fixturesRoot, relPath);

before(() => {
  // Prefix matches the `scripts/.agent-docs-fixtures*` entry in .prettierignore.
  fixturesRoot = mkdtempSync(join(here, '.agent-docs-fixtures-'));
  for (const [relPath, content] of Object.entries(FIXTURES)) {
    const full = fixture(relPath);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
});

after(() => rmSync(fixturesRoot, { recursive: true, force: true }));

/*
 * Always run from the repo root so prettier config / .prettierignore resolve as
 * they do in CI. Explicit file args skip the repo-wide breakpoint scan.
 */
const run = (...files) =>
  spawnSync('node', [script, ...files], { cwd: repoRoot, encoding: 'utf8' });

const rejects = (relPath, pattern) => {
  const result = run(fixture(relPath));
  assert.equal(result.status, 1, `expected exit 1 for ${relPath}`);
  assert.match(result.stderr, pattern);
};

test('rejects broken frontmatter YAML', () =>
  rejects('broken/.claude/skills/bad-yaml/SKILL.md', /frontmatter YAML/));

test('rejects an unterminated frontmatter block', () =>
  rejects(
    'broken/.claude/skills/unterminated/SKILL.md',
    /unterminated frontmatter block/,
  ));

test('rejects a skill missing the name key', () =>
  rejects('broken/.claude/skills/missing-name/SKILL.md', /missing `name`/));

test('rejects a hidden/invisible character', () =>
  rejects('broken/.claude/rules/hidden-char.md', /hidden character U\+200B/));

test('rejects invalid JSON', () =>
  rejects('broken/.claude/settings.json', /JSON:/));

test('rejects a floating @latest MCP version', () =>
  rejects('broken/.mcp.json', /floating package version/));

test('rejects `npx nx` usage', () =>
  rejects('broken/.claude/rules/npx-nx.md', /npm exec nx/));

test('rejects the Cursor scoping keys', () => {
  rejects('broken/.claude/rules/cursor-keys.md', /`globs` is a Cursor key/);
  rejects(
    'broken/.claude/rules/cursor-keys.md',
    /`alwaysApply` is a Cursor key/,
  );
});

test('rejects a rule scoped for only one agent', () => {
  rejects(
    'broken/.claude/rules/apply-to-only.md',
    /Claude loads this rule in every session/,
  );
  rejects('broken/.claude/rules/paths-only.md', /without `applyTo`/);
});

test('rejects a rule whose paths and applyTo differ', () => {
  rejects('broken/.claude/rules/scope-mismatch.md', /list different globs/);
  rejects('broken/.claude/rules/brace-paths.md', /brace set/);
});

test('accepts a rule with the same globs in paths and applyTo', () => {
  const result = run(fixture('valid/.claude/rules/scoped.md'));
  assert.equal(result.status, 0, result.stderr);
});

test('rejects a Claude skill without its .agents link', () =>
  rejects(
    'broken-link/.claude/skills/unlinked/SKILL.md',
    /no `\.agents\/skills\/unlinked` link/,
  ));

test('rejects a link whose target is not exact', () => {
  rejects(
    'broken-target/.claude/skills/newline/SKILL.md',
    /resolves nowhere on Linux/,
  );
  rejects(
    'broken-target/.github/instructions/sample.instructions.md',
    /resolves nowhere on Linux/,
  );
});

test('rejects a link whose target is not in the repository', () => {
  rejects('broken-missing/.agents/skills/ghost', /not in the repository/);
  rejects(
    'broken-missing/.github/instructions/ghost.instructions.md',
    /not in the repository/,
  );
});

test('rejects a rule with applyTo but no Copilot link', () =>
  rejects(
    'broken-copilot/.claude/rules/unlinked.md',
    /no `\.github\/instructions\/unlinked\.instructions\.md` link/,
  ));

test('skips the link checks for git-ignored skills, rules and links', () => {
  const result = run(
    fixture('ignored/.claude/skills/local/SKILL.md'),
    fixture('ignored/.claude/rules/local.md'),
    fixture('ignored/.agents/skills/local'),
    fixture('ignored/.github/instructions/local.instructions.md'),
  );
  assert.equal(result.status, 0, result.stderr);
});

test('accepts an exact Copilot instruction link', () => {
  const result = run(
    fixture('valid/.github/instructions/sample.instructions.md'),
  );
  assert.equal(result.status, 0, result.stderr);
});

test('rejects duplicate Claude skill names', () => {
  const result = run(
    fixture('broken/.claude/skills/dup-a/SKILL.md'),
    fixture('broken/.claude/skills/dup-b/SKILL.md'),
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /duplicates/);
});

test('rejects a committed AWS access key', () =>
  rejects('broken/.claude/rules/aws-key.md', /AWS access key/));

test('rejects a committed private key', () =>
  rejects('broken/.claude/rules/private-key.md', /private key/));

test('rejects an over-broad permission grant', () =>
  rejects('broken-perms/.claude/settings.json', /wildcard grant/));

test('rejects the --dangerously-skip-permissions flag', () =>
  rejects('broken-skip/.claude/settings.json', /skip-permissions/));

test('accepts a placeholder credential in docs', () => {
  const result = run(fixture('valid/.claude/rules/placeholder-key.md'));
  assert.equal(result.status, 0, result.stderr);
});

test('accepts a valid skill', () => {
  const result = run(fixture('valid/.claude/skills/good/SKILL.md'));
  assert.equal(result.status, 0, result.stderr);
});
