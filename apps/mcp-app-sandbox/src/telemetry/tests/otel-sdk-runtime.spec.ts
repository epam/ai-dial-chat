import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { describe, expect, it } from 'vitest';
import packageJson from '../../../package.json';
import {
  buildInstrumentations,
  buildMetricReaders,
  buildResource,
} from '../otel-sdk';

describe('buildResource', () => {
  it('prefers OTEL_SERVICE_NAME', () => {
    expect(
      buildResource({ OTEL_SERVICE_NAME: 'custom' }).attributes['service.name'],
    ).toBe('custom');
  });

  it('falls back to the package name', () => {
    expect(buildResource({}).attributes['service.name']).toBe(
      'mcp-app-sandbox',
    );
  });

  it('reports the real package name and version, not the fallbacks', () => {
    const { attributes } = buildResource({});

    expect(attributes['service.name']).toBe(packageJson.name);
    expect(attributes['service.version']).toBe(packageJson.version);
    expect(attributes['service.version']).not.toBe('unknown');
  });
});

describe('buildMetricReaders', () => {
  it('creates no readers when metrics are disabled', () => {
    expect(buildMetricReaders([], {})).toEqual([]);
  });
});

describe('buildInstrumentations', () => {
  it('instruments incoming requests only, so exporter traffic is never measured', () => {
    const instrumentations = buildInstrumentations();
    instrumentations.forEach((instrumentation) => instrumentation.disable());
    const http = instrumentations.find(
      (instrumentation) => instrumentation instanceof HttpInstrumentation,
    );

    expect(http?.getConfig().disableOutgoingRequestInstrumentation).toBe(true);
  });
});
