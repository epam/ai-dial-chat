// Tests the bundle-budget check against a throwaway dist folder.
// Run: npm run bundle:budget:test

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  budgetFor,
  compare,
  initialAssets,
  measure,
} from './check-bundle-budget.mjs';

const script = join(
  dirname(fileURLToPath(import.meta.url)),
  'check-bundle-budget.mjs',
);

const INDEX_HTML = `<!doctype html><html><head>
<script nonce="x">window.inline = 1;</script>
<script type="module" crossorigin src="/assets/index-a.js" nonce="x"></script>
<link rel="modulepreload" crossorigin href="/assets/vendor-b.js">
<link rel="stylesheet" crossorigin href="/assets/app-c.css">
<link rel="icon" href="/favicon.ico">
</head></html>`;

let dist;
const asset = (name, content) =>
  writeFileSync(join(dist, 'assets', name), content);

before(() => {
  dist = mkdtempSync(join(tmpdir(), 'bundle-budget-'));
  mkdirSync(join(dist, 'assets'));
  writeFileSync(join(dist, 'index.html'), INDEX_HTML);
  asset('index-a.js', 'export const a = 1;'.repeat(50));
  asset('vendor-b.js', 'export const b = 2;'.repeat(80));
  asset('lazy-d.js', 'export const d = 4;'.repeat(30));
  asset('app-c.css', '.a{color:red}'.repeat(40));
  /* A precompressed copy counts instead of its source. */
  asset('lazy-d.js.br', 'br');
});

after(() => rmSync(dist, { recursive: true, force: true }));

const sizeOf = (content) => Buffer.byteLength(content);

test('reads the entry, modulepreloads and stylesheets from index.html', () => {
  assert.deepEqual(initialAssets(INDEX_HTML), {
    js: ['/assets/index-a.js', '/assets/vendor-b.js'],
    css: ['/assets/app-c.css'],
  });
});

test('measures initial JS, initial CSS and every JS chunk as served', () => {
  const initialJs =
    sizeOf('export const a = 1;'.repeat(50)) +
    sizeOf('export const b = 2;'.repeat(80));
  assert.deepEqual(measure(dist), {
    initialJs,
    initialCss: sizeOf('.a{color:red}'.repeat(40)),
    totalJs: initialJs + sizeOf('br'),
  });
});

test('flags a metric over its limit or missing from the budget', () => {
  const rows = compare(
    { initialJs: 200, initialCss: 50, totalJs: 900 },
    { initialJs: 100, initialCss: 60 },
  );
  assert.deepEqual(
    rows.map(({ metric, over }) => [metric, over]),
    [
      ['initialJs', true],
      ['initialCss', false],
      ['totalJs', true],
    ],
  );
});

test('a written budget leaves headroom over the measured size', () => {
  const budget = budgetFor({ initialJs: 100_000, initialCss: 1, totalJs: 0 });
  assert.ok(budget.initialJs > 100_000);
  assert.equal(budget.initialJs % 1024, 0);
});

test('the script fails over budget and passes within it', () => {
  const budgetFile = join(dist, 'budget.json');
  const run = () =>
    spawnSync('node', [script, '--dist', dist, '--budget', budgetFile], {
      encoding: 'utf8',
    });

  writeFileSync(
    budgetFile,
    JSON.stringify({ initialJs: 1, initialCss: 1, totalJs: 1 }),
  );
  const over = run();
  assert.equal(over.status, 1);
  assert.match(over.stderr, /Bundle budget exceeded/);

  writeFileSync(
    budgetFile,
    JSON.stringify({ initialJs: 1e9, initialCss: 1e9, totalJs: 1e9 }),
  );
  assert.equal(run().status, 0);
});

test('the script fails when there is no build to measure', () => {
  const result = spawnSync(
    'node',
    [script, '--dist', join(dist, 'missing'), '--budget', 'x.json'],
    { encoding: 'utf8' },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /build first/);
});
