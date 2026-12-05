import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import { context, type Attributes } from '@opentelemetry/api';
import { logs, SeverityNumber } from '@opentelemetry/api-logs';
import packageJson from '../../package.json';

const SEVERITY_BY_LEVEL: Record<
  LogLevel,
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
   * default).
   */
  constructor(logLevels: LogLevel[]) {
    super({ logLevels, structuredParams: false });
  }

  /*
   * Every `ConsoleLogger` level method calls this after its `LOG_LEVEL` check, with the arguments
   * already split into the messages, the context and (for `error`/`fatal`) the stack. Hooking it
   * means the OTel record always agrees with the console output. The body is the first message,
   * `logger.name` is the context, and the `exception.*` attributes come from the first `Error`
   * among the messages, or else from the stack string.
   */
  protected override printMessages(
    messages: unknown[],
    loggerName?: string,
    logLevel?: LogLevel,
    writeStreamType?: 'stdout' | 'stderr',
    errorStack?: unknown,
    params?: Record<string, unknown>,
  ): void {
    super.printMessages(
      messages,
      loggerName,
      logLevel,
      writeStreamType,
      errorStack,
      params,
    );
    this.emitLogRecord(messages, loggerName, logLevel ?? 'log', errorStack);
  }

  private emitLogRecord(
    messages: unknown[],
    loggerName: string | undefined,
    logLevel: LogLevel,
    stack: unknown,
  ): void {
    const [message] = messages;
    const body = typeof message === 'string' ? message : String(message);
    const severity = SEVERITY_BY_LEVEL[logLevel];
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
}
