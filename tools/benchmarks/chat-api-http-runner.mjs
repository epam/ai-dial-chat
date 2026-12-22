/*
 * Collects the samples `chat-api-http.mjs` judges: starts the deterministic Core and identity
 * stubs, runs one built chat-api (`dist/main.js`) as a child process with the probe preloaded,
 * and drives the four D1 workloads plus the provider-list diagnostic against it.
 *
 * The load generator, both stubs and the process under test run on the same machine in separate
 * processes. The generator's own CPU is therefore a shared, unmeasured cost; the results
 * README states it. CPU time per 1,000 successes comes from the server process alone.
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import zlib from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import {
  BENCH_CONFIG,
  WORKLOAD,
  addedTtft,
  checkProvidersDiagnostic,
  configFingerprint,
  filterKey,
  percentile,
  planListingRequests,
  planPriming,
  verifyCacheRatio,
} from './chat-api-http.mjs';
import { CALL_CLASS, bucketFor, createStubDialCore } from './stub-dial-core.mjs';
import { createStubIdp } from './stub-idp.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const PROBE_URL = pathToFileURL(join(import.meta.dirname, 'server-probe.mjs')).href;
const STREAM_TOKENS = Object.freeze(
  Array.from({ length: BENCH_CONFIG.stream.tokenCount }, (_, index) => `t${index} `),
);
const EXPECTED_STREAM_TEXT = STREAM_TOKENS.join('');

// ---------------------------------------------------------------------------------------------
// Process under test
// ---------------------------------------------------------------------------------------------

async function startServer({ dist, port, metricsPort, coreUrl, issuer }) {
  const { process: p } = BENCH_CONFIG;
  const env = {
    ...process.env,
    NODE_ENV: p.nodeEnv,
    LOG_LEVEL: p.logLevel,
    PORT: String(port),
    HOST: '127.0.0.1',
    API_PREFIX: 'api',
    AUTH_SESSION_SECRET: 'a'.repeat(64),
    AUTH_CALLBACK_BASE_URL: `http://127.0.0.1:${port}`,
    CORS_ORIGIN: 'http://localhost:4207',
    AUTH_COOKIE_SECURE: 'false',
    AUTH_KEYCLOAK_CLIENT_ID: 'bench',
    AUTH_KEYCLOAK_SECRET: 'bench-secret',
    AUTH_KEYCLOAK_HOST: issuer,
    AUTH_POST_LOGOUT_REDIRECT_URI: 'http://localhost:4207',
    AUTH_HEADER_TOKEN_ENABLED: 'true',
    AUTH_HEADER_TOKEN_ALLOWED_ISSUERS: issuer,
    AUTH_HEADER_TOKEN_BUCKET_CACHE_TTL_SECONDS: String(p.headerTokenBucketCacheTtlSeconds),
    DIAL_CORE_URL: coreUrl,
    OTEL_SDK_DISABLED: p.otel.sdkDisabled,
    OTEL_TRACES_EXPORTER: p.otel.tracesExporter,
    OTEL_LOGS_EXPORTER: p.otel.logsExporter,
    OTEL_METRICS_EXPORTER: p.otel.metricsExporter,
    OTEL_EXPORTER_PROMETHEUS_PORT: String(metricsPort),
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import ${PROBE_URL}`.trim(),
  };
  const child = spawn(process.execPath, ['main.js'], {
    cwd: dist,
    env,
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr = (stderr + chunk).slice(-4000);
  });
  const waiters = [];
  child.on('message', (message) => {
    if (message?.type === 'sample') waiters.shift()?.(message);
  });

  const base = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`server exited early: ${stderr}`);
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) break;
    } catch {
      /* not listening yet */
    }
    await sleep(500);
    if (attempt === 119) throw new Error(`server did not become ready: ${stderr}`);
  }

  return {
    base,
    pid: child.pid,
    sample: () =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('probe did not answer')), 5_000);
        waiters.push((message) => {
          clearTimeout(timer);
          resolve(message);
        });
        child.send({ type: 'sample' });
      }),
    async stop() {
      child.kill();
      await new Promise((resolve) => {
        if (child.exitCode !== null) resolve();
        else child.once('exit', resolve);
      });
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Load generation
// ---------------------------------------------------------------------------------------------

const agent = new http.Agent({ keepAlive: true, maxSockets: 2_048 });

/** A request that resolves with the full body. `latencyMs` runs to the last byte. */
const send = ({ url, method = 'GET', headers = {}, body }) =>
  new Promise((resolve) => {
    const startedAt = performance.now();
    const request = http.request(url, { method, headers, agent }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () =>
        resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks), latencyMs: performance.now() - startedAt }),
      );
      response.on('error', () => resolve({ status: 0, latencyMs: performance.now() - startedAt }));
    });
    request.on('error', () => resolve({ status: 0, latencyMs: performance.now() - startedAt }));
    if (body) request.write(body);
    request.end();
  });

/** A streaming request: first content token, full text and whether it ended with the terminal marker. */
const stream = ({ url, headers, body }) =>
  new Promise((resolve) => {
    const startedAt = performance.now();
    let firstTokenMs;
    let text = '';
    let buffer = '';
    let terminal = false;
    const request = http.request(url, { method: 'POST', headers, agent }, (response) => {
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        buffer += chunk;
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf('\n\n');
          if (!frame.startsWith('data: ')) continue; /* SSE comments and empty frames never count */
          const payload = frame.slice(6);
          if (payload === '[DONE]') {
            terminal = true;
            continue;
          }
          try {
            const content = JSON.parse(payload).choices?.[0]?.delta?.content;
            if (typeof content === 'string' && content.length > 0) {
              firstTokenMs ??= performance.now() - startedAt;
              text += content;
            }
          } catch {
            /* a malformed frame fails the content check below */
          }
        }
      });
      response.on('end', () => resolve({ status: response.statusCode, firstTokenMs, text, terminal, latencyMs: performance.now() - startedAt }));
      response.on('error', () => resolve({ status: 0, latencyMs: performance.now() - startedAt }));
    });
    request.on('error', () => resolve({ status: 0, latencyMs: performance.now() - startedAt }));
    request.write(body);
    request.end();
  });

/** Fires `makeRequest(index)` at a fixed rate regardless of how long earlier requests take. */
async function openLoop({ rps, durationMs, makeRequest }) {
  const results = [];
  const pending = [];
  const startedAt = performance.now();
  const total = Math.floor((rps * durationMs) / 1_000);
  let fired = 0;
  while (fired < total) {
    const due = Math.min(total, Math.floor(((performance.now() - startedAt) * rps) / 1_000) + 1);
    while (fired < due) {
      const index = fired;
      fired += 1;
      pending.push(makeRequest(index).then((result) => results.push({ ...result, index })));
    }
    await sleep(1);
  }
  await Promise.all(pending);
  return { results, elapsedMs: performance.now() - startedAt, fired };
}

// ---------------------------------------------------------------------------------------------
// Workloads
// ---------------------------------------------------------------------------------------------

/** Decodes a gzip, brotli or identity body, as a browser would. */
const decode = (response) => {
  const encoding = response.headers?.['content-encoding'];
  if (encoding === 'gzip') return zlib.gunzipSync(response.body);
  if (encoding === 'br') return zlib.brotliDecompressSync(response.body);
  return response.body;
};

const matchingDeployments = (core, filter) =>
  core.deployments.filter((item) => filter.length === 0 || item.interfaces.some((i) => filter.includes(i))).length;

function createContext({ server, core, idp }) {
  const tokens = new Map();
  const tokenFor = (user) => {
    if (!tokens.has(user)) tokens.set(user, idp.signToken(user));
    return tokens.get(user);
  };
  const headers = (user) => ({
    authorization: `Bearer ${tokenFor(user)}`,
    'accept-encoding': BENCH_CONFIG.process.acceptEncoding,
  });
  const listingUrl = (filter, refresh = false) => {
    const query = filter.map((value) => `interface_type=${value}`);
    if (refresh) query.push('refresh=true');
    return `${server.base}/api/v1/deployments${query.length ? `?${query.join('&')}` : ''}`;
  };

  let conversationCounter = 0;
  let coldCounter = 0;

  const listing = async ({ user, filter, refresh = false }) => {
    const response = await send({ url: listingUrl(filter, refresh), headers: headers(user) });
    let ok = response.status === 200;
    if (ok) {
      try {
        const body = JSON.parse(decode(response).toString('utf8'));
        ok = Array.isArray(body.deployments) && body.deployments.length > 0;
      } catch {
        ok = false;
      }
    }
    return { ok, latencyMs: response.latencyMs, kind: 'listing', filter, status: response.status, detail: ok ? undefined : response.body?.toString('utf8').slice(0, 200) };
  };

  const completion = async ({ user, withDirect }) => {
    conversationCounter += 1;
    const id = `00000000-0000-4000-8000-${String(conversationCounter).padStart(12, '0')}`;
    const path = `model-0__Bench__${id}`;
    core.seedConversation(`${bucketFor(user)}/${path}`, {
      id: path, name: 'Bench', model: { id: 'model-0' }, messages: [], prompt: '', temperature: 1, folderId: '', selectedAddons: [], lastActivityDate: 1,
    });
    const body = JSON.stringify({ generationId: crypto.randomUUID(), path, model: 'model-0', mode: 'append', message: 'hello' });
    const viaApi = stream({
      url: `${server.base}/api/v1/conversations/completions`,
      headers: { ...headers(user), 'content-type': 'application/json' },
      body,
    });
    /* The direct request starts in the same tick and hits the same stub with the same script. */
    const direct = withDirect
      ? stream({
          url: `${core.url}/openai/deployments/model-0/chat/completions`,
          headers: { ...headers(user), 'content-type': 'application/json' },
          body: '{}',
        })
      : undefined;
    const [result, directResult] = await Promise.all([viaApi, direct]);
    const ok =
      result.status === 200 &&
      result.terminal === BENCH_CONFIG.stream.requireTerminalEvent &&
      result.text === EXPECTED_STREAM_TEXT &&
      result.firstTokenMs !== undefined;
    return { ok, status: result.status, detail: ok ? undefined : `terminal=${result.terminal} text=${String(result.text).slice(0, 60)}`, latencyMs: result.firstTokenMs ?? result.latencyMs, kind: 'stream', ttftMs: result.firstTokenMs, directTtftMs: directResult?.firstTokenMs };
  };

  return {
    tokenFor,
    headers,
    listing,
    completion,
    nextColdOffset: (count) => {
      const offset = coldCounter;
      coldCounter += count;
      return offset;
    },
    async prime() {
      /* `refresh` rewrites the entry, so every window starts with a full 30 s lifetime. */
      for (const pair of planPriming()) await listing({ ...pair, refresh: true });
    },
  };
}

/** One workload window: warm-up, then a measured window with server samples around it. */
async function runWindow({ name, rps, ctx, server, core, config = BENCH_CONFIG }) {
  const { warmupMs, windowMs, mixedStreamShare } = config.load;
  const isStream = name === WORKLOAD.Sse;
  const isMixed = name === WORKLOAD.Mixed;
  const hitRatio = name === WORKLOAD.Warm ? 1 : name === WORKLOAD.Cold ? 0 : config.cache.mixedHitRatio;

  if (!isStream) await ctx.prime();

  const totalRequests = Math.floor(((warmupMs + windowMs) * rps) / 1_000);
  const streamCount = isStream ? totalRequests : isMixed ? Math.round(totalRequests * mixedStreamShare) : 0;
  const listingCount = totalRequests - streamCount;
  const listingPlan = planListingRequests({ count: listingCount, hitRatio, coldUserOffset: ctx.nextColdOffset(listingCount) });
  /* Interleave streams evenly among the listings. */
  const order = [];
  let listingIndex = 0;
  let streamsPlaced = 0;
  for (let index = 0; index < totalRequests; index += 1) {
    const streamsDue = Math.round(((index + 1) * streamCount) / totalRequests);
    if (streamsPlaced < streamsDue) {
      order.push({ type: 'stream', user: `primed-${streamsPlaced % config.users.primedUsers}` });
      streamsPlaced += 1;
    } else {
      order.push({ type: 'listing', request: listingPlan.requests[listingIndex] });
      listingIndex += 1;
    }
  }

  core.reset();
  const warmupCount = Math.floor((warmupMs * rps) / 1_000);
  const makeRequest = (index) => {
    const item = order[index];
    return item.type === 'stream' ? ctx.completion({ user: item.user, withDirect: index >= warmupCount }) : ctx.listing(item.request);
  };

  /* Warm-up requests and measured requests run as one open-loop stream; samples bracket the window. */
  let before;
  const sampleAtWindow = (async () => {
    await sleep(warmupMs);
    before = await server.sample();
    before.at = performance.now();
  })();
  const { results, elapsedMs } = await openLoop({ rps, durationMs: warmupMs + windowMs, makeRequest });
  await sampleAtWindow;
  const after = await server.sample();
  const measuredWindowMs = windowMs;
  /* Results arrive in completion order; keep the ones issued after warm-up by issue index. */
  const measured = results.filter((result) => result.index >= warmupCount);

  const successes = measured.filter((result) => result.ok);
  const errors = measured.length - successes.length;
  const snapshot = core.snapshot();
  const listings = measured.filter((result) => result.kind === 'listing');
  const cache = name === WORKLOAD.Sse
    ? undefined
    : verifyCacheRatio({
        requests: listingCount,
        plannedMisses: listingPlan.plannedMisses,
        observedLookups: snapshot.totals[CALL_CLASS.DeploymentLookup],
        plannedHitRatio: hitRatio,
      });

  const ttft = successes.filter((result) => result.kind === 'stream' && result.directTtftMs !== undefined);
  return {
    name,
    rps,
    elapsedMs,
    measuredWindowMs,
    latenciesMs: successes.map((result) => result.latencyMs),
    successes: successes.length,
    errors,
    listingSuccesses: listings.filter((result) => result.ok).length,
    cpuMsPer1000: successes.length > 0 ? ((after.cpuMicros - before.cpuMicros) / 1_000 / successes.length) * 1_000 : Number.NaN,
    peakRssBytes: after.maxRssBytes,
    eventLoopLagP99Ms: after.lagP99Ms,
    eventLoopLagMaxMs: after.lagMaxMs,
    peakStreams: snapshot.peakStreams,
    ttftAddedMs: ttft.length > 0 ? addedTtft(ttft.map((r) => r.ttftMs), ttft.map((r) => r.directTtftMs)) : undefined,
    cache,
    primedUserLookups: Object.fromEntries(Object.entries(snapshot.lookups).filter(([user]) => user.startsWith('primed-')).map(([user, filters]) => [user, filters])),
    failureSamples: measured.filter((result) => !result.ok).slice(0, 5).map(({ kind, status, detail }) => ({ kind, status, detail })),
    unexpectedCoreCalls: snapshot.unexpected,
  };
}

/** Raises the request rate until a step breaks the latency, error or achieved-rate budget. */
async function findMaxThroughput({ name, ctx, server, core, config = BENCH_CONFIG }) {
  const { ramp, minAchievedShare } = config.load;
  const budgetMs = config.budgets.p99Ms[name];
  let best = 0;
  const steps = [];
  for (let rps = ramp.startRps; rps <= ramp.maxRps; rps = Math.ceil(rps * ramp.growth)) {
    const quickConfig = { ...config, load: { ...config.load, warmupMs: 1_500, windowMs: ramp.stepMs } };
    const window = await runWindow({ name, rps, ctx, server, core, config: quickConfig });
    const attempted = Math.floor(((quickConfig.load.warmupMs + quickConfig.load.windowMs) * rps) / 1_000) - Math.floor((quickConfig.load.warmupMs * rps) / 1_000);
    const p99 = window.latenciesMs.length > 0 ? percentile(window.latenciesMs, 99) : Number.POSITIVE_INFINITY;
    const achieved = window.successes / (ramp.stepMs / 1_000);
    const within =
      window.errors / Math.max(attempted, 1) <= config.budgets.errorRate &&
      p99 <= budgetMs &&
      achieved >= rps * minAchievedShare &&
      (window.cache?.ok ?? true);
    steps.push({ rps, p99Ms: p99, achievedRps: achieved, errors: window.errors, cacheOk: window.cache?.ok ?? true, cacheProblems: window.cache?.problems, within });
    if (!within) break;
    best = rps;
  }
  return { maxRps: best, steps };
}

// ---------------------------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------------------------

async function runProvidersDiagnostic({ server, core, idp, ctx }) {
  const url = `${server.base}/api/v1/auth/providers`;
  const coreBefore = core.snapshot();
  const coreCallsBefore = Object.values(coreBefore.totals).reduce((a, b) => a + b, 0);
  const idpBefore = idp.totalCalls();
  const { results, elapsedMs } = await openLoop({
    rps: 500,
    durationMs: 5_000,
    makeRequest: async () => {
      const response = await send({ url });
      let body;
      try {
        body = JSON.parse(decode(response).toString('utf8'));
      } catch {
        body = undefined;
      }
      return { status: response.status, latencyMs: response.latencyMs, body };
    },
  });
  const expectedProviders = [{ id: 'keycloak', label: 'Keycloak' }];
  const outbound = {
    core: Object.values(core.snapshot().totals).reduce((a, b) => a + b, 0) - coreCallsBefore,
    idp: idp.totalCalls() - idpBefore,
  };
  const check = checkProvidersDiagnostic({ body: results[0]?.body, expectedProviders, outbound });
  const allMatch = results.every((result) => result.status === 200 && JSON.stringify(result.body) === JSON.stringify(expectedProviders));
  const latencies = results.map((result) => result.latencyMs);
  void ctx;
  return {
    valid: check.valid && allMatch,
    problems: allMatch ? check.problems : [...check.problems, 'a response differed from the fixed registry'],
    requests: results.length,
    throughputRps: results.length / (elapsedMs / 1_000),
    p50Ms: percentile(latencies, 50),
    p99Ms: percentile(latencies, 99),
    outbound,
  };
}

async function runHealthDiagnostic({ server }) {
  const { results } = await openLoop({
    rps: 500,
    durationMs: 3_000,
    makeRequest: async () => send({ url: `${server.base}/api/health` }),
  });
  const latencies = results.map((result) => result.latencyMs);
  return { ok: results.every((result) => result.status === 200), p50Ms: percentile(latencies, 50), p99Ms: percentile(latencies, 99) };
}

// ---------------------------------------------------------------------------------------------
// One full run of one adapter
// ---------------------------------------------------------------------------------------------

/**
 * @param {{ dist: string, variant: string, port?: number, metricsPort?: number, skipRamp?: boolean, log?: (line: string) => void }} input
 */
export async function runVariant({ dist, variant, port = 5_100, metricsPort = 9_500, skipRamp = false, only, log = () => {} }) {
  const idp = createStubIdp();
  const issuer = await idp.listen(0);
  const core = createStubDialCore({
    tokens: STREAM_TOKENS,
    tokenDelayMs: BENCH_CONFIG.stream.tokenDelayMs,
    deploymentCount: BENCH_CONFIG.process.deploymentCount,
  });
  core.url = await core.listen(0);
  const server = await startServer({ dist, port, metricsPort, coreUrl: core.url, issuer });
  const ctx = createContext({ server, core, idp });
  const startedAt = new Date().toISOString();
  try {
    log(`${variant}: server ready (pid ${server.pid})`);
    /* Direct Core timing for one lookup and one stream, before any load. */
    const directLookup = [];
    for (let index = 0; index < 200; index += 1) {
      directLookup.push((await send({ url: `${core.url}/v1/deployments`, headers: ctx.headers('direct') })).latencyMs);
    }
    core.reset();

    const diagnostics = {
      providers: await runProvidersDiagnostic({ server, core, idp, ctx }),
      health: await runHealthDiagnostic({ server }),
    };
    log(`${variant}: diagnostics done`);

    const workloads = {};
    for (const name of only ?? [WORKLOAD.Warm, WORKLOAD.Cold, WORKLOAD.Sse, WORKLOAD.Mixed]) {
      log(`${variant}: ${name} fixed load`);
      const fixed = await runWindow({ name, rps: BENCH_CONFIG.load.rps[name], ctx, server, core });
      const ramp = skipRamp ? { maxRps: Number.NaN, steps: [] } : await findMaxThroughput({ name, ctx, server, core });
      if (fixed.latenciesMs.length === 0) throw new Error(`${name}: no successful requests; samples ${JSON.stringify(fixed.failureSamples)} unexpected ${JSON.stringify(fixed.unexpectedCoreCalls.slice(0, 3))}`);
      log(`${variant}: ${name} p50/p99 ${percentile(fixed.latenciesMs, 50).toFixed(1)}/${percentile(fixed.latenciesMs, 99).toFixed(1)} ms, cpu/1000 ${fixed.cpuMsPer1000.toFixed(0)} ms, max ${ramp.maxRps} rps, errors ${fixed.errors}`);
      workloads[name] = { ...fixed, maxRps: ramp.maxRps, ramp: ramp.steps };
    }

    return {
      fingerprint: configFingerprint(),
      variant,
      startedAt,
      node: process.version,
      platform: `${process.platform}/${process.arch}`,
      directCore: { lookupP50Ms: percentile(directLookup, 50), lookupP99Ms: percentile(directLookup, 99) },
      workloads,
      diagnostics,
    };
  } finally {
    await server.stop();
    await core.close();
    await idp.close();
  }
}

export const sanitizeRun = (run) => {
  /* Raw latency samples stay; nothing in a run carries tokens, cookies or machine paths. */
  return JSON.parse(JSON.stringify(run));
};

export { filterKey, matchingDeployments };
