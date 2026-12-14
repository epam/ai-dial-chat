import type { SDKResponse } from '@epam/ai-dial-typescript-sdk';
import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { dialAnalyticsErrors } from '../common/dial/dial-error.mapper';
import {
  DialAnalyticsFailure,
  signalFailureOf,
} from './dial-analytics-failure';
import { DialAnalyticsFailureReason } from './types/dial-analytics-failure-reason';

/* The mapper names its context only in log lines; these helpers log nothing. */
const CONTEXT = 'DIAL Analytics call';

/* The undici rejections of a connection that failed or broke off mid-body. */
const NETWORK_ERROR_MESSAGES = new Set(['fetch failed', 'terminated']);

const readString = (
  error: unknown,
  key: 'name' | 'message',
): string | undefined => {
  if (error == null || typeof error !== 'object') return undefined;
  const value: unknown = (error as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : undefined;
};

/*
 * The reason of a call that did not resolve: what the transport read from its
 * own signals when it rejected the call, otherwise the error's name.
 */
const failureOf = (error: unknown): DialAnalyticsFailure => {
  const fromSignal = signalFailureOf(error);
  if (fromSignal !== undefined) return DialAnalyticsFailure.of(fromSignal);
  const name = readString(error, 'name');
  switch (name) {
    case 'TimeoutError':
      return DialAnalyticsFailure.of(DialAnalyticsFailureReason.TimedOut);
    case 'AbortError':
      return DialAnalyticsFailure.of(DialAnalyticsFailureReason.Aborted);
    case 'SyntaxError':
      return DialAnalyticsFailure.of(DialAnalyticsFailureReason.UnreadableBody);
  }
  if (
    name === 'TypeError' &&
    NETWORK_ERROR_MESSAGES.has(readString(error, 'message') ?? '')
  ) {
    return DialAnalyticsFailure.of(DialAnalyticsFailureReason.Unreachable);
  }
  return DialAnalyticsFailure.unexpected(name ?? 'non-error value');
};

/* Runs the shared mapping and attaches the reason to the exception it throws. */
const throwWithFailure = (
  map: () => never,
  failure: DialAnalyticsFailure,
): never => {
  try {
    return map();
  } catch (exception) {
    if (exception instanceof HttpException) exception.cause = failure;
    throw exception;
  }
};

/**
 * Returns the data of a DIAL Analytics SDK call, or throws the shared mapping
 * of its outcome: a non-ok status throws the exception `mapDialHttpStatus`
 * picks for it (the transport has logged the raw status and discarded the
 * body unread), and an ok answer without a body throws
 * `ServiceUnavailableException`, like a body that is not JSON. The exception
 * carries a `DialAnalyticsFailure` as its `cause`, with the raw status for a
 * non-ok answer; `describeDialAnalyticsFailure` turns it into a log phrase.
 */
export const readDialAnalyticsData = <TData, TError>(
  result: SDKResponse<TData, TError>,
): NonNullable<TData> => {
  if (!result.response.ok) {
    const { status } = result.response;
    return throwWithFailure(
      () => dialAnalyticsErrors.mapHttpStatus(status, CONTEXT),
      DialAnalyticsFailure.answered(status),
    );
  }
  if (result.data == null) {
    throw new ServiceUnavailableException(
      'DIAL Analytics is currently unavailable',
      {
        cause: DialAnalyticsFailure.of(
          DialAnalyticsFailureReason.UnreadableBody,
        ),
      },
    );
  }
  return result.data;
};

/**
 * Throws the shared mapping of a DIAL Analytics call that did not resolve: an
 * `HttpException` as is, a timeout or an aborted call as
 * `ServiceUnavailableException('DIAL Analytics request timed out')`, anything
 * else (a refused connection, a body that is not JSON) as
 * `ServiceUnavailableException('DIAL Analytics is currently unavailable')`.
 * The exception carries a `DialAnalyticsFailure` as its `cause`: timed out or
 * aborted by the caller as the transport's signals said, otherwise
 * unreachable, unreadable body, or unexpected with the error's name. Nothing
 * is logged: the transport has logged the call.
 */
export const handleDialAnalyticsFailure = (error: unknown): never => {
  if (error instanceof HttpException) throw error;
  return throwWithFailure(
    () => dialAnalyticsErrors.handleFetchError(error, CONTEXT),
    failureOf(error),
  );
};
