import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';

import { findKitTypographyFindings } from './validate-kit-typography.mjs';

const root = mkdtempSync(join(tmpdir(), 'kit-typography-'));
after(() => rmSync(root, { recursive: true, force: true }));

const files = {};
const write = (path, lines) => {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, [...lines, ''].join('\n'));
  files[path] = true;
};

write('node_modules/@epam/ai-dial-ui-kit/dist/index.css', [
  '.dial-body-text{font-size:14px}.dial-small-lead-text{text-transform:uppercase}',
]);

write('libs/demo/src/Bad.tsx', [
  "export const A = () => <p className='text-sm font-semibold'>a</p>;",
  'export const B = { fontSize: 13 };',
  "export const C = () => <p className='dial-made-up-text'>c</p>;",
  "export const D = () => <p className='dial-small-lead-text uppercase'>d</p>;",
]);
write('libs/demo/src/Bad.module.scss', [
  '.a {',
  '  font-size: 13px;',
  '}',
  '.dial-body-text {',
  '  color: red;',
  '}',
  '.b {',
  '  font-weight: var(--x) !important;',
  '}',
]);

write('libs/demo/src/Good.tsx', [
  "export const A = () => <p className='dial-body-text text-secondary text-start'>a</p>;",
  'export interface DemoTypography {',
  '  fontFamily?: string;',
  '}',
  'export const forward = (typography) => ({ fontFamily: typography?.fontFamily });',
  '// text-sm in a comment',
]);
write('libs/demo/src/Good.module.scss', [
  '.a {',
  '  font-family: var(--demo-font);',
  '  font-size: inherit;',
  '  line-height: 1.2em;',
  '}',
]);

write('libs/demo/src/Ignored.ts', [
  "export const A = { fontWeight: 'bold' }; // kit-typography-ignore: syntax theme",
  '// kit-typography-ignore: syntax theme on the next line',
  "export const B = { fontWeight: 'bold' };",
  "export const C = { fontWeight: 'bold' }; // kit-typography-ignore:",
  '// kit-typography-ignore: nothing to hide',
  'export const D = 1;',
]);

write('libs/demo/src/tests/Spec.tsx', ["<p className='text-sm' />;"]);
write('libs/celebrations/src/Scene.tsx', ['const s = { fontSize: 12 };']);
write('apps/chat/src/pages/NotFound/NotFound.tsx', [
  "<p className='text-9xl' />;",
]);

const findings = findKitTypographyFindings(root, Object.keys(files));
const at = (file) =>
  findings
    .filter((f) => f.file === file)
    .map((f) => `${f.line} ${f.signal} ${f.detail}`);

describe('validate-kit-typography', () => {
  it('reports typography off the kit scale in TS and TSX', () => {
    assert.deepEqual(at('libs/demo/src/Bad.tsx'), [
      '1 custom-typography-class text-sm',
      '2 custom-typography-style fontSize',
      '3 unknown-typography dial-made-up-text',
      '4 lead-text-double-case uppercase',
    ]);
  });

  it('reports typography declared, redefined or forced in a stylesheet', () => {
    assert.deepEqual(at('libs/demo/src/Bad.module.scss'), [
      '2 custom-typography-css font-size: 13px',
      '4 redefined-kit-typography .dial-body-text {',
      '8 custom-typography-css font-weight: var(--x) !important',
      '8 typography-important font-weight',
    ]);
  });

  it('accepts kit classes, color utilities, interface fields, forwarded host values, comments and allowed CSS values', () => {
    assert.deepEqual(at('libs/demo/src/Good.tsx'), []);
    assert.deepEqual(at('libs/demo/src/Good.module.scss'), []);
  });

  it('honours a reasoned ignore on the line or the line above, and reports bare or unused ones', () => {
    assert.deepEqual(at('libs/demo/src/Ignored.ts'), [
      '4 unused-ignore kit-typography-ignore needs a reason after the colon',
      '4 custom-typography-style fontWeight',
      '5 unused-ignore kit-typography-ignore hides no finding; remove it',
    ]);
  });

  it('skips specs and the accepted exceptions', () => {
    assert.deepEqual(at('libs/demo/src/tests/Spec.tsx'), []);
    assert.deepEqual(at('libs/celebrations/src/Scene.tsx'), []);
    assert.deepEqual(at('apps/chat/src/pages/NotFound/NotFound.tsx'), []);
  });
});
