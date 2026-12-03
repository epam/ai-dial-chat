## ADDED Requirements

### Requirement: Registry declares the publish.publicationFilterSources key

`CONFIG_DEFINITIONS` (`apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`) SHALL include a new entry:

- `key='publish.publicationFilterSources'`
- `type='config'`
- `valueType='json'`
- `visibility='client'`
- `defaultValue=['title', 'role', 'dial_roles']`
- `critical=false`
- `envVar='PUBLICATION_FILTER_SOURCES'`
- `description` — summarizes that this is the allowed set of claim/category names selectable as a publication access rule's `source`.
- `owner` — matches the ownership convention used by other registry entries (`'chat-team'`).

This follows the exact pattern of the existing `customVisualizers` and `uiFeatures.enabledUiFeatures` entries: a `valueType='json'` array resolved from a comma-separated environment variable, with a non-empty compiled-in default so the feature (the access-rules source picker) is always usable even when the operator has not configured anything.

**Management:** `localOnlyKey(LocalOnlyReason.Capability)` (see `managed-config-contract`), because the sources are the claim and category names the Core and identity-provider deployment defines. `PUBLICATION_FILTER_SOURCES` SHALL be declared as an optional string in `apps/chat-api/src/config/env/client-ui.env.ts` and added to the snapshot in `apps/chat-api/src/config/tests/environment-composition.spec.ts`, with its admission in `apps/chat-api/src/app-config/env-admission/`, and listed in `apps/chat-api/README.md` and `apps/chat-api/.env.template`.

**Feature flag:** The key itself is not gated and always resolves. It only matters while publication access rules are offered, that is while `features.orgUnitsEnabled` is off for the user (see `publish-access-rules-editor`); it controls the *content* of the source list, not whether the editor renders.

**RTL impact:** None. **i18n impact:** None (raw claim/category strings, not localized labels — see design.md's Open Questions).

#### Scenario: Registry contains the publish.publicationFilterSources key

- **WHEN** the registry is imported
- **THEN** it MUST contain an entry with `key='publish.publicationFilterSources'`, `type='config'`, `valueType='json'`, `visibility='client'`, `envVar='PUBLICATION_FILTER_SOURCES'`, and `defaultValue=['title', 'role', 'dial_roles']`

#### Scenario: Env resolves to a parsed, trimmed array

- **WHEN** `PUBLICATION_FILTER_SOURCES=roles, department , title` is set and the config is resolved
- **THEN** the resolved value is `['roles', 'department', 'title']` (trimmed, comma-separated)

#### Scenario: Missing env falls back to the product default

- **WHEN** `PUBLICATION_FILTER_SOURCES` is unset
- **THEN** the resolved value is `['title', 'role', 'dial_roles']`

#### Scenario: Empty env value falls back to the default, not an empty list

- **WHEN** `PUBLICATION_FILTER_SOURCES` is set to an empty string
- **THEN** the resolved value is `['title', 'role', 'dial_roles']`, not `[]` — an empty source list would make the access-rules source picker unusable, the same footgun already prevented for `uiFeatures.enabledUiFeatures`

#### Scenario: Oversized source fails environment validation

- **WHEN** any comma-separated `PUBLICATION_FILTER_SOURCES` entry is longer than 200 characters after trimming
- **THEN** environment validation fails at application startup instead of exposing the oversized value through client config


