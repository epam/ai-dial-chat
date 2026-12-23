/*
 * Fixture tests for scan-diff.mjs: the stylesheet typography signal reports
 * font CSS outside what `.claude/rules/libs.md` allows, and the loading-state
 * signals fire on their pattern and stay quiet on the guarded variant.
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

const filler = (count) =>
  Array.from({ length: count }, (_, i) => `const pad${i} = ${i};`).join('\n');

const LOADING_FIXTURES = {
  'libs/demo/src/SpinnerList.tsx': `export const SpinnerList = ({ isLoading }) => {
  if (isLoading) {
    return <Spinner ariaLabel="Loading items" />;
  }
  return <ul />;
};
`,
  'libs/demo/src/TimedList.tsx': `export const TimedList = ({ isLoading }) => {
  const { showPlaceholder } = useSkeletonTiming(isLoading);
  if (isLoading) {
    return <Spinner ariaLabel="Saving" />;
  }
  return showPlaceholder ? null : <ul />;
};
`,
  'libs/demo/src/FarSpinner.tsx': `export const Timed = ({ isLoading }) => useSkeletonTiming(isLoading);
${filler(70)}
export const Far = ({ isLoading }) => (isLoading ? <Spinner ariaLabel="x" /> : <ul />);
`,
  'libs/demo/src/NullWhileLoading.tsx': `export const NullWhileLoading = ({ isLoading, items }) => {
  if (isLoading) return null;
  return <ul>{items}</ul>;
};
export const HiddenWhileLoading = ({ isLoading }) => (
  <section>{!isLoading && <ul />}</section>
);
`,
  'libs/demo/src/OverlayFallback.tsx': `export const OverlayFallback = () => (
  <Dropdown renderOverlay={() => (
    <Suspense fallback={null}><Panel /></Suspense>
  )} overlayRole="dialog" />
);
`,
  'libs/demo/src/RouteFallback.tsx': `export const RouteFallback = () => (
  <Suspense fallback={null}><Page /></Suspense>
);
`,
  'libs/demo/src/ShortcutSkeleton.tsx': `export const ShortcutSkeleton = () => (
  <Skeleton
    paragraph={{ rows: 3 }}
    active
  />
);
`,
  'libs/demo/src/CompliantSkeleton.tsx': `export const CompliantSkeleton = () => (
  <Skeleton
    variant={SkeletonVariant.Text}
    tone={SkeletonTone.Sunken}
  />
);
`,
  'libs/demo/src/tests/SpinnerList.spec.tsx': `const isLoading = true;
render(isLoading ? <Spinner ariaLabel="x" /> : null);
`,
};

/* `## <id> (<n>) — <hint>` headings followed by `  <path>:<line>  <text>` rows. */
const parseHits = (text) => {
  const hits = new Map();
  let id = null;
  for (const row of text.split('\n')) {
    const heading = row.match(/^## (\S+) \(/);
    if (heading) {
      id = heading[1];
      hits.set(id, []);
    } else if (id && /^ {2}\S/.test(row)) {
      const [location] = row.trim().split(/\s+/);
      hits.get(id).push(location.split('/').pop());
    }
  }
  return hits;
};

describe('ui-kit-review scan-diff loading-state signals', () => {
  let hits;

  before(() => {
    root = mkdtempSync(join(tmpdir(), 'ui-kit-review-loading-'));
    for (const [path, content] of Object.entries(LOADING_FIXTURES)) {
      mkdirSync(join(root, dirname(path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }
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
    hits = parseHits(runScan());
  });

  after(() => rmSync(root, { recursive: true, force: true }));

  it('flags a spinner for loading state, but not one near a timed skeleton', () => {
    assert.deepEqual(hits.get('spinner-for-loading'), [
      'FarSpinner.tsx:72',
      'SpinnerList.tsx:3',
    ]);
  });

  it('flags both forms of rendering nothing while loading', () => {
    assert.deepEqual(hits.get('nothing-while-loading'), [
      'NullWhileLoading.tsx:2',
      'NullWhileLoading.tsx:6',
    ]);
  });

  it('flags fallback={null} only in a file with an overlay', () => {
    assert.deepEqual(hits.get('null-fallback-in-overlay'), [
      'OverlayFallback.tsx:3',
    ]);
  });

  it('flags kit Skeleton shortcuts once per tag, but not explicit primitives', () => {
    assert.deepEqual(hits.get('non-compliant-skeleton'), [
      'ShortcutSkeleton.tsx:2',
    ]);
  });
});

/*
 * The `--pr` path: a diff between two revisions, read at the head while HEAD
 * lacks the file, still sees the unchanged lines around an added one.
 */
describe('ui-kit-review scan-diff --base with --head', () => {
  const PANEL = 'libs/demo/src/Panel.tsx';
  const BEFORE = `export const Panel = ({ isLoading }) => {
  const { showSkeleton } = useSkeletonTiming(isLoading);
  return (
    <Dropdown
      renderOverlay={() => (
        <Suspense>
          <PanelBody />
        </Suspense>
      )}
    />
  );
};
`;
  const AFTER = BEFORE.replace('<Suspense>', '<Suspense fallback={null}>')
    .replace('<PanelBody />', '<PanelBody />\n          {isLoading && <Spinner ariaLabel="x" />}');
  let hits;

  before(() => {
    root = mkdtempSync(join(tmpdir(), 'ui-kit-review-head-'));
    mkdirSync(join(root, dirname(PANEL)), { recursive: true });
    const commit = (content) => {
      writeFileSync(join(root, PANEL), content);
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
      return git('rev-parse', 'HEAD').toString().trim();
    };
    git('init', '-q');
    const base = commit(BEFORE);
    const head = commit(AFTER);
    /* HEAD moves to a commit without the file, so only a read at --head finds it. */
    git('rm', '-q', PANEL);
    git(
      '-c',
      'user.name=fixture',
      '-c',
      'user.email=fixture@example.com',
      'commit',
      '-q',
      '-m',
      'drop',
    );
    hits = parseHits(
      execFileSync(
        process.execPath,
        [scanner, '--base', base, '--head', head],
        { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      ),
    );
  });

  after(() => rmSync(root, { recursive: true, force: true }));

  it('reads the overlay around an added fallback={null} at the head', () => {
    assert.deepEqual(hits.get('null-fallback-in-overlay'), ['Panel.tsx:6']);
  });

  it('sees the unchanged timed skeleton beside an added spinner', () => {
    assert.equal(hits.get('spinner-for-loading'), undefined);
  });
});
