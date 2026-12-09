# model-custom-routes Specification

## Purpose

Lets an administrator declare, in a model's curated `catalog_properties`, the extra DIAL Core paths a user can call that model through, and defines the single BFF contract that validates and forwards those declarations for display.

## Requirements

### Requirement: Models declare custom routes in catalog_properties.customRoutes

A model's DIAL Core `catalog_properties` MAY carry `customRoutes`: an array of route declarations, each `{ name, method, path, description?, requestExample? }`. The declaration is display data that DIAL Core stores and serves unchanged. The BFF SHALL read it only from model records, and never from applications or toolsets.

#### Scenario: A realtime and an OpenRouter-style route on one model

- **GIVEN** DIAL Core returns model `gpt-4o` with this `catalog_properties`:

  ```json
  {
    "vendor": "OpenAI",
    "customRoutes": [
      {
        "name": { "en": "OpenRouter-compatible", "de": "OpenRouter-kompatibel" },
        "method": "POST",
        "path": "/v1/chat/completions",
        "description": "Same model through the OpenRouter route",
        "requestExample": { "model": "gpt-4o", "messages": [{ "role": "user", "content": "Hello" }] }
      },
      { "name": "Realtime", "method": "WEBSOCKET", "path": "/openai/realtime?deployment=gpt-4o" }
    ]
  }
  ```

- **WHEN** the BFF projects the model for the model catalog or for deployment details
- **THEN** both routes are forwarded with the same five fields and values, in that order

#### Scenario: Applications and toolsets ignore customRoutes

- **WHEN** DIAL Core returns an application or a toolset whose `catalog_properties` carries a valid `customRoutes` array
- **THEN** that entity's projected catalog properties have no `customRoutes`

### Requirement: Custom route paths stay relative to the DIAL Core base

A custom route's `path` SHALL be kept only when it is a string of at most 2048 characters that starts with exactly one `/`, contains no whitespace, control character, `\` or `#`, and has no `.` or `..` path segment before its query, including the percent-encoded forms. Its query is kept. An entry with any other `path` SHALL be dropped. The kept path is forwarded unchanged.

#### Scenario: Path with a query is kept

- **WHEN** a declaration has `path: "/openai/realtime?deployment=gpt-4o&api-version=2024-10-01"`
- **THEN** the forwarded entry carries exactly that path

#### Scenario: Absolute and protocol-relative URLs are dropped

- **WHEN** declarations have `path` values `"https://evil.example/v1"`, `"//evil.example/v1"`, `"/\\evil.example"` and `"v1/chat/completions"`
- **THEN** none of the four entries is forwarded

#### Scenario: Traversal, fragments and whitespace are dropped

- **WHEN** declarations have `path` values `"/openai/../v1/admin"`, `"/openai/%2E%2E/v1"`, `"/openai/./x"`, `"/v1/chat#x"`, `"/v1/chat completions"` and `"/v1/chat\ncompletions"`
- **THEN** none of the six entries is forwarded

### Requirement: Custom route names and descriptions are LocalizedText

`name` SHALL be a non-empty string of at most 120 characters, or a locale map whose keys match `^[a-z]{2}(-[A-Z]{2})?$` and whose values are such strings. Invalid map entries are dropped. An entry whose name is missing, or whose map keeps no entry, SHALL be dropped. `description` follows the same rule with a 500-character limit. An invalid `description` is omitted, and the route is kept.

#### Scenario: Locale map keeps only its valid entries

- **WHEN** a declaration has `name: { "en": "Realtime", "EN": "x", "de": 3, "fr": "" }`
- **THEN** the forwarded name is `{ "en": "Realtime" }`

#### Scenario: Missing name drops the route

- **WHEN** a declaration has no `name`, `name: ""`, `name: 42` or `name: { "xx-yy": "Realtime" }`
- **THEN** that entry is not forwarded

#### Scenario: Invalid description is omitted

- **WHEN** a declaration has a valid name, method and path and `description: ["not", "text"]`
- **THEN** the entry is forwarded without `description`

### Requirement: Custom route methods and request examples are bounded

`method` SHALL be one of `GET`, `POST`, `PUT`, `PATCH`, `DELETE` or `WEBSOCKET`, compared case-insensitively and forwarded in upper case; any other entry SHALL be dropped. `requestExample` SHALL be forwarded only for `POST`, `PUT` and `PATCH`, only when it is a JSON object, and only when its JSON serialization is at most 8192 characters; otherwise it is omitted and the route is kept.

#### Scenario: Lower-case method is normalized

- **WHEN** a declaration has `method: "post"`
- **THEN** the forwarded entry has `method: "POST"`

#### Scenario: Unknown method drops the route

- **WHEN** a declaration has `method: "CONNECT"`, `method: "HEAD"` or no method
- **THEN** that entry is not forwarded

#### Scenario: Request example on a body-less method is omitted

- **WHEN** a `GET` or `WEBSOCKET` declaration carries `requestExample: { "q": 1 }`
- **THEN** the entry is forwarded without `requestExample`

#### Scenario: Oversized or non-object example is omitted

- **WHEN** a `POST` declaration carries a `requestExample` that is an array, a string, or an object whose JSON exceeds 8192 characters
- **THEN** the entry is forwarded without `requestExample`

### Requirement: Custom routes forward only known fields, bounded in number

Each forwarded entry SHALL contain only `name`, `method`, `path`, `description` and `requestExample`. Any other field, such as `upstreams`, `key` or `userRoles` copied from a Core route definition, SHALL never be forwarded. At most 20 entries are forwarded: the first valid ones in declared order. A later entry with the same `method` and `path` as a kept one is dropped. `customRoutes` is omitted when no valid entry remains.

#### Scenario: A pasted Core route never leaks its upstream key

- **WHEN** a declaration is `{ "name": "OpenRouter", "method": "POST", "path": "/v1/chat/completions", "upstreams": [{ "endpoint": "https://openrouter.ai/api/v1", "key": "sk-secret" }], "userRoles": ["admin"] }`
- **THEN** the forwarded entry is `{ "name": "OpenRouter", "method": "POST", "path": "/v1/chat/completions" }`, and no projected response contains `sk-secret`

#### Scenario: More than twenty valid routes

- **WHEN** `customRoutes` has 25 valid, distinct declarations
- **THEN** only the first 20 are forwarded, in declared order

#### Scenario: Duplicates and an empty result

- **WHEN** `customRoutes` is `[]`, is not an array, or contains only invalid entries
- **THEN** no `customRoutes` key is forwarded
- **AND** when two valid entries share `method: "POST"` and `path: "/v1/chat/completions"`, only the first is forwarded

### Requirement: The recommended catalog-schema fragment is documented

`apps/chat-api/README.md` SHALL document the `customRoutes` property for an administrator's model catalog schema in DIAL Core `catalogSchemas`. The documented fragment SHALL set `additionalProperties: false` on each item. The README SHALL state the validation rules above, that paths are relative to the DIAL Core external URL and must never carry secrets, and that Core validates `catalog_properties` only for a model whose `catalog_schema_id` names the schema.

#### Scenario: Strict item schema rejects a pasted route

- **GIVEN** an administrator's model catalog schema contains the documented fragment
- **AND** the model's `catalog_schema_id` names that schema
- **WHEN** the model is saved with a `customRoutes` item that carries `upstreams`
- **THEN** DIAL Core rejects the model's `catalog_properties` validation, because the item allows no additional properties

#### Scenario: The BFF does not depend on the schema

- **GIVEN** a deployment whose catalog schema does not declare `customRoutes`
- **WHEN** a model's `catalog_properties` nevertheless carries valid and invalid declarations
- **THEN** the BFF forwards exactly the entries the rules above keep
