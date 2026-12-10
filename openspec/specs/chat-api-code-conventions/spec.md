# Spec: chat-api-code-conventions

## Purpose

Code conventions that `chat-api` enforces by test or lint rather than by comment: share-invitation route parity with the SPA router, string enums for upload mode and OTEL exporters, no nested ternaries, the placement of the generation registry and naming services, one `.dial_folder` constant checked against `chat-shared`, SSE written by domain services through a port, one org-unit rights case table shared with `chat-shared`, and no `as string` outside the SDK-gap helpers.
## Requirements
### Requirement: Share-invitation routes are checked against the frontend router

`apps/chat-api/src/share/utils/share-resource.util.ts` SHALL keep its share-invitation route prefixes as backend constants, because `chat-api` (`type:backend`) cannot import `apps/chat`. Their parity with the frontend SHALL be enforced by `apps/chat-api/src/share/tests/share-invitation-routes.spec.ts`, which runs in the `chat-api:test` target. The spec reads `apps/chat/src/types/routes.ts` as text and asserts:

| Frontend `ROUTES` member | Backend value under test |
| --- | --- |
| `SharedInvitation` | `getInvitationRoutePath` for a catalog id, followed by `/:invitationId` |
| `ConversationSharedInvitation` | `getInvitationRoutePath` for a `conversations/` id, followed by `/:invitationId` |
| `ProjectSharedInvitation` | `getInvitationRoutePath` for a project id, followed by `/:invitationId` |

The spec SHALL fail with a message that names the member when a member is missing from `routes.ts` or its value differs. The comment above the constants SHALL point at this spec instead of asking readers to keep the values in sync by hand. No runtime code reads `routes.ts`.

#### Scenario: A frontend route rename fails the backend test

- **WHEN** `ROUTES.ConversationSharedInvitation` in `apps/chat/src/types/routes.ts` changes to `'/chats/shared/:invitationId'` while the backend constant stays `'/conversations/shared'`
- **THEN** `share-invitation-routes.spec.ts` fails and names `ConversationSharedInvitation`

#### Scenario: Matching routes pass

- **WHEN** the three frontend members and the backend constants agree, as they do today
- **THEN** the spec passes and the generated share links are unchanged

### Requirement: Upload mode and OTEL exporters are string enums

`chat-api` SHALL model these value sets as string enums, not literal unions:

- `UploadMode` with `Overwrite = 'overwrite'` and `CreateOnly = 'create-only'`, in `apps/chat-api/src/files/types/upload-mode.enum.ts`;
- `SingleSignalExporter` with `Otlp = 'otlp'` and `None = 'none'`, and `MetricsExporter` with `Otlp = 'otlp'` and `Prometheus = 'prometheus'`, in `apps/chat-api/src/telemetry/otel-config.ts`.

Code that validates, documents or compares these values SHALL use the enum members or `Object.values(...)` of the enum rather than repeating the literals. The `uploadMode` validation message, its OpenAPI `enum` list and order, and the parsed OTEL configuration for every `OTEL_*_EXPORTER` input SHALL stay as they are.

#### Scenario: Upload mode contract is unchanged

- **WHEN** `npm run openapi` runs after the change, and a request sends `uploadMode=bogus`
- **THEN** `libs/chat-api-client/openapi.json` has no diff, and the 400 response carries the same `uploadMode must be one of the following values: overwrite, create-only` message as before

#### Scenario: OTEL parsing is unchanged

- **WHEN** `parseOtelConfig` receives `OTEL_METRICS_EXPORTER` unset, `'otlp,prometheus'`, `'none'`, or `OTEL_TRACES_EXPORTER='none'`
- **THEN** it returns the same exporter lists and modes as before: `[prometheus]`, `[otlp, prometheus]`, `[]` and `none` respectively

### Requirement: chat-api forbids nested ternaries

`apps/chat-api/eslint.config.mjs` SHALL set `no-nested-ternary` to `error` for `apps/chat-api/src`. A nested conditional SHALL be written as an early return, an `if`/`else` or a named helper. `apps/chat-api/src` SHALL contain no `eslint-disable` directive for `no-nested-ternary`. The archive-upload result mapping that was once exempt is now the `getArchiveEntryUploadError` helper in `apps/chat-api/src/files/upload/archive-upload.ts`.

#### Scenario: Lint rejects a new nested ternary

- **WHEN** a contributor adds `a ? b : c ? d : e` anywhere in `apps/chat-api/src`
- **THEN** `nx lint chat-api` fails with `no-nested-ternary`

#### Scenario: No nested-ternary exceptions remain

- **WHEN** `apps/chat-api/src` is searched for `no-nested-ternary`
- **THEN** no `eslint-disable` directive for that rule is found

### Requirement: Generation registry and naming services live in domain sub-folders

`ConversationGenerationService` SHALL live in `apps/chat-api/src/conversations/generation/conversation-generation.service.ts`, beside the other generation code, with its spec co-located as that folder's specs are. `ConversationNamingService` SHALL live in `apps/chat-api/src/conversations/naming/conversation-naming.service.ts`, with its spec in `conversations/naming/tests/`. Class names, providers and behavior are unchanged, and `apps/chat-api/src/conversations/` keeps no service file for generation or naming at its root.

#### Scenario: The domain root no longer holds the moved services

- **WHEN** `apps/chat-api/src/conversations/` is listed after the change
- **THEN** it contains neither `conversation-generation.service.ts` nor `conversation-naming.service.ts`, and every importer resolves the new paths

### Requirement: The folder marker name has one definition per side, checked by a parity spec

`apps/chat-api` SHALL define the DIAL empty-folder marker name `.dial_folder` once, as `HIDDEN_FILE` in `apps/chat-api/src/constants/dial.constants.ts`. Every chat-api module that builds or rejects a marker name SHALL import that constant. `libs/chat-shared` SHALL define it once, as `HIDDEN_FILE` in `libs/chat-shared/src/constants/dial.ts`, and every lib module that needs it, including `FileManagerDestinationPanel`, SHALL import that constant.

Because `chat-api` does not import the browser-facing `@epam/ai-dial-chat-shared`, `apps/chat-api/src/constants/tests/dial-constants-parity.spec.ts` SHALL read `libs/chat-shared/src/constants/dial.ts` as text and SHALL fail, naming `HIDDEN_FILE`, when the lib's value is missing or differs from chat-api's.

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none.

#### Scenario: A drifted marker name fails the backend test

- **WHEN** `HIDDEN_FILE` in `libs/chat-shared/src/constants/dial.ts` changes to `'.dial_dir'` while chat-api's stays `'.dial_folder'`
- **THEN** `dial-constants-parity.spec.ts` fails and names `HIDDEN_FILE`

#### Scenario: Only two definitions exist

- **WHEN** the repository is searched for the string literal `'.dial_folder'` outside tests and documentation
- **THEN** it is found only in the two `HIDDEN_FILE` definitions

### Requirement: Domain services write SSE through a port, not an Express response

A chat-api domain service SHALL NOT take an Express `Request` or `Response`. A domain service that streams server-sent events SHALL write through the `SseSink` port of `apps/chat-api/src/common/utils/sse.ts`. Three transport edges are not domain services and keep their Express types: `ResponsesAdapter.relay` (`apps/chat-api/src/conversations/generation/responses.adapter.ts`), which relays Responses SSE to the response; `ConversationCompletionsResponder` (`apps/chat-api/src/conversations/streaming/conversation-completions.responder.ts`), which owns the completion request and response; and `SessionService.decryptFromRequest` (`apps/chat-api/src/auth/session/session.service.ts`), which reads the session cookie. The port's operations are:

- start the stream;
- write one chunk, reporting whether it was written and whether the writer must wait for drain;
- wait for drain with an abort signal and a timeout;
- watch for the connection's close;
- finish by ending the response, or by destroying it when the stream was interrupted.

`createSseSink(res)` in the same file SHALL be the only Express implementation, and the controller SHALL build the sink from its `@Res()`. `ConversationTitleStreamService.streamTitles(admission, token, sink)` SHALL use this port, with the same frames, keepalives, drain budget, timers and close handling as before.

**RTL / i18n / feature flag / endpoint / OpenAPI impact:** none. `POST /api/v1/conversations/titles/stream` keeps its route, `operationId` and responses.

#### Scenario: The title stream service has no Express dependency

- **WHEN** the imports of `apps/chat-api/src/conversations/listing/conversation-title-stream.service.ts` are listed
- **THEN** none of them is from `express`

#### Scenario: An interrupted stream is destroyed, a finished one is ended

- **WHEN** a title stream's receiver stops draining before the terminal frame
- **THEN** the sink destroys the response without a terminal frame
- **AND** a stream that wrote its terminal frame is ended instead

### Requirement: Both org-unit rights implementations pass one shared case table

`apps/chat-api/src/org-units/org-unit-rights.util.ts` and `libs/chat-shared/src/utils/org-unit.ts` SHALL both pass every row of `libs/chat-shared/src/utils/tests/org-unit-rights.cases.json` for `normalizeOrgUnitFolder`, `findOwningOrgUnit`, `canWriteAt` and `canWriteIntoOrgUnitAt`.

- The lib spec `libs/chat-shared/src/utils/tests/org-unit.spec.ts` SHALL import the table.
- The chat-api spec `apps/chat-api/src/org-units/tests/org-unit-rights.util.spec.ts` SHALL read it from the lib source path.
- Neither spec SHALL keep a hand-copied duplicate of a row.

A case that applies to only one implementation SHALL stay in that implementation's spec.

#### Scenario: A rule change on one side fails that side's shared block

- **WHEN** `findOwningOrgUnit` in chat-api starts matching `Risk2/Plans` to a unit at `public/Risk/`
- **THEN** the chat-api spec's `shared org-unit rights cases` block fails on the row that pins the segment boundary, while the lib spec still passes it

### Requirement: chat-api production code has no `as string`

Code under `apps/chat-api/src`, other than specs, `tests/` folders and fixtures, SHALL NOT contain a type assertion to the `string` keyword, written either as `v as string` or as `<string>v`. It SHALL narrow with type predicates, assertion functions, typed locals or `String(…)` instead, without changing runtime behaviour.

Three gaps in the DIAL SDK types are the only exceptions. Each SHALL hold its cast in one named helper whose comment names the gap:

- `readTextResponseData` for a text body read with `parseAs: 'text'`;
- `toUploadBody` for a multipart `FormData` upload body;
- `toDialDescription` for a localized application description.

A cast that only widens, such as `as string | undefined` on a value that really can be `undefined`, is not an `as string` assertion. Assertions to a type alias of `string` (`v as Id`) or to a union that contains `string` are out of scope of the lint guard.

The selector `:matches(TSAsExpression, TSTypeAssertion)[typeAnnotation.type='TSStringKeyword']` SHALL be part of the existing `no-restricted-syntax` entry for `src/**/*.ts` in `apps/chat-api/eslint.config.mjs`, so that it does not override the logger guard. `toDialDescription` and `toUploadBody` SHALL each disable it on their one cast with an `eslint-disable-next-line` comment that names the SDK gap.

#### Scenario: Only the SDK-gap helpers cast to string

- **WHEN** `apps/chat-api/src`, outside specs, `tests/` folders and fixtures, is searched for a type assertion to the `string` keyword (`:matches(TSAsExpression, TSTypeAssertion)[typeAnnotation.type='TSStringKeyword']`)
- **THEN** the only matches are inside `toDialDescription` and `toUploadBody`
- **AND** the `as string | undefined` cast in `readTextResponseData` is a union type, outside that selector

#### Scenario: A checked value needs no cast

- **WHEN** the celebration manifest normalizer has checked a field with `requireThat(isMatching(…))`
- **THEN** the code after the check uses the field as a `string` without a cast, because `requireThat` is an assertion function

#### Scenario: A new string cast fails lint

- **WHEN** a chat-api service adds `const id = value as string;`
- **THEN** `eslint` reports `no-restricted-syntax` with a message naming this requirement

