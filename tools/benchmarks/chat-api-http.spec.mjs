import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  BENCH_CONFIG,
  DECISION,
  DECISION_WORKLOADS,
  WORKLOAD,
  addedTtft,
  checkProvidersDiagnostic,
  configFingerprint,
  decide,
  filterKey,
  median,
  percentChange,
  percentile,
  planListingRequests,
  planPriming,
  validateLatencies,
  verifyCacheRatio,
} from './chat-api-http.mjs';

const fingerprint = configFingerprint();

/* The top 5 of 100 samples equal `p99`, so the interpolated 99th percentile is exactly `p99`. */
const latencies = (p99) => [
  ...Array.from({ length: 95 }, () => 10),
  ...Array.from({ length: 5 }, () => p99),
];

/** A workload run whose p99 is `p99`, with every other number neutral. */
const run = (overrides = {}) => ({
  latenciesMs: latencies(100),
  successes: 1000,
  errors: 0,
  cpuMsPer1000: 1000,
  maxRps: 1000,
  peakRssBytes: 100_000_000,
  eventLoopLagP99Ms: 5,
  ttftAddedMs: [10, 20, 30],
  ...overrides,
});

const allWorkloads = (overrides = {}) =>
  Object.fromEntries(DECISION_WORKLOADS.map((workload) => [workload, run(overrides)]));

/** Three pairs; `candidate` and `baseline` map a workload to run overrides. */
const pairs = ({ candidate = {}, baseline = {}, diagnostics } = {}) =>
  Array.from({ length: 3 }, () => ({
    fingerprint,
    baseline: { ...allWorkloads(), ...baseline, ...(diagnostics ? { providers: diagnostics.baseline } : {}) },
    candidate: {
      ...allWorkloads({ cpuMsPer1000: 800 }),
      ...candidate,
      ...(diagnostics ? { providers: diagnostics.candidate } : {}),
    },
  }));

describe('statistics', () => {
  it('interpolates percentiles and medians', () => {
    assert.equal(percentile([1, 2, 3, 4, 5], 50), 3);
    assert.equal(percentile([1, 2, 3, 4], 50), 2.5);
    assert.equal(percentile([5], 99), 5);
    assert.equal(median([9, 1, 5]), 5);
    assert.throws(() => percentile([], 50), RangeError);
  });

  it('computes signed percent change from a positive baseline', () => {
    assert.equal(percentChange(100, 85), -15);
    assert.equal(percentChange(100, 120), 20);
    assert.throws(() => percentChange(0, 1), RangeError);
  });

  it('flags empty, negative and non-finite latency samples', () => {
    assert.deepEqual(validateLatencies([1, 2, 3]), []);
    assert.match(validateLatencies([])[0], /no samples/);
    assert.match(validateLatencies([1, -1])[0], /1 invalid/);
    assert.match(validateLatencies([1, Number.NaN, Number.POSITIVE_INFINITY, '3'])[0], /3 invalid/);
  });
});

describe('request plan', () => {
  const plan = (count, hitRatio, extra = {}) => planListingRequests({ count, hitRatio, ...extra });

  it('replays the same sequence for the same seed and a different one for another', () => {
    assert.deepEqual(plan(500, 0.8).requests, plan(500, 0.8).requests);
    assert.notDeepEqual(plan(500, 0.8).requests, plan(500, 0.8, { seed: 7 }).requests);
  });

  it('plans exactly the requested number of misses, each on a user never seen before', () => {
    for (const [count, ratio] of [[1000, 0.8], [999, 0.8], [1000, 1], [1000, 0], [37, 0.5]]) {
      const { requests, plannedMisses } = plan(count, ratio);
      assert.equal(plannedMisses, Math.round(count * (1 - ratio)), `${count}@${ratio}`);
      const misses = requests.filter((request) => request.expectMiss);
      assert.equal(misses.length, plannedMisses);
      assert.equal(new Set(misses.map((request) => request.user)).size, plannedMisses);
      assert.ok(requests.filter((request) => !request.expectMiss).every((request) => request.user.startsWith('primed-')));
    }
  });

  it('keeps cold users disjoint across windows through the offset', () => {
    const first = plan(100, 0, { coldUserOffset: 0 });
    const second = plan(100, 0, { coldUserOffset: 100 });
    const users = new Set([...first.requests, ...second.requests].map((request) => request.user));
    assert.equal(users.size, 200);
  });

  it('follows the filter mix and primes every primed user and filter', () => {
    const { requests } = plan(20_000, 1);
    const share = (key) => requests.filter((request) => filterKey(request.filter) === key).length / requests.length;
    for (const { filter, weight } of BENCH_CONFIG.filters) {
      assert.ok(Math.abs(share(filterKey(filter)) - weight) < 0.02, `filter ${filterKey(filter)}`);
    }
    assert.equal(planPriming().length, BENCH_CONFIG.users.primedUsers * BENCH_CONFIG.filters.length);
  });
});

describe('cache ratio verification', () => {
  const base = { requests: 1000, plannedMisses: 200, plannedHitRatio: 0.8 };

  it('accepts lookups that equal the planned misses', () => {
    const result = verifyCacheRatio({ ...base, observedLookups: 200 });
    assert.equal(result.ok, true);
    assert.equal(result.observedHitRatio, 0.8);
  });

  it('rejects a warm window that caused any lookup', () => {
    const result = verifyCacheRatio({ requests: 1000, plannedMisses: 0, plannedHitRatio: 1, observedLookups: 3 });
    assert.equal(result.ok, false);
    assert.match(result.problems[0], /saw 3 deployment lookups, plan expected 0/);
  });

  it('rejects a mismatched ratio even when the lookup count matches a different plan', () => {
    const result = verifyCacheRatio({ ...base, observedLookups: 260 });
    assert.equal(result.ok, false);
    assert.equal(result.problems.length, 2);
  });

  it('rejects a window with no requests', () => {
    const result = verifyCacheRatio({ requests: 0, plannedMisses: 0, plannedHitRatio: 1, observedLookups: 0 });
    assert.equal(result.ok, false);
  });
});

describe('providers diagnostic', () => {
  const expectedProviders = [{ id: 'keycloak', name: 'Keycloak' }];
  const clean = { core: 0, idp: 0 };

  it('is valid for the exact list with no outbound calls', () => {
    assert.deepEqual(checkProvidersDiagnostic({ body: expectedProviders, expectedProviders, outbound: clean }), {
      valid: true,
      problems: [],
    });
  });

  it('is invalid for a different list or any outbound call', () => {
    assert.equal(checkProvidersDiagnostic({ body: [], expectedProviders, outbound: clean }).valid, false);
    assert.equal(checkProvidersDiagnostic({ body: expectedProviders, expectedProviders, outbound: { core: 1, idp: 0 } }).valid, false);
    assert.equal(checkProvidersDiagnostic({ body: expectedProviders, expectedProviders, outbound: { core: 0, idp: 2 } }).valid, false);
  });
});

describe('decision', () => {
  it('passes when a target is met and every guardrail holds', () => {
    const result = decide(pairs());
    assert.equal(result.decision, DECISION.Pass, result.reasons.join('; '));
    assert.equal(result.metrics[WORKLOAD.Mixed].cpuReductionPct, 20);
    assert.equal(result.metrics.targets.meetsCpu, true);
  });

  it('treats the CPU target boundary as inclusive', () => {
    const at = (cpu) => decide(pairs({ candidate: { ...allWorkloads({ cpuMsPer1000: 800 }), [WORKLOAD.Mixed]: run({ cpuMsPer1000: cpu }) } }));
    assert.equal(at(850).decision, DECISION.Pass);
    assert.equal(at(850.01).decision, DECISION.Fail);
  });

  it('accepts the throughput target alone', () => {
    const mixed = run({ cpuMsPer1000: 1000, maxRps: 1200 });
    const result = decide(pairs({ candidate: { ...allWorkloads({ cpuMsPer1000: 1000 }), [WORKLOAD.Mixed]: mixed } }));
    assert.equal(result.decision, DECISION.Pass, result.reasons.join('; '));
    assert.equal(result.metrics.targets.meetsThroughput, true);
    const short = run({ cpuMsPer1000: 1000, maxRps: 1199 });
    assert.equal(
      decide(pairs({ candidate: { ...allWorkloads({ cpuMsPer1000: 1000 }), [WORKLOAD.Mixed]: short } })).decision,
      DECISION.Fail,
    );
  });

  it('fails when neither target is met even though every guardrail holds', () => {
    const result = decide(pairs({ candidate: allWorkloads({ cpuMsPer1000: 1000 }) }));
    assert.equal(result.decision, DECISION.Fail);
    assert.match(result.reasons[0], /neither target met/);
  });

  it('allows a 5% p99 regression and rejects more', () => {
    const withP99 = (p99) => decide(pairs({ candidate: { ...allWorkloads({ cpuMsPer1000: 800 }), [WORKLOAD.Cold]: run({ cpuMsPer1000: 800, latenciesMs: latencies(p99) }) } }));
    assert.equal(withP99(105).decision, DECISION.Pass);
    const over = withP99(105.5);
    assert.equal(over.decision, DECISION.Fail);
    assert.match(over.reasons[0], /cold: p99 regressed/);
  });

  it('allows a 10% peak RSS growth and rejects more', () => {
    const withRss = (rss) => decide(pairs({ candidate: { ...allWorkloads({ cpuMsPer1000: 800 }), [WORKLOAD.Sse]: run({ cpuMsPer1000: 800, peakRssBytes: rss }) } }));
    assert.equal(withRss(110_000_000).decision, DECISION.Pass);
    assert.equal(withRss(110_000_001).decision, DECISION.Fail);
  });

  it('allows 100 ms added time to first token and rejects the slightest excess', () => {
    const withTtft = (value) => decide(pairs({ candidate: { ...allWorkloads({ cpuMsPer1000: 800 }), [WORKLOAD.Sse]: run({ cpuMsPer1000: 800, ttftAddedMs: [10, value] }) } }));
    assert.equal(withTtft(100).decision, DECISION.Pass);
    const over = withTtft(100.1);
    assert.equal(over.decision, DECISION.Fail);
    assert.match(over.reasons[0], /sse: added time to first token/);
  });

  it('fails on any new error, however small', () => {
    const result = decide(pairs({ candidate: { ...allWorkloads({ cpuMsPer1000: 800 }), [WORKLOAD.Warm]: run({ cpuMsPer1000: 800, errors: 1 }) } }));
    assert.equal(result.decision, DECISION.Fail);
    assert.match(result.reasons[0], /warm: new errors/);
  });

  it('is inconclusive on invalid samples, never a pass or a fail', () => {
    for (const bad of [
      { latenciesMs: [] },
      { latenciesMs: [1, Number.NaN] },
      { cpuMsPer1000: Number.NaN },
      { successes: 0 },
      { ttftAddedMs: [] },
    ]) {
      const result = decide(pairs({ candidate: { ...allWorkloads({ cpuMsPer1000: 800 }), [WORKLOAD.Mixed]: run({ cpuMsPer1000: 800, ...bad }) } }));
      assert.equal(result.decision, DECISION.Inconclusive, JSON.stringify(bad));
    }
  });

  it('is inconclusive with fewer than the required pairs or a missing workload', () => {
    assert.equal(decide(pairs().slice(0, 2)).decision, DECISION.Inconclusive);
    const missing = pairs();
    delete missing[0].candidate[WORKLOAD.Cold];
    assert.equal(decide(missing).decision, DECISION.Inconclusive);
  });

  it('refuses pairs recorded under a different configuration', () => {
    const stale = pairs();
    stale[1].fingerprint = 'someone-elses-config';
    const result = decide(stale);
    assert.equal(result.decision, DECISION.Inconclusive);
    assert.match(result.reasons[0], /different configuration/);
  });

  it('changes the fingerprint when any frozen number changes', () => {
    const moved = { ...BENCH_CONFIG, targets: { ...BENCH_CONFIG.targets, cpuReductionPct: 14 } };
    assert.notEqual(configFingerprint(moved), configFingerprint());
    assert.equal(decide(pairs(), moved).decision, DECISION.Inconclusive);
  });

  it('is unaffected by diagnostics, good, bad or absent', () => {
    const none = decide(pairs());
    const good = decide(pairs({ diagnostics: { baseline: { valid: true, p99Ms: 5 }, candidate: { valid: true, p99Ms: 1 } } }));
    const awful = decide(
      pairs({
        diagnostics: {
          baseline: { valid: false, p99Ms: 1, latenciesMs: [] },
          candidate: { valid: false, p99Ms: 9_999, latenciesMs: [Number.NaN], errors: 50 },
        },
      }),
    );
    assert.deepEqual(good, none);
    assert.deepEqual(awful, none);
    assert.equal(none.decision, DECISION.Pass);

    const failing = pairs({ candidate: allWorkloads({ cpuMsPer1000: 1000 }) });
    const failingWithGreatDiagnostic = pairs({
      candidate: allWorkloads({ cpuMsPer1000: 1000 }),
      diagnostics: { baseline: { p99Ms: 100 }, candidate: { p99Ms: 1 } },
    });
    assert.deepEqual(decide(failingWithGreatDiagnostic), decide(failing));
    assert.equal(decide(failing).decision, DECISION.Fail);
  });

  it('keeps the diagnostic routes out of the decision workloads', () => {
    for (const diagnostic of ['providers', 'assets', 'health']) {
      assert.ok(!DECISION_WORKLOADS.includes(diagnostic));
    }
  });
});

describe('added time to first token', () => {
  it('subtracts the paired direct sample', () => {
    assert.deepEqual(addedTtft([30, 55, 12], [20, 50, 12]), [10, 5, 0]);
  });

  it('refuses unpaired or empty samples', () => {
    assert.throws(() => addedTtft([1, 2], [1]), RangeError);
    assert.throws(() => addedTtft([], []), RangeError);
  });
});

describe('recorded prototype result', () => {
  it('still produces the recorded decision from the stored raw samples', async () => {
    const { readFile } = await import('node:fs/promises');
    const here = new URL('./results/', import.meta.url);
    const raw = JSON.parse(await readFile(new URL('prototype-raw.json', here), 'utf8'));
    const recorded = JSON.parse(await readFile(new URL('prototype-decision.json', here), 'utf8'));
    assert.deepEqual(decide(raw.pairs), recorded);
    assert.equal(recorded.decision, DECISION.Fail);
  });
});
