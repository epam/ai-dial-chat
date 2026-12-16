import type {
  AnalyticsComponents,
  SDKResponse,
} from '@epam/ai-dial-typescript-sdk';
import {
  BadGatewayException,
  ForbiddenException,
  HttpException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getBearerAuthHeaders } from '../../common/utils/auth-header';
import {
  RequestTimingState,
  requestTimingStorage,
} from '../../telemetry/request-timing-state';
import {
  initializeUpstreamRequestTiming,
  stopUpstreamRequestTiming,
} from '../../telemetry/upstream-request-timing';
import {
  DialAnalyticsClientService,
  EXPECTED_STATUS_HEADER,
} from '../dial-analytics-client.service';
import { describeDialAnalyticsFailure } from '../dial-analytics-failure';
import {
  handleDialAnalyticsFailure,
  readDialAnalyticsData,
} from '../dial-analytics-result';
import {
  type FakeAnalyticsServer,
  type FakeResponse,
  refusedAnalyticsUrl,
  startFakeAnalytics,
} from './fake-analytics.server';

type StructuredQuery = AnalyticsComponents['schemas']['StructuredQuery'];

const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

const TOKEN = 'secret-session-token';
const QUERY: StructuredQuery = { entity: 'dial_usage_log', mode: 'aggregate' };

/*
 * ConfigService reads process.env before its constructor config, so the URL
 * is stubbed there and the timeout is unset there and given as the number the
 * validated env yields.
 */
const buildService = (url: string | undefined, timeoutMs = 1000) => {
  vi.stubEnv('ANALYTICS_URL', url ?? '');
  vi.stubEnv('ANALYTICS_TIMEOUT_MS', undefined);
  return new DialAnalyticsClientService(
    new ConfigService({ ANALYTICS_TIMEOUT_MS: timeoutMs }),
  );
};

/* The call-site shape usage-history uses: one SDK call, then the shared helpers. */
const run = async <TData, TError>(
  call: () => Promise<SDKResponse<TData, TError>>,
): Promise<NonNullable<TData>> => {
  try {
    return readDialAnalyticsData(await call());
  } catch (error) {
    return handleDialAnalyticsFailure(error);
  }
};

const readSchema = (
  service: DialAnalyticsClientService,
  headers: Record<string, string> = getBearerAuthHeaders(TOKEN),
) => run(() => service.client.getEntitySchema('dial_usage_log', { headers }));

const executeQuery = (
  service: DialAnalyticsClientService,
  signal?: AbortSignal,
) =>
  run(() =>
    service.client.executeQuery({
      body: QUERY,
      headers: getBearerAuthHeaders(TOKEN),
      signal,
    }),
  );

const spyOnLogs = () =>
  (['log', 'debug', 'warn', 'error', 'verbose'] as const).map((level) =>
    vi.spyOn(Logger.prototype, level).mockImplementation(() => undefined),
  );

const LOG_LEVELS = ['log', 'debug', 'warn', 'error', 'verbose'] as const;

interface LogLine {
  level: (typeof LOG_LEVELS)[number];
  message: string;
}

/* Every log call, with its level, and only the transport's own lines. */
const captureLogs = () => {
  const spies = spyOnLogs();
  const all = (): LogLine[] =>
    LOG_LEVELS.flatMap((level, index) =>
      spies[index].mock.calls.map(([message]) => ({
        level,
        message: String(message),
      })),
    );
  return {
    all,
    transport: () =>
      all().filter(({ message }) => message.startsWith('DIAL Analytics ')),
    text: () => JSON.stringify(spies.flatMap((spy) => spy.mock.calls)),
  };
};

const HTML_PAGE =
  `<html><body>Gateway says hi to ${TOKEN}</body></html>`.padEnd(1234, ' ');

describe('DialAnalyticsClientService', () => {
  let analytics: FakeAnalyticsServer;

  beforeEach(async () => {
    analytics = await startFakeAnalytics(() => ({
      status: 200,
      body: { rows: [] },
    }));
  });

  afterEach(async () => {
    stopUpstreamRequestTiming();
    await analytics.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('reports not configured, with no client, when ANALYTICS_URL is unset', () => {
    const unconfigured = buildService(undefined);

    expect(unconfigured.isConfigured).toBe(false);
    expect(() => unconfigured.client).toThrow(/ANALYTICS_URL/);
    expect(buildService(analytics.url).isConfigured).toBe(true);
  });

  it('sends only the bearer token to the fixed schema and query paths', async () => {
    const service = buildService(analytics.url);

    await readSchema(service);
    await executeQuery(service);

    expect(analytics.requests.map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET /v1/queries/entities/schema/dial_usage_log',
      'POST /v1/queries/execute',
    ]);
    for (const recorded of analytics.requests) {
      expect(recorded.headers.authorization).toBe(`Bearer ${TOKEN}`);
      expect(recorded.headers['api-key']).toBeUndefined();
      expect(recorded.headers.cookie).toBeUndefined();
    }
  });

  it('sends the Chat product User-Agent once and asks for JSON', async () => {
    vi.stubEnv('CHAT_VERSION', '2026.08.25-a1b2c3d');
    const service = buildService(analytics.url);

    await readSchema(service);

    expect(analytics.requests[0].headers['user-agent']).toBe(
      'ai-dial-chat/2026.08.25-a1b2c3d',
    );
    expect(analytics.requests[0].headers.accept).toBe('application/json');
  });

  it('posts the query document unchanged as JSON and returns the parsed body', async () => {
    const service = buildService(analytics.url);

    await expect(executeQuery(service)).resolves.toEqual({ rows: [] });

    expect(analytics.requests).toHaveLength(1);
    expect(analytics.requests[0]).toMatchObject({
      method: 'POST',
      path: '/v1/queries/execute',
      body: QUERY,
    });
    expect(analytics.requests[0].headers['content-type']).toBe(
      'application/json',
    );
  });

  it('keeps a path prefix of the base URL', async () => {
    const service = buildService(`${analytics.url}/analytics/`);

    await executeQuery(service);

    expect(analytics.requests[0].path).toBe('/analytics/v1/queries/execute');
  });

  it.each([
    [401, UnauthorizedException],
    [403, ForbiddenException],
    [404, NotFoundException],
    [500, BadGatewayException],
    [503, BadGatewayException],
  ])(
    'throws the shared mapping for ADAS %i, without retrying',
    async (status, exception) => {
      analytics.setHandler(() => ({
        status,
        body: { message: `internal detail with ${TOKEN}` },
      }));
      const service = buildService(analytics.url);

      const error = await executeQuery(service).catch(
        (failure: unknown) => failure,
      );

      expect(error).toBeInstanceOf(exception);
      expect(describeDialAnalyticsFailure(error)).toBe(
        `DIAL Analytics answered ${status}`,
      );
      expect(analytics.requests).toHaveLength(1);
    },
  );

  describe('failure reasons', () => {
    it.each<[string, FakeResponse, string]>([
      ['no answer in time', { hang: true }, 'DIAL Analytics timed out'],
      [
        'a body that stalls past the timeout',
        { status: 200, stallBody: true },
        'DIAL Analytics timed out',
      ],
      [
        'a reset before any answer',
        { resetConnection: true },
        'DIAL Analytics was unreachable',
      ],
      [
        'a reset in the middle of a 200 body',
        { status: 200, resetBody: true },
        'DIAL Analytics was unreachable',
      ],
      [
        'an HTML 200',
        {
          status: 200,
          rawBody: HTML_PAGE,
          headers: { 'Content-Type': 'text/html' },
        },
        'DIAL Analytics answered an unreadable body',
      ],
      [
        'an empty 200',
        { status: 200, body: undefined },
        'DIAL Analytics answered an unreadable body',
      ],
      [
        'a JSON null 200',
        { status: 200, body: null },
        'DIAL Analytics answered an unreadable body',
      ],
    ])(
      'keeps ServiceUnavailableException and names %s without a 503',
      async (_label, response, phrase) => {
        spyOnLogs();
        analytics.setHandler(() => response);
        const service = buildService(analytics.url, 300);

        const error = await executeQuery(service).catch(
          (failure: unknown) => failure,
        );

        expect(error).toBeInstanceOf(ServiceUnavailableException);
        const described = describeDialAnalyticsFailure(error);
        expect(described).toBe(phrase);
        expect(described).not.toContain('503');
        expect(described).not.toContain('Exception');
      },
    );

    it('names a refused connection as unreachable', async () => {
      spyOnLogs();
      const service = buildService(await refusedAnalyticsUrl());

      const error = await executeQuery(service).catch(
        (failure: unknown) => failure,
      );

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(describeDialAnalyticsFailure(error)).toBe(
        'DIAL Analytics was unreachable',
      );
    });

    it("names the caller's own abort, keeping the timed-out message", async () => {
      spyOnLogs();
      analytics.setHandler(() => ({ hang: true }));
      const service = buildService(analytics.url, 5000);
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 20);

      const error = await executeQuery(service, controller.signal).catch(
        (failure: unknown) => failure,
      );

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as HttpException).message).toBe(
        'DIAL Analytics request timed out',
      );
      expect(describeDialAnalyticsFailure(error)).toBe(
        'DIAL Analytics call was aborted by the caller',
      );
    });

    it("names the caller's abort as the transport saw it, whatever reason the caller gave", async () => {
      spyOnLogs();
      analytics.setHandler(() => ({ hang: true }));
      const service = buildService(analytics.url, 5000);
      const controller = new AbortController();
      setTimeout(() => controller.abort(new Error('client went away')), 20);

      const error = await executeQuery(service, controller.signal).catch(
        (failure: unknown) => failure,
      );

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(describeDialAnalyticsFailure(error)).toBe(
        'DIAL Analytics call was aborted by the caller',
      );
    });

    it('names an unexpected error by its name', () => {
      const error = (() => {
        try {
          return handleDialAnalyticsFailure(new RangeError('a defect'));
        } catch (failure) {
          return failure;
        }
      })();

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(describeDialAnalyticsFailure(error)).toBe(
        'DIAL Analytics call failed with RangeError',
      );
    });
  });

  it('does not follow a redirect with the token and reports the raw ADAS status', async () => {
    const [, , warn] = spyOnLogs();
    analytics.setHandler((recorded) =>
      recorded.path === '/v1/queries/execute'
        ? { status: 302, headers: { Location: `${analytics.url}/elsewhere` } }
        : { status: 200, body: { rows: [] } },
    );
    const service = buildService(analytics.url);

    await expect(executeQuery(service)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
    expect(analytics.requests.map((r) => r.path)).toEqual([
      '/v1/queries/execute',
    ]);
    expect(JSON.stringify(warn.mock.calls)).toContain(
      'POST /v1/queries/execute answered 302',
    );
  });

  it('logs the raw ADAS status even when the mapped exception differs', async () => {
    const [, , warn] = spyOnLogs();
    analytics.setHandler(() => ({ status: 503 }));
    const service = buildService(analytics.url);

    await expect(executeQuery(service)).rejects.toBeInstanceOf(
      BadGatewayException,
    );
    expect(JSON.stringify(warn.mock.calls)).toContain('answered 503');
  });

  it('throws ServiceUnavailableException when ADAS does not answer within the timeout', async () => {
    analytics.setHandler(() => ({ hang: true }));
    const service = buildService(analytics.url, 1000);

    await expect(executeQuery(service)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(analytics.requests).toHaveLength(1);
  });

  it('throws ServiceUnavailableException when the body stalls past the timeout', async () => {
    analytics.setHandler(() => ({ status: 200, stallBody: true }));
    const service = buildService(analytics.url, 1000);

    await expect(executeQuery(service)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('throws ServiceUnavailableException when the connection is refused', async () => {
    const refusedUrl = analytics.url;
    await analytics.close();
    analytics = await startFakeAnalytics();
    const service = buildService(refusedUrl);

    await expect(executeQuery(service)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it.each([
    ['an empty body', undefined],
    ['a JSON null', null],
  ])('throws ServiceUnavailableException for %s', async (_label, body) => {
    analytics.setHandler(() => ({ status: 200, body }));
    const service = buildService(analytics.url);

    await expect(executeQuery(service)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('throws ServiceUnavailableException for a body that is not JSON', async () => {
    analytics.setHandler(() => ({ status: 200, rawBody: 'not json' }));
    const service = buildService(analytics.url);

    await expect(executeQuery(service)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('never logs the token or the ADAS error body', async () => {
    const spies = spyOnLogs();
    analytics.setHandler(() => ({
      status: 403,
      body: { message: `denied for ${TOKEN}` },
    }));
    const service = buildService(analytics.url);

    await expect(readSchema(service)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    analytics.setHandler(() => ({ status: 200, body: { rows: [] } }));
    await executeQuery(service);

    const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain('denied for');
  });

  it('never names DIAL Core for an ADAS failure, in logs or exception messages', async () => {
    const spies = spyOnLogs();
    const failures: unknown[] = [];
    for (const response of [
      { status: 400 },
      { status: 403 },
      { status: 500 },
      { status: 302 },
      { hang: true },
      { status: 200, body: undefined },
      { status: 200, rawBody: 'not json' },
    ]) {
      analytics.setHandler(() => response);
      await executeQuery(buildService(analytics.url)).catch(
        (error: unknown) => {
          failures.push(error);
        },
      );
    }

    expect(failures).toHaveLength(7);
    const messages = JSON.stringify(
      failures.map((error) =>
        error instanceof HttpException ? error.getResponse() : String(error),
      ),
    );
    expect(messages).not.toContain('DIAL Core');
    expect(messages).toContain('DIAL Analytics');
    expect(
      JSON.stringify(spies.flatMap((spy) => spy.mock.calls)),
    ).not.toContain('DIAL Core');
  });
  it('keeps an Accept header the call sets itself', async () => {
    const service = buildService(analytics.url);

    await readSchema(service, {
      ...getBearerAuthHeaders(TOKEN),
      Accept: 'text/csv',
    });

    expect(analytics.requests[0].headers.accept).toBe('text/csv');
  });

  it("aborts with the caller's own signal before the timeout", async () => {
    analytics.setHandler(() => ({ hang: true }));
    const service = buildService(analytics.url, 5000);
    const controller = new AbortController();
    const startedAt = Date.now();
    setTimeout(() => controller.abort(), 50);

    await expect(
      executeQuery(service, controller.signal),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(Date.now() - startedAt).toBeLessThan(2000);
  });

  it('discards an ADAS error body unread', async () => {
    analytics.setHandler(() => ({
      status: 403,
      body: { message: `internal detail with ${TOKEN}` },
    }));
    const service = buildService(analytics.url);

    const result = await service.client.executeQuery({
      body: QUERY,
      headers: getBearerAuthHeaders(TOKEN),
    });

    expect(result.response.status).toBe(403);
    expect(JSON.stringify(result.error ?? null)).not.toContain(
      'internal detail',
    );
  });

  /* Runs one call inside a monitored request, then waits before settling. */
  const timeCall = async (call: () => Promise<unknown>, waitAfterMs = 0) => {
    initializeUpstreamRequestTiming();
    const timing = new RequestTimingState();
    await requestTimingStorage.run(timing, async () => {
      await call().catch(() => undefined);
      await pause(waitAfterMs);
    });
    return timing.settle();
  };

  it('counts an ADAS call as Analytics time and not as DIAL Core time', async () => {
    analytics.setHandler(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve({ status: 200, body: { rows: [] } }), 50);
        }),
    );
    const service = buildService(analytics.url);

    const phases = await timeCall(() => executeQuery(service));

    expect(phases.core).toBe(0);
    expect(phases.analytics).toBeGreaterThanOrEqual(0.04);
    expect(phases.chat).toBeCloseTo(phases.total - phases.analytics, 10);
  });

  it('ends the Analytics interval when a failed call cancels its unfinished error body', async () => {
    spyOnLogs();
    analytics.setHandler(() => ({ status: 500, stallBody: true }));
    const service = buildService(analytics.url, 5000);

    const phases = await timeCall(() => executeQuery(service), 150);

    expect(phases.total).toBeGreaterThanOrEqual(0.15);
    expect(phases.analytics).toBeGreaterThan(0);
    expect(phases.analytics).toBeLessThan(0.1);
  });

  it('ends the Analytics interval when ANALYTICS_TIMEOUT_MS aborts the call', async () => {
    spyOnLogs();
    analytics.setHandler(() => ({ hang: true }));
    const service = buildService(analytics.url, 100);

    const phases = await timeCall(() => executeQuery(service), 150);

    expect(phases.analytics).toBeGreaterThanOrEqual(0.09);
    expect(phases.analytics).toBeLessThan(0.2);
    expect(phases.total).toBeGreaterThanOrEqual(0.24);
  });

  it('ends the Analytics interval of an unfollowed redirect', async () => {
    spyOnLogs();
    analytics.setHandler(() => ({
      status: 302,
      headers: { Location: `${analytics.url}/elsewhere` },
    }));
    const service = buildService(analytics.url);

    const phases = await timeCall(() => executeQuery(service), 150);

    expect(analytics.requests).toHaveLength(1);
    expect(phases.analytics).toBeGreaterThan(0);
    expect(phases.analytics).toBeLessThan(0.1);
  });
  describe('outcome logging', () => {
    const EXECUTE = 'DIAL Analytics POST /v1/queries/execute';
    const HOURLY_SCHEMA =
      'DIAL Analytics GET /v1/queries/entities/schema/user_usage_hourly';

    /* A schema read of an optional entity that names `404` as expected. */
    const readOptionalSchema = (service: DialAnalyticsClientService) =>
      run(() =>
        service.client.getEntitySchema('user_usage_hourly', {
          headers: {
            ...getBearerAuthHeaders(TOKEN),
            [EXPECTED_STATUS_HEADER]: '404',
          },
        }),
      );

    it('logs a status the call expects at debug and maps it as before', async () => {
      const logs = captureLogs();
      analytics.setHandler(() => ({ status: 404 }));
      const service = buildService(analytics.url);

      await expect(readOptionalSchema(service)).rejects.toBeInstanceOf(
        NotFoundException,
      );

      expect(logs.transport()).toEqual([
        {
          level: 'debug',
          message: expect.stringMatching(
            new RegExp(`^${HOURLY_SCHEMA} answered 404 in \\d+ms$`),
          ),
        },
      ]);
    });

    it('still logs a status the call does not expect at warn', async () => {
      const logs = captureLogs();
      analytics.setHandler(() => ({ status: 503 }));
      const service = buildService(analytics.url);

      await expect(readOptionalSchema(service)).rejects.toBeInstanceOf(
        HttpException,
      );

      expect(logs.transport()).toEqual([
        {
          level: 'warn',
          message: expect.stringMatching(
            new RegExp(`^${HOURLY_SCHEMA} answered 503 in \\d+ms$`),
          ),
        },
      ]);
    });

    it('never sends the expected-status marker to ADAS', async () => {
      analytics.setHandler(() => ({ status: 404 }));
      const service = buildService(analytics.url);

      await expect(readOptionalSchema(service)).rejects.toBeInstanceOf(
        NotFoundException,
      );

      expect(analytics.requests).toHaveLength(1);
      expect(Object.keys(analytics.requests[0].headers)).not.toContain(
        EXPECTED_STATUS_HEADER.toLowerCase(),
      );
      expect(analytics.requests[0].headers.authorization).toBe(
        `Bearer ${TOKEN}`,
      );
    });

    it('logs one debug line once the body of a successful call is read', async () => {
      const logs = captureLogs();
      const service = buildService(analytics.url);

      await expect(executeQuery(service)).resolves.toEqual({ rows: [] });

      expect(logs.transport()).toEqual([
        {
          level: 'debug',
          message: expect.stringMatching(
            new RegExp(`^${EXECUTE} answered 200 in \\d+ms$`),
          ),
        },
      ]);
    });

    it('logs a refused connection with its cause code', async () => {
      const logs = captureLogs();
      const service = buildService(await refusedAnalyticsUrl());

      await expect(executeQuery(service)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );

      expect(logs.transport()).toEqual([
        {
          level: 'warn',
          message: expect.stringMatching(
            new RegExp(
              `^${EXECUTE} failed after \\d+ms: TypeError: fetch failed \\[cause=ECONNREFUSED`,
            ),
          ),
        },
      ]);
    });

    it('logs a connection reset before any answer with its cause code', async () => {
      const logs = captureLogs();
      analytics.setHandler(() => ({ resetConnection: true }));
      const service = buildService(analytics.url);

      await expect(executeQuery(service)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );

      expect(logs.transport()).toEqual([
        {
          level: 'warn',
          message: expect.stringMatching(
            new RegExp(
              `^${EXECUTE} failed after \\d+ms: TypeError: fetch failed \\[cause=ECONNRESET`,
            ),
          ),
        },
      ]);
    });

    it('logs a call that gets no answer within the timeout', async () => {
      const logs = captureLogs();
      analytics.setHandler(() => ({ hang: true }));
      const service = buildService(analytics.url, 300);

      await expect(executeQuery(service)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );

      expect(logs.transport()).toEqual([
        {
          level: 'warn',
          message: expect.stringMatching(
            new RegExp(`^${EXECUTE} timed out after \\d+ms$`),
          ),
        },
      ]);
    });

    it('logs a body that stalls past the timeout after a 200', async () => {
      const logs = captureLogs();
      analytics.setHandler(() => ({ status: 200, stallBody: true }));
      const service = buildService(analytics.url, 300);

      await expect(executeQuery(service)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );

      expect(logs.transport()).toEqual([
        {
          level: 'warn',
          message: expect.stringMatching(
            new RegExp(
              `^${EXECUTE} answered 200 but its body timed out after \\d+ms$`,
            ),
          ),
        },
      ]);
    });

    it('logs a connection reset in the middle of a 200 body', async () => {
      const logs = captureLogs();
      analytics.setHandler(() => ({ status: 200, resetBody: true }));
      const service = buildService(analytics.url);

      await expect(executeQuery(service)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );

      expect(logs.transport()).toEqual([
        {
          level: 'warn',
          message: expect.stringMatching(
            new RegExp(
              `^${EXECUTE} answered 200 but its body failed after \\d+ms: TypeError: terminated \\[cause=`,
            ),
          ),
        },
      ]);
    });

    it("logs the caller's own abort at debug only", async () => {
      const logs = captureLogs();
      analytics.setHandler(() => ({ hang: true }));
      const service = buildService(analytics.url, 5000);
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 50);

      await expect(
        executeQuery(service, controller.signal),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);

      expect(logs.transport()).toEqual([
        {
          level: 'debug',
          message: expect.stringMatching(
            new RegExp(`^${EXECUTE} aborted by the caller after \\d+ms$`),
          ),
        },
      ]);
    });

    it.each([
      [
        'an ingress HTML page',
        {
          status: 200,
          rawBody: HTML_PAGE,
          headers: { 'Content-Type': 'text/html' },
        },
        'Content-Type text/html, 1234 bytes',
      ],
      [
        'an empty body',
        { status: 200, body: undefined },
        'Content-Type application/json, 0 bytes',
      ],
      [
        'a JSON null',
        { status: 200, body: null },
        'Content-Type application/json, 4 bytes',
      ],
      [
        'a truncated JSON body',
        { status: 200, rawBody: '{"rows":[' },
        'Content-Type application/json, 9 bytes',
      ],
    ])(
      'logs a 2xx answer with %s as unreadable, without its content',
      async (_label, response, details) => {
        const logs = captureLogs();
        analytics.setHandler(() => response);
        const service = buildService(analytics.url);

        await expect(executeQuery(service)).rejects.toBeInstanceOf(
          ServiceUnavailableException,
        );

        expect(logs.transport()).toEqual([
          {
            level: 'warn',
            message: expect.stringMatching(
              new RegExp(
                `^${EXECUTE} answered 200 with an unreadable body in \\d+ms \\(${details}\\)$`,
              ),
            ),
          },
        ]);
        expect(logs.text()).not.toContain('Gateway says hi');
        expect(logs.text()).not.toContain('rows');
      },
    );

    it('leaves the body of a call that negotiates its own type unread', async () => {
      const logs = captureLogs();
      analytics.setHandler(() => ({ status: 200, stallBody: true }));
      const service = buildService(analytics.url, 300);

      await expect(
        readSchema(service, {
          ...getBearerAuthHeaders(TOKEN),
          Accept: 'text/csv',
        }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);

      /* Logged when the headers arrived; the stalled body is the caller's. */
      expect(logs.transport()).toEqual([
        {
          level: 'debug',
          message: expect.stringMatching(
            /^DIAL Analytics GET \/v1\/queries\/entities\/schema\/dial_usage_log answered 200 in \d+ms$/,
          ),
        },
      ]);
    });

    it('logs a 204 as answered, with no body to read', async () => {
      const logs = captureLogs();
      analytics.setHandler(() => ({ status: 204 }));
      const service = buildService(analytics.url);

      const result = await service.client.executeQuery({
        body: QUERY,
        headers: getBearerAuthHeaders(TOKEN),
      });

      expect(result.response.status).toBe(204);
      expect(logs.transport()).toEqual([
        {
          level: 'debug',
          message: expect.stringMatching(
            new RegExp(`^${EXECUTE} answered 204 in \\d+ms$`),
          ),
        },
      ]);
    });

    it('never logs the query string of a call', async () => {
      const logs = captureLogs();
      const service = buildService(analytics.url);

      await service.client.listDataSyncFailures({
        params: { query: { reason: TOKEN, limit: '5' } },
        headers: getBearerAuthHeaders(TOKEN),
      });

      expect(analytics.requests[0].path).toContain(`reason=${TOKEN}`);
      const [line] = logs.transport();
      expect(line.message).toMatch(
        /^DIAL Analytics GET \/v1\/[^ ?]+ answered 200 in \d+ms$/,
      );
      expect(logs.text()).not.toContain(TOKEN);
      expect(logs.text()).not.toContain('limit');
    });

    it('writes exactly one line per failed call and never the token or a body', async () => {
      const logs = captureLogs();
      const failures: [string, FakeResponse][] = [
        ['a reset', { resetConnection: true }],
        ['no answer', { hang: true }],
        [
          'an error body',
          { status: 403, body: { message: `denied ${TOKEN}` } },
        ],
        ['a server error body', { status: 503, rawBody: `oops ${TOKEN}` }],
        [
          'an HTML 200',
          {
            status: 200,
            rawBody: HTML_PAGE,
            headers: { 'Content-Type': 'text/html' },
          },
        ],
        ['a stalled 200 body', { status: 200, stallBody: true }],
        ['a reset 200 body', { status: 200, resetBody: true }],
      ];

      for (const [, response] of failures) {
        analytics.setHandler(() => response);
        await executeQuery(buildService(analytics.url, 300)).catch(
          () => undefined,
        );
      }
      const controller = new AbortController();
      analytics.setHandler(() => ({ hang: true }));
      setTimeout(() => controller.abort(), 20);
      await executeQuery(
        buildService(analytics.url, 5000),
        controller.signal,
      ).catch(() => undefined);
      await executeQuery(buildService(await refusedAnalyticsUrl())).catch(
        () => undefined,
      );

      expect(logs.transport()).toHaveLength(failures.length + 2);
      const logged = logs.text();
      expect(logged).not.toContain(TOKEN);
      expect(logged).not.toContain('denied');
      expect(logged).not.toContain('oops');
      expect(logged).not.toContain('Gateway says hi');
      /* The query document. */
      expect(logged).not.toContain('aggregate');
    });
  });
});
