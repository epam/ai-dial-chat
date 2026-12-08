import {
  ConsoleLogger,
  Logger,
  type LoggerService,
  type LogLevel,
} from '@nestjs/common';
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
import { errors as oidcErrors } from 'openid-client';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { NestOtelLogger } from '../nestjs-otel-logger';

const ALL_LEVELS: LogLevel[] = [
  'verbose',
  'debug',
  'log',
  'warn',
  'error',
  'fatal',
];
const ID_TOKEN = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEifQ.c2lnbmF0dXJl';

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

  it('populates exception attributes for an error(message, stack) call from the stack itself', () => {
    silenceConsole();
    const logger = new NestOtelLogger(['log', 'error', 'warn']);

    logger.error(
      'something failed',
      'TypeError: boom\n    at somewhere.ts:1:1',
    );

    const [record] = logExporter.getFinishedLogRecords();
    expect(record.attributes['exception.type']).toBe('TypeError');
    expect(record.attributes['exception.message']).toBe('boom');
    expect(record.attributes['exception.stacktrace']).toBe(
      'TypeError: boom\n    at somewhere.ts:1:1',
    );
  });

  it('exports one exception shape for an error passed as its stack or as the object', () => {
    silenceConsole();
    const logger = new NestOtelLogger(['log', 'error', 'warn']);
    const error = new TypeError(`rejected ${ID_TOKEN}`);

    logger.error('Token exchange failed', error.stack, 'AuthCallbackService');
    logger.error('Token exchange failed', error, 'AuthCallbackService');

    const [fromStack, fromObject] = logExporter.getFinishedLogRecords();
    expect(fromStack.attributes).toEqual(fromObject.attributes);
    expect(fromStack.attributes['exception.type']).toBe('TypeError');
    expect(fromStack.attributes['exception.message']).toBe(
      'rejected [redacted-jwt]',
    );
    expect(JSON.stringify(fromStack.attributes)).not.toContain(ID_TOKEN);
  });

  it('exports the full message of an error, beyond the 200-character log-line cap and across lines', () => {
    silenceConsole();
    const logger = new NestOtelLogger(['log', 'error', 'warn']);
    const message = `${'x'.repeat(500)}\nsecond line`;

    logger.warn('upstream failed', new Error(message), 'Svc');

    const [record] = logExporter.getFinishedLogRecords();
    expect(record.attributes['exception.message']).toBe(message);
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

  describe('optional parameters, as Nest `Logger` passes them (context appended last)', () => {
    const captureWrites = (): string[] => {
      const writes: string[] = [];
      const push = (chunk: unknown) => {
        writes.push(String(chunk));
        return true;
      };
      vi.spyOn(process.stdout, 'write').mockImplementation(push);
      vi.spyOn(process.stderr, 'write').mockImplementation(push);
      return writes;
    };

    it.each(['verbose', 'debug', 'log', 'warn', 'error', 'fatal'] as const)(
      'keeps the trailing string as the context of %s(message, error, context) and exports the error as exception fields',
      (method) => {
        const writes = captureWrites();
        const logger = new NestOtelLogger(ALL_LEVELS);
        const error = new Error('boom');

        logger[method]('Token revocation failed', error, 'AuthLogoutService');

        const [record] = logExporter.getFinishedLogRecords();
        expect(record.attributes).toEqual({
          'logger.name': 'AuthLogoutService',
          'exception.type': 'Error',
          'exception.message': 'boom',
          'exception.stacktrace': error.stack,
        });
        expect(record.body).toBe('Token revocation failed');
        expect(writes[0]).toContain('[AuthLogoutService]');
      },
    );

    it('never makes a non-string parameter the context', () => {
      captureWrites();
      const logger = new NestOtelLogger(ALL_LEVELS);

      logger.warn('upstream request failed', { upstreamStatus: 502 });
      logger.error('Token exchange failed', new Error('boom'));

      const records = logExporter.getFinishedLogRecords();
      expect(records.map((record) => record.attributes['logger.name'])).toEqual(
        ['', ''],
      );
      expect(records[1].attributes['exception.message']).toBe('boom');
    });

    it('never exports a plain object parameter', () => {
      captureWrites();
      const logger = new NestOtelLogger(ALL_LEVELS);

      logger.warn('upstream request failed', { idToken: ID_TOKEN }, 'Svc');

      const [record] = logExporter.getFinishedLogRecords();
      expect(record.attributes).toEqual({ 'logger.name': 'Svc' });
    });

    it('exports only the name, message and stack of an error object, never its ID token', () => {
      captureWrites();
      const logger = new NestOtelLogger(ALL_LEVELS);

      logger.error(
        'Token exchange failed',
        new oidcErrors.RPError({ message: 'bad signature', jwt: ID_TOKEN }),
        'AuthCallbackService',
      );

      const [record] = logExporter.getFinishedLogRecords();
      expect(Object.keys(record.attributes).sort()).toEqual([
        'exception.message',
        'exception.stacktrace',
        'exception.type',
        'logger.name',
      ]);
      expect(record.attributes['logger.name']).toBe('AuthCallbackService');
      expect(record.attributes['exception.type']).toBe('RPError');
      expect(record.attributes['exception.message']).toBe('bad signature');
      expect(record.body).toBe('Token exchange failed');
      expect(JSON.stringify(record.attributes)).not.toContain(ID_TOKEN);
    });

    it('redacts tokens in the message and stack of an exported error', () => {
      captureWrites();
      const logger = new NestOtelLogger(ALL_LEVELS);

      logger.warn(
        'Token refresh failed',
        new Error(`rejected ${ID_TOKEN} with Bearer opaque-token-123`),
        'Svc',
      );

      const [record] = logExporter.getFinishedLogRecords();
      expect(record.attributes['exception.message']).toBe(
        'rejected [redacted-jwt] with Bearer [redacted]',
      );
      expect(record.attributes['exception.stacktrace']).toMatch(
        /^Error: rejected \[redacted-jwt\] with Bearer \[redacted\]\n\s+at /,
      );
      expect(JSON.stringify(record.attributes)).not.toContain(ID_TOKEN);
      expect(JSON.stringify(record.attributes)).not.toContain(
        'opaque-token-123',
      );
    });

    it.each([
      ['a message only', []],
      ['Logger.error with no stack', [undefined, 'ThemeService']],
      [
        'a stack and a context',
        ['Error: boom\n    at somewhere.ts:1:1', 'ThemeService'],
      ],
    ])(
      'exports the stack and context ConsoleLogger.error reads from %s',
      (_label, params) => {
        captureWrites();
        const logger = new NestOtelLogger(ALL_LEVELS);

        logger.error('something failed', ...params);

        const [record] = logExporter.getFinishedLogRecords();
        const [stack, contextName] = params;
        expect(record.attributes['logger.name']).toBe(contextName ?? '');
        expect(record.attributes['exception.stacktrace']).toBe(stack);
      },
    );

    it.each<['warn' | 'log' | 'error', string, [string, ...unknown[]]]>([
      ['warn', 'an error', ['failed', new Error('boom'), 'AuthLogoutService']],
      ['warn', 'a plain object', ['failed', { upstreamStatus: 502 }, 'Svc']],
      ['log', 'two objects', ['failed', { a: 1 }, { b: 2 }, 'Svc']],
      ['error', 'an error', ['failed', new Error('boom'), 'Svc']],
      ['error', 'no stack', ['failed', undefined, 'Svc']],
      ['error', 'a stack', ['failed', 'Error: x\n    at f.ts:1:1', 'Svc']],
    ])(
      'writes to the console exactly what ConsoleLogger writes for %s with %s and a context',
      (method, _label, [message, ...params]) => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(Date.UTC(2026, 11, 4, 12, 0, 0));
        try {
          const writes = captureWrites();
          new NestOtelLogger(ALL_LEVELS)[method](message, ...params);
          const bridged = writes.splice(0);
          new ConsoleLogger({
            logLevels: ALL_LEVELS,
            structuredParams: false,
          } as never)[method](message, ...params);

          expect(bridged.length).toBeGreaterThan(0);
          expect(bridged).toEqual(writes);
        } finally {
          vi.useRealTimers();
        }
      },
    );

    describe('through Nest `Logger`, with the bridge installed by `Logger.overrideLogger`', () => {
      const nestLoggerStatics = Logger as unknown as {
        staticInstanceRef?: LoggerService;
      };
      let previousStaticLogger: LoggerService | undefined;

      beforeEach(() => {
        previousStaticLogger = nestLoggerStatics.staticInstanceRef;
        Logger.overrideLogger(new NestOtelLogger(ALL_LEVELS));
      });

      afterEach(() => {
        nestLoggerStatics.staticInstanceRef = previousStaticLogger;
      });

      it('keeps the context of a scoped Logger called with an extra error argument', () => {
        const writes = captureWrites();

        new Logger('UserConfigService').warn(
          'Failed to persist migrated user config',
          new Error('boom'),
        );

        const [record] = logExporter.getFinishedLogRecords();
        expect(writes[0]).toContain('[UserConfigService]');
        expect(writes[0]).toContain('Failed to persist migrated user config');
        expect(record.attributes['logger.name']).toBe('UserConfigService');
        expect(record.attributes['exception.message']).toBe('boom');
      });

      it('prints a static Logger.log(message) as one entry with no undefined', () => {
        const writes = captureWrites();

        Logger.log('Application is running on: http://localhost:3000');

        const [record] = logExporter.getFinishedLogRecords();
        expect(writes).toHaveLength(1);
        expect(writes[0]).not.toContain('undefined');
        expect(record.attributes).toEqual({ 'logger.name': '' });
      });
    });
  });
});
