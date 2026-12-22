## MODIFIED Requirements

### Requirement: Instrumentation point precedes parsing, guards, and routing
The application SHALL observe every HTTP request reaching its main application `http.Server`
before Fastify routing, native hooks, CORS handling, content parsing, guards and pipes execute,
by attaching a listener to the underlying `http.Server`'s `'request'` event, ahead of Fastify's own listener, rather than to a Nest
interceptor or an `app.use()` middleware whose position depends on registration order. This
instrumentation SHALL NOT alter request parsing, authentication, CORS, exception handling,
response bodies, or routing behavior.

#### Scenario: Guard rejection is observed
- **WHEN** a request is rejected by an authentication, CSRF, or feature-flag guard
  before reaching any controller
- **THEN** `dial.chat.http.requests.started` is incremented for that request
- **AND** `dial.chat.http.response.duration` records exactly one terminal data point for it

#### Scenario: Malformed or oversized body is observed
- **WHEN** a request's body fails JSON parsing or exceeds the configured body-size limit
- **THEN** `dial.chat.http.requests.started` is incremented for that request
- **AND** `dial.chat.http.response.duration` records exactly one terminal data point for it

#### Scenario: Unmatched route is observed
- **WHEN** a request path does not match any registered Nest route or static-asset path
- **THEN** `dial.chat.http.requests.started` is incremented for that request
- **AND** the terminal data point's `http.route` attribute is the bounded literal `unmatched`

#### Scenario: Request handling behavior is unaffected
- **WHEN** this instrumentation is active
- **THEN** the response status code, body, and headers for any given request are identical to
  what they would be with the instrumentation removed
