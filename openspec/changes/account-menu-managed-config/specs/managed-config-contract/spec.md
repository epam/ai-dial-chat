## ADDED Requirements

### Requirement: Schema 1.4.0 managed set

Schema version 1.4.0 SHALL manage every config key and the one feature of 1.3.0 unchanged, plus `accountMenu.applications` and `accountMenu.resources`. Every 1.0.0, 1.1.0, 1.2.0 and 1.3.0 payload SHALL remain valid under 1.4.0, because the set of valid payloads only grows (a MINOR bump). The new keys are optional. `MANAGED_CONFIG_SCHEMA_VERSION` SHALL be `1.4.0`, `SUPPORTED_MANAGED_CONFIG_SCHEMA_VERSIONS` SHALL list it after `1.3.0`, and `PINNED_MANAGED_CONFIG_SCHEMA_SHA256` SHALL pin its hash by hand. The generated `ai-dial-chat-1.4.0.json` and the entry in `index.json` SHALL be committed, and `current` in `index.json` SHALL be `1.4.0`. Version `1.3.0` stays committed and frozen.

#### Scenario: Exported key set

- **WHEN** the 1.4.0 schema is generated
- **THEN** `properties.config.properties` has the 1.3.0 keys plus `accountMenu.applications` and `accountMenu.resources`, and `properties.features.properties` is unchanged

#### Scenario: Earlier publications validate under 1.4.0

- **WHEN** every valid fixture of the 1.0.0, 1.1.0, 1.2.0 and 1.3.0 fixture files is validated against the 1.4.0 artifact with Config Studio's Ajv options
- **THEN** every one is valid

#### Scenario: The previous version is frozen

- **WHEN** the generator runs after the 1.4.0 pin exists
- **THEN** it does not change the hash or the file of 1.3.0, and the artifact test fails when either differs from its pin

#### Scenario: Registry rule tests

- **WHEN** the registry rule tests run
- **THEN** both keys are managed config keys of `type: 'config'`, their descriptions name no environment variable, and the group rule lists them together

### Requirement: Payload limit with the account menu keys

Both account menu lists at their maximum SHALL fit the 57,344-byte payload limit together, and a representative 1.4.0 publication (the tour, three announcements, a banner, a full delivery policy, a welcome text, three tabs, both usage values, a usage-limits policy, and both account menu lists with three entries each) SHALL fit as well.

#### Scenario: Representative publication fits

- **WHEN** the representative 1.4.0 fixture is canonicalized
- **THEN** its size is at most 57,344 bytes
