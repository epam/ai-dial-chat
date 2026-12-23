import { context, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { ExportResultCode, suppressTracing } from '@opentelemetry/core';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import {
  BatchLogRecordProcessor,
  LoggerProvider,
  type LogRecordExporter,
} from '@opentelemetry/sdk-logs';
import {
  MeterProvider,
  PeriodicExportingMetricReader,
  type PushMetricExporter,
} from '@opentelemetry/sdk-metrics';
import {
  TracerProvider,
  BatchSpanProcessor,
  type SpanExporter,
} from '@opentelemetry/sdk-trace';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  isExcludedFromTelemetry,
  isTelemetryExportRequest,
} from '../excluded-paths';
import { buildInstrumentations } from '../otel-sdk';

describe('isExcludedFromTelemetry', () => {
  it('excludes the health-check path', () => {
    expect(isExcludedFromTelemetry('/api/health')).toBe(true);
  });

  it('excludes the Prometheus scrape path', () => {
    expect(isExcludedFromTelemetry('/metrics')).toBe(true);
  });

  it('does not exclude a business route', () => {
    expect(isExcludedFromTelemetry('/api/v1/themes/:id')).toBe(false);
  });

  it('does not exclude the bounded unmatched-route literal', () => {
    expect(isExcludedFromTelemetry('unmatched')).toBe(false);
  });

  it('returns false for null/undefined', () => {
    expect(isExcludedFromTelemetry(null)).toBe(false);
    expect(isExcludedFromTelemetry(undefined)).toBe(false);
  });
});

describe('isTelemetryExportRequest', () => {
  /*
   * A fresh test process has no context manager, so `context.with(...)` would not switch the
   * active context; `otel-sdk.ts` gets one from `NodeSDK` in production.
   */
  beforeAll(() => {
    context.setGlobalContextManager(
      new AsyncLocalStorageContextManager().enable(),
    );
  });

  afterAll(() => {
    context.disable();
  });

  it('returns false for an ordinary request', () => {
    expect(isTelemetryExportRequest()).toBe(false);
  });

  it('returns false for a request made inside an active span', () => {
    const span = new TracerProvider().getTracer('test').startSpan('test');

    context.with(trace.setSpan(context.active(), span), () => {
      expect(isTelemetryExportRequest()).toBe(false);
    });
    span.end();
  });

  it('returns true inside a tracing-suppressed context', () => {
    context.with(suppressTracing(context.active()), () => {
      expect(isTelemetryExportRequest()).toBe(true);
    });
  });

  /*
   * Pins the SDK behaviour the filter relies on: each processor and reader the app builds in
   * `otel-sdk.ts` calls its exporter inside a tracing-suppressed context. If an OpenTelemetry
   * upgrade drops that, these fail instead of the exporters silently measuring themselves.
   */
  describe('inside the SDK export paths', () => {
    it('is true while the batch span processor exports', async () => {
      const seen: boolean[] = [];
      const exporter: SpanExporter = {
        export: (_spans, done) => {
          seen.push(isTelemetryExportRequest());
          done({ code: ExportResultCode.SUCCESS });
        },
        shutdown: async () => undefined,
      };
      const provider = new TracerProvider({
        spanProcessors: [new BatchSpanProcessor({ exporter })],
      });

      provider.getTracer('test').startSpan('test').end();
      await provider.forceFlush();
      await provider.shutdown();

      expect(seen).toEqual([true]);
    });

    it('is true while the batch log record processor exports', async () => {
      const seen: boolean[] = [];
      const exporter: LogRecordExporter = {
        export: (_records, done) => {
          seen.push(isTelemetryExportRequest());
          done({ code: ExportResultCode.SUCCESS });
        },
        shutdown: async () => undefined,
        forceFlush: async () => undefined,
      };
      const provider = new LoggerProvider({
        processors: [new BatchLogRecordProcessor({ exporter })],
      });

      provider.getLogger('test').emit({ body: 'test' });
      await provider.forceFlush();
      await provider.shutdown();

      expect(seen).toEqual([true]);
    });

    it('is true while the periodic metric reader exports', async () => {
      const seen: boolean[] = [];
      const exporter: PushMetricExporter = {
        export: (_metrics, done) => {
          seen.push(isTelemetryExportRequest());
          done({ code: ExportResultCode.SUCCESS });
        },
        forceFlush: async () => undefined,
        shutdown: async () => undefined,
      };
      const provider = new MeterProvider({
        readers: [
          new PeriodicExportingMetricReader({
            exporter,
            exportIntervalMillis: 60_000,
          }),
        ],
      });

      provider.getMeter('test').createCounter('test').add(1);
      await provider.forceFlush();
      await provider.shutdown();

      expect(seen.length).toBeGreaterThan(0);
      expect(seen.every(Boolean)).toBe(true);
    });
  });
});

describe('buildInstrumentations', () => {
  beforeAll(() => {
    context.setGlobalContextManager(
      new AsyncLocalStorageContextManager().enable(),
    );
  });

  afterAll(() => {
    context.disable();
  });

  const getIgnoreOutgoingRequestHook = () => {
    const instrumentations = buildInstrumentations();
    instrumentations.forEach((instrumentation) => instrumentation.disable());
    const http = instrumentations.find(
      (instrumentation) => instrumentation instanceof HttpInstrumentation,
    );
    return http?.getConfig().ignoreOutgoingRequestHook;
  };

  it('measures an outgoing request to the collector host made outside an export', () => {
    const ignore = getIgnoreOutgoingRequestHook();

    expect(
      ignore?.({
        method: 'GET',
        protocol: 'http:',
        hostname: 'localhost',
        port: 4318,
        path: '/.well-known/openid-configuration',
      }),
    ).toBe(false);
  });

  it('ignores an outgoing request made by an SDK export', () => {
    const ignore = getIgnoreOutgoingRequestHook();

    context.with(suppressTracing(context.active()), () => {
      expect(
        ignore?.({
          method: 'POST',
          protocol: 'http:',
          hostname: 'localhost',
          port: 4318,
          path: '/v1/traces',
        }),
      ).toBe(true);
    });
  });
});
