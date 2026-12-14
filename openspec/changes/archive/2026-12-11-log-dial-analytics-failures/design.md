# Design

## Context

See `proposal.md`, section Why, for the incident. This section covers only the code that shapes the fix.

- **Transport.** The transport is `fetchAnalytics` in `apps/chat-api/src/dial/dial-analytics-client.service.ts`. It
  writes its one outcome line after `globalThis.fetch` resolves, and returns a 2xx `Response` untouched, so
  `openapi-fetch` reads the body later. A rejected `fetch` escapes without a line.
- **Body parsing in `openapi-fetch` 0.17** (`node_modules/openapi-fetch/dist/index.mjs`, `coreFetch`):
  - 204 or `Content-Length: 0` gives `data: undefined`;
  - with no `Content-Length` it runs `response.text()` and then its own `JSON.parse`;
  - otherwise it runs `response.json()`.
  
  `createAnalyticsSDK` exposes neither middleware nor the client, so the transport cannot see a parse failure or a
  body-read failure that happens inside the SDK.
- **Result helpers.** `apps/chat-api/src/dial/dial-analytics-result.ts` turns every outcome into a Nest exception
  through `dialAnalyticsErrors` in `apps/chat-api/src/common/dial/dial-error.mapper.ts`, and passes it no logger.
  - A `TimeoutError` and an `AbortError` both become `ServiceUnavailableException('DIAL Analytics request timed out')`.
  - Everything else, including a network `TypeError`, a `SyntaxError` and an empty body, becomes
    `ServiceUnavailableException('DIAL Analytics is currently unavailable')`.
  - Any 5xx becomes `BadGatewayException`, so the raw status is lost.
- **Feature lines.** `describeError` in `apps/chat-api/src/usage-history/usage-analytics.ts` reduces any
  `HttpException` to `<Class> (<status>)`. Every feature line builds on it: `reportForbidden`, `reportUnavailable`,
  `reportQueryFailure`, and the `… omitted, … failed with …` warns in `usage-history.service.ts` and
  `usage-sessions.service.ts`.
- **Only two SDK operations are called:** `getEntitySchema` and `executeQuery`. Both are JSON calls that set no
  `Accept`, so the transport adds `application/json`.
- **Logging helpers.** `describeErrorForLog` in `apps/chat-api/src/common/utils/log-safe.ts` already prints
  `name: message [cause=<code>: <message>]` with secrets redacted, and `sanitizeLogText` caps and cleans upstream
  text.

## Goals / Non-Goals

**Goals:**

- The transport, the only code that knows the method, the path, the elapsed time and the phase, writes every ADAS
  outcome line.
- The failure reason travels from the helpers to the features without changing which exception is thrown.

**Non-Goals:**

- **No mapper changes.** The proposal lists `dial-error.mapper.ts` as unchanged, so the DIAL Core suite stays
  byte-identical.
- **No new logging framework.** There are no new log fields, structured attributes or metrics: lines stay plain
  `Logger` strings, as everywhere else in chat-api.
- **No signal wiring.** The usage features do not start passing the incoming request's abort signal to ADAS. The
  `aborted` reason exists because the transport already accepts a caller signal.

## Decisions

### D1. The transport reads a 2xx JSON body itself

When the transport set `Accept: application/json` itself and the response is ok, it reads the body with
`response.text()`:

1. The read stays inside the same armed `AbortSignal` (timeout and caller), so it remains bounded.
2. The transport checks that the text is non-empty and that `JSON.parse(text)` is not `null`.
3. It returns `new Response(text, { status, statusText, headers })` built from the original headers minus
   `Content-Length` and `Content-Encoding`. Those two describe the encoded wire body, not the decoded text, and leaving
   them would mislead `openapi-fetch`.

The call is a success only if the text is readable JSON, and only then is the `debug` `answered <status> in <ms>ms`
line written. A call that set its own `Accept` (none today; the CSV endpoints would) keeps today's behaviour: the
transport logs on headers and returns the response unread.

A response is unreadable when the text is empty, does not parse, or parses to `null`. Then the transport:

- writes one `warn` line `answered <status> with an unreadable body in <ms>ms (Content-Type <sanitized|none>,
  <bytes> bytes)`, with the byte count from `Buffer.byteLength(text)`;
- still returns the rebuilt response, so the SDK and the helpers fail exactly as before
  (`SyntaxError` → handled path, empty → `data == null` → `ServiceUnavailableException`).

Alternatives:

- *Decide from `Content-Type` only, without reading the body.* Rejected: it misses a truncated or malformed JSON body
  and a reset mid-body.
- *Wrap `response.json`.* Rejected: `openapi-fetch` calls `text()` plus its own `JSON.parse` when there is no
  `Content-Length`, so the wrapper would never see the failure.
- *Pipe the body through a `TransformStream` that observes stream errors.* Rejected: it catches resets and timeouts
  but cannot judge whether the body is JSON.
- *Ask the SDK for a response hook.* Deferred: it would remove the double parse (see Risks), but this fix should not
  wait for an SDK release.

### D2. One outcome classifier in the transport

The `try` around `fetch` and around the body read feeds one private `logFailure(error, phase, startedAt)`. It
classifies the error by the signals the transport owns, not by error names, because `AbortSignal.any` reports the
reason of whichever signal fired first:

| Condition                                         | Level   | Line (after `DIAL Analytics <METHOD> <path>`)  |
| ------------------------------------------------- | ------- | ---------------------------------------------- |
| `timeout.aborted`                                 | `warn`  | `timed out after <ms>ms`                       |
| `callerSignal?.aborted` (and not `timeout`)       | `debug` | `aborted by the caller after <ms>ms`           |
| anything else, headers phase                      | `warn`  | `failed after <ms>ms: <describeErrorForLog>`   |
| anything else, body phase                         | `warn`  | `answered <status> but its body failed after <ms>ms: <describeErrorForLog>` |
| timeout during the body phase                     | `warn`  | `answered <status> but its body timed out after <ms>ms` |

After logging, the error is rethrown unchanged, so the helpers and the request-timing interval see exactly what they
see today.

`warn` matches the existing non-ok status line. The feature line keeps its own level (`error` for `unavailable`), so
the request is still flagged once at `error`.

### D3. The failure reason travels on the exception's `cause`

The string enum `DialAnalyticsFailureReason` lives in `apps/chat-api/src/dial/types/dial-analytics-failure-reason.ts`,
following the rule that enums go in a `types` directory. A new module `apps/chat-api/src/dial/dial-analytics-failure.ts`
exports the rest:

- the enum's members: `Answered = 'answered'`, `TimedOut = 'timed_out'`,
  `Aborted = 'aborted'`, `Unreachable = 'unreachable'`, `UnreadableBody = 'unreadable_body'` and
  `Unexpected = 'unexpected'`;
- the class `DialAnalyticsFailure`, built only through `answered(status)`, `unexpected(errorName)` and `of(reason)`, so
  each reason carries exactly its data;
- `recordSignalFailure` / `signalFailureOf`, a `WeakMap` through which the transport hands the result helpers the
  timeout or caller abort it read from its own signals, leaving the error unchanged;
- `describeDialAnalyticsFailure(error: unknown): string | undefined`, which returns the phrases fixed by the
  `dial-analytics-client` spec (`DIAL Analytics answered 503`, `DIAL Analytics timed out`, …), or `undefined` when
  the error carries no `DialAnalyticsFailure`.

The helpers in `dial-analytics-result.ts` keep calling `dialAnalyticsErrors` for the class and message. They catch
what it throws and set the standard `cause` (the field Nest's `HttpExceptionOptions.cause` fills) to a
`DialAnalyticsFailure` before rethrowing:

| Input                                       | Reason                                                        |
| ------------------------------------------- | ------------------------------------------------------------- |
| `!response.ok`                              | `Answered` with the raw status                                |
| `data == null`                              | `UnreadableBody`                                              |
| an `HttpException` that already carries a reason | rethrown as is                                           |
| `TimeoutError`                              | `TimedOut`                                                    |
| `AbortError`                                | `Aborted`                                                     |
| `SyntaxError`                               | `UnreadableBody`                                              |
| a `TypeError` (undici `fetch failed` / `terminated`) | `Unreachable`                                        |
| anything else                               | `Unexpected` with its `name`                                  |

The field names avoid `code` and `message`, so `describeErrorForLog`'s cause reader never prints the object.

Alternatives:

- *Include the exception's fixed message in `describeError`.* This is the issue's first option. Rejected: the
  messages cannot tell `unreachable` from `unreadable body`, carry no raw 5xx status, and would freeze message text
  into log contracts.
- *Subclass each exception.* Rejected: it would break nothing today, but it would double the exception hierarchy just
  to carry two fields.
- *A `WeakMap<Error, Failure>` side table.* Rejected: it is invisible state, and `cause` is the platform's own slot
  for this.
- *Change the `AbortError` message to "aborted".* Rejected: `dial-error-mapping` fixes the messages, and nothing
  user-visible needs it.

### D4. Feature lines describe the outcome, not the exception

`describeError` in `apps/chat-api/src/usage-history/usage-analytics.ts` becomes
`describeAnalyticsOutcome(error): string`. It returns `describeDialAnalyticsFailure(error)` when that is defined.
Otherwise it falls back to `DIAL Analytics call failed with <name>`, which keeps a defect in chat-api's own mapping
code visible. Each call site is reworded so the phrase reads as a clause:

- `reportUnavailable`: `${subject} unavailable: ${outcome}`, for example
  `Usage history (month) unavailable: DIAL Analytics was unreachable`;
- `reportForbidden` and the own-rows refusal: `${subject} refused: ${outcome} to the caller's session token, …`, so
  `DIAL Analytics answered 403 to …` replaces `DIAL Analytics answered ForbiddenException (403) to …`;
- the omitted-field warns in `usage-history.service.ts` and `usage-sessions.service.ts`:
  `tokens omitted, its query failed: ${outcome}`, and the same shape for schema discovery, client breakdown and MCP
  calls.

The `describeError` in `apps/chat-api/src/projects/update/projects-update.service.ts` is a separate local helper and
is not touched.

### D5. Tests

Extend `apps/chat-api/src/dial/tests/dial-analytics-client.service.spec.ts`, which already runs a real
`fake-analytics.server.ts` and a spied `Logger`. For each case below, assert one transport line with the expected
text and level, and that no line contains the token or a body:

- a refused connection (closed port) and a reset (the server destroys the socket), each with `cause=ECONNREFUSED` or
  `ECONNRESET`;
- a headers timeout, and a body stall past the timeout (`answered 200 but its body timed out`);
- a caller abort (`debug` only);
- a 200 HTML page, a 200 empty body, and a 200 `null`;
- a reset mid-body;
- a success, which writes exactly one `debug` line after the body.

`fake-analytics.server.ts` gains:

- `resetConnection` and `resetBody` (a TCP reset before the answer or mid-body);
- `refusedAnalyticsUrl()`.

`analytics-call-tracking.ts` adds `trackAnalyticsCalls()`, which records every ADAS SDK call. The usage service specs
wait for those calls in `afterEach`, then close the fake, then restore their log spies.

The transport now logs every reset. When a request fails early (one query fails and `Promise.all` settles), the other
queries are still in flight, and they can start the next step's queries. Without the wait, their lines landed on the
next test's spies.

SDK calls are tracked instead of `fetch` calls because the next call follows a settled SDK call through promise steps
only. A settled `fetch` can still be followed by the transport's body read.

`dial-analytics-result` cases assert the reason for each row of D3. The usage-history specs
(`usage-analytics.spec.ts`, `usage-history.service.availability.spec.ts`, `usage-sessions.service.spec.ts`,
`usage-totals.service.spec.ts`) assert that the feature lines contain the outcome and contain neither `(503)` nor an
exception class name. The request-timing integration specs must pass unchanged.

## Risks / Trade-offs

- **[Double JSON parse on success]** The transport validates with `JSON.parse`, and `openapi-fetch` parses again.
  → ADAS answers are aggregate rows or a bounded session page (see the usage-history "Bounded upstream work"
  requirements), so the cost is small. A follow-up SDK hook (D1) would remove it. Measure it on the timing
  integration specs, which must not regress.
- **[The body is held in memory]** The text and the parsed object both exist briefly. → `openapi-fetch` already
  buffers the text when there is no `Content-Length`, so peak memory does not change in kind.
- **[`answered … in <ms>ms` now includes the body time for 2xx JSON calls]** → This is intended: the line now marks
  the outcome. Operators who compared it with the request-timing `analytics` phase see a closer match.
- **[Request timing]** The `analytics` interval ends at body completion or failure. Moving the body read into the
  transport changes who reads the body, not when the read completes. The request-timing specs guard this.
- **[Classification by signal state]** If the platform aborts for another reason while a signal is also aborted, the
  line names the signal. → This is acceptable: the signal state is the one fact the transport owns, and the error
  text still goes to the helpers.
- **[A noisier log in an outage]** There is now one transport `warn` per failed call. → Each failed call already wrote
  an `error` line per feature request, and the incident showed that silence costs more than one line per call.

## Migration Plan

Deploy normally; there is no configuration, API or data change. To roll back, revert the commit. Log consumers that
match `ServiceUnavailableException (503)` or `<Class> (<status>)` in usage-history lines must switch to the new
phrases, and the README documents them.
