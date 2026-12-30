import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { PrometheusExporter } from '@opentelemetry/exporter-prometheus';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import type { Instrumentation } from '@opentelemetry/instrumentation';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import {
  resourceFromAttributes,
  type Resource,
} from '@opentelemetry/resources';
import type {
  LogRecordExporter,
  LogRecordProcessor,
} from '@opentelemetry/sdk-logs';
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import type { IMetricReader, ViewOptions } from '@opentelemetry/sdk-metrics';
import {
  AggregationType,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';
import type { SpanExporter, SpanProcessor } from '@opentelemetry/sdk-trace';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace';
import {
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
  METRIC_HTTP_SERVER_REQUEST_DURATION,
} from '@opentelemetry/semantic-conventions';
import packageJson from '../../package.json';
import {
  isExcludedFromTelemetry,
  isTelemetryExportRequest,
} from './excluded-paths';
import {
  MetricsExporter,
  parseOtelConfig,
  SingleSignalExporter,
} from './otel-config';
import { initializeRuntimeMetrics } from './runtime-metrics';
import { stopUpstreamRequestTiming } from './upstream-request-timing';

/*
 * `main.ts` imports this module as its only static import and loads the application graph
 * (`bootstrap.ts`: Nest, Express, the DIAL SDK clients) with a dynamic `import()` afterwards, so
 * `sdk.start()` below runs before any of those packages is evaluated. Keep this module's own
 * imports to OpenTelemetry, Node builtins and first-party telemetry helpers:
 * `tools/webpack-telemetry-entry-guard.cjs` fails the build when the entry chunk imports any other
 * package.
 */

export const buildResource = (env: NodeJS.ProcessEnv): Resource => {
  const serviceName = env.OTEL_SERVICE_NAME || packageJson.name || 'chat-api';

  return resourceFromAttributes({
    [ATTR_SERVICE_NAME]: serviceName,
    [ATTR_SERVICE_VERSION]: packageJson.version,
  });
};

export const buildInstrumentations = (): Instrumentation[] => [
  new HttpInstrumentation({
    ignoreIncomingRequestHook: (req) => isExcludedFromTelemetry(req.url),
    ignoreOutgoingRequestHook: () => isTelemetryExportRequest(),
  }),
  new UndiciInstrumentation(),
];

/** Meter (instrumentation scope) name `HttpInstrumentation` records its metrics under. */
export const HTTP_INSTRUMENTATION_SCOPE = '@opentelemetry/instrumentation-http';

/*
 * `HttpInstrumentation` always records its own `http.server.request.duration` histogram and has
 * no option to turn it off, which would make it a second source next to `MetricsInterceptor`
 * (the `observability-telemetry` requirement "No duplicate HTTP metric sources"). This view drops
 * only that instrument. It selects by meter name as well as instrument name because
 * `MetricsInterceptor`'s histogram (`telemetry/http-metrics.ts`) has the same name on the
 * `dial-chat-api` meter, and it leaves the instrumentation's `http.client.request.duration`,
 * spans and trace propagation alone.
 */
export const buildMetricViews = (): ViewOptions[] => [
  {
    meterName: HTTP_INSTRUMENTATION_SCOPE,
    instrumentName: METRIC_HTTP_SERVER_REQUEST_DURATION,
    aggregation: { type: AggregationType.DROP },
  },
];

export const buildSpanProcessors = (
  tracesExporter: SingleSignalExporter,
  exporterOverride?: SpanExporter,
): SpanProcessor[] => {
  if (tracesExporter === SingleSignalExporter.None) return [];
  return [
    new BatchSpanProcessor({
      exporter: exporterOverride ?? new OTLPTraceExporter(),
    }),
  ];
};

export const buildLogRecordProcessors = (
  logsExporter: SingleSignalExporter,
  exporterOverride?: LogRecordExporter,
): LogRecordProcessor[] => {
  if (logsExporter === SingleSignalExporter.None) return [];
  return [
    new BatchLogRecordProcessor({
      exporter: exporterOverride ?? new OTLPLogExporter(),
    }),
  ];
};

export const buildMetricReaders = (
  metricsExporters: MetricsExporter[],
  env: NodeJS.ProcessEnv,
): IMetricReader[] =>
  metricsExporters.map((exporter) => {
    if (exporter === MetricsExporter.Prometheus) {
      return new PrometheusExporter({
        /*
         * Default to loopback-only: the scrape port has no authentication, so
         * binding to all interfaces would expose request rates, route
         * templates, and status codes to anything reachable on the
         * container's network. Operators that run a scrape agent outside the
         * pod/container network namespace must explicitly opt in via
         * OTEL_EXPORTER_PROMETHEUS_HOST.
         */
        host: env.OTEL_EXPORTER_PROMETHEUS_HOST ?? '127.0.0.1',
        port: Number(env.OTEL_EXPORTER_PROMETHEUS_PORT) || 9464,
        endpoint: '/metrics',
      });
    }
    return new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter(),
    });
  });

let sdk: NodeSDK | undefined;
let stopRuntimeMetrics: (() => void) | undefined;

export const initializeOpenTelemetry = (
  env: NodeJS.ProcessEnv = process.env,
): void => {
  const config = parseOtelConfig(env);
  if (config.disabled) return;

  sdk = new NodeSDK({
    resource: buildResource(env),
    instrumentations: buildInstrumentations(),
    spanProcessors: buildSpanProcessors(config.tracesExporter),
    logRecordProcessors: buildLogRecordProcessors(config.logsExporter),
    metricReaders: buildMetricReaders(config.metricsExporters, env),
    views: buildMetricViews(),
  });
  sdk.start();
  if (config.metricsExporters.length > 0) {
    stopRuntimeMetrics?.();
    stopRuntimeMetrics = initializeRuntimeMetrics();
  }
};

/*
 * Races the SDK's own `shutdown()` against a bounded internal timeout so a hung exporter or
 * unreachable collector can never block container termination past the orchestrator's grace
 * period. `shutdownFn` defaults to the real singleton but is overridable so tests can exercise
 * the timeout behavior with a deliberately slow/fast fake, without constructing a real SDK.
 */
export const shutdownOpenTelemetry = async (
  timeoutMs = 5000,
  shutdownFn: () => Promise<void> = () => sdk?.shutdown() ?? Promise.resolve(),
): Promise<void> => {
  stopUpstreamRequestTiming();
  stopRuntimeMetrics?.();
  stopRuntimeMetrics = undefined;
  await Promise.race([
    shutdownFn(),
    new Promise<void>((resolve) => {
      setTimeout(resolve, timeoutMs);
    }),
  ]);
};

initializeOpenTelemetry();
