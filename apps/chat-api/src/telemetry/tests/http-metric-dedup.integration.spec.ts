import http from 'http';
import net from 'net';
import type { AddressInfo } from 'net';
import {
  CanActivate,
  Controller,
  ForbiddenException,
  Get,
  INestApplication,
  Injectable,
  Module,
  UseGuards,
} from '@nestjs/common';
import { APP_INTERCEPTOR, NestFactory } from '@nestjs/core';
import { metrics } from '@opentelemetry/api';
import type { PrometheusExporter } from '@opentelemetry/exporter-prometheus';
import { registerInstrumentations } from '@opentelemetry/instrumentation';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { MeterProvider } from '@opentelemetry/sdk-metrics';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MetricsExporter } from '../otel-config';
import {
  buildMetricReaders,
  buildMetricViews,
  HTTP_INSTRUMENTATION_SCOPE,
} from '../otel-sdk';

/* See `prometheus-endpoint.spec.ts`: the exporter treats port `0` as "not provided". */
const getFreePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

const getUpstream = (port: number): Promise<void> =>
  new Promise((resolve, reject) => {
    http
      .get(`http://127.0.0.1:${port}/upstream`, (response) => {
        response.resume();
        response.on('end', resolve);
      })
      .on('error', reject);
  });

const samplesOf = (body: string, family: string): string[] =>
  body.split('\n').filter((line) => line.startsWith(`${family}_`));

const hasClientPoint = (body: string, port: number, status: number) =>
  samplesOf(body, 'http_client_request_duration').some(
    (line) =>
      line.includes(`server_port="${port}"`) &&
      line.includes(`http_response_status_code="${status}"`),
  );

/* Stands in for the auth, CSRF and feature-flag guards, which all run before any interceptor. */
@Injectable()
class RejectingGuard implements CanActivate {
  canActivate(): boolean {
    throw new ForbiddenException('rejected by guard');
  }
}

/*
 * End-to-end proof of the `observability-telemetry` requirement "No duplicate HTTP metric
 * sources": a real `HttpInstrumentation`, the production `MetricsInterceptor` registered as
 * `APP_INTERCEPTOR` (as `app.module.ts` does) and the production Prometheus reader share one
 * `MeterProvider` built with `buildMetricViews()`. One inbound request whose handler makes one
 * outbound Node `http` call must leave `http_server_request_duration` from `MetricsInterceptor`
 * alone, while the instrumentation's `http_client_request_duration` stays. A guard-rejected request
 * and a request to a path that matches no route never reach the interceptor, so they must leave
 * no `http_server_request_duration` point at all.
 */
describe('HTTP server duration metric deduplication', () => {
  let app: INestApplication;
  let upstreamServer: http.Server;
  let upstreamPort: number;
  let exporter: PrometheusExporter;
  let metricsPort: number;
  let unregisterInstrumentations: () => void;

  const scrape = async (): Promise<string> => {
    const response = await fetch(`http://127.0.0.1:${metricsPort}/metrics`);
    return response.text();
  };

  beforeAll(async () => {
    metricsPort = await getFreePort();
    [exporter] = buildMetricReaders([MetricsExporter.Prometheus], {
      OTEL_EXPORTER_PROMETHEUS_HOST: '127.0.0.1',
      OTEL_EXPORTER_PROMETHEUS_PORT: String(metricsPort),
    }) as [PrometheusExporter];
    const meterProvider = new MeterProvider({
      readers: [exporter],
      views: buildMetricViews(),
    });
    metrics.setGlobalMeterProvider(meterProvider);
    await exporter.startServer();

    unregisterInstrumentations = registerInstrumentations({
      instrumentations: [new HttpInstrumentation()],
      meterProvider,
    });

    upstreamServer = http.createServer((_req, res) => {
      res.end('ok');
    });
    await new Promise<void>((resolve) => {
      upstreamServer.listen(0, '127.0.0.1', resolve);
    });
    upstreamPort = (upstreamServer.address() as AddressInfo).port;

    /*
     * `http-metrics.ts` binds its histogram to the global MeterProvider when it is first
     * imported (see `http-metrics.spec.ts`), so the interceptor is loaded only after the
     * provider above is registered.
     */
    const { MetricsInterceptor } =
      await import('../../common/interceptors/metrics.interceptor');

    @Controller('ping')
    class PingController {
      @Get()
      async ping() {
        await getUpstream(upstreamPort);
        return { ok: true };
      }

      @Get('guarded')
      @UseGuards(RejectingGuard)
      guarded() {
        return { ok: true };
      }
    }

    @Module({
      controllers: [PingController],
      providers: [{ provide: APP_INTERCEPTOR, useClass: MetricsInterceptor }],
    })
    class DedupTestModule {}

    app = await NestFactory.create(DedupTestModule, { logger: false });
    await app.init();
    await app.listen(0, '127.0.0.1');

    await request(app.getHttpServer()).get('/ping').expect(200, { ok: true });
    await request(app.getHttpServer()).get('/ping/guarded').expect(403);
    await request(app.getHttpServer()).get('/does-not-exist').expect(404);

    /*
     * The two sources record at different moments. `MetricsInterceptor` records in its RxJS
     * `tap` when the handler's observable emits or errors, before the response is written. The
     * instrumentation records when an HTTP span closes: the inbound server point (the one the view
     * drops) on the response's `finish`, and a client point when the client has read the response.
     * Waiting for the client points of supertest's own requests (200, 403, 404), which can only
     * close after the server's response finished, makes the scrape below come after every point
     * these requests can produce. Waiting for the interceptor point and the upstream client point
     * keeps those assertions from racing as well.
     */
    const appPort = (app.getHttpServer().address() as AddressInfo).port;
    await vi.waitFor(async () => {
      const body = await scrape();
      expect(body).toContain('http_route="/ping"');
      expect(body).toContain(`server_port="${upstreamPort}"`);
      for (const status of [200, 403, 404]) {
        expect(hasClientPoint(body, appPort, status)).toBe(true);
      }
    });
  });

  afterAll(async () => {
    await app?.close();
    await new Promise<void>((resolve) => {
      upstreamServer.close(() => resolve());
    });
    unregisterInstrumentations?.();
    await exporter?.shutdown();
    /*
     * Deregister the global MeterProvider this spec installed — see `http-metrics.spec.ts` for
     * why every OTel-global-mutating spec cleans up after itself.
     */
    metrics.disable();
  });

  it('exports http_server_request_duration only from the dial-chat-api meter', async () => {
    const body = await scrape();
    const serverSamples = samplesOf(body, 'http_server_request_duration');

    expect(serverSamples.length).toBeGreaterThan(0);
    expect(
      serverSamples.filter(
        (line) => !line.includes('otel_scope_name="dial-chat-api"'),
      ),
    ).toEqual([]);
    expect(
      body.match(/^# TYPE http_server_request_duration /gm) ?? [],
    ).toHaveLength(1);
  });

  it('records the routed request once on the dial-chat-api histogram', async () => {
    const body = await scrape();
    const pingCounts = samplesOf(body, 'http_server_request_duration').filter(
      (line) =>
        line.startsWith('http_server_request_duration_count{') &&
        line.includes('http_route="/ping"'),
    );

    expect(pingCounts).toHaveLength(1);
    expect(pingCounts[0]).toMatch(/\s1$/);
  });

  it('records no http_server_request_duration point for requests rejected before the interceptor', async () => {
    const body = await scrape();
    const rejectedSamples = samplesOf(
      body,
      'http_server_request_duration',
    ).filter(
      (line) =>
        line.includes('http_response_status_code="403"') ||
        line.includes('http_response_status_code="404"'),
    );

    expect(rejectedSamples).toEqual([]);
  });

  it('keeps the instrumentation http_client_request_duration for outbound calls', async () => {
    const body = await scrape();
    const upstreamSamples = samplesOf(
      body,
      'http_client_request_duration',
    ).filter((line) => line.includes(`server_port="${upstreamPort}"`));

    expect(upstreamSamples.length).toBeGreaterThan(0);
    expect(
      upstreamSamples.every((line) =>
        line.includes(`otel_scope_name="${HTTP_INSTRUMENTATION_SCOPE}"`),
      ),
    ).toBe(true);
  });

  it('selects the meter name the installed HttpInstrumentation reports', () => {
    expect(
      new HttpInstrumentation({ enabled: false }).instrumentationName,
    ).toBe(HTTP_INSTRUMENTATION_SCOPE);
  });
});
