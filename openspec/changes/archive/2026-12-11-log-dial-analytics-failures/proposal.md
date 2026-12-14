# Proposal

Issue: [#10290](https://github.com/epam/ai-dial-chat/issues/10290)

## Why

When a DIAL Analytics (ADAS) call fails without an HTTP answer, chat-api logs nothing about the cause. The usage
history, totals and sessions routes then log `DIAL Analytics failed with ServiceUnavailableException (503)`, a status
ADAS never sent. In a production incident about 60% of those calls failed in 20–60 ms for over 15 minutes. Every one
logged only that line, and ADAS logged nothing. Nobody could tell whether the connection was refused, reset, timed out
or answered with an unreadable body, so nobody knew which network hop to investigate.

DIAL Core calls do not have this gap. The shared mapper logs
`DIAL Core is unreachable during <context>: <name: message [cause=…]>`
(`apps/chat-api/src/common/dial/dial-error.mapper.ts`, `handleSdkError`). The ADAS transport
(`apps/chat-api/src/dial/dial-analytics-client.service.ts`, `fetchAnalytics`) only logs when a `Response` exists, and
the result helpers (`apps/chat-api/src/dial/dial-analytics-result.ts`) are silent by design.

## What Changes

- **Problem → solution.** The ADAS transport logs the outcome of every call, not only of the calls that get a status:
  - **Network failure.** A rejected `fetch` (refused, reset, DNS, TLS, socket) logs
    `DIAL Analytics <METHOD> <path> failed after <ms>ms: <name: message [cause=<code>…]>` through the existing
    `describeErrorForLog`, which already redacts secrets. The rejection is then rethrown unchanged.
  - **Timeout.** A timeout after `ANALYTICS_TIMEOUT_MS` logs `… timed out after <ms>ms`.
  - **Caller abort.** An abort by the caller's own signal logs `… aborted by the caller after <ms>ms` at `debug`.
  - **Unreadable 2xx body.** A 2xx answer to a JSON call whose body is empty, is not JSON or is JSON `null` logs its
    status, `Content-Type` and byte length, never the body. This catches an ingress or proxy page served with `200`.
  - **Body-phase failures.** The transport now reads a 2xx JSON body itself. A reset or timeout during the body is
    logged with the phase. A successful call still logs one `debug` `answered <status>` line, written once the body
    has been read.
- **Failure reason on the exception.** `readDialAnalyticsData` and `handleDialAnalyticsFailure` still throw the same
  exception classes with the same messages. Each exception now also carries a `DialAnalyticsFailureReason`, a string
  enum: answered `<status>` with the raw ADAS status, timed out, aborted, unreachable, unreadable body, or unexpected.
- **Feature log lines.** The usage history, totals and sessions lines say what happened, for example
  `Usage history (month) unavailable: DIAL Analytics was unreachable` or `… DIAL Analytics answered 503`, instead of
  `ServiceUnavailableException (503)`. A `(503)` no longer appears when ADAS sent no status, and a real ADAS 5xx now
  shows the raw status, not the mapped `502`.
- **Never logged.** No new line includes the bearer token, an ADAS body (error or success), row values or the query
  document.
- **Non-goals.**
  - The mapper keeps its behaviour, and the ADAS path still passes it no logger. This is item 4 of the issue,
    declined: the transport is now the single place that logs an ADAS outcome, so a mapper logger would write a
    second line for the same failure.
  - No change to exception classes, exception messages, HTTP responses, unavailable reasons, log levels of the
    feature lines, metrics or environment variables.
  - No change to DIAL Core logging.
  - No retries.
- **Alternatives considered.**
  - *Put the exception's fixed message into `describeError`.* This is the conservative baseline. It is rejected because
    those messages cannot tell `unreachable` from `invalid body` (both are "currently unavailable") and still carry no
    raw status.
  - *Log in the result helpers.* Rejected because the helpers never see elapsed time, the path or the `Content-Type`,
    and the issue asks to keep them silent.
  - *Detect a non-JSON body only from `Content-Type`, without reading it.* Rejected because a JSON-typed but truncated
    or malformed body, or a reset during the body, would still log nothing.
- **Rollback.** Nothing breaks: no API, DTO, generated-client or configuration change. Reverting the commit restores
  today's logs.

## Capabilities

### New Capabilities

- `dial-analytics-client`: the process-wide DIAL Analytics transport owned by `DialAnalyticsClientService`, and the
  failure reason its result helpers attach to the exceptions they throw. This change adds the requirement that every
  call's outcome is logged once without secrets. The existing transport rules (redirect, timeout, User-Agent,
  discarded error body) are specified in `request-latency-attribution`, `dial-core-client` and `dial-error-mapping`
  and stay there.

### Modified Capabilities

- `user-usage-history`: the three observability requirements (history, spend totals, sessions) say "Logs SHALL carry
  the period and ADAS status". They now require the ADAS outcome instead: the raw ADAS status when ADAS answered,
  otherwise what happened, and never a status ADAS did not send.

## Impact

- **Code.**
  - `apps/chat-api/src/dial/dial-analytics-client.service.ts`: the transport's outcome logging and the read of 2xx
    JSON bodies.
  - `apps/chat-api/src/dial/dial-analytics-result.ts`: the reason attached to each exception, and
    `describeDialAnalyticsFailure`.
  - `apps/chat-api/src/usage-history/usage-analytics.ts` (`describeError` and its line texts),
    `usage-history.service.ts`, `usage-sessions.service.ts`: the line wording.
- **Tests.** `apps/chat-api/src/dial/tests/dial-analytics-client.service.spec.ts`, plus the usage-history specs that
  assert log text.
- **Docs.** The `**Transport.**` paragraph and the unavailable-reason table in `apps/chat-api/README.md`.
- **Unchanged.** No shared lib, global provider, frontend, OpenAPI, generated client or i18n change. Nothing is
  user-visible: the new strings are server logs only. DIAL Core behaviour and `dial-error.mapper.ts` are unchanged.
- **Cost.** A 2xx ADAS JSON body is now read into memory by the transport and parsed once more by the SDK. ADAS
  answers are aggregate rows or one session page, so both costs are small (see design, Risks).

## Acceptance criteria

- Every ADAS call that does not end in a 2xx answer with a readable JSON body writes exactly one transport line. The
  line names the method, the path, the elapsed time, and either the HTTP status or the error name with its `cause`
  code.
- A timeout, a caller abort, a network failure and an unreadable 2xx body each produce a different line.
- A successful call writes exactly one `debug` line.
- The usage history, totals and sessions `… unavailable: …` and `… omitted, …` lines no longer show `(503)` when ADAS
  sent no status. They name the reason, or the raw ADAS status when there was one.
- Unit tests for `DialAnalyticsClientService` cover:
  - a rejected fetch with `cause.code`;
  - the timeout, before the headers and during the body;
  - a caller abort;
  - a 2xx answer with a non-JSON body, with an empty body, and with a body reset mid-stream.

  Each test asserts the single line and that neither the token nor any body is logged.
- `npm exec nx test chat-api`, `npm exec nx lint chat-api` and `npm run validate:docs` pass.
