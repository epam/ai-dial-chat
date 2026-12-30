/*
 * Unit tests for scripts/validate-comment-references.mjs: comment extraction
 * through the TypeScript AST, which paths count as references, and checkFile
 * against a throwaway repository fixture.
 * Run: node --test scripts/validate-comment-references.spec.mjs
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  checkFile,
  commentPathReferences,
  extractComments,
  isAllowed,
  parseAllowlist,
  run,
} from './validate-comment-references.mjs';

const tokens = (text) => commentPathReferences(text).map((r) => r.token);

test('extractComments reads line and block comments with their lines', () => {
  const source = [
    'const a = 1; // see apps/a.ts',
    '/*',
    ' * libs/b.ts',
    ' */',
    'export const b = 2;',
  ].join('\n');
  assert.deepEqual(
    extractComments(source, 'x.ts').map((c) => c.line),
    [1, 2],
  );
});

test('extractComments ignores // inside strings, templates and JSX text', () => {
  const source = [
    "const url = 'https://x//apps/a.ts';",
    'const t = `',
    '// apps/b.ts',
    '`;',
    'const el = <p>// apps/c.ts</p>;',
  ].join('\n');
  assert.deepEqual(extractComments(source, 'x.tsx'), []);
});

test('extractComments reads a JSX comment and one before a closing brace', () => {
  const source = [
    'const el = (',
    '  <div>',
    '    {/* apps/jsx.ts */}',
    '  </div>',
    ');',
    'const f = () => {',
    '  run();',
    '  // apps/brace.ts',
    '};',
    'const list = [',
    '  1,',
    '  // apps/bracket.ts',
    '];',
  ].join('\n');
  assert.deepEqual(
    extractComments(source, 'x.tsx').map((c) => [c.line, c.text]),
    [
      [3, '/* apps/jsx.ts */'],
      [8, '// apps/brace.ts'],
      [12, '// apps/bracket.ts'],
    ],
  );
});

test('extractComments joins consecutive // lines into one comment', () => {
  const source = ['// one', '// two', '', '// three', 'export {};'].join('\n');
  assert.deepEqual(
    extractComments(source, 'x.ts').map((c) => [c.line, c.text]),
    [
      [1, '// one\n// two'],
      [4, '// three'],
    ],
  );
});

test('commentPathReferences finds paths and strips trailing punctuation', () => {
  assert.deepEqual(
    tokens('/* See `apps/chat/src/a.ts`, then libs/b/c.ts. */'),
    ['apps/chat/src/a.ts', 'libs/b/c.ts'],
  );
});

test('commentPathReferences skips the tail of a longer path', () => {
  assert.deepEqual(tokens('// tools/fixture/scripts/run.mjs'), [
    'tools/fixture/scripts/run.mjs',
  ]);
});

test('commentPathReferences skips two extensionless segments', () => {
  assert.deepEqual(
    tokens('// handles tools/list and inline scripts/styles'),
    [],
  );
});

test('commentPathReferences skips a historical sentence only', () => {
  assert.deepEqual(
    tokens(
      '/*\n * It was removed from apps/old.ts. The rule lives in libs/new.ts.\n */',
    ),
    ['libs/new.ts'],
  );
});

test('commentPathReferences skips a historical sentence that spans // lines', () => {
  const [comment] = extractComments(
    '// This helper was removed from\n// apps/chat/src/gone.ts in favour of X.\nexport {};',
    'x.ts',
  );
  assert.deepEqual(tokens(comment.text), []);
});

test('commentPathReferences maps a repeated path to its own line', () => {
  const refs = commentPathReferences(
    '/*\n * apps/a.ts first.\n * Then apps/a.ts again.\n */',
  );
  assert.deepEqual(
    refs.map((r) => r.lineOffset),
    [1, 2],
  );
});

test('parseAllowlist reports a missing or blank reason', () => {
  const { entries, errors } = parseAllowlist({
    entries: [
      { reference: 'apps/x.ts' },
      { reference: 'apps/y.ts', reason: ' ' },
    ],
  });
  assert.deepEqual(entries, []);
  assert.equal(errors.length, 2);
  assert.match(errors[0], /entries\[0\].*reason/);
  assert.match(errors[1], /entries\[1\].*reason/);
});

test('parseAllowlist reports entries that are not an array', () => {
  assert.deepEqual(parseAllowlist({ entries: {} }), {
    entries: [],
    errors: [
      'scripts/comment-references.allow.json: expected { "entries": [...] }',
    ],
  });
});

test('isAllowed matches reference and file wildcards', () => {
  const { entries } = parseAllowlist({
    entries: [{ reference: 'apps/*.ts', file: 'scripts/*', reason: 'r' }],
  });
  assert.ok(isAllowed(entries, 'scripts/a.mjs', 'apps/x.ts'));
  assert.equal(isAllowed(entries, 'libs/a.ts', 'apps/x.ts'), undefined);
});

let repoRoot;
before(() => {
  repoRoot = mkdtempSync(join(tmpdir(), 'comment-refs-'));
  mkdirSync(join(repoRoot, 'apps/chat/src'), { recursive: true });
  mkdirSync(join(repoRoot, 'tools/fixture/scripts'), { recursive: true });
  writeFileSync(join(repoRoot, 'apps/chat/src/real.ts'), '');
  writeFileSync(join(repoRoot, 'tools/fixture/scripts/run.mjs'), '');
});
after(() => rmSync(repoRoot, { recursive: true, force: true }));

test('checkFile reports a missing path with its line', () => {
  const source = '\n// See apps/chat/src/gone.ts\nexport {};\n';
  const findings = checkFile(
    { file: 'apps/chat/src/a.ts', source },
    { repoRoot },
  );
  assert.deepEqual(
    findings.map((f) => [f.line, f.token]),
    [[2, 'apps/chat/src/gone.ts']],
  );
});

test('checkFile accepts existing, extensionless and folder-relative paths', () => {
  const source = [
    '// apps/chat/src/real.ts and apps/chat/src/real',
    '// Usage: node scripts/run.mjs',
    'export {};',
  ].join('\n');
  assert.deepEqual(
    checkFile({ file: 'tools/fixture/scripts/main.mjs', source }, { repoRoot }),
    [],
  );
});

test('checkFile skips an allowlisted path and marks the entry used', () => {
  const { entries: allowlist } = parseAllowlist({
    entries: [{ reference: 'apps/example.ts', reason: 'example' }],
  });
  const findings = checkFile(
    { file: 'scripts/a.mjs', source: '// apps/example.ts\nexport {};' },
    { repoRoot, allowlist },
  );
  assert.deepEqual(findings, []);
  assert.equal(allowlist[0].used, true);
});

const createGitRepo = (files) => {
  const root = mkdtempSync(join(tmpdir(), 'comment-refs-run-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['add', '-A'], { cwd: root });
  return root;
};

test('run skips a git-ignored path and reports an unused allowlist entry', () => {
  const root = createGitRepo({
    '.gitignore': 'apps/chat-api/.env\n',
    'apps/a.ts': '// apps/chat-api/.env and apps/gone.ts\nexport {};\n',
    'scripts/comment-references.allow.json': JSON.stringify({
      entries: [{ reference: 'apps/unused.ts', reason: 'nothing names it' }],
    }),
  });
  try {
    assert.deepEqual(
      run({ repoRoot: root }).map((f) => [f.file, f.message]),
      [
        ['apps/a.ts', 'comment names `apps/gone.ts`, which does not exist'],
        [
          'scripts/comment-references.allow.json',
          'allowlist entry `apps/unused.ts` matches nothing; remove it',
        ],
      ],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('run reports a malformed allowlist as a finding', () => {
  const root = createGitRepo({
    'apps/a.ts': 'export {};\n',
    'scripts/comment-references.allow.json': '{"entries": {}}',
  });
  try {
    assert.deepEqual(
      run({ repoRoot: root }).map((f) => f.message),
      ['scripts/comment-references.allow.json: expected { "entries": [...] }'],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
