# Tasks

Slicing: risk-first, then vertical. Slice 1 proves the riskiest part: the transport reads the 2xx body without
breaking SDK parsing or request timing. Slice 2 carries the reason through the helpers. Slice 3 rewords the feature
lines that consume it. Each slice lands its own tests and docs. Follow `apps/chat-api/AGENTS.md` and
`.claude/rules/nestjs-best-practices.md` (Logger, no `console.log`, no `as string`, co-located specs).

## 1. Transport logs every outcome (`dial-analytics-client`: outcome, unreadable body, no secrets)

- [x] 1.1 In `apps/chat-api/src/dial/dial-analytics-client.service.ts` (`fetchAnalytics`), wrap the `fetch` call in a `try` and add a private failure logger that classifies the failure by `timeout.aborted` / `callerSignal?.aborted`. It writes `timed out after <ms>ms` (`warn`), `aborted by the caller after <ms>ms` (`debug`) or `failed after <ms>ms: <describeErrorForLog>` (`warn`), then rethrows the error unchanged (design D2).
  Verification: `npm run test:file -- apps/chat-api/src/dial/tests/dial-analytics-client.service.spec.ts`, with new cases:
  - a refused connection, asserting `cause=ECONNREFUSED`;
  - a socket destroyed before the headers, asserting `cause=ECONNRESET`;
  - a headers timeout;
  - a caller abort, asserting a `debug` line only.
- [x] 1.2 In the same transport, when it set `Accept: application/json` itself and the response is ok (design D1):
  - read the body with `response.text()` inside the same armed signal;
  - judge it readable when it is non-empty and parses to something other than `null`;
  - return `new Response(text, …)` with the original headers minus `Content-Length` and `Content-Encoding`;
  - write the `debug` `answered <status> in <ms>ms` line only after a readable body;
  - otherwise write one `warn` line `answered <status> with an unreadable body in <ms>ms (Content-Type <sanitizeLogText|none>, <bytes> bytes)`;
  - route a body-read failure through the 1.1 logger with the body phase (`answered <status> but its body timed out|failed after …`).

  A call that set its own `Accept` keeps today's path.
  Verification: the same spec file, with new cases:
  - a 200 HTML page;
  - a 200 empty body;
  - a 200 `null`;
  - a reset mid-body (the fake server destroys the socket after a partial chunk);
  - the existing "body stalls past the timeout" case, now also asserting its single `answered 200 but its body timed out` line;
  - a success, asserting exactly one `debug` line and that the parsed result is unchanged;
  - a caller-set `Accept`, asserting the body is unread.
- [x] 1.3 Add one table-driven case to `apps/chat-api/src/dial/tests/dial-analytics-client.service.spec.ts`. For every failure kind from 1.1 and 1.2, with the token also placed inside the 200 HTML body and the error body, assert that the call writes exactly one transport line and that no logged text contains the token, the request body or either response body.
  Verification: `npm run test:file -- apps/chat-api/src/dial/tests/dial-analytics-client.service.spec.ts`.
- [x] 1.4 Confirm that request-time attribution is unchanged by the body read moving into the transport.
  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/user-usage-history.timing.integration.spec.ts`, plus the `sessions` and `totals` timing integration specs, all passing unmodified.
- [x] 1.5 Update the class JSDoc of `DialAnalyticsClientService` and the `**Transport.**` paragraph in `apps/chat-api/README.md`. They must say that every call's outcome is logged once (status, failure with cause code, timeout, caller abort, unreadable 2xx body with `Content-Type` and size), never the token or a body, and that a 2xx JSON body is read by the transport.
  Verification: `npm run validate:docs`.
- [x] 1.6 Run `npm run verify:changed` for the slice.

## 2. Failure reason on the exception (`dial-analytics-client`: exceptions carry the reason)

- [x] 2.1 Create `apps/chat-api/src/dial/dial-analytics-failure.ts` with:
  - the string enum `DialAnalyticsFailureReason` (in `apps/chat-api/src/dial/types/dial-analytics-failure-reason.ts`);
  - the class `DialAnalyticsFailure { reason; status?; errorName? }`, with no `code` or `message` field;
  - `describeDialAnalyticsFailure(error): string | undefined`, returning exactly the phrases of the `dial-analytics-client` spec (design D3).

  Verification: a new `npm run test:file -- apps/chat-api/src/dial/tests/dial-analytics-failure.spec.ts` covers every reason's phrase and `undefined` for an exception without one.
- [x] 2.2 In `apps/chat-api/src/dial/dial-analytics-result.ts`, make `readDialAnalyticsData` and `handleDialAnalyticsFailure` set `cause` to a `DialAnalyticsFailure` on the exception that `dialAnalyticsErrors` throws, following the D3 table: the raw status for a non-ok answer, `UnreadableBody` for `data == null` and `SyntaxError`, `TimedOut`, `Aborted`, `Unreachable`, and `Unexpected` with the name. An exception that already carries a reason is rethrown as is. Exception classes and messages do not change, and neither does `apps/chat-api/src/common/dial/dial-error.mapper.ts`. Update both JSDocs.
  Verification:
  - `npm run test:file -- apps/chat-api/src/dial/tests/dial-analytics-client.service.spec.ts`: the existing exception-class assertions still pass, and each case now also asserts `describeDialAnalyticsFailure` (for example, a real `503` gives `DIAL Analytics answered 503`, while the exception is still `BadGatewayException`);
  - `npm run test:file -- apps/chat-api/src/common/dial/dial-error.mapper.spec.ts` passes unmodified.
- [x] 2.3 Run `npm run verify:changed` for the slice.

## 3. Feature lines name the outcome (`user-usage-history`: the three observability requirements)

- [x] 3.1 In `apps/chat-api/src/usage-history/usage-analytics.ts`:
  - replace `describeError` with `describeAnalyticsOutcome`, which returns `describeDialAnalyticsFailure` or falls back to `DIAL Analytics call failed with <name>`;
  - reword `reportForbidden`, `reportUnavailable` and the own-rows refusal in `reportQueryFailure` to `${subject} unavailable: ${outcome}` and `${subject} refused: ${outcome} to …` (design D4).

  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-analytics.spec.ts`, with cases asserting:
  - a timeout, a network failure and an unreadable body each produce their phrase, with no `(503)` and no `Exception`;
  - a `403` refusal says `DIAL Analytics answered 403`.
- [x] 3.2 Reword the omitted-field warns to `…, <what> failed: ${outcome}`:
  - in `apps/chat-api/src/usage-history/usage-history.service.ts`: client breakdown (schema discovery, query, per-day query) and tokens (schema discovery, query);
  - in `apps/chat-api/src/usage-history/usage-sessions.service.ts`: MCP calls.

  Update the imports there and in `usage-totals.service.ts` if they use the renamed function.
  Verification: `npm run test:file -- apps/chat-api/src/usage-history/tests/usage-history.service.availability.spec.ts apps/chat-api/src/usage-history/tests/usage-sessions.service.spec.ts apps/chat-api/src/usage-history/tests/usage-totals.service.spec.ts`. Add one case per route: a refused connection gives an `unavailable` `error` line containing `was unreachable` and not `503`. Also add a token-query timeout `warn` that names `timed out`.
- [x] 3.3 In the `unavailable` row of the unavailable-reason table in `apps/chat-api/README.md`, state that the `error` line names the outcome: the raw ADAS status, `timed out`, `unreachable`, or `an unreadable body`. Point operators to the transport line that carries the cause code.
  Verification: `npm run validate:docs`.
- [x] 3.4 Run `npm run validate:specs` and `openspec validate log-dial-analytics-failures --strict`, then `npm run verify:changed` for the slice.

## 4. Integration

- [x] 4.1 Run `npm exec nx lint chat-api` and close the change with one `npm run verify:full`. Both must pass.

## Workflow follow-up

- Archive the change with `/opsx:archive` after review and merge. The archive creates `openspec/specs/dial-analytics-client/spec.md` and updates the three `user-usage-history` requirements.
- Follow-up outside this change: ask `@epam/ai-dial-typescript-sdk` for a response hook in `createAnalyticsSDK` (openapi-fetch middleware). With one, the transport no longer needs to re-parse the 2xx JSON body (design D1, Risks).
