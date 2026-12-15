## ADDED Requirements

### Requirement: Each AppConfigContext config field is typed from the DTO and defaulted once

In `apps/chat/src/context/AppConfigContext.tsx`, the type of `AppConfigState['config']` SHALL be derived from the generated `ClientConfigDto` of `@epam/ai-dial-chat-api-client`. It SHALL override only the fields whose context shape differs from the DTO:

- `catalogCreationPermissions` is omitted, because the provider state holds it separately;
- `customVariables` and `modelCatalogAvailable` are omitted, because the context has never exposed them;
- `announcements` carries the mapped severity of `AnnouncementListItem`;
- `spendingLimitsMode` is the `SpendingLimitsMode` enum of `@epam/ai-dial-chat-hooks`;
- `themesBaseUrl` is `string | null`;
- `customVisualizers` and `applicationVisualizers` keep the `@epam/ai-dial-chat-shared` types;
- `aiTextRefinementAvailable`, `iconGenerationAvailable` and the four optional limits stay optional.

A field the DTO gains with an unchanged shape SHALL reach the context type with no edit to that type. Because `DEFAULT_APP_CONFIG` is typed by it, such a field SHALL fail to compile until its default is added there.

One `DEFAULT_APP_CONFIG` object SHALL hold every config default, and `INITIAL_STATE.config` SHALL be that object. `toProviderState` SHALL produce each field as `response.config?.<field> ?? DEFAULT_APP_CONFIG.<field>` through one typed merge, whose source is typed per field so that `tsc` checks every merged response field against the context type. Only these fields SHALL use their existing transforms instead of that merge:

- announcement severity mapping;
- the `onboardingHints` array check;
- `parseSpendingLimitsMode`;
- `resolveByteLimit` for the two project context byte limits;
- `resolveExtensionList` for the allowed extensions.

The optional limits (`projectContextMaxFiles`, `skillUploadMaxFiles`, `skillFileUploadMaxBytes`, `skillUploadMaxTotalBytes`) have no default. `toProviderState` SHALL copy them from the response as they are, and SHALL leave them out of the state before the first response.

The values `useAppConfig()` returns SHALL be unchanged for every response, and so SHALL the type each existing caller reads.

#### Scenario: An empty response yields the defaults

- **WHEN** the client-config response has no `config` object
- **THEN** `toProviderState` returns the same `config` as before this change, equal to `DEFAULT_APP_CONFIG`

#### Scenario: Null fields fall back as before

- **WHEN** every nullable `config` field in the response is `null`
- **THEN** each field equals what the former per-field `?? <default>` expression returned

#### Scenario: A populated response passes through with its transforms

- **WHEN** the response carries a value for every field, including announcements with severities and an unknown spending limits mode
- **THEN** `toProviderState` returns the same `config` as before this change, with severities mapped and the spending limits mode parsed
