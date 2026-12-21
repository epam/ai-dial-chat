# Spec Delta

## ADDED Requirements

### Requirement: A build that supports 1.4.1 reads 1.4.1 and 1.4.0 snapshots alike

A build that lists `1.4.1` among its supported versions SHALL bundle `ai-dial-chat-1.4.1.json`, accept a `1.4.1` snapshot carrying its pinned `schemaSha256`, and keep accepting `1.4.0` snapshots against `ai-dial-chat-1.4.0.json`. The section annotations SHALL NOT change acceptance, values or feature gates: the same payload resolves to the same effective configuration under either version.

**Observability:** none new; a rejection keeps the existing `unsupported_schema` reason.

#### Scenario: A 1.4.1 snapshot is accepted

- **WHEN** an `ai-dial-chat` snapshot carries `schemaVersion` `1.4.1` with its pinned `schemaSha256` and sets the banner, `onboarding.hints` and both account menu lists
- **THEN** it is accepted as the instance's snapshot

#### Scenario: A 1.4.0 snapshot keeps working on a 1.4.1 build

- **WHEN** a build that supports `1.4.1` reads a `1.4.0` snapshot with its pinned hash
- **THEN** it is accepted against `ai-dial-chat-1.4.0.json`

#### Scenario: Same payload, same effective configuration

- **WHEN** the same payload is published once under `1.4.0` and once under `1.4.1`, and the active keys are unchanged
- **THEN** the client configuration served for each revision is the same

#### Scenario: A 1.4.1 publication reaches an older build

- **WHEN** a build that supports only `1.0.0` to `1.4.0` reads a `1.4.1` snapshot
- **THEN** it is rejected with `unsupported_schema` and the previous snapshot stays active
