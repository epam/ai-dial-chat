import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import { context, type Attributes } from '@opentelemetry/api';
import { logs, SeverityNumber } from '@opentelemetry/api-logs';
import packageJson from '../../package.json';

type NestLogMethod = 'verbose' | 'debug' | 'log' | 'warn' | 'error' | 'fatal';

const SEVERITY_BY_METHOD: Record<
  NestLogMethod,
  { number: SeverityNumber; text: string }
> = {
  verbose: { number: SeverityNumber.TRACE, text: 'TRACE' },
  debug: { number: SeverityNumber.DEBUG, text: 'DEBUG' },
  log: { number: SeverityNumber.INFO, text: 'INFO' },
  warn: { number: SeverityNumber.WARN, text: 'WARN' },
  error: { number: SeverityNumber.ERROR, text: 'ERROR' },
  fatal: { number: SeverityNumber.FATAL, text: 'FATAL' },
};

const getOtelLogger = () => logs.getLogger('chat-api', packageJson.version);

/* `ConsoleLogger.isStackFormat`: a first line, then an indented `at file:line:col` frame. */
const STACK_FORMAT = /^(.)+\n\s+at .+:\d+:\d+/;

interface ContextAndStack {
  context: string | undefined;
  stack: string | undefined;
}

/**
 * The context `ConsoleLogger` prints for `method(message, ...optionalParams)`:
 * the last optional parameter, and only when it is a string. Anything else —
 * an error object, a plain object — is printed as a message, never used as
 * the context.
 */
const readLogContext = (
  optionalParams: readonly unknown[],
): string | undefined => {
  const last = optionalParams[optionalParams.length - 1];
  return typeof last === 'string' ? last : undefined;
};

/**
 * The context and stack `ConsoleLogger.error` derives from its optional
 * parameters. A single parameter is a stack only when it looks like one,
 * otherwise a string is the context. With more, a trailing string is the
 * context and a string before it the stack. A non-string is never either.
 */
const readErrorContextAndStack = (
  optionalParams: readonly unknown[],
): ContextAndStack => {
  if (optionalParams.length === 1) {
    const [only] = optionalParams;
    if (typeof only !== 'string') {
      return { context: undefined, stack: undefined };
    }
    if (STACK_FORMAT.test(only)) return { context: undefined, stack: only };
    return { context: only, stack: undefined };
  }
  const context = readLogContext(optionalParams);
  const rest =
    context === undefined ? optionalParams : optionalParams.slice(0, -1);
  const last = rest[rest.length - 1];
  return { context, stack: typeof last === 'string' ? last : undefined };
};

/*
 * Bridges NestJS `Logger`/`ConsoleLogger` output into the OpenTelemetry Logs API. Console output
 * and `LOG_LEVEL` gating are unchanged — both are inherited from `ConsoleLogger`, which this
 * class subclasses and always calls `super.*()` on first; the OTel side is purely additive.
 *
 * It becomes a zero-cost no-op automatically once telemetry is disabled: `@opentelemetry/api-
 * logs`'s global logger provider defaults to a no-op until `otel-sdk.ts` calls
 * `logs.setGlobalLoggerProvider(...)` (only when the SDK is enabled and logs aren't `none`).
 *
 * This is the only code path in the app that calls `logs.getLogger().emit()`. OTel SDK-internal
 * diagnostics are intentionally never routed through this bridge (no code path calls
 * `diag.setLogger(new NestOtelLogger(...))`), which would otherwise create a feedback loop.
 */
export class NestOtelLogger extends ConsoleLogger {
  /*
   * `structuredParams: false` keeps the NestJS 11 console format: a plain object passed after the
   * message is printed as its own entry instead of being merged into the message line (the v12
   * default). The OTel record is built from the message alone either way.
   */
  constructor(logLevels: LogLevel[]) {
    super({ logLevels, structuredParams: false });
  }

  /*
   * The OTel record carries only the message, a string context and a string
   * stack. Other optional parameters (error objects, plain objects) reach the
   * console exactly as `ConsoleLogger` prints them and are never exported.
   */
  private emitLogRecord(
    method: NestLogMethod,
    message: unknown,
    stack: string | undefined,
    contextOverride: string | undefined,
  ): void {
    if (!this.isLevelEnabled(method)) return;

    const severity = SEVERITY_BY_METHOD[method];
    const attributes: Attributes = {
      'logger.name': contextOverride ?? this.context ?? '',
    };

    if (stack) {
      attributes['exception.type'] = 'Error';
      attributes['exception.message'] =
        typeof message === 'string' ? message : String(message);
      attributes['exception.stacktrace'] = stack;
    }

    getOtelLogger().emit({
      body: typeof message === 'string' ? message : String(message),
      severityNumber: severity.number,
      severityText: severity.text,
      attributes,
      context: context.active(),
    });
  }

  /*
   * Every optional parameter is passed on to `ConsoleLogger` unchanged, so the
   * console line is exactly what Nest prints without this bridge: `Logger`
   * appends its context last, and `logger.warn('failed', err)` arrives here as
   * `('failed', err, 'MyService')`.
   */
  override log(message: unknown, ...optionalParams: unknown[]): void {
    super.log(message, ...optionalParams);
    this.emitLogRecord(
      'log',
      message,
      undefined,
      readLogContext(optionalParams),
    );
  }

  override warn(message: unknown, ...optionalParams: unknown[]): void {
    super.warn(message, ...optionalParams);
    this.emitLogRecord(
      'warn',
      message,
      undefined,
      readLogContext(optionalParams),
    );
  }

  override debug(message: unknown, ...optionalParams: unknown[]): void {
    super.debug(message, ...optionalParams);
    this.emitLogRecord(
      'debug',
      message,
      undefined,
      readLogContext(optionalParams),
    );
  }

  override verbose(message: unknown, ...optionalParams: unknown[]): void {
    super.verbose(message, ...optionalParams);
    this.emitLogRecord(
      'verbose',
      message,
      undefined,
      readLogContext(optionalParams),
    );
  }

  override fatal(message: unknown, ...optionalParams: unknown[]): void {
    super.fatal(message, ...optionalParams);
    this.emitLogRecord(
      'fatal',
      message,
      undefined,
      readLogContext(optionalParams),
    );
  }

  override error(message: unknown, ...optionalParams: unknown[]): void {
    super.error(message, ...optionalParams);
    const { context: contextArg, stack } =
      readErrorContextAndStack(optionalParams);
    this.emitLogRecord('error', message, stack, contextArg);
  }
}
