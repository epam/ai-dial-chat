import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';

import { findThemingFindings } from './validate-lib-theming.mjs';

const root = mkdtempSync(join(tmpdir(), 'lib-theming-'));
after(() => rmSync(root, { recursive: true, force: true }));

const write = (path, text) => {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text);
};

write(
  'tools/tailwind/theme.css',
  '@theme {\n  --color-secondary: #57647a;\n}\n',
);

write(
  'libs/demo/src/Bad.tsx',
  [
    "export const Bad = () => <p className='text-secondary'>a</p>;",
    "export const Palette = () => <p className='bg-red-500'>b</p>;",
    "export const Type = () => <p className='dial-body-text'>c</p>;",
    "const TITLE_CLASS = 'dial-small-text';",
    '',
  ].join('\n'),
);
write(
  'libs/demo/src/Bad.module.scss',
  [
    '.a {',
    '  color: #ff0000;',
    '}',
    '.b {',
    '  color: var(--text-primary, #161b2d);',
    '}',
    '',
  ].join('\n'),
);

write(
  'libs/demo/src/Good.tsx',
  [
    "import { buildCssVars } from 'x';",
    'export const Good = ({',
    "  titleClassName = 'dial-small-semi-text',",
    '  colors,',
    '}) => (',
    "  <div style={buildCssVars({ '--demo-text': colors?.text, '--demo-fade': colors?.fade })}>",
    '    <p className={titleClassName}>a</p>',
    '  </div>',
    ');',
    'const getDefaultNameClassName = (isCompact) => {',
    "  if (isCompact) return 'dial-tiny-text';",
    "  return 'dial-small-text';",
    '};',
    'const DEFAULT_CLASS_NAMES: DemoClassNames = {',
    "  h1: 'dial-h1-text',",
    '};',
    "export const transparentOk = 'bg-transparent';",
    '',
  ].join('\n'),
);
write(
  'libs/demo/src/Good.module.scss',
  [
    '.a {',
    '  color: var(--demo-text, var(--text-primary, #161b2d));',
    '}',
    '.b {',
    '  --fade: var(--demo-fade, var(--bg-layer-raised, #fcfcfc));',
    '  background: var(--fade);',
    '}',
    '',
  ].join('\n'),
);

write(
  'libs/demo/src/Ignored.ts',
  [
    "export const A = 'bg-red-500'; // lib-theming-ignore: kit workaround",
    '// lib-theming-ignore: kit workaround on the next line',
    "export const B = 'bg-red-500';",
    "export const C = 'bg-red-500'; // lib-theming-ignore:",
    '// lib-theming-ignore: nothing here to hide',
    'export const D = 1;',
    "export const E = 'bg-red-500'; // lib-theming-ignore: this line only",
    "export const F = 'bg-red-500';",
    '',
  ].join('\n'),
);

write(
  'libs/demo/src/Helpers.tsx',
  [
    "const getDefaultTitleClassName = (isLarge) => (isLarge ? 'dial-h2-text' : 'dial-h3-text');",
    "const TITLE_CLASS = 'dial-h1-text';",
    'export const A = () => (',
    "  <p className={mergeClasses('dial-body-text', x)}>a</p>",
    ');',
    'export const B = () => {',
    '  const getDefaultNameClassName = (isCompact) => {',
    "    if (isCompact) return 'dial-tiny-text';",
    "    return 'dial-small-text';",
    '  };',
    "  const LABEL = 'dial-small-semi-text';",
    '  return <p className={LABEL}>b</p>;',
    '};',
    '',
  ].join('\n'),
);
write(
  'libs/demo/src/Alias.module.scss',
  [
    '.alt {',
    '  --tone: var(--text-primary, #000);',
    '}',
    '.root {',
    '  --tone: var(--demo-text, #111);',
    '  color: var(--tone);',
    '}',
    '',
  ].join('\n'),
);

write('libs/demo/src/tests/Spec.tsx', "<p className='bg-red-500' />;\n");
write('libs/celebrations/src/Scene.tsx', "<p className='bg-red-500' />;\n");

const { libs, findings } = findThemingFindings(root);
const at = (file) =>
  findings
    .filter((f) => f.file === `libs/demo/src/${file}`)
    .map((f) => `${f.line} ${f.signal} ${f.detail}`);

describe('validate-lib-theming', () => {
  it('reports colors and type steps a host cannot replace', () => {
    assert.deepEqual(at('Bad.tsx'), [
      '1 tailwind-color-class text-secondary',
      '2 tailwind-color-class bg-red-500',
      '3 hardcoded-typography dial-body-text',
      '4 hardcoded-typography dial-small-text',
    ]);
    assert.deepEqual(at('Bad.module.scss'), [
      '2 literal-color color: #ff0000',
      '5 var-not-set-from-props --text-primary',
    ]);
  });

  it('accepts prop defaults, default helpers, class maps, set vars and their aliases', () => {
    assert.deepEqual(at('Good.tsx'), []);
    assert.deepEqual(at('Good.module.scss'), []);
  });

  it('honours a reasoned ignore on the line or the line above, and reports bare or unused ones', () => {
    assert.deepEqual(at('Ignored.ts'), [
      '4 unused-ignore lib-theming-ignore needs a reason after the colon',
      '4 tailwind-color-class bg-red-500',
      '5 unused-ignore lib-theming-ignore hides no finding; remove it',
      '8 tailwind-color-class bg-red-500',
    ]);
  });

  it('closes a default helper where it ends, also a one-line or indented one', () => {
    assert.deepEqual(at('Helpers.tsx'), [
      '2 hardcoded-typography dial-h1-text',
      '4 hardcoded-typography dial-body-text',
      '11 hardcoded-typography dial-small-semi-text',
    ]);
  });

  it('reports an alias read unless every declaration of it leads to a set var', () => {
    assert.deepEqual(at('Alias.module.scss'), [
      '6 var-not-set-from-props --tone',
    ]);
  });

  it('skips tests and the celebrations artwork', () => {
    assert.deepEqual(libs, ['demo']);
    assert.deepEqual(at('tests/Spec.tsx'), []);
  });

  it('scans only the libs it is given', () => {
    assert.deepEqual(
      findThemingFindings(root, { libs: ['other'] }).findings,
      [],
    );
  });
});
