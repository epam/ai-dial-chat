/*
 * Deterministic DIAL Core stub for the chat-api HTTP benchmark.
 *
 * It answers only the Core calls the benchmarked routes make (session bucket, deployment listing,
 * user config, shared resources, conversation persistence and streamed chat completions) and
 * counts each call by class so the harness can verify cache ratios against what Core actually
 * saw. Any other request is answered 501 and recorded: `assertClean()` fails on it, which is how
 * a new, unplanned Core call surfaces instead of silently skewing a comparison.
 *
 * Everything is deterministic: fixed fixtures, fixed token text and a fixed per-token delay.
 * Users are identified by the `sub` claim of the bearer JWT (never verified here; the process
 * under test verifies signatures against its own identity-provider fixture).
 */
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

export const CALL_CLASS = Object.freeze({
  /** `GET /v1/deployments`: the cache-miss lookup the listing cache exists to avoid. */
  DeploymentLookup: 'deploymentLookup',
  /** Calls every listing makes, hit or miss: bucket, installed ids and shared resources. */
  Enrichment: 'enrichment',
  /** Chat completion generation. */
  Generation: 'generation',
  /** Conversation reads, writes and metadata. */
  Persistence: 'persistence',
});

export const DEFAULT_TOKENS = Object.freeze([
  'Hello',
  ' from',
  ' the',
  ' deterministic',
  ' stub',
  ' model',
  ' and',
  ' its',
  ' scripted',
  ' stream',
  '.',
]);

const DEFAULT_OPTIONS = Object.freeze({
  /** Optional `(method, path) => void` observer, for discovering which calls a route makes. */
  log: undefined,
  /** Delay before each streamed token chunk, in milliseconds. */
  tokenDelayMs: 5,
  tokens: DEFAULT_TOKENS,
  /** Deployments Core returns for every lookup. */
  deploymentCount: 40,
  /** Delay before Core answers a deployment lookup, in milliseconds. */
  lookupDelayMs: 2,
  /** Delay before Core answers any other non-streaming call, in milliseconds. */
  callDelayMs: 1,
  /** Deployment ids a user has installed, identical for every user. */
  installedDeploymentIds: Object.freeze(['model-0', 'model-3', 'app-1']),
  /** Application urls shared with every user, identical for every user. */
  sharedApplicationUrls: Object.freeze([
    'applications/shared-owner/app-1',
    'applications/shared-owner/app-2',
  ]),
});

const INTERFACES = Object.freeze([
  ['chat'],
  ['chat', 'embedding'],
  ['mcp'],
  ['custom_ui'],
]);

/** Fixture deployments: stable ids, a rotating interface set, a mix of models and applications. */
export function buildDeploymentFixtures(count) {
  return Array.from({ length: count }, (_, index) => {
    const isApplication = index % 4 === 1;
    return {
      id: isApplication ? `app-${index}` : `model-${index}`,
      model: isApplication ? undefined : `model-${index}`,
      display_name: `${isApplication ? 'Application' : 'Model'} ${index}`,
      description: `Fixture deployment ${index}`,
      object: isApplication ? 'application' : 'model',
      interfaces: INTERFACES[index % INTERFACES.length],
      features: { rate: true, tokenize: !isApplication, truncate_prompt: false },
      status: 'succeeded',
    };
  });
}

const decodeSub = (authorization) => {
  const match = /^Bearer (.+)$/.exec(authorization ?? '');
  if (!match) return undefined;
  const [, payload] = match[1].split('.');
  if (!payload) return undefined;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof claims.sub === 'string' ? claims.sub : undefined;
  } catch {
    return undefined;
  }
};

const readBody = async (request) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
};

const etagOf = (text) => `"${createHash('sha1').update(text).digest('hex').slice(0, 16)}"`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const sendJson = (response, status, body) => {
  const text = JSON.stringify(body);
  response.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(text),
  });
  response.end(text);
};

/** Bucket id for a user: deterministic and distinct per `sub`. */
export const bucketFor = (sub) => `bucket-${sub}`;

/**
 * @param {Partial<typeof DEFAULT_OPTIONS>} [overrides]
 */
export function createStubDialCore(overrides = {}) {
  const options = { ...DEFAULT_OPTIONS, ...overrides };
  const deployments = buildDeploymentFixtures(options.deploymentCount);
  const conversations = new Map();

  const state = {
    /** Counts by call class. */
    totals: emptyTotals(),
    /** `user -> filter -> count` of deployment lookups. */
    lookups: new Map(),
    /** Requests nothing handled: path and method, plus the user. */
    unexpected: [],
    /** Streams currently open and the peak seen, for the concurrency report. */
    activeStreams: 0,
    peakStreams: 0,
    /** Per-stream time to first content token as Core emitted it, in milliseconds. */
    firstTokenMs: [],
  };

  function emptyTotals() {
    return Object.fromEntries(Object.values(CALL_CLASS).map((value) => [value, 0]));
  }

  const count = (callClass) => {
    state.totals[callClass] += 1;
  };

  const countLookup = (sub, filter) => {
    count(CALL_CLASS.DeploymentLookup);
    const perUser = state.lookups.get(sub) ?? new Map();
    perUser.set(filter, (perUser.get(filter) ?? 0) + 1);
    state.lookups.set(sub, perUser);
  };

  const userConfigFor = () => ({
    deployments: { installed: [...options.installedDeploymentIds] },
    toolsets: { installed: [] },
    legacyMigrationDone: true,
  });

  async function streamCompletion(request, response) {
    count(CALL_CLASS.Generation);
    await readBody(request);
    state.activeStreams += 1;
    state.peakStreams = Math.max(state.peakStreams, state.activeStreams);
    const startedAt = performance.now();
    let closed = false;
    response.on('close', () => {
      closed = true;
    });
    response.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
    });
    try {
      for (let index = 0; index < options.tokens.length && !closed; index += 1) {
        await sleep(options.tokenDelayMs);
        if (closed) break;
        if (index === 0) state.firstTokenMs.push(performance.now() - startedAt);
        const chunk = {
          id: 'chatcmpl-stub',
          object: 'chat.completion.chunk',
          choices: [{ index: 0, delta: { content: options.tokens[index] } }],
        };
        response.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }
      if (!closed) {
        response.write(
          `data: ${JSON.stringify({
            id: 'chatcmpl-stub',
            object: 'chat.completion.chunk',
            choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
            usage: { prompt_tokens: 8, completion_tokens: options.tokens.length, total_tokens: 8 + options.tokens.length },
          })}\n\n`,
        );
        response.write('data: [DONE]\n\n');
        response.end();
      }
    } finally {
      state.activeStreams -= 1;
    }
  }

  async function handle(request, response) {
    const url = new URL(request.url ?? '/', 'http://stub');
    const { pathname } = url;
    const method = request.method ?? 'GET';
    const sub = decodeSub(request.headers.authorization) ?? 'anonymous';
    options.log?.(method, `${pathname}${url.search}`);

    if (method === 'GET' && pathname === '/__stub/health') {
      return sendJson(response, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/v1/bucket') {
      count(CALL_CLASS.Enrichment);
      await sleep(options.callDelayMs);
      return sendJson(response, 200, { bucket: bucketFor(sub), appdata: `appdata-${sub}` });
    }

    if (method === 'GET' && pathname === '/v1/deployments') {
      const filter = url.searchParams.get('interface_type') ?? '';
      countLookup(sub, filter);
      await sleep(options.lookupDelayMs);
      const wanted = filter ? new Set(filter.split(',')) : undefined;
      const items = wanted
        ? deployments.filter((item) => item.interfaces.some((iface) => wanted.has(iface)))
        : deployments;
      return sendJson(response, 200, items);
    }

    if (method === 'POST' && pathname === '/v1/ops/resource/share/list') {
      count(CALL_CLASS.Enrichment);
      await readBody(request);
      await sleep(options.callDelayMs);
      return sendJson(response, 200, {
        resources: options.sharedApplicationUrls.map((resourceUrl, index) => ({
          url: resourceUrl,
          permissions: index === 0 ? ['READ', 'WRITE'] : ['READ'],
        })),
      });
    }

    if (method === 'GET' && pathname.startsWith('/v1/files/')) {
      count(CALL_CLASS.Enrichment);
      await sleep(options.callDelayMs);
      if (pathname.endsWith('/.client_data/.user-config.json')) {
        return sendJson(response, 200, userConfigFor());
      }
      response.writeHead(404);
      return response.end();
    }

    const modelLookup = /^\/openai\/(?:models|deployments)\/([^/]+)$/.exec(pathname);
    if (method === 'GET' && modelLookup) {
      count(CALL_CLASS.Generation);
      await sleep(options.callDelayMs);
      return sendJson(response, 200, {
        id: modelLookup[1],
        object: 'model',
        display_name: modelLookup[1],
        interfaces: ['chat'],
        features: { rate: true, tokenize: true, truncate_prompt: false, system_prompt: true },
      });
    }

    const deploymentCompletion = /^\/openai\/deployments\/[^/]+\/chat\/completions$/.exec(pathname);
    if (method === 'POST' && deploymentCompletion) {
      return streamCompletion(request, response);
    }

    const conversationPath = /^\/v1\/conversations\/(.+)$/.exec(pathname);
    if (conversationPath && (method === 'GET' || method === 'PUT' || method === 'DELETE')) {
      count(CALL_CLASS.Persistence);
      await sleep(options.callDelayMs);
      const key = conversationPath[1];
      if (method === 'PUT') {
        const written = (await readBody(request)).toString('utf8');
        conversations.set(key, written);
        const body = JSON.stringify({ url: `conversations/${key}`, nodeType: 'ITEM', resourceType: 'CONVERSATION' });
        response.writeHead(200, { 'content-type': 'application/json', etag: etagOf(written), 'content-length': Buffer.byteLength(body) });
        return response.end(body);
      }
      if (method === 'DELETE') {
        conversations.delete(key);
        response.writeHead(200);
        return response.end();
      }
      const stored = conversations.get(key);
      if (stored === undefined) {
        response.writeHead(404);
        return response.end();
      }
      response.writeHead(200, { 'content-type': 'application/json', etag: etagOf(stored) });
      return response.end(stored);
    }

    const metadataPath = /^\/v1\/metadata\/conversations\/(.+)$/.exec(pathname);
    if (method === 'GET' && metadataPath) {
      count(CALL_CLASS.Persistence);
      await sleep(options.callDelayMs);
      if (!conversations.has(metadataPath[1])) {
        response.writeHead(404);
        return response.end();
      }
      return sendJson(response, 200, { url: metadataPath[1], nodeType: 'ITEM', resourceType: 'CONVERSATION' });
    }

    state.unexpected.push({ method, path: `${pathname}${url.search}`, user: sub });
    await readBody(request);
    return sendJson(response, 501, { error: { message: `Unexpected stub call ${method} ${pathname}` } });
  }

  const server = createServer((request, response) => {
    handle(request, response).catch((error) => {
      state.unexpected.push({ method: request.method, path: request.url, error: String(error) });
      if (!response.headersSent) sendJson(response, 500, { error: { message: String(error) } });
      else response.destroy();
    });
  });
  server.keepAliveTimeout = 30_000;

  return {
    options,
    deployments,
    /** Seeds a conversation so the first completion finds it. */
    seedConversation(key, value) {
      conversations.set(key, typeof value === 'string' ? value : JSON.stringify(value));
    },
    async listen(port = 0, host = '127.0.0.1') {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, resolve);
      });
      return `http://${host}:${server.address().port}`;
    },
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
    /** A plain snapshot: totals, per-user and per-filter lookups, peak streams and unexpected calls. */
    snapshot() {
      return {
        totals: { ...state.totals },
        lookups: Object.fromEntries(
          [...state.lookups].map(([user, filters]) => [user, Object.fromEntries(filters)]),
        ),
        peakStreams: state.peakStreams,
        firstTokenMs: [...state.firstTokenMs],
        unexpected: [...state.unexpected],
      };
    },
    /** Lookups recorded for one user and filter. */
    lookupsFor(user, filter = '') {
      return state.lookups.get(user)?.get(filter) ?? 0;
    },
    reset() {
      state.totals = emptyTotals();
      state.lookups = new Map();
      state.unexpected = [];
      state.peakStreams = 0;
      state.firstTokenMs = [];
    },
    /**
     * Fails on any call nothing handled, and, when `expected` lists call classes, on a class that
     * made no call at all (a missing call is as wrong as an unexpected one).
     */
    assertClean({ expected = [] } = {}) {
      if (state.unexpected.length > 0) {
        const list = state.unexpected.map((call) => `${call.method} ${call.path}`).join(', ');
        throw new Error(`Unexpected DIAL Core calls: ${list}`);
      }
      const missing = expected.filter((callClass) => state.totals[callClass] === 0);
      if (missing.length > 0) {
        throw new Error(`Expected DIAL Core calls never happened: ${missing.join(', ')}`);
      }
    },
  };
}

/** Unsigned JWT-shaped bearer token carrying only `sub`, for direct stub requests. */
export const unsignedToken = (sub) =>
  `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.`;

if (import.meta.url === `file://${process.argv[1]?.replaceAll('\\', '/')}` || process.argv[1]?.endsWith('stub-dial-core.mjs')) {
  const stub = createStubDialCore();
  const port = Number(process.env.STUB_PORT ?? 0);
  const url = await stub.listen(port);
  process.stdout.write(`DIAL Core stub listening on ${url}\n`);
}
