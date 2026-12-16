# Spec Delta

## ADDED Requirements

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
