import { type INestApplication, Logger, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { metrics } from '@opentelemetry/api';
import {
  MeterProvider,
  MetricReader,
  type MetricData,
} from '@opentelemetry/sdk-metrics';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DialAnalyticsClientService } from '../../dial/dial-analytics-client.service';
import {
  type FakeAnalyticsServer,
  type FakeResponse,
  type RecordedRequest,
  startFakeAnalytics,
} from '../../dial/tests/fake-analytics.server';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsModelCall } from '../types/usage-sessions-model-call';
import { UsageSessionsSort } from '../types/usage-sessions-sort';
import { UsageSessionsSource } from '../types/usage-sessions-source';
import { resolveUsageWindow } from '../usage-period';
import {
  encodeSessionsCursor,
  sessionsCursorScope,
} from '../usage-sessions-cursor';
import { UsageSessionsService } from '../usage-sessions.service';
import { UserUsageSessionsController } from '../user-usage-sessions.controller';

class TestMetricReader extends MetricReader {
  protected async onForceFlush(): Promise<void> {
    /* Tests collect in-memory data directly. */
  }

  protected async onShutdown(): Promise<void> {
    /* No external resources. */
  }
}

const SESSIONS_PATH = '/api/v1/user/usage/sessions';
const ADAS_DELAY_MS = 50;

const delayed = (response: FakeResponse): Promise<FakeResponse> =>
  new Promise((resolve) => {
    setTimeout(() => resolve(response), ADAS_DELAY_MS);
  });

/* One session, listed, so the MCP count is sent as a third step. */
const SESSION_ROW = {
  usage_session_id: 'session-a',
  usage_session_source: 'chat_id',
  usage_client: 'chat',
  usage_first_request: '',
  usage_latest_request: '',
  usage_turns: 1,
  usage_requests: 1,
  usage_spend: '0.1',
};

/*
 * The start of the current UTC day, as ClickHouse `toString` renders it: in
 * the `today` window of any request made after midnight.
 */
const startOfToday = (): string =>
  `${new Date().toISOString().slice(0, 10)} 00:00:00.000`;

/*
 * Every ADAS answer arrives after ADAS_DELAY_MS: the schema read of the
 * sessions rollup (404: the caller has none), the schema read of the log, then
 * the page, totals and daily queries together, then the MCP count and the one
 * day-bounds page the daily series sizes.
 */
const slowAdas = (recorded: RecordedRequest): Promise<FakeResponse> => {
  if (recorded.path === '/v1/queries/entities/schema/user_sessions_daily') {
    return delayed({ status: 404 });
  }
  if (recorded.path === '/v1/queries/entities/schema/dial_usage_log') {
    return delayed({
      status: 200,
      body: {
        fields: [
          { name: 'usage_client_identity.client_session_id' },
          { name: 'usage_client_identity.client_session_source' },
          { name: 'usage_client_identity.client_type' },
          { name: 'trace_id' },
          { name: 'deployment_price' },
          { name: 'event_kind' },
          { name: 'success' },
          { name: 'deployment' },
          { name: 'budget_outcome' },
          { name: 'mcp_method' },
        ],
      },
    });
  }
  const { group_by, select } = recorded.body as {
    group_by: string[];
    select: { as: string }[];
  };
  if (select.some((column) => column.as === 'usage_mcp_calls')) {
    return delayed({ status: 200, body: { rows: [] } });
  }
  if (group_by.join() === 'usage_day,usage_session_id') {
    const instant = startOfToday();
    return delayed({
      status: 200,
      body: {
        rows: [
          {
            usage_day: instant,
            usage_session_id: 'session-a',
            usage_first_request: instant,
            usage_latest_request: instant,
          },
        ],
      },
    });
  }
  if (group_by.join() === 'usage_day') {
    return delayed({
      status: 200,
      body: { rows: [{ usage_day: startOfToday(), usage_sessions: 1 }] },
    });
  }
  if (group_by[0] === 'usage_session_id') {
    const instant = startOfToday();
    return delayed({
      status: 200,
      body: {
        rows: [
          {
            ...SESSION_ROW,
            usage_first_request: instant,
            usage_latest_request: instant,
          },
        ],
      },
    });
  }
  return delayed({ status: 200, body: { rows: [] } });
};

describe('UserUsageSessionsController request timing (integration)', () => {
  const metricReader = new TestMetricReader();
  let meterProvider: MeterProvider;
  let analytics: FakeAnalyticsServer;
  let app: INestApplication;

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    meterProvider = new MeterProvider({ readers: [metricReader] });
    metrics.setGlobalMeterProvider(meterProvider);
    /* The meter is created at module load, after the provider is installed. */
    const { createRequestTimingMiddleware } =
      await import('../../telemetry/request-timing');

    analytics = await startFakeAnalytics(slowAdas);
    vi.stubEnv('ANALYTICS_URL', analytics.url);
    vi.stubEnv('ANALYTICS_TIMEOUT_MS', undefined);

    const module = await Test.createTestingModule({
      controllers: [UserUsageSessionsController],
      providers: [
        DialAnalyticsClientService,
        UsageSessionsService,
        {
          provide: ConfigService,
          useValue: new ConfigService({ ANALYTICS_TIMEOUT_MS: 5000 }),
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.use(
      createRequestTimingMiddleware({
        OTEL_SDK_DISABLED: 'false',
        OTEL_METRICS_EXPORTER: 'prometheus',
        OTEL_TRACES_EXPORTER: 'none',
        OTEL_LOGS_EXPORTER: 'none',
      }),
    );
    /* Stands in for the session guard, which runs after the timing middleware. */
    app.use(
      (
        req: Express.Request & { user?: unknown },
        _res: unknown,
        next: () => void,
      ) => {
        req.user = { sub: 'user-123', at: 'test-access-token', bucket: 'b' };
        next();
      },
    );
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await analytics?.close();
    await meterProvider?.shutdown();
    metrics.disable();
    const { stopUpstreamRequestTiming } =
      await import('../../telemetry/upstream-request-timing');
    stopUpstreamRequestTiming();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  const getPhases = async (): Promise<
    Record<string, { sum: number; count: number }>
  > => {
    const { resourceMetrics } = await metricReader.collect();
    return Object.fromEntries(
      resourceMetrics.scopeMetrics
        .flatMap((scope) => scope.metrics)
        .filter(
          (metric) =>
            metric.descriptor.name === 'dial.chat.http.request.phase.duration',
        )
        .flatMap<MetricData['dataPoints'][number]>(
          (metric) => metric.dataPoints,
        )
        .filter((point) => point.attributes['http.route'] === SESSIONS_PATH)
        .map((point) => {
          const value = point.value;
          if (typeof value === 'number' || !('sum' in value)) {
            throw new Error('Expected request phase histogram data');
          }
          return [
            String(point.attributes['dial.chat.http.phase']),
            { sum: value.sum ?? 0, count: value.count },
          ];
        }),
    );
  };

  it('records the two schema reads, the three parallel queries, the MCP count and the day bounds as the analytics phase and keeps them out of chat time', async () => {
    const response = await request(app.getHttpServer())
      .get(`${SESSIONS_PATH}?period=today`)
      .expect(200);
    expect(response.body).toMatchObject({
      available: true,
      sessions: [{ id: 'session-a', mcpCalls: 0 }],
      daily: [{ sessions: 1, durationMs: 0 }],
    });
    expect(analytics.requests).toHaveLength(7);

    const phases = await getPhases();
    expect(Object.keys(phases).sort()).toEqual([
      'analytics',
      'chat',
      'core',
      'total',
    ]);
    for (const phase of Object.values(phases)) {
      expect(phase.count).toBe(1);
    }
    expect(phases.core.sum).toBe(0);
    /*
     * Four sequential steps of one delay each: the two schema reads, the three
     * queries together, then the MCP count and the day bounds together. That overlap is counted once is
     * proven by the request-timing specs; no wall-clock ceiling is asserted.
     */
    expect(phases.analytics.sum).toBeGreaterThanOrEqual(
      (4 * ADAS_DELAY_MS - 15) / 1000,
    );
    expect(phases.chat.sum).toBeGreaterThanOrEqual(0);
    expect(phases.chat.sum).toBeCloseTo(
      phases.total.sum - phases.analytics.sum,
      10,
    );
  });

  /*
   * A log cursor of `period=today` that ends now: the one session of slowAdas,
   * at the start of today, is inside its window.
   */
  const laterCursor = (mcp: boolean): string => {
    const now = new Date();
    return encodeSessionsCursor({
      scope: sessionsCursorScope({
        span: { period: UsageHistoryPeriod.Today },
        from: resolveUsageWindow(UsageHistoryPeriod.Today, now).from,
        sort: UsageSessionsSort.LatestDesc,
      }),
      to: now.getTime(),
      source: UsageSessionsSource.Log,
      tokens: false,
      mcp,
      modelCall: UsageSessionsModelCall.Full,
      key: '2026-12-21 23:59:59.999',
      id: 'previous-session',
    });
  };

  it.each([
    [true, 2],
    [false, 1],
  ])(
    'records a later page with the MCP count read %s as %s sequential analytics steps and no other call',
    async (mcp, steps) => {
      const before = analytics.requests.length;
      const analyticsBefore = (await getPhases()).analytics?.sum ?? 0;

      const response = await request(app.getHttpServer())
        .get(`${SESSIONS_PATH}?period=today&cursor=${laterCursor(mcp)}`)
        .expect(200);

      expect(response.body).toMatchObject({
        available: true,
        sessions: [{ id: 'session-a' }],
      });
      expect(response.body).not.toHaveProperty('totals');
      expect(analytics.requests.slice(before)).toHaveLength(steps);
      const analyticsSum = (await getPhases()).analytics.sum - analyticsBefore;
      expect(analyticsSum).toBeGreaterThanOrEqual(
        (steps * ADAS_DELAY_MS - 15) / 1000,
      );
    },
  );
});
