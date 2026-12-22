/*
 * chat-api HTTP benchmark: configuration, statistics and the migration decision.
 *
 * `openspec/changes/migrate-chat-api-to-fastify/design.md` D1 says a migration is justified only
 * by a measured gain on real controller paths with no guardrail regression. This module holds
 * everything that decision rests on as pure functions, tested by
 * `tools/benchmarks/chat-api-http.spec.mjs`. Collecting the samples it judges is separate work.
 *
 * The configuration below is frozen before any comparison data is collected. Changing a number
 * changes `configFingerprint()`, and `decide()` refuses to compare runs recorded under different
 * fingerprints: a moved target needs a fresh comparison of both adapters, never a re-read of old
 * samples against a new bar.
 */
import { createHash } from 'node:crypto';

const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
};

export const WORKLOAD = Object.freeze({
  /** `GET /api/v1/deployments` served from the listing cache. */
  Warm: 'warm',
  /** The same endpoint, every request a cache miss. */
  Cold: 'cold',
  /** `POST /api/v1/conversations/completions` alone. */
  Sse: 'sse',
  /** Both JSON cases plus concurrent streams. */
  Mixed: 'mixed',
});

/** Workloads the decision judges. Diagnostics (providers, assets, health) are never in this list. */
export const DECISION_WORKLOADS = Object.freeze([
  WORKLOAD.Warm,
  WORKLOAD.Cold,
  WORKLOAD.Sse,
  WORKLOAD.Mixed,
]);

export const DECISION = Object.freeze({
  Pass: 'pass',
  Fail: 'fail',
  Inconclusive: 'inconclusive',
});

export const BENCH_CONFIG = deepFreeze({
  version: 1,
  /** Seeds the user and filter plan, so both adapters replay the same request sequence. */
  seed: 20_260_101,
  /** Alternating baseline/candidate pairs; a decision needs at least this many. */
  minPairs: 3,
  users: {
    /*
     * Users whose listing is primed before measurement; warm and mixed hits draw from them. The
     * application's cache keeps 100 entries (`apps/chat-api/src/app/cache.config.ts`) shared with
     * the per-token bucket entries, so 3 users x 4 filters plus 3 buckets stays inside it even with the miss churn of the mixed workload.
     */
    primedUsers: 3,
  },
  /** Interface filter mix for listing requests; weights sum to 1. */
  filters: [
    { filter: ['chat'], weight: 0.5 },
    { filter: ['chat', 'mcp'], weight: 0.2 },
    { filter: [], weight: 0.2 },
    { filter: ['embedding'], weight: 0.1 },
  ],
  cache: {
    /** Listing cache lifetime in chat-api (`DeploymentsListingService`). */
    ttlMs: 30_000,
    /** Hit ratio of the mixed workload's listing requests. */
    mixedHitRatio: 0.8,
    /** Tolerance on the observed hit ratio before a pair is rejected. */
    hitRatioTolerance: 0.01,
  },
  load: {
    /** Open-loop request rate per workload at the fixed-load stage. */
    rps: { warm: 200, cold: 150, sse: 40, mixed: 120 },
    /** Fraction of the mixed workload that is a stream. */
    mixedStreamShare: 0.15,
    /* Warm-up plus window must stay well under the 30 s listing cache lifetime. */
    warmupMs: 3_000,
    windowMs: 15_000,
    /** Max-throughput search: start, geometric growth and ceiling in requests per second, and step length. */
    ramp: { startRps: 100, growth: 1.25, maxRps: 3_000, stepMs: 6_000 },
    /** A ramp step fails when the achieved rate falls below this fraction of the target. */
    minAchievedShare: 0.95,
  },
  budgets: {
    /** Per-workload error budget, as a fraction of requests, at fixed load and in the ramp. */
    errorRate: 0.0,
    /** Latency budget applied while searching for sustained throughput. */
    p99Ms: { warm: 150, cold: 300, sse: 400, mixed: 400 },
  },
  targets: {
    /** Median CPU time per 1,000 successes must drop by at least this percentage... */
    cpuReductionPct: 15,
    /** ...or median sustained throughput must rise by at least this percentage. */
    throughputGainPct: 20,
  },
  guardrails: {
    /** Largest allowed median p99 regression per workload, percent. */
    p99RegressionPct: 5,
    /** Largest allowed median peak-RSS growth, percent. */
    rssGrowthPct: 10,
    /** Largest allowed added time to first token per measured stream, milliseconds. */
    addedTtftMs: 100,
  },
  stream: {
    /** Streams must finish with a terminal event; a stream without one counts as an error. */
    requireTerminalEvent: true,
    /** Scripted Core stream: tokens per completion and delay before each, milliseconds. */
    tokenCount: 60,
    tokenDelayMs: 20,
  },
  /** Process settings identical for both adapters; recorded so a result can be reproduced. */
  process: {
    nodeEnv: 'production',
    logLevel: 'error',
    /** Telemetry stays on: Prometheus metrics, traces exported nowhere. */
    otel: { sdkDisabled: 'false', tracesExporter: 'none', logsExporter: 'none', metricsExporter: 'prometheus' },
    /** Bucket lookups for a bearer token stay cached for the whole run. */
    headerTokenBucketCacheTtlSeconds: 3_600,
    acceptEncoding: 'gzip',
    deploymentCount: 40,
  },
});

/** A short hash of the frozen configuration, stored with every result. */
export function configFingerprint(config = BENCH_CONFIG) {
  return createHash('sha256').update(stableStringify(config)).digest('hex').slice(0, 16);
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

// ---------------------------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------------------------

export const isValidNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/** Linear-interpolated percentile (`p` in 0..100) of a non-empty list of finite numbers. */
export function percentile(values, p) {
  if (values.length === 0) throw new RangeError('percentile of an empty sample');
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p / 100) * (sorted.length - 1);
  const lower = Math.floor(rank);
  const upper = Math.ceil(rank);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (rank - lower);
}

export const median = (values) => percentile(values, 50);

/** Percent change from `from` to `to`; positive when `to` is larger. */
export function percentChange(from, to) {
  if (!(from > 0)) throw new RangeError('percentChange needs a positive baseline');
  return ((to - from) / from) * 100;
}

/**
 * Rejects a latency sample list that cannot be trusted: empty, non-numeric, negative or
 * non-finite entries. Returns the problems found (an empty list means valid).
 */
export function validateLatencies(latenciesMs, label = 'latencies') {
  const problems = [];
  if (!Array.isArray(latenciesMs) || latenciesMs.length === 0) {
    problems.push(`${label}: no samples`);
    return problems;
  }
  const bad = latenciesMs.filter((value) => !isValidNumber(value) || value < 0).length;
  if (bad > 0) problems.push(`${label}: ${bad} invalid sample(s)`);
  return problems;
}

// ---------------------------------------------------------------------------------------------
// Seeded request plan
// ---------------------------------------------------------------------------------------------

/** Mulberry32: a small deterministic generator, so both adapters replay one sequence. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export const filterKey = (filter) => [...filter].join(',');

const pickFilter = (random, filters) => {
  let roll = random();
  for (const entry of filters) {
    roll -= entry.weight;
    if (roll < 0) return entry.filter;
  }
  return filters[filters.length - 1].filter;
};

/**
 * Plans `count` listing requests. A hit draws a primed user; a miss takes the next user never
 * seen before, so every miss is a guaranteed cold key. Misses are spread with a deterministic
 * error-diffusion pattern, so the realized ratio is exact for any count rather than only on
 * average, and the planned miss count is known before sending a single request.
 */
export function planListingRequests({ count, hitRatio, config = BENCH_CONFIG, seed = config.seed, coldUserOffset = 0 }) {
  const random = createRandom(seed);
  const missTarget = Math.round(count * (1 - hitRatio));
  const requests = [];
  let owedMisses = 0;
  let missesPlanned = 0;
  for (let index = 0; index < count; index += 1) {
    owedMisses += missTarget / count;
    const isMiss = owedMisses >= 1 - 1e-9 && missesPlanned < missTarget;
    if (isMiss) {
      owedMisses -= 1;
      missesPlanned += 1;
    }
    const filter = pickFilter(random, config.filters);
    const user = isMiss
      ? `cold-${coldUserOffset + missesPlanned}`
      : `primed-${Math.floor(random() * config.users.primedUsers)}`;
    requests.push({ user, filter, expectMiss: isMiss });
  }
  return { requests, plannedMisses: missesPlanned };
}

/** Every primed (user, filter) pair, in a fixed order, for the pre-measurement priming pass. */
export function planPriming(config = BENCH_CONFIG) {
  const pairs = [];
  for (let index = 0; index < config.users.primedUsers; index += 1) {
    for (const { filter } of config.filters) pairs.push({ user: `primed-${index}`, filter });
  }
  return pairs;
}

// ---------------------------------------------------------------------------------------------
// Cache-ratio verification
// ---------------------------------------------------------------------------------------------

/**
 * Compares what the stub saw with what the plan promised. `observedLookups` comes from the stub's
 * deployment-lookup counter for the window, never from the client.
 *
 * A hit must cause zero lookups and a miss exactly one, so the observed lookup count has to equal
 * the planned miss count exactly; the ratio tolerance is the second, looser line for plans
 * that are not exact by construction.
 */
export function verifyCacheRatio({ requests, plannedMisses, observedLookups, plannedHitRatio, tolerance = BENCH_CONFIG.cache.hitRatioTolerance }) {
  const problems = [];
  if (!(requests > 0)) problems.push('no listing requests in the window');
  if (observedLookups !== plannedMisses) {
    problems.push(`stub saw ${observedLookups} deployment lookups, plan expected ${plannedMisses}`);
  }
  const observedHitRatio = requests > 0 ? 1 - observedLookups / requests : Number.NaN;
  if (!isValidNumber(observedHitRatio) || Math.abs(observedHitRatio - plannedHitRatio) > tolerance) {
    problems.push(
      `observed hit ratio ${formatRatio(observedHitRatio)} is outside ${formatRatio(plannedHitRatio)} +/- ${tolerance}`,
    );
  }
  return { ok: problems.length === 0, observedHitRatio, problems };
}

const formatRatio = (value) => (isValidNumber(value) ? value.toFixed(4) : String(value));

// ---------------------------------------------------------------------------------------------
// Provider-list diagnostic
// ---------------------------------------------------------------------------------------------

/**
 * `GET /api/v1/auth/providers` with a fixed registry: the exact public list and no outbound
 * Core or identity-provider traffic after startup. The result is reported, never decided on.
 */
export function checkProvidersDiagnostic({ body, expectedProviders, outbound }) {
  const problems = [];
  if (JSON.stringify(body) !== JSON.stringify(expectedProviders)) {
    problems.push('provider list differs from the fixed registry');
  }
  if (outbound.core !== 0) problems.push(`${outbound.core} outbound Core call(s) during the diagnostic`);
  if (outbound.idp !== 0) problems.push(`${outbound.idp} outbound identity-provider call(s) during the diagnostic`);
  return { valid: problems.length === 0, problems };
}

// ---------------------------------------------------------------------------------------------
// Decision
// ---------------------------------------------------------------------------------------------

/**
 * One adapter's measurements for one workload in one run. `validateWorkloadRun` states what a
 * usable one contains; everything else about a run (diagnostics included) is ignored by
 * `decide()`.
 *
 * @typedef {object} WorkloadRun
 * @property {number[]} latenciesMs successful-request latencies
 * @property {number} successes
 * @property {number} errors
 * @property {number} cpuMsPer1000 server CPU time per 1,000 successes at fixed load
 * @property {number} maxRps maximum sustained throughput within the latency and error budgets
 * @property {number} peakRssBytes
 * @property {number} eventLoopLagP99Ms
 * @property {number[]} [ttftAddedMs] per-stream added time to first token (stream workloads)
 * @property {number} [peakStreams]
 */

export function validateWorkloadRun(run, workload, label) {
  const problems = [];
  const where = `${label} ${workload}`;
  if (!run) return [`${where}: missing`];
  problems.push(...validateLatencies(run.latenciesMs, `${where} latencies`));
  for (const key of ['successes', 'errors', 'cpuMsPer1000', 'maxRps', 'peakRssBytes', 'eventLoopLagP99Ms']) {
    if (!isValidNumber(run[key]) || run[key] < 0) problems.push(`${where}: invalid ${key}`);
  }
  if (isValidNumber(run.successes) && run.successes === 0) problems.push(`${where}: no successful requests`);
  if (isValidNumber(run.cpuMsPer1000) && run.cpuMsPer1000 === 0) problems.push(`${where}: zero CPU time`);
  if (workload === WORKLOAD.Sse || workload === WORKLOAD.Mixed) {
    const ttft = run.ttftAddedMs;
    if (!Array.isArray(ttft) || ttft.length === 0 || ttft.some((value) => !isValidNumber(value))) {
      problems.push(`${where}: invalid time-to-first-token samples`);
    }
  }
  return problems;
}

/**
 * Judges alternating pairs against the frozen targets and guardrails.
 *
 * @param {{ fingerprint: string, baseline: Record<string, WorkloadRun>, candidate: Record<string, WorkloadRun> }[]} pairs
 *   Diagnostics may ride along on each run under any other key; they are not read.
 * @returns {{ decision: string, reasons: string[], metrics: object }}
 */
export function decide(rawPairs, config = BENCH_CONFIG) {
  /* A collected run keeps its workloads under `workloads` beside diagnostics; a bare map also works. */
  const pairs = Array.isArray(rawPairs)
    ? rawPairs.map((pair) => ({ ...pair, baseline: pair.baseline?.workloads ?? pair.baseline, candidate: pair.candidate?.workloads ?? pair.candidate }))
    : rawPairs;
  const reasons = [];
  const fingerprint = configFingerprint(config);

  if (!Array.isArray(pairs) || pairs.length < config.minPairs) {
    return inconclusive([`need at least ${config.minPairs} alternating pairs, got ${pairs?.length ?? 0}`]);
  }
  const wrongConfig = pairs.filter((pair) => pair.fingerprint !== fingerprint);
  if (wrongConfig.length > 0) {
    return inconclusive([
      `${wrongConfig.length} pair(s) were recorded under a different configuration; rerun both adapters`,
    ]);
  }

  const invalid = [];
  pairs.forEach((pair, index) => {
    for (const workload of DECISION_WORKLOADS) {
      invalid.push(
        ...validateWorkloadRun(pair.baseline?.[workload], workload, `pair ${index + 1} baseline`),
        ...validateWorkloadRun(pair.candidate?.[workload], workload, `pair ${index + 1} candidate`),
      );
    }
  });
  if (invalid.length > 0) return inconclusive(invalid);

  const metrics = {};
  for (const workload of DECISION_WORKLOADS) {
    const baseline = pairs.map((pair) => pair.baseline[workload]);
    const candidate = pairs.map((pair) => pair.candidate[workload]);
    metrics[workload] = {
      p50BaselineMs: median(baseline.map((run) => percentile(run.latenciesMs, 50))),
      p50CandidateMs: median(candidate.map((run) => percentile(run.latenciesMs, 50))),
      p99BaselineMs: median(baseline.map((run) => percentile(run.latenciesMs, 99))),
      p99CandidateMs: median(candidate.map((run) => percentile(run.latenciesMs, 99))),
      cpuBaseline: median(baseline.map((run) => run.cpuMsPer1000)),
      cpuCandidate: median(candidate.map((run) => run.cpuMsPer1000)),
      maxRpsBaseline: median(baseline.map((run) => run.maxRps)),
      maxRpsCandidate: median(candidate.map((run) => run.maxRps)),
      rssBaselineBytes: median(baseline.map((run) => run.peakRssBytes)),
      rssCandidateBytes: median(candidate.map((run) => run.peakRssBytes)),
      errorsBaseline: baseline.reduce((sum, run) => sum + run.errors, 0),
      errorsCandidate: candidate.reduce((sum, run) => sum + run.errors, 0),
    };
    const m = metrics[workload];
    m.p99RegressionPct = percentChange(m.p99BaselineMs, m.p99CandidateMs);
    m.rssGrowthPct = percentChange(m.rssBaselineBytes, m.rssCandidateBytes);
    m.cpuReductionPct = -percentChange(m.cpuBaseline, m.cpuCandidate);
    m.throughputGainPct = percentChange(m.maxRpsBaseline, m.maxRpsCandidate);

    if (m.errorsCandidate > m.errorsBaseline) {
      reasons.push(`${workload}: new errors (${m.errorsBaseline} -> ${m.errorsCandidate})`);
    }
    if (m.p99RegressionPct > config.guardrails.p99RegressionPct) {
      reasons.push(`${workload}: p99 regressed ${m.p99RegressionPct.toFixed(2)}% (limit ${config.guardrails.p99RegressionPct}%)`);
    }
    if (m.rssGrowthPct > config.guardrails.rssGrowthPct) {
      reasons.push(`${workload}: peak RSS grew ${m.rssGrowthPct.toFixed(2)}% (limit ${config.guardrails.rssGrowthPct}%)`);
    }
    if (workload === WORKLOAD.Sse || workload === WORKLOAD.Mixed) {
      const added = pairs.flatMap((pair) => pair.candidate[workload].ttftAddedMs);
      m.addedTtftP95Ms = percentile(added, 95);
      m.addedTtftMaxMs = Math.max(...added);
      if (m.addedTtftMaxMs > config.guardrails.addedTtftMs) {
        reasons.push(`${workload}: added time to first token reached ${m.addedTtftMaxMs.toFixed(1)} ms (limit ${config.guardrails.addedTtftMs} ms)`);
      }
    }
  }

  const mixed = metrics[WORKLOAD.Mixed];
  const meetsCpu = mixed.cpuReductionPct >= config.targets.cpuReductionPct;
  const meetsThroughput = mixed.throughputGainPct >= config.targets.throughputGainPct;
  if (!meetsCpu && !meetsThroughput) {
    reasons.push(
      `mixed: neither target met (CPU ${mixed.cpuReductionPct.toFixed(2)}% < ${config.targets.cpuReductionPct}%, throughput ${mixed.throughputGainPct.toFixed(2)}% < ${config.targets.throughputGainPct}%)`,
    );
  }

  return {
    decision: reasons.length === 0 ? DECISION.Pass : DECISION.Fail,
    reasons,
    metrics: { ...metrics, targets: { meetsCpu, meetsThroughput } },
  };

  function inconclusive(problems) {
    return { decision: DECISION.Inconclusive, reasons: problems, metrics: {} };
  }
}

/** Added time to first token per stream: through chat-api minus a direct Core request. */
export function addedTtft(throughApiMs, directMs) {
  if (throughApiMs.length !== directMs.length || throughApiMs.length === 0) {
    throw new RangeError('added TTFT needs equal, non-empty paired samples');
  }
  return throughApiMs.map((value, index) => value - directMs[index]);
}
