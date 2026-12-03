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
   * Splits the arguments the same way `ConsoleLogger` does for its console output: NestJS's
   * `Logger` calls the installed logger as `method(message, ...optionalParams, context)`, so the
   * context is the trailing string argument (falling back to `this.context`). `error` and `fatal`
   * use the stack-aware splitter, because `ConsoleLogger.error` and `ConsoleLogger.fatal` (in
   * `@nestjs/common` 12) both do.
   */
  private emitLogRecord(
    method: NestLogMethod,
    message: unknown,
    optionalParams: unknown[],
  ): void {
    if (!this.isLevelEnabled(method)) return;

    const args = [message, ...optionalParams];
    const {
      messages,
      context: loggerName,
      stack,
    } = method === 'error' || method === 'fatal'
      ? this.getContextAndStackAndMessagesToPrint(args)
      : { ...this.getContextAndMessagesToPrint(args), stack: undefined };
    const body = typeof message === 'string' ? message : String(message);
    const severity = SEVERITY_BY_METHOD[method];
    const attributes: Attributes = {};

    if (typeof loggerName === 'string' && loggerName) {
      attributes['logger.name'] = loggerName;
    }

    const error = messages.find((arg): arg is Error => arg instanceof Error);

    if (error) {
      attributes['exception.type'] = error.name;
      attributes['exception.message'] = error.message;

      if (error.stack) {
        attributes['exception.stacktrace'] = error.stack;
      }
    } else if (typeof stack === 'string' && stack) {
      attributes['exception.type'] = 'Error';
      attributes['exception.message'] = body;
      attributes['exception.stacktrace'] = stack;
    }

    getOtelLogger().emit({
      body,
      severityNumber: severity.number,
      severityText: severity.text,
      attributes,
      context: context.active(),
    });
  }

  override log(message: unknown, ...optionalParams: unknown[]): void {
    super.log(message, ...optionalParams);
    this.emitLogRecord('log', message, optionalParams);
  }

  override warn(message: unknown, ...optionalParams: unknown[]): void {
    super.warn(message, ...optionalParams);
    this.emitLogRecord('warn', message, optionalParams);
  }

  override debug(message: unknown, ...optionalParams: unknown[]): void {
    super.debug(message, ...optionalParams);
    this.emitLogRecord('debug', message, optionalParams);
  }

  override verbose(message: unknown, ...optionalParams: unknown[]): void {
    super.verbose(message, ...optionalParams);
    this.emitLogRecord('verbose', message, optionalParams);
  }

  override fatal(message: unknown, ...optionalParams: unknown[]): void {
    super.fatal(message, ...optionalParams);
    this.emitLogRecord('fatal', message, optionalParams);
  }

  override error(message: unknown, ...optionalParams: unknown[]): void {
    super.error(message, ...optionalParams);
    this.emitLogRecord('error', message, optionalParams);
  }
}
