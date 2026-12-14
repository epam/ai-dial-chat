## MODIFIED Requirements

### Requirement: chat-api production code has no `as string`

Code under `apps/chat-api/src`, other than specs, `tests/` folders and fixtures, SHALL NOT contain an `as string` type assertion. It SHALL narrow with type predicates, assertion functions, typed locals or `String(…)` instead, without changing runtime behaviour.

Three gaps in the DIAL SDK types are the only exceptions. Each SHALL hold its cast in one named helper whose comment names the gap:

- `readTextResponseData` for a text body read with `parseAs: 'text'`;
- `toUploadBody` for a multipart `FormData` upload body;
- `toDialDescription` for a localized application description.

A cast that only widens, such as `as string | undefined` on a value that really can be `undefined`, is not an `as string` assertion.

The selector `TSAsExpression[typeAnnotation.type='TSStringKeyword']` SHALL be part of the existing `no-restricted-syntax` entry for `src/**/*.ts` in `apps/chat-api/eslint.config.mjs`, so that it does not override the logger guard. `toDialDescription` and `toUploadBody` SHALL each disable it on their one cast with an `eslint-disable-next-line` comment that names the SDK gap.

#### Scenario: Only the SDK-gap helpers cast to string

- **WHEN** `apps/chat-api/src`, outside specs, `tests/` folders and fixtures, is searched for a type assertion to the `string` keyword (`TSAsExpression[typeAnnotation.type='TSStringKeyword']`)
- **THEN** the only matches are inside `toDialDescription` and `toUploadBody`
- **AND** the `as string | undefined` cast in `readTextResponseData` is a union type, outside that selector

#### Scenario: A checked value needs no cast

- **WHEN** the celebration manifest normalizer has checked a field with `requireThat(isMatching(…))`
- **THEN** the code after the check uses the field as a `string` without a cast, because `requireThat` is an assertion function

#### Scenario: A new string cast fails lint

- **WHEN** a chat-api service adds `const id = value as string;`
- **THEN** `eslint` reports `no-restricted-syntax` with a message naming this requirement
