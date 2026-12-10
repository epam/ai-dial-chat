# generation-credential-freshness Specification

## Purpose

Defines how a long-running foreground generation keeps a valid DIAL Core credential for its whole run when the access token it started with expires. The state is owned by the backend (`apps/chat-api/src/auth/`) and lives in memory, per instance.

## Requirements

### Requirement: An instance remembers the latest access token of a session while a generation needs it

The backend SHALL keep, per instance and in memory only, the latest access token and its expiry for each cookie principal (`c:<sid>`, `apps/chat-api/src/auth/session/principal-key.ts`) that has a running foreground generation or a deferred terminal write on that instance. Every request that cookie authentication accepts SHALL offer its token. An offer replaces the stored token only when its expiry is later. Offers for other principals are discarded.

#### Scenario: A request from the same session updates the known token

- **GIVEN** a foreground generation of session `s1` runs on instance A with a token expiring at `T`
- **WHEN** a request of session `s1` is authenticated on instance A with a refreshed token expiring at `T + 300`
- **THEN** instance A knows the refreshed token for `c:s1`

#### Scenario: An older token never replaces a newer one

- **WHEN** a request of the same session arrives with a token that expires earlier than the known one
- **THEN** the known token is unchanged

#### Scenario: Nothing is kept for a session without a generation

- **WHEN** a request of a session with no running generation or deferred write on the instance is authenticated
- **THEN** no token of that session is kept by the instance after the request

#### Scenario: The entry is dropped when its last user ends

- **WHEN** the last generation and the last deferred write of a principal on the instance settle
- **THEN** the instance no longer holds a token for that principal

### Requirement: A generation uses the freshest unexpired credential for every storage call

After the start-state write, every DIAL Core call a foreground generation makes on its own behalf SHALL use the freshest unexpired access token known for its principal, falling back to the token it started with. This covers marker re-reads, the terminal write, a release write and a deferred terminal write. The upstream completion request keeps the token it was opened with.

#### Scenario: The terminal write uses a token the tab refreshed meanwhile

- **GIVEN** a generation started with a token that expired during the run, and the tab's own requests to the same instance refreshed the session
- **WHEN** the terminal write runs
- **THEN** it is authorized with the refreshed token and stores the final answer

#### Scenario: Re-reads keep honouring a Stop after the start token expired

- **GIVEN** the start token expired and a fresher token of the same session is known
- **WHEN** another instance stores `stopRequestedAt` on the marker
- **THEN** the next re-read, authorized with the fresher token, stops the generation

### Requirement: Logout discards the session's known credential

`POST /api/v1/auth/logout` SHALL remove the token the instance knows for the logged-out cookie principal. After that, a generation of that session SHALL use only the token it started with or one renewed in-stream before the logout.

#### Scenario: A logged-out session's refreshed token is not used

- **GIVEN** an instance knows a refreshed token for session `s1`
- **WHEN** session `s1` logs out on that instance
- **THEN** the instance no longer holds that token, and the next storage call of the generation uses its start token

### Requirement: The completions route starts with access-token headroom

When `POST /api/v1/conversations/completions` or `POST /api/v1/projects/:id/conversations/completions` is authenticated with a cookie session that has a refresh token, the backend SHALL refresh the session before the handler runs when more than half of the access token's lifetime has elapsed. Lifetime is measured from the session's token issue time (`iat`) to `at_exp`. The refreshed cookie and `X-CSRF-Token` SHALL be set before the SSE headers. Other routes keep the 60-second rule.

#### Scenario: A half-spent token is refreshed before streaming

- **GIVEN** a cookie session whose 300-second access token has 120 seconds left
- **WHEN** the browser posts a completion
- **THEN** the session is refreshed once, the response sets the new session cookie before the stream starts, and the generation starts with the refreshed token

#### Scenario: A fresh token is not refreshed

- **WHEN** the browser posts a completion with an access token that has more than half of its lifetime left
- **THEN** no refresh exchange is made

#### Scenario: Other routes keep the 60-second rule

- **WHEN** `GET /api/v1/auth/me` is authenticated with a token that has 120 of 300 seconds left
- **THEN** no refresh exchange is made

#### Scenario: A failed headroom refresh does not reject a still-valid session

- **GIVEN** more than 60 seconds of the access token remain
- **WHEN** the headroom refresh fails with an identity-provider error
- **THEN** the completion is authorized with the current token, and the failure is logged and counted like any refresh failure

### Requirement: In-stream renewal is opt-in per provider

A generation SHALL renew its access token from the session's refresh token only when the session's provider sets `AUTH_<PROVIDER>_REUSABLE_REFRESH_TOKEN=true` (`auth-provider-env-config`). It renews when every known token expires within 60 seconds and a storage call is due. Concurrent renewals of one principal on an instance share one exchange. Without the opt-in, no refresh token is used after the request that started the generation.

#### Scenario: An opted-in provider renews inside the stream

- **GIVEN** the provider sets `AUTH_KEYCLOAK_REUSABLE_REFRESH_TOKEN=true`, and no request from the session reached the instance after the start token expired
- **WHEN** the terminal write is due
- **THEN** the generation renews its token once, and the terminal write stores the answer with the renewed token

#### Scenario: A provider without the opt-in never renews in-stream

- **WHEN** the same generation runs for a provider without the variable
- **THEN** no refresh-token exchange is made after the completion request was authenticated

#### Scenario: A failed renewal falls back to the known tokens

- **WHEN** the in-stream renewal fails or is rejected by the identity provider
- **THEN** the storage call uses the freshest known token, and the session's browser cookie is not cleared

### Requirement: A rejected refresh token ends in-stream renewal

After an identity-provider failure, the next in-stream renewal SHALL wait at least 30 seconds. When the identity provider rejects the refresh token (`invalid_grant`, including a race `RefreshService` absorbs) or the session is no longer valid, the instance SHALL drop that principal's renewal state and SHALL NOT exchange that refresh token again. A later generation of the session renews from the session of the request that started it.

#### Scenario: An identity-provider failure is retried after the delay

- **GIVEN** an in-stream renewal failed with an identity-provider error
- **WHEN** a storage call is due 30 seconds or more later and every known token still expires within 60 seconds
- **THEN** the generation renews once more

#### Scenario: A rejected refresh token is never exchanged again

- **GIVEN** the identity provider answered an in-stream renewal with `invalid_grant`, or `RefreshService` absorbed that answer as a lost race
- **WHEN** later storage calls of the session's generations are due
- **THEN** no further exchange is made with that refresh token, and the calls use the freshest known token

### Requirement: In-stream renewal never changes the browser session

An in-stream renewal SHALL NOT itself set or clear any cookie and SHALL NOT change the session's CSRF token. Its renewed tokens SHALL reach a cookie only through a browser refresh that shares its exchange; otherwise they SHALL stay in the instance's memory for that principal's generations and deferred writes, and SHALL be discarded when the principal's entry is dropped. A renewal SHALL NOT extend the session's rolling deadline (`session_exp`).

#### Scenario: A browser refresh that shares a renewal's exchange stores its result

- **GIVEN** an in-stream renewal of session `s1` is in flight on an instance
- **WHEN** a browser request of `s1` needs a refresh on that instance
- **THEN** it receives the renewal's result (`RefreshService` coalesces per `sid`), and its response sets the session cookie with the renewed tokens, the same CSRF token and a fresh `session_exp`

#### Scenario: The browser keeps its own session after a renewal

- **GIVEN** a generation renewed its token in-stream
- **WHEN** the browser's next request arrives
- **THEN** it is authenticated from the browser's own cookie, refreshed through the normal path when due, and stays signed in

#### Scenario: An expired session is not revived by a renewal

- **GIVEN** the session's `session_exp` has passed
- **WHEN** a storage call of its generation is due
- **THEN** no in-stream renewal is made

### Requirement: Header-token generations keep their start token

A generation started by a header-token (`Authorization: Bearer`) request SHALL use the token it started with for every storage call. No token is remembered for a header principal, no renewal is made, and its behaviour is unchanged.

#### Scenario: A bearer caller's generation is unaffected

- **WHEN** a header-authenticated generation's terminal write runs
- **THEN** it is authorized with the token of the request that started it

### Requirement: Credential handling is observable without secrets

Each in-stream renewal SHALL be recorded by the existing refresh-duration instrument (`bff-auth-session-metrics`) as one real exchange. A headroom refresh SHALL be recorded the same way. Log lines about credential selection, renewal or deferred writes MAY carry the generation id and the conversation path. They SHALL NOT carry tokens, cookie values, principal identity or message text.

#### Scenario: A renewal is counted as an exchange

- **WHEN** a generation renews its token in-stream
- **THEN** one refresh-duration observation is recorded with the provider and the exchange outcome

#### Scenario: Logs carry no tokens

- **WHEN** a terminal write is retried with a fresher credential
- **THEN** the log line names the generation id and no token or principal
