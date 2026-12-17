#!/usr/bin/env node
// Fails when the built frontend (`apps/chat/dist`) grows past its budget in
// `apps/chat/bundle-budget.json`. `.claude/rules/bundle-performance.md` says
// what keeps a bundle small; nothing else measured the result, so a static
// import of a heavy engine reached every user's first load without a signal.
//
// Three sizes as served, which is what a browser downloads: the `.br` copy the
// build's precompress step wrote (tools/vite/precompress-assets.mjs), or the
// file itself where it kept none (small or incompressible files):
//   - initialJs:  the entry script plus every `modulepreload` in index.html,
//                 i.e. the JavaScript the first paint waits for
//   - initialCss: the stylesheets index.html links
//   - totalJs:    every .js/.mjs under assets/, lazy chunks included
//
// The budget is the measured size plus headroom. A change that needs more
// raises it in the same PR with a reason (`--write` sets it from the current
// build); when a build comes in well under, the report suggests tightening.
//
// Usage: npm exec nx build chat && node scripts/check-bundle-budget.mjs [--write]
//        node scripts/check-bundle-budget.mjs --dist <dir> --budget <file>
// Exit 0 = within budget. Exit 1 = over budget, or no build to measure.

import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

export const METRICS = ['initialJs', 'initialCss', 'totalJs'];

/* Headroom `--write` adds, and the slack below which the report suggests tightening. */
export const HEADROOM = 0.03;
const TIGHTEN_BELOW = 0.1;

/* Bytes the server sends for an asset: its precompressed copy when there is one. */
export const servedSize = (file) =>
  statSync(existsSync(`${file}.br`) ? `${file}.br` : file).size;

/* The asset paths index.html loads before first paint. */
export const initialAssets = (html) => {
  const attribute = (tag, name) =>
    new RegExp(`\\b${name}="([^"]+)"`).exec(tag)?.[1];
  const tags = html.match(/<(?:script|link)\b[^>]*>/g) ?? [];
  const js = [];
  const css = [];
  for (const tag of tags) {
    if (tag.startsWith('<script') && /\btype="module"/.test(tag)) {
      const src = attribute(tag, 'src');
      if (src) js.push(src);
    } else if (/\brel="modulepreload"/.test(tag)) {
      const href = attribute(tag, 'href');
      if (href) js.push(href);
    } else if (/\brel="stylesheet"/.test(tag)) {
      const href = attribute(tag, 'href');
      if (href) css.push(href);
    }
  }
  return { js, css };
};

export const measure = (distDirectory) => {
  const indexFile = join(distDirectory, 'index.html');
  if (!existsSync(indexFile)) {
    throw new Error(
      `${indexFile} not found — build first: npm exec nx build chat`,
    );
  }
  const sizeOf = (assetPath) =>
    servedSize(join(distDirectory, assetPath.replace(/^\//, '')));
  const sum = (paths) => paths.reduce((total, path) => total + sizeOf(path), 0);

  const { js, css } = initialAssets(readFileSync(indexFile, 'utf8'));
  const assetsDirectory = join(distDirectory, 'assets');
  const allJs = existsSync(assetsDirectory)
    ? readdirSync(assetsDirectory)
        .filter((name) => /\.m?js$/.test(name))
        .map((name) => `assets/${name}`)
    : [];

  return {
    initialJs: sum(js),
    initialCss: sum(css),
    totalJs: sum(allJs),
  };
};

export const compare = (sizes, budget) =>
  METRICS.map((metric) => {
    const size = sizes[metric];
    const limit = budget[metric];
    return {
      metric,
      size,
      limit,
      over: typeof limit !== 'number' || size > limit,
      slack: typeof limit === 'number' ? (limit - size) / limit : 0,
    };
  });

export const budgetFor = (sizes) =>
  Object.fromEntries(
    METRICS.map((metric) => [
      metric,
      Math.ceil((sizes[metric] * (1 + HEADROOM)) / 1024) * 1024,
    ]),
  );

const kib = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;

const main = () => {
  const args = process.argv.slice(2);
  const option = (name, fallback) => {
    const index = args.indexOf(name);
    return index === -1 ? fallback : args[index + 1];
  };
  const distDirectory = option('--dist', 'apps/chat/dist');
  const budgetFile = option('--budget', 'apps/chat/bundle-budget.json');

  let sizes;
  try {
    sizes = measure(distDirectory);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }

  if (args.includes('--write')) {
    const budget = budgetFor(sizes);
    writeFileSync(budgetFile, `${JSON.stringify(budget, null, 2)}\n`);
    console.log(`Wrote ${budgetFile}: ${JSON.stringify(budget)}`);
    return;
  }

  const budget = JSON.parse(readFileSync(budgetFile, 'utf8'));
  const rows = compare(sizes, budget);
  for (const { metric, size, limit, over, slack } of rows) {
    const status = over
      ? 'OVER'
      : slack > TIGHTEN_BELOW
        ? 'ok — well under, consider tightening'
        : 'ok';
    console.log(
      `${metric.padEnd(10)} ${kib(size).padStart(12)} / ${kib(limit ?? 0).padStart(12)}  ${status}`,
    );
  }

  if (rows.some((row) => row.over)) {
    console.error(
      `\nBundle budget exceeded (served sizes of ${distDirectory}). Lazy-load what starts closed (.claude/rules/bundle-performance.md), or raise ${budgetFile} in this PR with the reason: node scripts/check-bundle-budget.mjs --write`,
    );
    process.exit(1);
  }
};

/* Run only as a script, not when the spec imports the helpers. */
if (process.argv[1]?.endsWith('check-bundle-budget.mjs')) main();
