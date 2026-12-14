/** Why a DIAL Analytics (ADAS) call gave no usable data. */
export enum DialAnalyticsFailureReason {
  /** ADAS answered a status that is not ok; the raw status goes with it. */
  Answered = 'answered',
  /** No answer, or no whole body, within `ANALYTICS_TIMEOUT_MS`. */
  TimedOut = 'timed_out',
  /** The caller's own signal aborted the call. */
  Aborted = 'aborted',
  /** The connection was refused or reset, or DNS, TLS or the socket failed. */
  Unreachable = 'unreachable',
  /** A 2xx answer whose body is empty, not JSON, or JSON `null`. */
  UnreadableBody = 'unreadable_body',
  /** Anything else; the error's name goes with it. */
  Unexpected = 'unexpected',
}
