import { sanitizeLogText } from '../common/utils/log-safe';
import { DialAnalyticsFailureReason } from './types/dial-analytics-failure-reason';

/* Error names are short identifiers; anything longer is cut. */
const ERROR_NAME_LOG_LENGTH = 64;

/* ADAS answered a status that is not ok. */
interface AnsweredOutcome {
  reason: DialAnalyticsFailureReason.Answered;
  status: number;
}

/* Something this module cannot name more precisely threw. */
interface UnexpectedOutcome {
  reason: DialAnalyticsFailureReason.Unexpected;
  errorName: string;
}

/* A reason that needs nothing more to be described. */
type PlainReason = Exclude<
  DialAnalyticsFailureReason,
  DialAnalyticsFailureReason.Answered | DialAnalyticsFailureReason.Unexpected
>;

interface PlainOutcome {
  reason: PlainReason;
}

/* Each reason with exactly the data it needs. */
type DialAnalyticsOutcome = AnsweredOutcome | UnexpectedOutcome | PlainOutcome;

/**
 * What went wrong with one DIAL Analytics call, carried as the `cause` of the
 * exception the result helpers in `dial-analytics-result.ts` throw, so a
 * feature can say what happened without the exception's class or its mapped
 * status. It has no `code` or `message` field, so a log describer that reads
 * those from a `cause` never prints it.
 */
export class DialAnalyticsFailure {
  private constructor(readonly outcome: DialAnalyticsOutcome) {}

  /** ADAS answered `status`, which is not ok. */
  static answered(status: number): DialAnalyticsFailure {
    return new DialAnalyticsFailure({
      reason: DialAnalyticsFailureReason.Answered,
      status,
    });
  }

  /** An error this module cannot name more precisely, by its `name`. */
  static unexpected(errorName: string): DialAnalyticsFailure {
    return new DialAnalyticsFailure({
      reason: DialAnalyticsFailureReason.Unexpected,
      errorName,
    });
  }

  /** A reason that carries no further data. */
  static of(reason: PlainReason): DialAnalyticsFailure {
    return new DialAnalyticsFailure({ reason });
  }
}

/*
 * The reason the transport read from its own signals for a call it rejected:
 * `AbortSignal.any` rejects with the reason of whichever signal fired, which
 * may be anything the caller passed, so the error itself cannot tell a timeout
 * from a caller abort. Kept beside the error, which is rethrown unchanged.
 */
const signalFailures = new WeakMap<object, PlainReason>();

/**
 * Records that the transport rejected `error` because one of its signals
 * fired: `TimedOut` for `ANALYTICS_TIMEOUT_MS`, `Aborted` for the caller's.
 * A primitive rejection cannot be recorded; it is classified by its value.
 */
export const recordSignalFailure = (
  error: unknown,
  reason:
    DialAnalyticsFailureReason.TimedOut | DialAnalyticsFailureReason.Aborted,
): void => {
  if (error != null && typeof error === 'object') {
    signalFailures.set(error, reason);
  }
};

/** The reason `recordSignalFailure` recorded for `error`, if any. */
export const signalFailureOf = (error: unknown): PlainReason | undefined =>
  error != null && typeof error === 'object'
    ? signalFailures.get(error)
    : undefined;

/**
 * A log phrase for the DIAL Analytics failure an exception carries, such as
 * `DIAL Analytics answered 503` or `DIAL Analytics was unreachable`, or
 * `undefined` when it carries none (it did not come from an ADAS call).
 */
export const describeDialAnalyticsFailure = (
  error: unknown,
): string | undefined => {
  if (
    !(error instanceof Error) ||
    !(error.cause instanceof DialAnalyticsFailure)
  ) {
    return undefined;
  }
  const { outcome } = error.cause;
  switch (outcome.reason) {
    case DialAnalyticsFailureReason.Answered:
      return `DIAL Analytics answered ${outcome.status}`;
    case DialAnalyticsFailureReason.Unexpected:
      return `DIAL Analytics call failed with ${sanitizeLogText(outcome.errorName, ERROR_NAME_LOG_LENGTH)}`;
    case DialAnalyticsFailureReason.TimedOut:
      return 'DIAL Analytics timed out';
    case DialAnalyticsFailureReason.Aborted:
      return 'DIAL Analytics call was aborted by the caller';
    case DialAnalyticsFailureReason.Unreachable:
      return 'DIAL Analytics was unreachable';
    case DialAnalyticsFailureReason.UnreadableBody:
      return 'DIAL Analytics answered an unreadable body';
  }
};
