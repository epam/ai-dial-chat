import { ConsoleLogger, Logger } from '@nestjs/common';
import { context, trace } from '@opentelemetry/api';
import { logs, SeverityNumber } from '@opentelemetry/api-logs';
import { AsyncHooksContextManager } from '@opentelemetry/context-async-hooks';
import {
  InMemoryLogRecordExporter,
  LoggerProvider,
  SimpleLogRecordProcessor,
} from '@opentelemetry/sdk-logs';
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { NestOtelLogger } from '../nestjs-otel-logger';

describe('NestOtelLogger', () => {
  let logExporter: InMemoryLogRecordExporter;
  let tracer: ReturnType<BasicTracerProvider['getTracer']>;

  beforeAll(() => {
    context.setGlobalContextManager(new AsyncHooksContextManager().enable());

    logExporter = new InMemoryLogRecordExporter();
    const loggerProvider = new LoggerProvider({
      processors: [new SimpleLogRecordProcessor({ exporter: logExporter })],
    });
    logs.setGlobalLoggerProvider(loggerProvider);

    const spanExporter = new InMemorySpanExporter();
    const tracerProvider = new BasicTracerProvider({
      spanProcessors: [new SimpleSpanProcessor(spanExporter)],
    });
    tracer = tracerProvider.getTracer('test');
  });

  /*
   * Deregister the global context manager and logger provider this spec installed — see
   * `http-metrics.spec.ts` for why every OTel-global-mutating spec cleans up after itself.
   */
  afterAll(() => {
    context.disable();
    logs.disable();
  });

  afterEach(() => {
    logExporter.reset();
    vi.restoreAllMocks();
  });

  const captureConsole = () => {
    const writes: string[] = [];
    const capture = (chunk: unknown) => {
      writes.push(String(chunk));

      return true;
    };

    vi.spyOn(process.stdout, 'write').mockImplementation(capture);
    vi.spyOn(process.stderr, 'write').mockImplementation(capture);

    return writes;
  };

  const silenceConsole = () => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  };

  it.each([
    ['verbose', SeverityNumber.TRACE, 'TRACE'],
    ['debug', SeverityNumber.DEBUG, 'DEBUG'],
    ['log', SeverityNumber.INFO, 'INFO'],
    ['warn', SeverityNumber.WARN, 'WARN'],
    ['error', SeverityNumber.ERROR, 'ERROR'],
    ['fatal', SeverityNumber.FATAL, 'FATAL'],
  ] as const)(
    'maps logger.%s(...) to severity %s',
    (method, expectedNumber, expectedText) => {
      silenceConsole();
      const logger = new NestOtelLogger([
        'verbose',
        'debug',
        'log',
        'warn',
        'error',
        'fatal',
      ]);

      logger[method]('a message');

      const [record] = logExporter.getFinishedLogRecords();
      expect(record.severityNumber).toBe(expectedNumber);
      expect(record.severityText).toBe(expectedText);
    },
  );

  it('still writes console output for an enabled level', () => {
    const writeSpy = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const logger = new NestOtelLogger(['log', 'error', 'warn']);

    logger.log('hello from the bridge');

    expect(writeSpy).toHaveBeenCalled();
    expect(logExporter.getFinishedLogRecords()).toHaveLength(1);
  });

  it('suppresses both console output and the exported record for a disabled level', () => {
    silenceConsole();
    const logger = new NestOtelLogger(['log', 'error', 'warn']);

    // eslint-disable-next-line testing-library/no-debugging-utils -- this is NestOtelLogger.debug() under test, not a Testing Library debug util
    logger.debug('should be suppressed');

    expect(process.stdout.write).not.toHaveBeenCalled();
    expect(logExporter.getFinishedLogRecords()).toHaveLength(0);
  });

  it('includes trace_id/span_id when emitted inside an active span', () => {
    silenceConsole();
    const logger = new NestOtelLogger(['log', 'error', 'warn']);
    const span = tracer.startSpan('test-span');

    context.with(trace.setSpan(context.active(), span), () => {
      logger.log('within a span');
    });
    span.end();

    const [record] = logExporter.getFinishedLogRecords();
    expect(record.spanContext?.traceId).toBe(span.spanContext().traceId);
    expect(record.spanContext?.spanId).toBe(span.spanContext().spanId);
  });

  it('has no trace_id/span_id when no span is active', () => {
    silenceConsole();
    const logger = new NestOtelLogger(['log', 'error', 'warn']);

    logger.log('outside any span');

    const [record] = logExporter.getFinishedLogRecords();
    expect(record.spanContext).toBeUndefined();
  });

  it('populates exception attributes for an error(message, stack) call', () => {
    silenceConsole();
    const logger = new NestOtelLogger(['log', 'error', 'warn']);

    logger.error('something failed', 'Error: boom\n    at somewhere.ts:1:1');

    const [record] = logExporter.getFinishedLogRecords();
    expect(record.attributes['exception.type']).toBe('Error');
    expect(record.attributes['exception.message']).toBe('something failed');
    expect(record.attributes['exception.stacktrace']).toBe(
      'Error: boom\n    at somewhere.ts:1:1',
    );
  });

  it('sets logger.name from the Nest logger context', () => {
    silenceConsole();
    const logger = new NestOtelLogger(['log', 'error', 'warn']);

    logger.log('scoped message', 'ThemeService');

    const [record] = logExporter.getFinishedLogRecords();
    expect(record.attributes['logger.name']).toBe('ThemeService');
  });

  it('prints a plain object after the message as a separate console entry', () => {
    const writes: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      writes.push(String(chunk));
      return true;
    });
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const logger = new NestOtelLogger(['log', 'error', 'warn']);

    logger.warn('upstream request failed', {
      upstreamStatus: 502,
    } as unknown as string);

    expect(writes).toHaveLength(2);
    expect(writes[0]).toContain('upstream request failed');
    expect(writes[0]).not.toContain('upstreamStatus');
    expect(writes[1]).toContain('upstreamStatus');
  });

  describe('when installed through Logger.overrideLogger', () => {
    afterEach(() => {
      Logger.overrideLogger(new ConsoleLogger());
    });

    const install = () =>
      Logger.overrideLogger(
        new NestOtelLogger(['log', 'error', 'warn', 'fatal']),
      );

    it('keeps the logger context when an error follows the message', () => {
      const writes = captureConsole();

      install();
      new Logger('UserConfigService').warn(
        'Failed to persist',
        new Error('boom'),
      );

      expect(writes).toHaveLength(2);
      expect(writes[0]).toContain('[UserConfigService]');
      expect(writes[0]).toContain('Failed to persist');
      expect(writes[1]).toContain('[UserConfigService]');
      expect(writes[1]).toContain('Error: boom');

      const [record] = logExporter.getFinishedLogRecords();
      expect(record.body).toBe('Failed to persist');
      expect(record.attributes['logger.name']).toBe('UserConfigService');
      expect(record.attributes['exception.type']).toBe('Error');
      expect(record.attributes['exception.message']).toBe('boom');
      expect(record.attributes['exception.stacktrace']).toContain(
        'Error: boom\n    at ',
      );
    });

    it('keeps the logger context when a string follows the message in a scoped warn', () => {
      const writes = captureConsole();

      install();
      new Logger('ThemeService').warn('Theme fallback used', 'dark');

      expect(writes).toHaveLength(2);
      expect(writes[0]).toContain('[ThemeService]');
      expect(writes[0]).toContain('Theme fallback used');
      expect(writes[1]).toContain('[ThemeService]');
      expect(writes[1]).toContain('dark');

      const [record] = logExporter.getFinishedLogRecords();
      expect(record.body).toBe('Theme fallback used');
      expect(record.attributes).toEqual({ 'logger.name': 'ThemeService' });
    });

    it('keeps the logger context for a scoped warn(message, err.message) call', () => {
      const writes = captureConsole();

      install();
      const err: unknown = new Error('upstream returned 503');
      new Logger('SchedulerConsentService').warn(
        'Could not read consent status of scheduler service "scheduler"; treating it as unknown',
        err instanceof Error ? err.message : undefined,
      );

      expect(writes).toHaveLength(2);
      expect(writes[0]).toContain('[SchedulerConsentService]');
      expect(writes[1]).toContain('[SchedulerConsentService]');
      expect(writes[1]).toContain('upstream returned 503');

      const [record] = logExporter.getFinishedLogRecords();
      expect(record.body).toBe(
        'Could not read consent status of scheduler service "scheduler"; treating it as unknown',
      );
      expect(record.attributes).toEqual({
        'logger.name': 'SchedulerConsentService',
      });
    });

    it.each(['error', 'fatal'] as const)(
      'fills the exception attributes from an Error passed to %s',
      (method) => {
        captureConsole();
        install();
        const error = new TypeError('bad input');

        new Logger('ConversationService')[method]('Request failed', error);

        const [record] = logExporter.getFinishedLogRecords();
        expect(record.attributes['logger.name']).toBe('ConversationService');
        expect(record.attributes['exception.type']).toBe('TypeError');
        expect(record.attributes['exception.message']).toBe('bad input');
        expect(record.attributes['exception.stacktrace']).toBe(error.stack);
      },
    );

    it('takes the stack and the context from a scoped error(message, stack) call', () => {
      captureConsole();
      install();

      new Logger('ThemeService').error(
        'something failed',
        'Error: boom\n    at somewhere.ts:1:1',
      );

      const [record] = logExporter.getFinishedLogRecords();
      expect(record.attributes['logger.name']).toBe('ThemeService');
      expect(record.attributes['exception.message']).toBe('something failed');
      expect(record.attributes['exception.stacktrace']).toBe(
        'Error: boom\n    at somewhere.ts:1:1',
      );
    });

    it('adds no exception attributes to a scoped error(message) call', () => {
      captureConsole();
      install();

      new Logger('ThemeService').error('something failed');

      const [record] = logExporter.getFinishedLogRecords();
      expect(record.attributes).toEqual({ 'logger.name': 'ThemeService' });
    });

    it.each(['error', 'fatal'] as const)(
      'keeps an Error passed to an unscoped %s out of logger.name',
      (method) => {
        captureConsole();
        install();
        const error = new Error('boom');

        Logger[method]('Request failed', error);

        const [record] = logExporter.getFinishedLogRecords();
        expect(record.attributes['logger.name']).toBeUndefined();
        expect(record.attributes['exception.type']).toBe('Error');
        expect(record.attributes['exception.message']).toBe('boom');
        expect(record.attributes['exception.stacktrace']).toBe(error.stack);
      },
    );

    it('treats a stack string passed to an unscoped fatal as a stack, like the console', () => {
      const writes = captureConsole();
      install();

      Logger.fatal('Shutting down', 'Error: boom\n    at somewhere.ts:1:1');

      expect(writes[0]).toContain('Shutting down');
      expect(writes[0]).not.toContain('[Error: boom');
      expect(writes.join('')).toContain('Error: boom\n    at somewhere.ts:1:1');

      const [record] = logExporter.getFinishedLogRecords();
      expect(record.attributes).toEqual({
        'exception.type': 'Error',
        'exception.message': 'Shutting down',
        'exception.stacktrace': 'Error: boom\n    at somewhere.ts:1:1',
      });
    });

    it('prints a static Logger.log(message) as one entry without undefined', () => {
      const writes = captureConsole();

      install();
      Logger.log('Application is running on: http://localhost:3000');

      expect(writes).toHaveLength(1);
      expect(writes[0]).toContain(
        'Application is running on: http://localhost:3000',
      );
      expect(writes[0]).not.toContain('undefined');

      const [record] = logExporter.getFinishedLogRecords();
      expect(record.body).toBe(
        'Application is running on: http://localhost:3000',
      );
      expect(record.attributes).toEqual({});
    });
  });
});
