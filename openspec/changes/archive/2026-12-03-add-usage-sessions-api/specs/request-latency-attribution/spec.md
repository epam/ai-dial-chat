# Spec Delta

## MODIFIED Requirements

### Requirement: Overlap-safe DIAL Analytics attribution

Analytics time SHALL be the union of request-local wire intervals observed through the shared DIAL Analytics transport owned by `DialAnalyticsClientService` in `apps/chat-api/src/dial/dial-analytics-client.service.ts`, from outgoing request creation through body completion, failure or cancellation, clipped at the incoming request's terminal time. Attribution SHALL NOT alter that transport's timeout, redirect, User-Agent, logging or error-body handling.

#### Scenario: Concurrent Analytics calls

- **WHEN** two DIAL Analytics calls overlap within one incoming request, as usage-history schema discovery and its queries do
- **THEN** the overlap counts once in `analytics`, which cannot exceed total
- **AND** neither call adds to `core`

#### Scenario: Usage history request

- **WHEN** `GET /api/v1/user/usage/history` completes after waiting on DIAL Analytics and making no Core call
- **THEN** `analytics` is greater than zero, `core` is zero and `chat` equals total minus `analytics`

#### Scenario: Usage totals request

- **WHEN** `GET /api/v1/user/usage/totals` completes after its schema read and its two parallel window queries to DIAL Analytics, making no Core call
- **THEN** `analytics` covers the schema read and the union of the two queries, counting their overlap once, `core` is zero and `chat` equals total minus `analytics`

#### Scenario: Usage sessions request

- **WHEN** `GET /api/v1/user/usage/sessions` completes after its schema read, its three parallel queries and its MCP count to DIAL Analytics, making no Core call
- **THEN** `analytics` covers the schema read, the union of the three parallel queries counting their overlap once, and the MCP count, `core` is zero and `chat` equals total minus `analytics`

#### Scenario: Failed call with a cancelled error body

- **WHEN** DIAL Analytics answers a non-2xx status and the transport cancels the error body unread
- **THEN** the Analytics interval ends no later than that cancellation and does not run on to the incoming request's settlement

#### Scenario: Timed-out or caller-aborted call

- **WHEN** a DIAL Analytics call is aborted by `ANALYTICS_TIMEOUT_MS` or by the caller's signal
- **THEN** its interval ends at the abort

#### Scenario: Call still open at settlement

- **WHEN** the incoming response settles while a DIAL Analytics call is still in flight
- **THEN** `analytics` is clipped at settlement and the later completion does not change the recorded observation
