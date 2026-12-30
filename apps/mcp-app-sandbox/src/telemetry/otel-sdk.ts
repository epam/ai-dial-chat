import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { PrometheusExporter } from '@opentelemetry/exporter-prometheus';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import type { Instrumentation } from '@opentelemetry/instrumentation';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import {
  resourceFromAttributes,
  type Resource,
} from '@opentelemetry/resources';
import type { LogRecordProcessor } from '@opentelemetry/sdk-logs';
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import type { IMetricReader } from '@opentelemetry/sdk-metrics';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';
import type { SpanProcessor } from '@opentelemetry/sdk-trace';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace';
import {
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
} from '@opentelemetry/semantic-conventions';
import packageJson from '../../package.json';
import { isExcludedFromTelemetry } from './excluded-paths';
import {
  MetricsExporter,
  parseOtelConfig,
  SingleSignalExporter,
} from './otel-config';

/*
 * `main.ts` imports this module as its only static import and loads Nest and Express
 * (`bootstrap.ts`) with a dynamic `import()` afterwards, so `sdk.start()` runs before either is
 * evaluated. `tools/webpack-telemetry-entry-guard.cjs` fails the build when the entry chunk
 * imports a package other than OpenTelemetry or a Node builtin.
 */

/**
 * Builds the OTel resource; `service.name` is `OTEL_SERVICE_NAME` or the package name.
 * @param env - process environment
 */
export const buildResource = (env: NodeJS.ProcessEnv): Resource => {
  const name = packageJson?.name ?? 'mcp-app-sandbox';
  const version = packageJson?.version ?? 'unknown';
  return resourceFromAttributes({
    [ATTR_SERVICE_NAME]: env.OTEL_SERVICE_NAME || name,
    [ATTR_SERVICE_VERSION]: version,
  });
};

/**
 * Builds the generic HTTP server instrumentation. The sandbox makes no outbound requests, so
 * client instrumentation is off: under the ES module bundle it would otherwise record the OTLP
 * exporters' own POSTs as `http.client.request.duration` points.
 */
export const buildInstrumentations = (): Instrumentation[] => [
  new HttpInstrumentation({
    ignoreIncomingRequestHook: (req) => isExcludedFromTelemetry(req.url),
    disableOutgoingRequestInstrumentation: true,
  }),
];

/**
 * Builds span processors for the selected traces exporter.
 * @param tracesExporter - selected exporter
 */
export const buildSpanProcessors = (
  tracesExporter: SingleSignalExporter,
): SpanProcessor[] =>
  tracesExporter === SingleSignalExporter.None
    ? []
    : [new BatchSpanProcessor({ exporter: new OTLPTraceExporter() })];

/**
 * Builds log record processors for the selected logs exporter.
 * @param logsExporter - selected exporter
 */
export const buildLogRecordProcessors = (
  logsExporter: SingleSignalExporter,
): LogRecordProcessor[] =>
  logsExporter === SingleSignalExporter.None
    ? []
    : [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })];

/**
 * Builds metric readers. The Prometheus listener binds to loopback unless
 * `OTEL_EXPORTER_PROMETHEUS_HOST` opts in, because the scrape port is unauthenticated.
 * @param metricsExporters - selected exporters
 * @param env - process environment
 */
export const buildMetricReaders = (
  metricsExporters: MetricsExporter[],
  env: NodeJS.ProcessEnv,
): IMetricReader[] =>
  metricsExporters.map((exporter) =>
    exporter === MetricsExporter.Prometheus
      ? new PrometheusExporter({
          host: env.OTEL_EXPORTER_PROMETHEUS_HOST || '127.0.0.1',
          port: Number(env.OTEL_EXPORTER_PROMETHEUS_PORT) || 9464,
          endpoint: '/metrics',
        })
      : new PeriodicExportingMetricReader({
          exporter: new OTLPMetricExporter(),
        }),
  );

let sdk: NodeSDK | undefined;

/**
 * Starts the OTel SDK unless `OTEL_SDK_DISABLED` is true (the default). A startup failure is
 * logged and swallowed so telemetry can never crash the app.
 * @param env - process environment
 */
export const initializeOpenTelemetry = (
  env: NodeJS.ProcessEnv = process.env,
): void => {
  const config = parseOtelConfig(env);
  if (config.disabled) return;

  try {
    sdk = new NodeSDK({
      resource: buildResource(env),
      instrumentations: buildInstrumentations(),
      spanProcessors: buildSpanProcessors(config.tracesExporter),
      logRecordProcessors: buildLogRecordProcessors(config.logsExporter),
      metricReaders: buildMetricReaders(config.metricsExporters, env),
    });
    sdk.start();
  } catch (error) {
    sdk = undefined;
    console.error(
      'OpenTelemetry failed to start; continuing without it',
      error,
    );
  }
};

/**
 * Races the SDK shutdown against a timeout so an unreachable collector cannot block container
 * termination past the orchestrator's grace period.
 * @param timeoutMs - maximum wait
 * @param shutdownFn - overridable for tests
 */
export const shutdownOpenTelemetry = async (
  timeoutMs = 5000,
  shutdownFn: () => Promise<void> = () => sdk?.shutdown() ?? Promise.resolve(),
): Promise<void> => {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      shutdownFn(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

initializeOpenTelemetry();
