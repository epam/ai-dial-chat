import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import { context, type Attributes } from '@opentelemetry/api';
import { logs, SeverityNumber } from '@opentelemetry/api-logs';
import packageJson from '../../package.json';
import {
  type ErrorLogFields,
  readErrorLogFields,
  readStackLogFields,
} from '../common/utils/log-safe';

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

/**
 * Property names `ConsoleLogger` masks as `"[REDACTED]"` wherever they occur
 * in a logged object, error, `Headers` or URL (its `redact` option; matched at
 * any depth and case-insensitively, so `Authorization` and `authorization`
 * are one entry). The case-insensitive match does not join `snake_case` and
 * `camelCase`, so both spellings are listed.
 *
 * The redactor sees only property keys, so it does not cover:
 * - string messages and stacks: a secret interpolated into a message is still printed;
 * - the headers of a fetch `Request` or `Response`, which live in internal slots,
 *   not in properties;
 * - positional arrays such as `IncomingMessage.rawHeaders`, where a header value is
 *   an array element, not the value of a named key.
 */
export const LOG_REDACT_KEYS: readonly string[] = [
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'api-key',
  'apiKey',
  'x-api-key',
  'access_token',
  'accessToken',
  'refresh_token',
  'refreshToken',
  'id_token',
  'idToken',
  'client_secret',
  'clientSecret',
  'password',
  /* `openid-client`'s `RPError` copies the rejected ID token onto itself as `jwt`. */
  'jwt',
  /* `SessionPayload` and `KnownToken` keep the access, refresh and ID tokens and the CSRF token under short keys. */
  'at',
  'rt',
  'it',
  'csrf',
  /* `AuthTransaction` keeps the PKCE verifier as `codeVerifier`; the token request sends it as `code_verifier`. */
  'codeVerifier',
  'code_verifier',
];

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

const readContextAndStack = (
  method: NestLogMethod,
  optionalParams: readonly unknown[],
): ContextAndStack => {
  if (method === 'error') return readErrorContextAndStack(optionalParams);
  return { context: readLogContext(optionalParams), stack: undefined };
};

/*
 * The `exception.*` fields of the exported record, in one shape whichever way
 * the error arrives: from the string stack `ConsoleLogger.error` reads
 * (`readStackLogFields`), or else from the first `Error` among the optional
 * parameters (`readErrorLogFields`). Both give the type and message of the
 * error itself and a redacted stack, never another property of it.
 */
const readExceptionFields = (
  stack: string | undefined,
  optionalParams: readonly unknown[],
): ErrorLogFields | undefined => {
  if (stack) return readStackLogFields(stack);
  return readErrorLogFields(
    optionalParams.find((param) => param instanceof Error),
  );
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
   * default). The exported OTel record does not depend on this option.
   *
   * `redact` masks `LOG_REDACT_KEYS` in every object the console line prints,
   * so a header or token held as a named property of an error or a
   * structured parameter is printed as `[REDACTED]` even if a call site passes
   * one. It is a backstop, not a guarantee: see `LOG_REDACT_KEYS` for what it
   * does not cover (strings, fetch `Request`/`Response` headers, `rawHeaders`).
   */
  constructor(logLevels: LogLevel[]) {
    super({
      logLevels,
      structuredParams: false,
      redact: [...LOG_REDACT_KEYS],
    });
  }

  /*
   * The OTel record carries the message, the string context and the
   * exception fields (`readExceptionFields`). Other optional parameters, and
   * every property of an error but its name, message and stack, reach only the
   * console, exactly as `ConsoleLogger` prints them, masked by `redact`. The
   * record therefore holds no object property that `redact` could mask; one
   * that starts exporting an object property must pass it through
   * `this.redact` first.
   */
  private emitLogRecord(
    method: NestLogMethod,
    message: unknown,
    optionalParams: readonly unknown[],
  ): void {
    if (!this.isLevelEnabled(method)) return;

    const severity = SEVERITY_BY_METHOD[method];
    const body = typeof message === 'string' ? message : String(message);
    const { context: contextArg, stack } = readContextAndStack(
      method,
      optionalParams,
    );
    const attributes: Attributes = {
      'logger.name': contextArg ?? this.context ?? '',
    };

    const exception = readExceptionFields(stack, optionalParams);
    if (exception) {
      attributes['exception.type'] = exception.type;
      attributes['exception.message'] = exception.message;
      if (exception.stacktrace) {
        attributes['exception.stacktrace'] = exception.stacktrace;
      }
    }

    getOtelLogger().emit({
      body,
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
