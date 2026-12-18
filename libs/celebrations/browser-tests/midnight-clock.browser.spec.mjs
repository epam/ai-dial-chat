import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import {
  captureFrame,
  percentile,
  startServer,
  waitUntil,
  workspace,
} from './storybook-harness.mjs';

const output = resolve(workspace, 'tmp/midnight-clock/browser');
const draft = 'My draft stays here';

let browser;
let server;
let base;

before(async () => {
  await mkdir(output, { recursive: true });
  const hosted = await startServer();
  server = hosted.server;
  base = hosted.base;
  browser = await chromium.launch({ headless: true });
});

after(async () => {
  await browser?.close();
  await new Promise((done) => server?.close(done) ?? done());
});

const withStory = async (
  width,
  story,
  run,
  reducedMotion = 'no-preference',
) => {
  const page = await browser.newPage({
    viewport: { width, height: 800 },
    reducedMotion,
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto(
      `${base}/iframe.html?id=celebrations-new-year-midnight-clock--${story}&viewMode=story`,
    );
    await run(page, page.locator('[data-story-scene-layer]'));
    assert.deepEqual(errors, [], 'no playback errors');
  } finally {
    await page.close();
  }
};

const copies = (layer) => layer.locator('[data-celebration-snapshot]');

const assertArtIsBounded = async (layer) => {
  const svg = layer.locator('[data-celebration-anchor] > svg');
  assert.equal(await svg.count(), 1, 'one player renders the scene');
  assert.ok((await svg.locator('*').count()) <= 350, 'scene SVG node budget');
};

test('Midnight Clock releases the copied control and finishes on desktop and phone', async () => {
  for (const [width, story] of [
    [1280, 'desktop'],
    [360, 'mobile'],
  ]) {
    await withStory(width, story, async (page, layer) => {
      const stage = layer.locator('[data-celebration-anchor="composer"]');
      await stage.locator(':scope > svg').waitFor();
      const prop = copies(layer);
      await prop.waitFor({ state: 'attached' });
      const add = page.getByRole('button', { name: 'Add', exact: true });
      const textbox = page.getByRole('textbox');
      assert.equal(await textbox.inputValue(), draft);
      assert.equal(await prop.count(), 1);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Performance.enable');
      const before = await cdp.send('Performance.getMetrics');
      const start = await page.evaluate(() => performance.now());
      await page.evaluate(() => {
        const profile = { intervals: [], tasks: [], currentFrame: 0 };
        let last = performance.now();
        const tick = (now) => {
          profile.intervals.push(now - last);
          last = now;
          profile.currentFrame = requestAnimationFrame(tick);
        };
        profile.currentFrame = requestAnimationFrame(tick);
        const observer = new PerformanceObserver((list) => {
          profile.tasks.push(
            ...list.getEntries().map((entry) => entry.duration),
          );
        });
        observer.observe({ type: 'longtask' });
        window.finishMidnightClockProfile = () => {
          cancelAnimationFrame(profile.currentFrame);
          observer.disconnect();
          return { intervals: profile.intervals, tasks: profile.tasks };
        };
      });
      const checkpoints = [
        [3500, 'pickup'],
        [8040, 'brace'],
        [8600, 'release'],
        [11500, 'bow'],
        [16100, 'return'],
      ];
      for (const [ms, label] of checkpoints) {
        await waitUntil(page, start + ms);
        await assertArtIsBounded(layer);
        await captureFrame(cdp, resolve(output, `${story}-${label}.png`));
        if (label === 'brace') {
          const nodes = await prop.evaluate(
            (node) => node.querySelectorAll('*').length,
          );
          assert.ok(nodes <= 40, 'inert button node budget');
          assert.equal(
            await add.evaluate((node) => getComputedStyle(node).opacity),
            '0',
          );
        }
        if (label === 'return') {
          assert.equal(
            await add.evaluate((node) => getComputedStyle(node).opacity),
            '1',
          );
        }
      }
      await stage.waitFor({ state: 'detached', timeout: 2500 });
      assert.equal(await copies(layer).count(), 0);
      assert.equal(await textbox.inputValue(), draft);
      const profile = await page.evaluate(() =>
        window.finishMidnightClockProfile(),
      );
      const after = await cdp.send('Performance.getMetrics');
      const timings = Object.fromEntries(
        after.metrics
          .filter(({ name }) =>
            [
              'LayoutDuration',
              'RecalcStyleDuration',
              'ScriptDuration',
              'TaskDuration',
            ].includes(name),
          )
          .map(({ name, value }) => [
            name,
            value -
              (before.metrics.find((metric) => metric.name === name)?.value ??
                0),
          ]),
      );
      await writeFile(
        resolve(output, `${story}-profile.json`),
        JSON.stringify(
          {
            p50: percentile(profile.intervals, 0.5),
            p95: percentile(profile.intervals, 0.95),
            p99: percentile(profile.intervals, 0.99),
            longTasks: profile.tasks,
            timings,
          },
          null,
          2,
        ),
      );
      await page.getByRole('button', { name: 'Replay Midnight Clock' }).click();
      await page.waitForFunction(() => {
        const copy = document.querySelector('[data-celebration-snapshot]');
        return copy && getComputedStyle(copy).opacity === '1';
      });
      assert.equal(
        await add.evaluate((node) => getComputedStyle(node).opacity),
        '0',
      );
      await textbox.press('End');
      await textbox.press('!');
      await stage.waitFor({ state: 'detached' });
      assert.equal(await copies(layer).count(), 0);
      assert.equal(await textbox.inputValue(), `${draft}!`);
      assert.equal(
        await add.evaluate((node) => getComputedStyle(node).opacity),
        '1',
      );
    });
  }
});

test('Midnight Clock supports RTL, drawn handle fallback and reduced motion', async () => {
  await withStory(1280, 'rtl', async (page, layer) => {
    await layer.locator('[data-celebration-anchor="composer"]').waitFor();
    assert.equal(await layer.locator('[dir="rtl"]').count(), 1);
    const copy = copies(layer);
    await copy.waitFor({ state: 'attached' });
    const text = await copy.textContent();
    assert.ok(text?.trim(), 'RTL copy carries the original control text');
    assert.equal(
      await copy.evaluate(
        (node) => getComputedStyle(node.firstElementChild).direction,
      ),
      'rtl',
    );
    await assertArtIsBounded(layer);
  });
  await withStory(360, 'missing-targets', async (page, layer) => {
    await layer
      .locator('[data-celebration-anchor="stage-anchor"] svg')
      .waitFor();
    assert.equal(await copies(layer).count(), 0);
    assert.equal(await page.getByRole('textbox').inputValue(), draft);
    await assertArtIsBounded(layer);
  });
  await withStory(
    360,
    'mobile',
    async (page, layer) => {
      const poster = layer.locator('img');
      await poster.waitFor();
      assert.equal(await layer.locator('svg').count(), 0);
      assert.equal(await copies(layer).count(), 0);
      await poster.waitFor({ state: 'detached', timeout: 4000 });
      assert.equal(await page.getByRole('textbox').inputValue(), draft);
    },
    'reduce',
  );
});
