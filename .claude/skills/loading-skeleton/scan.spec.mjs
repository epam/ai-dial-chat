/*
 * Fixture tests for scan.mjs: every signal fires on its pattern and stays
 * quiet on the guarded variant.
 * Run: node --test .claude/skills/loading-skeleton/scan.spec.mjs
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const scanner = join(dirname(fileURLToPath(import.meta.url)), 'scan.mjs');

const filler = (count) =>
  Array.from({ length: count }, (_, i) => `const pad${i} = ${i};`).join('\n');

const FIXTURES = {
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
export const Far = ({ isLoading }) => (isLoading ? <Spinner /> : <ul />);
`,
  'libs/demo/src/NullWhileLoading.tsx': `export const NullWhileLoading = ({ isLoading, items }) => {
  if (isLoading) return null;
  return <ul>{items}</ul>;
};
export const HiddenWhileLoading = ({ isLoading }) => (
  <section>{!isLoading && <ul />}</section>
);
`,
  'libs/demo/src/UngatedEmpty.tsx': `export const UngatedEmpty = ({ isLoading, items }) => {
  const busy = isLoading;
${filler(10)}
  return items.length === 0 ? <PanelEmptyState label="No items" /> : <ul />;
};
`,
  'libs/demo/src/GatedEmpty.tsx': `export const GatedEmpty = ({ isLoading, items }) => {
  if (isLoading) {
    return <ListSkeleton />;
  }
${filler(10)}
  return items.length === 0 ? <PanelEmptyState label="No items" /> : <ul />;
};
`,
  'libs/demo/src/OverlayFallback.tsx': `export const OverlayFallback = () => (
  <Dropdown renderOverlay={() => (
    <Suspense fallback={null}><Panel /></Suspense>
  )} />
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
render(isLoading ? <Spinner /> : null);
`,
  'libs/celebrations/src/Scene.tsx': `export const Scene = ({ isLoading }) => (isLoading ? <Spinner /> : null);
`,
  'apps/chat/src/Page.tsx': `export const Page = ({ isLoading }) => (isLoading ? <Spinner /> : <main />);
`,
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

const hitsFor = (report, signal) =>
  report
    .flatMap(({ entries }) => entries)
    .filter((entry) => entry.id === signal)
    .map((entry) => entry.path.split('/').pop());

describe('loading-skeleton scan.mjs', () => {
  before(() => {
    root = mkdtempSync(join(tmpdir(), 'loading-skeleton-scan-'));
    for (const [path, content] of Object.entries(FIXTURES)) {
      mkdirSync(join(root, dirname(path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }
  });

  after(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('flags a spinner for loading state, but not one near a timed skeleton', () => {
    const hits = hitsFor(runScan(), 'spinner-for-loading');
    assert.ok(hits.includes('SpinnerList.tsx'));
    assert.ok(!hits.includes('TimedList.tsx'));
  });

  it('flags a spinner far from a timed skeleton in the same file', () => {
    assert.ok(
      hitsFor(runScan(), 'spinner-for-loading').includes('FarSpinner.tsx'),
    );
  });

  it('flags both forms of rendering nothing while loading', () => {
    const report = runScan();
    const entries = report
      .flatMap(({ entries: list }) => list)
      .filter((entry) => entry.id === 'nothing-while-loading');
    assert.deepEqual(
      entries.map((entry) => entry.line),
      [2, 6],
    );
  });

  it('flags an ungated empty state, but not one behind an early loading return', () => {
    const hits = hitsFor(runScan(), 'empty-before-loaded');
    assert.deepEqual(hits, ['UngatedEmpty.tsx']);
  });

  it('flags fallback={null} only in a file with an overlay', () => {
    assert.deepEqual(hitsFor(runScan(), 'null-fallback-in-overlay'), [
      'OverlayFallback.tsx',
    ]);
  });

  it('flags kit Skeleton shortcuts once per tag, but not explicit primitives', () => {
    assert.deepEqual(hitsFor(runScan(), 'non-compliant-skeleton'), [
      'ShortcutSkeleton.tsx',
    ]);
  });

  it('skips spec files and skipped projects, and scans apps/chat as `chat`', () => {
    const report = runScan();
    const paths = report.flatMap(({ entries }) =>
      entries.map((entry) => entry.path),
    );
    assert.ok(!paths.some((path) => path.includes('/tests/')));
    assert.ok(!paths.some((path) => path.startsWith('libs/celebrations/')));
    assert.ok(report.some(({ project }) => project === 'chat'));
  });

  it('limits the scan to the named projects', () => {
    assert.deepEqual(
      runScan('chat').map(({ project }) => project),
      ['chat'],
    );
  });

  it('fails on an unknown project name instead of reporting a clean scan', () => {
    assert.throws(
      () => runScan('demmo'),
      (error) =>
        error.status === 2 &&
        /Unknown project: demmo/.test(String(error.stderr)),
    );
  });

  it('scans the repository root when started from a subdirectory', () => {
    execFileSync('git', ['init', '-q'], { cwd: root });
    try {
      assert.deepEqual(runScanIn(join(root, 'libs')), runScan());
    } finally {
      rmSync(join(root, '.git'), { recursive: true, force: true });
    }
  });
});
