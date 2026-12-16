# dial-analytics-client Specification

## Purpose

Covers the process-wide DIAL Analytics (ADAS) transport that `DialAnalyticsClientService` owns in `apps/chat-api/src/dial/dial-analytics-client.service.ts`, and the result helpers in `apps/chat-api/src/dial/dial-analytics-result.ts`. The capability makes every ADAS call's outcome visible in the server logs, without secrets, and keeps that outcome available to the features that call ADAS.

## Requirements

### Requirement: Every DIAL Analytics call logs its outcome once

The ADAS transport SHALL write exactly one log line per call once the outcome is known. A JSON call has its outcome after its 2xx body is read. Every line SHALL start with `DIAL Analytics <METHOD> <path>`, where the path is relative to `ANALYTICS_URL` and has no query string. Every line SHALL include the elapsed milliseconds. After logging a failure, the transport SHALL rethrow it unchanged.

#### Scenario: A successful call

- **GIVEN** ADAS answers `200` with a JSON body
- **WHEN** chat-api reads the caller's usage-log schema
- **THEN** exactly one `debug` line `DIAL Analytics GET /v1/… answered 200 in <ms>ms` is written, after the body was read, and no `warn` or `error` line is written by the transport

#### Scenario: A non-ok status

- **GIVEN** ADAS answers `503`
- **WHEN** a usage query is sent
- **THEN** exactly one `warn` line `DIAL Analytics POST /v1/queries/execute answered 503 in <ms>ms` is written, and the error body is discarded unread, as before

#### Scenario: The connection fails

- **GIVEN** the connection to ADAS is refused or reset, or its DNS lookup, TLS handshake or socket fails
- **WHEN** a call is sent
- **THEN** exactly one `warn` line `DIAL Analytics <METHOD> <path> failed after <ms>ms: <name>: <message> [cause=<code>: <message>]` is written, for example `… failed after 23ms: TypeError: fetch failed [cause=ECONNRESET: read ECONNRESET]`
- **AND** the call rejects with the same error the platform `fetch` raised

#### Scenario: ADAS does not answer within the timeout

- **GIVEN** ADAS sends no headers within `ANALYTICS_TIMEOUT_MS`
- **WHEN** a call is sent
- **THEN** exactly one `warn` line `DIAL Analytics <METHOD> <path> timed out after <ms>ms` is written

#### Scenario: The caller aborts

- **GIVEN** the caller's own abort signal fires before ADAS answers or before the body is read
- **WHEN** a call is in flight
- **THEN** exactly one `debug` line `DIAL Analytics <METHOD> <path> aborted by the caller after <ms>ms` is written, and no `warn` line is written

#### Scenario: The body fails after a 2xx status

- **GIVEN** ADAS answers `200`, and its body then stalls past `ANALYTICS_TIMEOUT_MS` or its connection resets mid-body
- **WHEN** the transport reads the body
- **THEN** exactly one `warn` line names the status, says that the body timed out or failed, and gives the elapsed time, for example `DIAL Analytics GET /v1/… answered 200 but its body timed out after <ms>ms`, or `… answered 200 but its body failed after <ms>ms: TypeError: terminated [cause=UND_ERR_SOCKET: …]`
- **AND** no `answered 200 in` line is written for that call

### Requirement: An unreadable 2xx body is logged without its content

A body is unreadable when it is empty, is not JSON, or is JSON `null`. When a 2xx answer to a call that asked for JSON has an unreadable body, the transport SHALL log one `warn` line with the status, the `Content-Type` (sanitized, or `none`), the body length and the elapsed time, never the body. A call that sets its own `Accept`, and a `204`, `205` or `HEAD` answer, SHALL be returned unread.

#### Scenario: An ingress page served with 200

- **GIVEN** a proxy in front of ADAS answers `200` with `Content-Type: text/html` and a 1,234-byte HTML page
- **WHEN** a usage query is sent
- **THEN** exactly one `warn` line `DIAL Analytics POST /v1/queries/execute answered 200 with an unreadable body in <ms>ms (Content-Type text/html, 1234 bytes)` is written
- **AND** no text of the page appears in any log line
- **AND** the call fails the same way as before this change, with `ServiceUnavailableException('DIAL Analytics is currently unavailable')`

#### Scenario: An empty 2xx body

- **GIVEN** ADAS answers `200` with an empty body
- **WHEN** a call is sent
- **THEN** exactly one `warn` line reports an unreadable body of `0 bytes`

#### Scenario: A call that negotiates its own type

- **GIVEN** a call sets its own `Accept` header, for example a CSV export
- **WHEN** ADAS answers `200`
- **THEN** the transport returns the response with its body unread and writes the `answered 200 in <ms>ms` line when the headers arrive

#### Scenario: An answer with no content

- **GIVEN** ADAS answers `204` to a call that asked for JSON
- **WHEN** the call completes
- **THEN** exactly one `debug` line `DIAL Analytics <METHOD> <path> answered 204 in <ms>ms` is written, and no `warn` line

### Requirement: DIAL Analytics transport lines never carry secrets

The ADAS transport log lines SHALL NOT contain the bearer token, any request or response header value except a sanitized `Content-Type`, the query document, an ADAS response body (error or success), any row value, or the URL query string. Error text SHALL be included only through the shared secret-redacting describer in `apps/chat-api/src/common/utils/log-safe.ts`.

#### Scenario: No secret in any failure line

- **GIVEN** each failure above: a refused connection, a reset, a timeout, a caller abort, a non-ok status with an error body, and a 2xx answer with a non-JSON body that contains the caller's token
- **WHEN** the call fails
- **THEN** no log line contains the token, the request body, or any part of either response body

### Requirement: DIAL Analytics exceptions carry the failure reason

Each exception the ADAS result helpers throw SHALL keep its class and message. It SHALL also carry a reason: `answered` with the raw ADAS status, `timed_out`, `aborted`, `unreachable`, `unreadable_body`, or `unexpected` with the error name. A feature SHALL be able to describe the failure from that reason. An exception that did not come from an ADAS call SHALL carry no reason.

#### Scenario: A real ADAS 5xx keeps its raw status

- **GIVEN** ADAS answers `503`
- **WHEN** the result helper maps the answer
- **THEN** it throws `BadGatewayException`, as before, and the described failure is `DIAL Analytics answered 503`

#### Scenario: Failures without a status are told apart

- **WHEN** an ADAS call times out, is aborted by the caller, cannot connect, answers 2xx with an unreadable body, or throws anything else
- **THEN** the thrown exception class and message are unchanged from today, and the described failure is `DIAL Analytics timed out`, `DIAL Analytics call was aborted by the caller`, `DIAL Analytics was unreachable`, `DIAL Analytics answered an unreadable body` or `DIAL Analytics call failed with <ErrorName>`, respectively
- **AND** none of these descriptions contains `503` or the name of an exception class

#### Scenario: The reason agrees with the transport

- **GIVEN** the caller aborts a call with a reason of its own, such as `new Error('client went away')`
- **WHEN** the result helper maps the rejection
- **THEN** the described failure is `DIAL Analytics call was aborted by the caller`, as the transport line says, because a timeout or a caller abort is read from the transport's signals, not from the error's name

### Requirement: A caller may mark the statuses it expects

A caller SHALL be able to name, per call, the ADAS statuses it expects as a normal answer, such as `404` for an
optional entity. The transport SHALL log such an answer at `debug` instead of `warn`, with the same line text, and
SHALL map it as any other answer. The marker SHALL NOT be sent to ADAS. A status the call did not name SHALL keep its
`warn` line.

#### Scenario: An optional entity that is not there

- **GIVEN** a schema read of `user_usage_hourly` that names `404` as expected, and ADAS answers `404`
- **WHEN** the call completes
- **THEN** exactly one `debug` line `DIAL Analytics GET /v1/queries/entities/schema/user_usage_hourly answered 404 in
  <ms>ms` is written, no `warn` line is written by the transport, and the caller receives the same
  `NotFoundException` as without the marker

#### Scenario: Another status of the same call

- **GIVEN** the same call, and ADAS answers `503`
- **WHEN** the call completes
- **THEN** exactly one `warn` line `… answered 503 in <ms>ms` is written

#### Scenario: The marker stays in chat-api

- **WHEN** a call that names expected statuses is sent
- **THEN** the request ADAS receives carries no header or parameter naming them
