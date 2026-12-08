## ADDED Requirements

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

A chat-api domain service SHALL NOT take an Express `Request` or `Response`. A service that streams server-sent events SHALL write through the `SseSink` port of `apps/chat-api/src/common/utils/sse.ts`. The port's operations are:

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

#### Scenario: A rule change on one side fails both specs' shared block

- **WHEN** `findOwningOrgUnit` in chat-api starts matching `Risk2/Plans` to a unit at `public/Risk/`
- **THEN** the chat-api spec's `shared org-unit rights cases` block fails on the row that pins the segment boundary, while the lib spec still passes it

### Requirement: chat-api production code has no `as string`

Code under `apps/chat-api/src`, other than specs, `tests/` folders and fixtures, SHALL NOT contain an `as string` type assertion. It SHALL narrow with type predicates, assertion functions, typed locals or `String(…)` instead, without changing runtime behaviour.

Three gaps in the DIAL SDK types are the only exceptions. Each SHALL hold its cast in one named helper whose comment names the gap:

- `readTextResponseData` for a text body read with `parseAs: 'text'`;
- `toUploadBody` for a multipart `FormData` upload body;
- `toDialDescription` for a localized application description.

A `no-restricted-syntax` rule in `apps/chat-api/eslint.config.mjs` SHALL reject `as string` in that code. It SHALL sit in the same rule entry as the logger guard, so that neither guard overrides the other. Only the three helpers SHALL disable it, each with a reason.

#### Scenario: A new cast fails lint

- **WHEN** a chat-api service adds `const id = value as string;`
- **THEN** `eslint` reports `no-restricted-syntax` with a message naming this requirement

#### Scenario: The SDK-gap helpers pass lint

- **WHEN** `eslint` runs on the three helpers
- **THEN** it reports nothing for their single documented casts
