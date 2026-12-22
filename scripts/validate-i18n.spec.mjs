/*
 * Fixture tests for validate-i18n.mjs (and validate-i18n-labels.mjs, which it
 * runs for label-not-filled): every signal fires on its pattern and
 * stays quiet on the translated or exempt variant, and --check holds findings
 * against scripts/i18n.allow.json.
 * Run: node --test scripts/validate-i18n.spec.mjs
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const scanner = join(
  dirname(fileURLToPath(import.meta.url)),
  'validate-i18n.mjs',
);

const FIXTURES = {
  'libs/demo/package.json': JSON.stringify({ name: '@epam/demo' }),
  'libs/demo/src/Panel.tsx': `export const Panel = ({ labels, count }) => (
  <section className="flex gap-2" title={\`\${labels.title} \${count}\`}>
    <h2>Share file</h2>
    <button aria-label="Close panel" />
    <button aria-label={labels?.close ?? 'Close'} />
    <button>{'Save'}</button>
    <p>
      Nothing to show here
    </p>
  </section>
);
export const load = (): Promise<Result> => fetchResult();
`,
  'libs/demo/src/labels.ts': `export enum Tone {
  Info = 'info',
}
export interface NestedLabels {
  heading?: string;
}
export interface PanelLabels {
  title?: string;
  close?: string;
  count?: number;
  formatCount?: (count: number) => string;
  tone?: Tone;
  nestedLabels?: NestedLabels;
}
export const Card = (props: { labels?: PanelLabels }) => null;
export interface BannerTexts {
  heading?: string;
  tone?: Tone;
}
export const Banner = (props: { texts?: BannerTexts; tone?: Tone }) => null;
export const Counter = (props: { labels?: { count?: number } }) => null;
`,
  'libs/demo/src/i18n.ts': `import { useTranslation } from 'react-i18next';
`,
  'libs/demo/src/tests/Panel.spec.tsx': `it('renders', () => render(<h2>Spec only text</h2>));
`,
  'libs/demo/src/Panel.stories.tsx': `export const Story = () => <h2>Story only text</h2>;
`,
  'libs/unused/package.json': JSON.stringify({ name: '@epam/unused' }),
  'libs/unused/src/labels.ts': `export interface UnusedLabels {
  heading?: string;
}
`,
  'libs/chat-api-client/package.json': JSON.stringify({
    name: '@epam/ai-dial-chat-api-client',
  }),
  'libs/chat-api-client/src/Generated.tsx': `export const Generated = () => <h2>Generated text</h2>;
`,
  'apps/chat/src/App.tsx': `import { Panel } from '@epam/demo';
export const App = () => (
  <Panel labels={{ title: t(PanelI18nKeys.Title) }} />
);
export const raw = () => t('panel.raw');
export const errors = {
  blank: { message: 'Name must not be blank.' },
  translated: { message: t(PanelI18nKeys.Blank) },
  code: { message: 'ok' },
};
`,
  'apps/chat/tsconfig.app.json': JSON.stringify({
    compilerOptions: {
      jsx: 'preserve',
      strict: true,
      types: [],
      module: 'esnext',
      moduleResolution: 'bundler',
      paths: { '@epam/demo': ['../../libs/demo/src/labels.ts'] },
    },
    include: ['src/**/*.ts', 'src/**/*.tsx'],
  }),
  'apps/chat/src/label-sites.tsx': `import { Card, type PanelLabels } from '@epam/demo';
type AppFilledLabels<T> = T & Required<T>;
declare const t: (key: string) => string;
declare const K: Record<string, string>;
declare const titleOnly: { title: string };
declare global {
  namespace JSX {
    interface Element {}
    interface IntrinsicElements {
      [name: string]: unknown;
    }
  }
}
export const full: PanelLabels = {
  title: t(K.title),
  close: t(K.close),
  formatCount: () => t(K.count),
  nestedLabels: { heading: t(K.heading) },
};
export const partial: PanelLabels = { title: t(K.title), nestedLabels: {} };
export const checked = { title: t(K.title) } satisfies AppFilledLabels<PanelLabels>;
export const view = <Card labels={titleOnly} />;
`,
  'apps/chat/src/texts-sites.tsx': `import {
  Banner,
  Card,
  Counter,
  type BannerTexts,
  type PanelLabels,
} from '@epam/demo';
declare const cardProps: { labels: PanelLabels };
const Local = (props: { labels?: { title?: string } }) => null;
export const texts: BannerTexts = {};
export const bare = <Banner tone={undefined} />;
export const counter = <Counter />;
export const spread = <Card {...cardProps} />;
export const local = <Local />;
`,
  'apps/chat/src/i18n/locales/en.json': JSON.stringify(
    {
      basic: { save: 'Save', cancel: 'Cancel' },
      editor: {
        save: 'Save',
        items_one: '{{count}} item',
        items_other: '{{count}} item',
      },
    },
    null,
    2,
  ),
};

let root;

const runScanIn = (cwd, ...args) =>
  JSON.parse(
    execFileSync(process.execPath, [scanner, '--json', ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }),
  );

const runScan = (...args) => runScanIn(root, ...args);

const details = (report, signal) =>
  report.filter((f) => f.signal === signal).map((f) => f.detail);

const git = (...args) =>
  execFileSync(
    'git',
    ['-c', 'user.name=spec', '-c', 'user.email=spec@example.com', ...args],
    { cwd: root, stdio: 'ignore' },
  );

describe('validate-i18n.mjs', () => {
  before(() => {
    root = mkdtempSync(join(tmpdir(), 'validate-i18n-scan-'));
    for (const [path, content] of Object.entries(FIXTURES)) {
      mkdirSync(join(root, dirname(path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }
  });

  after(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('flags JSX text inline, as a string child and on its own line, but not a generic', () => {
    assert.deepEqual(details(runScan('demo'), 'jsx-literal-text'), [
      'Share file',
      'Save',
      'Nothing to show here',
    ]);
  });

  it('flags a literal text attribute, but not a label prop, a template or a class list', () => {
    assert.deepEqual(details(runScan('demo'), 'literal-text-attr'), [
      'aria-label="Close panel"',
    ]);
  });

  it('flags an i18n import in a lib', () => {
    const hits = runScan('demo').filter((f) => f.signal === 'i18n-in-lib');
    assert.deepEqual(
      hits.map((f) => [f.file, f.line]),
      [['libs/demo/src/i18n.ts', 1]],
    );
  });

  it('flags lib label text an app literal leaves out, field by field into nested labels', () => {
    const report = runScan('chat');
    const partial = report.filter(
      (f) =>
        f.signal === 'label-not-filled' && f.detail.startsWith('PanelLabels.'),
    );
    assert.deepEqual(
      partial.map((f) => f.detail),
      [
        'PanelLabels.close',
        'PanelLabels.formatCount',
        'PanelLabels.nestedLabels.heading',
      ],
    );
    assert.deepEqual(
      [partial[0].file, partial[0].line],
      ['apps/chat/src/label-sites.tsx', 20],
    );
  });

  it('flags label text missing from a value passed to a labels prop', () => {
    const details = runScan('chat')
      .filter((f) => f.signal === 'label-not-filled')
      .map((f) => f.detail)
      .filter((detail) => detail.startsWith('<Card labels>'));
    assert.deepEqual(details, [
      '<Card labels>.close',
      '<Card labels>.formatCount',
      '<Card labels>.nestedLabels',
    ]);
  });

  it('skips non-text fields, enum values, a fully filled literal and an AppFilledLabels literal', () => {
    const report = runScan('chat').filter(
      (f) => f.signal === 'label-not-filled',
    );
    assert.ok(!report.some((f) => /\.(count|tone)$/.test(f.detail)));
    /* Only the partial literal and the Card prop: not `full`, not `checked`. */
    assert.deepEqual(
      [
        ...new Set(
          report
            .filter((f) => f.file.endsWith('/label-sites.tsx'))
            .map((f) => f.line),
        ),
      ],
      [20, 22],
    );
  });

  it('flags a *Texts literal and a lib component rendered without its labels prop', () => {
    const report = runScan('chat').filter(
      (f) =>
        f.signal === 'label-not-filled' && f.file.endsWith('/texts-sites.tsx'),
    );
    /* Not a prop with no text fields, one a spread passes, or an app component's. */
    assert.deepEqual(
      report.map((f) => f.detail),
      ['BannerTexts.heading', '<Banner texts> not passed'],
    );
  });

  it('flags a raw translation key and a literal text field in the app', () => {
    const report = runScan('chat');
    assert.equal(details(report, 'raw-translation-key').length, 1);
    assert.match(
      details(report, 'raw-translation-key')[0],
      /^t\('panel\.raw'\)/,
    );
    assert.deepEqual(details(report, 'literal-text-field'), [
      "message: 'Name must not be blank.'",
    ]);
  });

  it('flags duplicate English values, but not the plural forms of one key', () => {
    assert.deepEqual(details(runScan('chat'), 'duplicate-translation-value'), [
      '"Save": basic.save, editor.save',
    ]);
  });

  it('skips tests, stories and the generated API client', () => {
    const files = runScan().map((f) => f.file);
    assert.ok(!files.some((file) => file.includes('/tests/')));
    assert.ok(!files.some((file) => file.endsWith('.stories.tsx')));
    assert.ok(!files.some((file) => file.startsWith('libs/chat-api-client/')));
  });

  it('limits the scan to the named scopes, with `chat` meaning apps/chat', () => {
    assert.deepEqual(
      [...new Set(runScan('demo').map((f) => f.scope))],
      ['demo'],
    );
    assert.deepEqual(
      [...new Set(runScan('chat').map((f) => f.scope))],
      ['apps/chat'],
    );
  });

  it('with --base, reports only changed files and duplicates the branch added', () => {
    git('init', '-q');
    git('add', '.');
    git('commit', '-q', '-m', 'base');
    try {
      /* Committed on the branch: reached only through `${base}...HEAD`. */
      writeFileSync(
        join(root, 'libs/demo/src/Added.tsx'),
        'export const Added = () => <h2>Added text</h2>;\n',
      );
      writeFileSync(
        join(root, 'apps/chat/src/i18n/locales/en.json'),
        JSON.stringify({
          basic: { save: 'Save', cancel: 'Cancel' },
          editor: { save: 'Save', dismiss: 'Cancel' },
        }),
      );
      git('add', '.');
      git('commit', '-q', '-m', 'branch');
      /* Staged but not committed: reached only through the working-tree diff. */
      writeFileSync(
        join(root, 'libs/demo/src/Pending.tsx'),
        'export const Pending = () => <h2>Pending text</h2>;\n',
      );
      git('add', '.');
      const report = runScan('--base', 'HEAD~1');
      assert.deepEqual(
        report
          .filter((f) => f.signal !== 'duplicate-translation-value')
          .map((f) => [f.file, f.detail])
          .sort(),
        [
          ['libs/demo/src/Added.tsx', 'Added text'],
          ['libs/demo/src/Pending.tsx', 'Pending text'],
        ],
      );
      assert.deepEqual(details(report, 'duplicate-translation-value'), [
        '"Cancel": basic.cancel, editor.dismiss',
      ]);
    } finally {
      rmSync(join(root, '.git'), { recursive: true, force: true });
    }
  });
});

describe('validate-i18n.mjs --check', () => {
  let checkRoot;

  const runCheck = (...args) => {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [scanner, '--check', ...args],
      { cwd: checkRoot, encoding: 'utf8' },
    );
    return { status, out: `${stdout}${stderr}` };
  };

  const findings = () =>
    JSON.parse(
      execFileSync(process.execPath, [scanner, '--json'], {
        cwd: checkRoot,
        encoding: 'utf8',
      }),
    );

  const writeAllowlist = (entries) =>
    writeFileSync(
      join(checkRoot, 'scripts/i18n.allow.json'),
      JSON.stringify({ entries }),
    );

  const allowAll = () =>
    findings().map(({ signal, file, detail }) => ({
      signal,
      file,
      detail,
      reason: 'fixture',
    }));

  before(() => {
    checkRoot = mkdtempSync(join(tmpdir(), 'validate-i18n-check-'));
    for (const [path, content] of Object.entries(FIXTURES)) {
      mkdirSync(join(checkRoot, dirname(path)), { recursive: true });
      writeFileSync(join(checkRoot, path), content);
    }
    mkdirSync(join(checkRoot, 'scripts'), { recursive: true });
  });

  after(() => rmSync(checkRoot, { recursive: true, force: true }));

  it('passes when every finding is allowlisted with a reason', () => {
    writeAllowlist(allowAll());
    assert.equal(runCheck().status, 0);
  });

  it('fails on a finding missing from the allowlist, ignoring its line number', () => {
    const [dropped, ...rest] = allowAll();
    writeAllowlist(rest);
    const { status, out } = runCheck();
    assert.equal(status, 1);
    assert.match(
      out,
      new RegExp(dropped.detail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    );
    assert.match(out, /i18n\.allow\.json with a reason only when/);
  });

  it('fails on an allowlist entry without a reason', () => {
    const [first, ...rest] = allowAll();
    writeAllowlist([{ ...first, reason: ' ' }, ...rest]);
    const { status, out } = runCheck();
    assert.equal(status, 1);
    assert.match(out, /allowlist entry has no reason/);
  });

  const GONE = {
    signal: 'jsx-literal-text',
    file: 'gone.tsx',
    detail: 'Gone',
    reason: 'x',
  };

  it('fails on an entry that matches nothing in a full run', () => {
    writeAllowlist([...allowAll(), GONE]);
    const { status, out } = runCheck();
    assert.equal(status, 1);
    assert.match(out, /matches nothing — remove it/);
  });

  it('skips the stale-entry check in a scoped run', () => {
    writeAllowlist([...allowAll(), GONE]);
    const { status, out } = runCheck('demo');
    assert.equal(status, 0);
    assert.doesNotMatch(out, /matches nothing/);
  });

  describe('a finding at two sites with one id', () => {
    const twice = join('libs', 'demo', 'src', 'Twice.tsx');
    const withTwice = (count) =>
      allowAll().map((entry) =>
        entry.detail === 'Twice' && count !== undefined
          ? { ...entry, count }
          : entry,
      );
    /* allowAll() lists each occurrence; keep one entry per id, as a person would. */
    const unique = (entries) => [
      ...new Map(
        entries.map((entry) => [
          `${entry.signal} ${entry.file} ${entry.detail}`,
          entry,
        ]),
      ).values(),
    ];

    before(() =>
      writeFileSync(
        join(checkRoot, twice),
        'export const A = () => <h2>Twice</h2>;\nexport const B = () => <h2>Twice</h2>;\n',
      ),
    );
    after(() => rmSync(join(checkRoot, twice)));

    it('fails when the entry has no count for the second site', () => {
      writeAllowlist(unique(withTwice()));
      const { status, out } = runCheck();
      assert.equal(status, 1);
      assert.match(out, /Twice\.tsx:2 {2}jsx-literal-text {2}Twice/);
    });

    it('passes when count covers both sites', () => {
      writeAllowlist(unique(withTwice(2)));
      assert.equal(runCheck().status, 0);
    });

    it('fails when count allows more than the sites in a full run', () => {
      writeAllowlist(unique(withTwice(3)));
      const { status, out } = runCheck();
      assert.equal(status, 1);
      assert.match(out, /allows 3 but matches 2 — lower its count/);
    });
  });

  describe('the app tsconfig', () => {
    const tsconfig = () => join(checkRoot, 'apps/chat/tsconfig.app.json');
    const original = FIXTURES['apps/chat/tsconfig.app.json'];
    after(() => writeFileSync(tsconfig(), original));

    it('fails --check when it is missing, but still lists findings', () => {
      writeAllowlist(allowAll());
      rmSync(tsconfig());
      const { status, out } = runCheck();
      assert.equal(status, 1);
      assert.match(out, /tsconfig\.app\.json not found/);
      assert.ok(findings().length > 0);
      writeFileSync(tsconfig(), original);
    });

    it('fails --check when it does not parse', () => {
      writeAllowlist(allowAll());
      writeFileSync(
        tsconfig(),
        JSON.stringify({ compilerOptions: { jsx: 'nope' } }),
      );
      const { status, out } = runCheck();
      assert.equal(status, 1);
      assert.match(out, /tsconfig\.app\.json does not parse/);
      writeFileSync(tsconfig(), original);
    });
  });
});
