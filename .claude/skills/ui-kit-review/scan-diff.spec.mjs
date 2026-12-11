/*
 * Fixture tests for the stylesheet typography signal of scan-diff.mjs: it
 * reports font CSS outside what `.claude/rules/libs.md` allows and stays quiet
 * on the allowed forms.
 * Run: node --test .claude/skills/ui-kit-review/scan-diff.spec.mjs
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const scanner = join(dirname(fileURLToPath(import.meta.url)), 'scan-diff.mjs');

const STYLESHEET = 'libs/demo/src/Demo.module.scss';

const FLAGGED = [
  'font-size: var(--demo-size, 14px);',
  'line-height: 20px;',
  'font-weight: 600;',
  'font-family: monospace;',
  'letter-spacing: 0.02rem;',
];

const ALLOWED = [
  'font-size: var(--demo-size);',
  'font-family: var(--demo-font, inherit);',
  'line-height: inherit;',
  'font-size: 0.75em;',
];

let root;

const runScan = () =>
  execFileSync(process.execPath, [scanner, '--all'], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

const git = (...args) =>
  execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });

describe('ui-kit-review scan-diff custom-typography-css', () => {
  let output;

  before(() => {
    root = mkdtempSync(join(tmpdir(), 'ui-kit-review-scan-'));
    mkdirSync(join(root, dirname(STYLESHEET)), { recursive: true });
    writeFileSync(
      join(root, STYLESHEET),
      `.demo {\n${[...FLAGGED, ...ALLOWED].map((line) => `  ${line}`).join('\n')}\n}\n`,
    );
    git('init', '-q');
    git('add', '.');
    git(
      '-c',
      'user.name=fixture',
      '-c',
      'user.email=fixture@example.com',
      'commit',
      '-q',
      '-m',
      'fixture',
    );
    output = runScan();
  });

  after(() => rmSync(root, { recursive: true, force: true }));

  for (const declaration of FLAGGED) {
    it(`reports \`${declaration}\``, () => {
      assert.ok(output.includes(`[${declaration.replace(/;$/, '')}]`), output);
    });
  }

  for (const declaration of ALLOWED) {
    it(`allows \`${declaration}\``, () => {
      assert.ok(!output.includes(`[${declaration.replace(/;$/, '')}]`), output);
    });
  }

  it('reports each flagged declaration once', () => {
    assert.match(
      output,
      new RegExp(`## custom-typography-css \\(${FLAGGED.length}\\)`),
    );
  });
});
