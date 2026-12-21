# Spec Delta

## ADDED Requirements

### Requirement: Schema 1.4.1 is a PATCH successor of 1.4.0

`ai-dial-chat-1.4.1.json` SHALL differ from `ai-dial-chat-1.4.0.json` only in `$id` and in `dial:meta` members. The artifact test SHALL accept the pair under the PATCH rule, and SHALL keep rejecting a PATCH successor that changes anything outside the annotation keywords.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Section annotations under a PATCH bump

- **WHEN** the artifact test compares `ai-dial-chat-1.4.1.json` with `ai-dial-chat-1.4.0.json`
- **THEN** the only differences are `$id` and `dial:meta` members, every `1.4.0` valid fixture validates under `1.4.1`, and the test passes

#### Scenario: A section change cannot hide a validity change

- **WHEN** a successor at a PATCH version adds `dial:section` annotations and also narrows a `maxLength`
- **THEN** the artifact test fails with "a change outside annotation keywords needs at least a MINOR bump"

### Requirement: The index lists 1.4.1 and earlier versions stay frozen

`npm run managed-config-schema` SHALL write `ai-dial-chat-1.4.1.json` and an `index.json` whose `current` is `1.4.1` and whose `supported` is `["1.0.0", "1.1.0", "1.2.0", "1.3.0", "1.4.0", "1.4.1"]`. The `1.0.0`–`1.4.0` files, index entries and pins SHALL stay byte-for-byte and hash-for-hash unchanged; `1.4.0` stays pinned to `f8fa7fe2f187220dcea89c847f5b50a697e138836b7b773ce07d9962ce33d229`. The `1.4.1` schema SHALL stay within the 57,344-byte schema limit.

#### Scenario: Index after the generator runs

- **WHEN** `npm run managed-config-schema` runs on this change
- **THEN** `apps/chat-api/managed-config-schema/index.json` lists six versions, `current` is `1.4.1`, and the `1.4.1` entry's `schemaSha256` equals its pin

#### Scenario: 1.4.0 is read back unchanged

- **WHEN** the generator runs after the section annotations are added to the registry
- **THEN** `ai-dial-chat-1.4.0.json` and its index entry are unchanged, and the artifact test fails if either differs from the `1.4.0` pin

## MODIFIED Requirements

### Requirement: Deterministic schema generation from the registry

Chat SHALL generate the managed-configuration schema only from the registry's managed entries and contract constants. It SHALL read no environment variable, `.env` file or `ConfigService` value, and SHALL start no application module. Generating twice from the same registry SHALL produce deep-equal output. The schema SHALL be a JSON Schema 2020-12 document that meets all of the following:

- it declares `"$schema": "https://json-schema.org/draft/2020-12/schema"` and a root `$id` of `urn:dial:ai-dial-chat:managed-config:<schemaVersion>`;
- its root `type` is `object`;
- every `$ref` points inside the document (`#/...`) and no nested `$id` exists;
- it uses `dial:meta` with a nested `dial:propertyOrder`, `title`, `description` and, for hidden keys only, `isHidden: true` as editor annotations, and from 1.4.1 `dial:meta` also carries `dial:sections` on the `config` object and `dial:section` on each config key;
- each `default` comes from the registry and validates against its own schema;
- its canonical serialization is at most 57,344 bytes.

The schema SHALL compile under Ajv 2020 with `strict: false`, `allErrors: true` and `validateFormats: false`.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Repeated generation

- **WHEN** the generator runs twice without registry changes
- **THEN** both outputs are deep-equal

#### Scenario: Environment cannot leak

- **WHEN** the generator runs with `ANNOUNCEMENT_TITLE`, `USAGE_LIMITS_WARNING_THRESHOLD_PERCENT=90` and `DIAL_API_KEY` set in the process environment
- **THEN** the output is deep-equal to a run without them, and no environment value or secret appears in it

#### Scenario: Structural acceptance

- **WHEN** the generated schema is checked with Studio's rules
- **THEN** it has an object root, only internal references and no nested `$id`, compiles, and measures at most 57,344 canonical bytes

#### Scenario: Size budget is measured

- **WHEN** the artifact test runs
- **THEN** it records the canonical byte size in `index.json` and fails if the size exceeds 57,344 bytes
