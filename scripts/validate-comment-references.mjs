#!/usr/bin/env node
/*
 * Fails when a source comment names a repository path that does not exist.
 *
 * A comment that points at `apps/chat/src/constants/publication.ts` after the
 * file moved sends the next reader to nothing, and nothing else notices: the
 * compiler ignores comments. Four such references had to be removed by hand
 * before this check existed.
 *
 * Every comment in the tracked TypeScript and JavaScript sources under apps/,
 * libs/, tools/ and scripts/ is read through the TypeScript AST, so `//`
 * inside strings, template literals and JSX text is never mistaken for one.
 * A path under apps/, libs/, tools/, scripts/, docs/, openspec/ or .github/
 * found in a comment must exist. Path normalization and existence rules are
 * the ones validate-spec-references.mjs applies to specs: globs, placeholders
 * (`<lib>`, `{lang}`, `...`), trailing `/`, extensionless module specifiers
 * and `:line` suffixes are accepted, and build output is not checked.
 *
 * Not checked:
 *   - a path in a sentence that says it is gone (removed, formerly, renamed,
 *     legacy… — the HISTORICAL_SENTENCE words);
 *   - a path that continues another one (`tools/x/scripts/run.mjs` contains
 *     `scripts/run.mjs`, which is not a reference of its own);
 *   - two segments with no extension (`tools/list` is an MCP method,
 *     `scripts/styles` is prose), too ambiguous to call a path;
 *   - a path relative to a folder above the file (`node scripts/run.mjs` in a
 *     fixture package's own usage line);
 *   - a path git ignores (`apps/chat-api/.env`): it never exists in CI;
 *   - generated sources (libs/chat-api-client/src/generated);
 *   - anything listed in scripts/comment-references.allow.json:
 *
 *     { "entries": [
 *         { "reference": "apps/chat/src/types/foo.ts", "file": "scripts/*",
 *           "reason": "an example path in a usage comment" } ] }
 *
 *     `reference` matches the normalized path and `file` the source file
 *     (`*` is a wildcard; `file` is optional); `reason` is required.
 *
 * Usage: node scripts/validate-comment-references.mjs [--json] [file...]
 * Tests: node --test scripts/validate-comment-references.spec.mjs
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  HISTORICAL_SENTENCE,
  PATH_ROOTS,
  isBuildOutputPath,
  normalizePath,
  pathExists,
} from './validate-spec-references.mjs';

export const SOURCE_ROOTS = ['apps', 'libs', 'tools', 'scripts'];
export const SOURCE_FILE = /\.(?:[cm]?[jt]sx?)$/;
export const EXCLUDED_SOURCE =
  /(?:^|\/)libs\/chat-api-client\/src\/generated\//;
export const ALLOWLIST_FILE = 'scripts/comment-references.allow.json';

/*
 * A path starts at a root name that is not itself the tail of a longer path or
 * identifier, and runs over the characters a path, glob or placeholder uses.
 */
const PATH_IN_TEXT = new RegExp(
  `(?<![\\w./@-])(?:${PATH_ROOTS.map((root) => root.replace('.', '\\.')).join('|')})/[\\w.@/<>{}*,\\[\\]-]+`,
  'g',
);

const require = createRequire(import.meta.url);

/* Comment texts of one source file as { text, line }, in source order. */
export const extractComments = (source, fileName) => {
  const ts = require('typescript');
  const kind = /x$/.test(fileName)
    ? ts.ScriptKind.TSX
    : /\.[cm]?ts$/.test(fileName)
      ? ts.ScriptKind.TS
      : ts.ScriptKind.JS;
  const sourceFile = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    kind,
  );
  const ranges = new Map();
  /* JSX text that starts with `//` reads as trivia to the comment scanner. */
  const jsxText = [];
  const collect = (found) => {
    for (const range of found ?? []) ranges.set(range.pos, range);
  };
  const visit = (node) => {
    if (node.kind === ts.SyntaxKind.JsxText) jsxText.push([node.pos, node.end]);
    collect(ts.getLeadingCommentRanges(source, node.pos));
    collect(ts.getTrailingCommentRanges(source, node.end));
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  collect(ts.getLeadingCommentRanges(source, sourceFile.endOfFileToken.pos));
  return [...ranges.values()]
    .filter(
      (range) =>
        !jsxText.some(([start, end]) => range.pos >= start && range.pos < end),
    )
    .sort((a, b) => a.pos - b.pos)
    .map((range) => ({
      text: source.slice(range.pos, range.end),
      line: sourceFile.getLineAndCharacterOfPosition(range.pos).line + 1,
    }));
};

/*
 * Splits comment text into sentences, so a historical word only exempts the
 * sentence it belongs to. Comment markers are dropped first.
 */
const sentencesOf = (commentText) =>
  commentText
    .replace(/^\s*\/\*+|\*+\/\s*$/g, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:\/\/+|\*+(?!\/))?\s?/, ''))
    .join('\n')
    .split(/(?<=[.!?])\s+(?=[A-Z`(])|\n\s*\n/);

/* `tools/list`, `scripts/styles`: two segments and no extension. */
export const isAmbiguousShortPath = (normalized) =>
  !normalized.isPattern &&
  normalized.path.split('/').length === 2 &&
  !/\.[\w]+$/.test(normalized.path);

/* Paths git ignores, from one `git check-ignore` call. */
export const gitIgnoredPaths = (repoRoot, paths) => {
  if (paths.length === 0) return new Set();
  const result = spawnSync('git', ['check-ignore', '--no-index', '--stdin'], {
    cwd: repoRoot,
    input: paths.join('\n'),
    encoding: 'utf8',
  });
  return new Set((result.stdout ?? '').split(/\r?\n/).filter(Boolean));
};

/* True when `path` resolves from the repository root or a folder above `file`. */
export const referenceExists = (repoRoot, file, normalized) => {
  if (pathExists(repoRoot, normalized)) return true;
  if (normalized.isPattern) return false;
  let folder = dirname(file);
  while (folder && folder !== '.') {
    if (pathExists(join(repoRoot, folder), normalized)) return true;
    folder = dirname(folder);
  }
  return false;
};

/* Path references a comment makes, as { token, normalized, lineOffset }. */
export const commentPathReferences = (commentText) => {
  const references = [];
  let searchFrom = 0;
  for (const sentence of sentencesOf(commentText)) {
    const isHistorical = HISTORICAL_SENTENCE.test(sentence);
    for (const match of sentence.matchAll(PATH_IN_TEXT)) {
      const token = match[0].replace(/[.,;:)\]}>]+$/, '');
      /* Advance past every token, checked or not, so a repeat maps to its own line. */
      const at = commentText.indexOf(token, searchFrom);
      if (at >= 0) searchFrom = at + token.length;
      if (isHistorical) continue;
      const normalized = normalizePath(token);
      if (!normalized || isBuildOutputPath(normalized.path)) continue;
      if (isAmbiguousShortPath(normalized)) continue;
      const lineOffset =
        at < 0 ? 0 : commentText.slice(0, at).split(/\r?\n/).length - 1;
      references.push({ token, normalized, lineOffset });
    }
  }
  return references;
};

const wildcard = (pattern) =>
  new RegExp(
    `^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`,
  );

export const parseAllowlist = (json, file = ALLOWLIST_FILE) => {
  const entries = JSON.parse(json).entries ?? [];
  entries.forEach((entry, index) => {
    if (!entry.reference || !entry.reason)
      throw new Error(
        `${file}: entry ${index} needs both "reference" and "reason"`,
      );
  });
  return entries;
};

export const isAllowed = (entries, file, path) =>
  entries.find(
    (entry) =>
      wildcard(entry.reference).test(path) &&
      (entry.file == null || wildcard(entry.file).test(file)),
  );

/* Findings for one file: { file, line, token, message }. */
export const checkFile = ({ file, source }, { repoRoot, allowlist = [] }) => {
  const findings = [];
  for (const comment of extractComments(source, file)) {
    for (const { token, normalized, lineOffset } of commentPathReferences(
      comment.text,
    )) {
      if (referenceExists(repoRoot, file, normalized)) continue;
      const entry = isAllowed(allowlist, file, normalized.path);
      if (entry) {
        entry.used = true;
        continue;
      }
      findings.push({
        file,
        line: comment.line + lineOffset,
        token,
        path: normalized.path,
        message: `comment names \`${token}\`, which does not exist`,
      });
    }
  }
  return findings;
};

export const listSourceFiles = (repoRoot) =>
  execFileSync('git', ['ls-files', '-z', ...SOURCE_ROOTS], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split('\0')
    .filter((file) => SOURCE_FILE.test(file) && !EXCLUDED_SOURCE.test(file));

export const run = ({ repoRoot, files }) => {
  const allowlistPath = join(repoRoot, ALLOWLIST_FILE);
  const allowlist = existsSync(allowlistPath)
    ? parseAllowlist(readFileSync(allowlistPath, 'utf8'))
    : [];
  const findings = [];
  for (const file of files ?? listSourceFiles(repoRoot)) {
    const absolute = join(repoRoot, file);
    if (!existsSync(absolute)) continue;
    findings.push(
      ...checkFile(
        { file, source: readFileSync(absolute, 'utf8') },
        { repoRoot, allowlist },
      ),
    );
  }
  const ignored = gitIgnoredPaths(repoRoot, [
    ...new Set(findings.map((f) => f.path)),
  ]);
  const kept = findings.filter((f) => !ignored.has(f.path));
  const unused = files
    ? []
    : allowlist
        .filter((entry) => !entry.used)
        .map((entry) => ({
          file: ALLOWLIST_FILE,
          line: 0,
          token: entry.reference,
          message: `allowlist entry \`${entry.reference}\` matches nothing; remove it`,
        }));
  return [...kept, ...unused];
};

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const files = args.filter((arg) => !arg.startsWith('--'));
  const findings = run({
    repoRoot,
    files: files.length ? files.map((f) => f.replace(/\\/g, '/')) : undefined,
  });
  if (asJson) {
    console.log(JSON.stringify(findings, null, 2));
  } else {
    for (const f of findings)
      console.error(`${f.file}:${f.line}: ${f.message}`);
    console.log(
      findings.length
        ? `comment references: ${findings.length} error(s)`
        : 'comment references: every path named in a source comment exists',
    );
  }
  process.exitCode = findings.length ? 1 : 0;
}
