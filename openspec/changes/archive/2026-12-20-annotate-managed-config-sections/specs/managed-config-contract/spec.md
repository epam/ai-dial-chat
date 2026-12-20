# Spec Delta

## ADDED Requirements

### Requirement: The managed config object names its sections

From schema `1.4.1` the exported `config` object SHALL carry `dial:meta.dial:sections`, an ordered array of `{ "id", "title" }`, and each of its properties SHALL carry `dial:meta.dial:section` naming one declared `id`. `features`, the root and value schemas carry none. The annotation SHALL NOT change which payloads are valid.

RTL: none. i18n: no Chat key; titles are English schema text. No feature flag.

#### Scenario: Sections are exported

- **WHEN** the `1.4.1` schema is generated
- **THEN** `properties.config["dial:meta"]` is `{ "dial:propertyOrder": 1, "dial:sections": [ … ] }`, every property of `properties.config.properties` has a `dial:meta["dial:section"]` that equals one declared `id`, and `properties.features` has no `dial:sections` and its properties no `dial:section`

#### Scenario: Validity is unchanged

- **WHEN** every `dial:sections` and `dial:section` member is removed from the `1.4.1` schema
- **THEN** the result equals the `1.4.0` schema apart from `$id`, and every valid and invalid fixture of `1.4.0` has the same outcome under both

### Requirement: Section declarations follow Config Studio's contract

Every declared section SHALL have an `id` of 1–64 ASCII letters, digits, `-` or `_`, unique within the list, and a `title` that is a non-blank plain string of at most 100 characters. Every declared section SHALL hold at least one key, and every managed config key SHALL name exactly one declared section, chosen in the key's registry entry next to its display order. The registry tests SHALL fail otherwise.

#### Scenario: Key without a declared section

- **WHEN** a managed config key names a section id that the declaration list does not contain
- **THEN** the registry tests fail and name the key

#### Scenario: Invalid declaration

- **WHEN** the declaration list holds an id with a space, a repeated id, or a title that is blank or longer than 100 characters
- **THEN** the registry tests fail and name the declaration

#### Scenario: Empty section

- **WHEN** a section is declared that no managed config key names
- **THEN** the registry tests fail

#### Scenario: A new managed config key needs a section

- **WHEN** a registry entry is classified as a managed config key without a section
- **THEN** the backend does not compile

### Requirement: Section order follows display order

The sections SHALL be declared in the order of their keys' `dial:propertyOrder`: sorting the managed config keys by `dial:propertyOrder` SHALL list each section's keys together, and the sections in declaration order. A form that renders sections and the plain property order SHALL therefore show the keys in the same sequence.

#### Scenario: Interleaved sections

- **WHEN** a key of the first section has an order between two keys of the second section
- **THEN** the registry tests fail

### Requirement: Schema 1.4.1 sections

Schema `1.4.1` SHALL declare exactly seven sections, in the order and with the English titles and keys listed in the scenario "Declared sections". A key's section SHALL follow its topic, never a key prefix alone.

#### Scenario: Declared sections

- **WHEN** the `1.4.1` schema is generated
- **THEN** `dial:sections` on `config` is, in this order:

| `id` | `title` | Keys |
| --- | --- | --- |
| `announcements` | Announcements | `announcement.title`, `announcement.description`, `announcement.items` |
| `welcome-screen` | Welcome screen | `welcomeScreen.description` |
| `onboarding-tour` | Onboarding tour | `onboarding.hints` |
| `celebrations` | Celebrations | `ui.activeEventId`, `ui.celebrationsEnabledByDefault` and the four `ui.celebrationDelivery.*` keys |
| `file-manager` | File Manager | `fileManager.availableTabs` |
| `usage-limits` | Usage limits | `usageLimits.warningThresholdPercent`, `usageLimits.spendingLimitsMode` |
| `account-menu` | Account menu | `accountMenu.applications`, `accountMenu.resources` |

#### Scenario: Celebrations section

- **WHEN** the `1.4.1` schema is generated
- **THEN** `ui.activeEventId`, `ui.celebrationsEnabledByDefault`, `ui.celebrationDelivery.mode`, `ui.celebrationDelivery.revision`, `ui.celebrationDelivery.externalScenes` and `ui.celebrationDelivery.externalEvents` name `celebrations`, and no other key does

#### Scenario: The usage-limits feature stays in Features

- **WHEN** the `1.4.1` schema is generated
- **THEN** `features.usageLimitsControl` stays under `properties.features` with no section annotation, while the two `usageLimits.*` config keys name `usage-limits`

### Requirement: Schema 1.4.1 managed set

Schema version `1.4.1` SHALL manage exactly the config keys and the feature of `1.4.0`, with the same value schemas, defaults, titles, descriptions, display orders and hidden flags. It is a PATCH bump. `MANAGED_CONFIG_SCHEMA_VERSION` SHALL be `1.4.1`, `SUPPORTED_MANAGED_CONFIG_SCHEMA_VERSIONS` SHALL list it after `1.4.0`, and `PINNED_MANAGED_CONFIG_SCHEMA_SHA256` SHALL pin its hash by hand. Version `1.4.0` stays committed and frozen.

#### Scenario: Exported key set

- **WHEN** the `1.4.1` schema is generated
- **THEN** `properties.config.properties` and `properties.features.properties` list the same 16 config keys and one feature as `1.4.0`

#### Scenario: Earlier publications validate under 1.4.1

- **WHEN** every valid fixture of the `1.0.0` to `1.4.0` fixture files is validated against the `1.4.1` artifact with Config Studio's Ajv options
- **THEN** every one is valid

## MODIFIED Requirements

### Requirement: Schema 1.4.0 managed set

Schema version 1.4.0 SHALL manage every config key and the one feature of 1.3.0 unchanged, plus `accountMenu.applications` and `accountMenu.resources`. Every 1.0.0, 1.1.0, 1.2.0 and 1.3.0 payload SHALL remain valid under 1.4.0, because the set of valid payloads only grows (a MINOR bump). The new keys are optional. `SUPPORTED_MANAGED_CONFIG_SCHEMA_VERSIONS` SHALL list it after `1.3.0`, and `PINNED_MANAGED_CONFIG_SCHEMA_SHA256` SHALL pin its hash by hand. The generated `ai-dial-chat-1.4.0.json` and its entry in `index.json` SHALL stay committed. Version 1.4.0 was the current version until 1.4.1 and is now frozen like `1.3.0`.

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
