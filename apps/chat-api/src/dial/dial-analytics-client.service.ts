import {
  createAnalyticsSDK,
  type DIAL_ANALYTICS_SDK,
} from '@epam/ai-dial-typescript-sdk';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describeErrorForLog, sanitizeLogText } from '../common/utils/log-safe';
import { StringUtils } from '../common/utils/string-utils';
import { buildChatUserAgent } from '../common/utils/user-agent';
import { EnvironmentVariables } from '../config/environment.config';
import { withAnalyticsRequestTiming } from '../telemetry/upstream-request-timing';
import { recordSignalFailure } from './dial-analytics-failure';
import { DialAnalyticsFailureReason } from './types/dial-analytics-failure-reason';

const DEFAULT_TIMEOUT_MS = 10_000;
/* Ok statuses whose answer has no body, so there is nothing to read. */
const NO_CONTENT_STATUSES = new Set([204, 205]);
/* Enough for any real media type with its parameters. */
const CONTENT_TYPE_LOG_LENGTH = 64;

/**
 * A request header a caller sets to name the ADAS statuses it expects as a
 * normal answer, comma-separated (`404` for an optional entity). The transport
 * removes it before the call and logs such an answer at `debug` instead of
 * `warn`; the answer is mapped as any other. A header is the only channel: the
 * SDK builds a `Request` from the operation's init, which keeps only headers.
 * See openspec/changes/archive/2026-12-16-read-usage-from-hourly-rollup/design.md (D11).
 */
export const EXPECTED_STATUS_HEADER = 'X-Chat-Expected-Status';

/* The statuses a call's marker names; nothing for a missing or malformed one. */
const readExpectedStatuses = (headers: Headers): ReadonlySet<number> => {
  const value = headers.get(EXPECTED_STATUS_HEADER);
  headers.delete(EXPECTED_STATUS_HEADER);
  if (value == null) return new Set();
  return new Set(
    value
      .split(',')
      .map((part) => Number(part.trim()))
      .filter((status) => Number.isInteger(status)),
  );
};

/* One ADAS call as its log lines name and time it. */
interface AnalyticsCall {
  /* `DIAL Analytics <METHOD> <path>`, the path relative to `ANALYTICS_URL`. */
  label: string;
  startedAt: number;
  timeout: AbortSignal;
  callerSignal: AbortSignal | undefined;
}

const elapsedMs = (call: AnalyticsCall): number => Date.now() - call.startedAt;

/* A body the SDK can turn into data: non-empty JSON that is not `null`. */
const isReadableJson = (text: string): boolean => {
  try {
    return JSON.parse(text) !== null;
  } catch {
    return false;
  }
};

/**
 * Owns the process-wide DIAL Analytics (ADAS) SDK client, the counterpart of
 * `DialClientService` for DIAL Core. Without `ANALYTICS_URL` no client exists
 * and no call can be made. The client's transport never follows a redirect
 * with the caller's token, aborts each call after `ANALYTICS_TIMEOUT_MS`
 * (body included) or when the caller's own signal aborts, sends the Chat
 * product User-Agent and discards an error body unread. It reads a 2xx JSON
 * body (not a 204, 205 or HEAD answer) itself and logs one outcome line per call: the ADAS status, a failure
 * with its cause code, a timeout, a caller abort, or an unreadable 2xx body
 * (its Content-Type and size, never its content). It carries no credential of
 * its own: every call passes the caller's bearer headers. Its wire time is
 * recorded as the `analytics` request-timing phase, apart from DIAL Core and
 * Chat time. See
 * openspec/changes/archive/2026-11-26-integrate-dial-analytics-sdk/design.md (D2, D3).
 */
@Injectable()
export class DialAnalyticsClientService {
  private readonly logger = new Logger(DialAnalyticsClientService.name);
  private readonly sdk: DIAL_ANALYTICS_SDK | undefined;
  private readonly baseUrl: string | undefined;
  private readonly timeoutMs: number;
  private readonly userAgent: string;

  constructor(configService: ConfigService<EnvironmentVariables>) {
    this.baseUrl =
      StringUtils.stripTrailingSlashes(
        configService.get('ANALYTICS_URL', { infer: true })?.trim() ?? '',
      ) || undefined;
    this.timeoutMs =
      configService.get('ANALYTICS_TIMEOUT_MS', { infer: true }) ??
      DEFAULT_TIMEOUT_MS;
    this.userAgent = buildChatUserAgent(
      configService.get('CHAT_VERSION', { infer: true }),
    );
    this.sdk =
      this.baseUrl === undefined
        ? undefined
        : createAnalyticsSDK({
            baseUrl: this.baseUrl,
            fetch: this.fetchAnalytics,
          });
  }

  /** Whether `ANALYTICS_URL` is set; without it no call may be made. */
  get isConfigured(): boolean {
    return this.sdk !== undefined;
  }

  /** The typed ADAS client; callers check `isConfigured` first. */
  get client(): DIAL_ANALYTICS_SDK {
    if (this.sdk === undefined) {
      throw new Error('DIAL Analytics: ANALYTICS_URL is not configured');
    }
    return this.sdk;
  }

  private readonly fetchAnalytics: typeof fetch = async (input, init) => {
    const request = input instanceof Request ? input : undefined;
    const headers = new Headers(init?.headers ?? request?.headers);
    /* Read and removed here, so the marker never reaches ADAS. */
    const expectedStatuses = readExpectedStatuses(headers);
    headers.set('User-Agent', this.userAgent);
    /*
     * A call that negotiates another type (the CSV endpoints) keeps its own
     * Accept, and its body is left to it unread.
     */
    const expectsJson = !headers.has('Accept');
    if (expectsJson) headers.set('Accept', 'application/json');
    const method = init?.method ?? request?.method ?? 'GET';
    const url = request?.url ?? String(input);
    const base = this.baseUrl ?? '';
    const relative = url.startsWith(base) ? url.slice(base.length) : url;
    /* A query string is never logged. */
    const [path] = relative.split('?', 1);
    /* Stays armed while the body is read, so a stalled body times out too. */
    const timeout = AbortSignal.timeout(this.timeoutMs);
    const callerSignal = init?.signal ?? request?.signal ?? undefined;
    const call: AnalyticsCall = {
      label: `DIAL Analytics ${method} ${path}`,
      startedAt: Date.now(),
      timeout,
      callerSignal,
    };

    let response: Response;
    try {
      /* Only the wire call is marked: its interval ends with the body or its cancel. */
      response = await withAnalyticsRequestTiming(() =>
        globalThis.fetch(input, {
          ...init,
          headers,
          /* A redirect never decides where the caller's token goes. */
          redirect: 'manual',
          signal: callerSignal
            ? AbortSignal.any([timeout, callerSignal])
            : timeout,
        }),
      );
    } catch (error) {
      this.logFailure(call, error);
      throw error;
    }

    if (!response.ok) {
      /*
       * The raw ADAS status: the mapped exception no longer carries it. A
       * status the caller expects is a normal answer, logged at `debug`.
       */
      const line = `${call.label} answered ${response.status} in ${elapsedMs(call)}ms`;
      if (expectedStatuses.has(response.status)) {
        this.logger.debug(line);
      } else {
        this.logger.warn(line);
      }
      /*
       * The error body is never logged or exposed, so it is never read either:
       * an ingress page or a large body costs nothing on the failure path.
       */
      await response.body?.cancel();
      return new Response(null, {
        status: response.status,
        statusText: response.statusText,
      });
    }

    /* No body to read: another type was negotiated, or there is no content. */
    if (
      !expectsJson ||
      NO_CONTENT_STATUSES.has(response.status) ||
      method.toUpperCase() === 'HEAD'
    ) {
      this.logger.debug(
        `${call.label} answered ${response.status} in ${elapsedMs(call)}ms`,
      );
      return response;
    }
    return this.readJsonAnswer(call, response);
  };

  /*
   * Reads a 2xx JSON answer here rather than in the SDK, which neither exposes
   * a body-read failure nor a parse failure to the transport: the call's one
   * outcome line is written once the body is known to be readable or not.
   * The body itself is never logged.
   */
  private async readJsonAnswer(
    call: AnalyticsCall,
    response: Response,
  ): Promise<Response> {
    let text: string;
    try {
      text = await response.text();
    } catch (error) {
      this.logFailure(call, error, response.status);
      throw error;
    }

    const answered = `${call.label} answered ${response.status}`;
    if (isReadableJson(text)) {
      this.logger.debug(`${answered} in ${elapsedMs(call)}ms`);
    } else {
      const contentType =
        sanitizeLogText(
          response.headers.get('Content-Type') ?? '',
          CONTENT_TYPE_LOG_LENGTH,
        ) || 'none';
      this.logger.warn(
        `${answered} with an unreadable body in ${elapsedMs(call)}ms ` +
          `(Content-Type ${contentType}, ${Buffer.byteLength(text)} bytes)`,
      );
    }

    /* Both describe the encoded wire body, not the decoded text handed on. */
    const headers = new Headers(response.headers);
    headers.delete('Content-Length');
    headers.delete('Content-Encoding');
    /* An unreadable body fails in the SDK and the result helpers as before. */
    return new Response(text === '' ? null : text, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  /*
   * The one line of a call that did not get a usable answer: told apart by
   * the signals this transport owns, since `AbortSignal.any` rejects with the
   * reason of whichever signal fired. A timeout or a caller abort is recorded
   * for the result helpers, so their reason agrees with this line.
   * `answeredStatus` marks a failure while the body of that 2xx answer was
   * read.
   */
  private logFailure(
    call: AnalyticsCall,
    error: unknown,
    answeredStatus?: number,
  ): void {
    const elapsed = elapsedMs(call);
    const subject =
      answeredStatus === undefined
        ? call.label
        : `${call.label} answered ${answeredStatus} but its body`;
    if (call.timeout.aborted) {
      recordSignalFailure(error, DialAnalyticsFailureReason.TimedOut);
      this.logger.warn(`${subject} timed out after ${elapsed}ms`);
      return;
    }
    if (call.callerSignal?.aborted) {
      recordSignalFailure(error, DialAnalyticsFailureReason.Aborted);
      /* The caller went away: nothing is wrong with ADAS. */
      this.logger.debug(
        `${call.label} aborted by the caller after ${elapsed}ms`,
      );
      return;
    }
    this.logger.warn(
      `${subject} failed after ${elapsed}ms: ${describeErrorForLog(error)}`,
    );
  }
}
