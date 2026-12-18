# app-config-context Specification

## Purpose

The frontend `AppConfigContext`: loading, ready, and error states for client configuration, and the feature-flag, overlay, and announcement fields it exposes.

## Requirements

### Requirement: AppConfigContext exposes loading, ready, and error states

The system SHALL rewrite `apps/chat/src/context/AppConfigContext.tsx` to expose an `AppConfigState` interface:

```typescript
interface AppConfigState {
  status: UserConfigStatus; // the shared enum: Idle | Loading | Ready | Error
  features: Record<string, boolean>;
  config: {
    asrModelId: string | null;
    transcribeSizeLimitBytes: number;
    dialCoreExternalUrl: string | null;
    /* Further fields are contributed by the requirements below and by other
     * capabilities that surface their own client-config values through this
     * same context (overlay, announcements, custom visualizers, UI feature
     * toggles, file-manager tabs, footer message, default deployment, and so
     * on). They are not repeated here. */
  };
  metadata?: { resolvedAt: string; cacheTtlSeconds: number };
}
```

`status` SHALL be typed with the shared `UserConfigStatus` enum (`apps/chat/src/types/user-config-status.ts`) rather than a string-literal union, so the three states this context uses stay comparable with the other config-loading contexts that share the enum.

The initial value (before the API call completes) SHALL use `status=Loading`, `features={}`, and safe default values for `config`, including `dialCoreExternalUrl: null`. On success, `status=Ready` and `config.dialCoreExternalUrl` is set from the `GET /api/v1/client-config` response's `config.dialCoreExternalUrl` field.

On error, `status=Error` and the previously held `config` SHALL be preserved rather than reset — on a first-load failure that is the initial defaults, and on a failed re-fetch it is the last config that did load, so a transient failure never blanks a working configuration.

Pattern MUST follow `ThemeContext.tsx`: `createContext<AppConfigState | undefined>(undefined)`, context value wrapped in `useMemo`, guard hook throws `Error` when used outside provider.

**Feature flag:** Not gated. **RTL impact:** None. **i18n impact:** None.

**Memoization:** Context value MUST be wrapped in `useMemo` to prevent all consumers re-rendering on every parent render.

**Accessibility:** None required for this context (no UI element).

#### Scenario: Status is loading before API call completes

- **WHEN** `AppConfigProvider` mounts and the API call has not yet resolved
- **THEN** `useAppConfig().status` returns `'loading'`
- **AND** `useAppConfig().config.dialCoreExternalUrl` returns `null`
- **AND** `useFeatureFlag('features.asrEnabled')` returns `false`

#### Scenario: Status is ready after successful API call

- **WHEN** the API call resolves successfully
- **THEN** `useAppConfig().status` returns `'ready'`
- **AND** `useAppConfig().features` contains the values from the response

#### Scenario: Status is error after API call failure

- **WHEN** the API call rejects (network error, 4xx, 5xx)
- **THEN** `useAppConfig().status` returns `'error'`
- **AND** `useAppConfig().config` retains safe defaults (`asrModelId: null`, `transcribeSizeLimitBytes: 5242880`, `dialCoreExternalUrl: null`)

#### Scenario: useAppConfig throws when used outside provider

- **WHEN** `useAppConfig()` is called in a component that is not wrapped in `AppConfigProvider`
- **THEN** it throws an `Error` with a descriptive message (e.g. `'useAppConfig must be used within AppConfigProvider'`)

#### Scenario: dialCoreExternalUrl is populated from a successful response

- **WHEN** the API call resolves with `config.dialCoreExternalUrl: 'https://dial.example.com'`
- **THEN** `useAppConfig().config.dialCoreExternalUrl` returns `'https://dial.example.com'`

#### Scenario: dialCoreExternalUrl stays null when the backend omits it

- **WHEN** the API call resolves with `config.dialCoreExternalUrl: null`
- **THEN** `useAppConfig().config.dialCoreExternalUrl` returns `null`

---

### Requirement: AppConfigProvider uses async/await with AbortController

The provider SHALL fetch config using `async`/`await` with an `AbortController` inside `useEffect`. A `cancelled` flag SHALL prevent `setState` after unmount. The pattern MUST follow `useFavicon.ts`.

The provider SHALL call the `getClientConfig(signal?)` wrapper from `apps/chat/src/server-api/app-config.api.ts`, which passes `{ appId: 'ai-dial-chat' }` to the generated `@epam/ai-dial-chat-api-client` `AppConfigApi`. The provider MUST NOT call `fetch` directly or use `config.api.ts`.

The load SHALL be gated on authentication status: while `useUser().status` is `AuthStatus.Loading` the provider SHALL not issue a request, and it SHALL re-run the load whenever that status settles or changes, so the config reflects the signed-in user rather than a pre-auth response. `AppConfigProvider` therefore SHALL be mounted inside `UserProvider`.

When a successful response carries `metadata.nextRefreshAt`, the provider SHALL also re-fetch:

- when the document becomes visible;
- when the window gains focus;
- on `pageshow` with `persisted` (resume from the back-forward cache);
- on `online`;
- while the document is visible, after the response's `nextRefreshAt` minus its `resolvedAt` (both server time, so a wrong browser clock does not matter), measured from the moment the response was accepted, with the delay clamped to between 15 seconds and 15 minutes. Every accepted response SHALL re-arm this timer, even when it repeats the previous hint.

Triggers less than 15 seconds after the last started load SHALL be coalesced. While an identity load is in flight, no background refresh SHALL start, so that load alone decides what the new identity sees. A hidden document SHALL schedule no timed refresh. When the last accepted response has no `nextRefreshAt` (managed mode `off`, or an older backend), the only re-fetch trigger SHALL remain a change in authentication status. The refresh triggers SHALL live in an app-level hook in `apps/chat/src/hooks/`, not in a library.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: AbortController cancels in-flight request on unmount

- **WHEN** `AppConfigProvider` unmounts before the API call completes
- **THEN** the AbortController aborts the request
- **AND** no state update is performed after unmount (no React warning)

#### Scenario: Uses generated client, not base.ts

- **WHEN** the server-api wrapper `app-config.api.ts` is inspected
- **THEN** it uses the configured generated-client instance from `./api-client` and types from `@epam/ai-dial-chat-api-client`
- **AND** it does NOT import `get` from `./base`

#### Scenario: No request is issued while authentication is still resolving

- **WHEN** `AppConfigProvider` mounts while `useUser().status` is `AuthStatus.Loading`
- **THEN** no client-config request is issued and `status` stays `Loading`

#### Scenario: Authentication settling triggers the load

- **WHEN** the authentication status changes away from `AuthStatus.Loading`
- **THEN** the provider issues the client-config request, aborting any request left in flight from a previous status

---

#### Scenario: Visible tab refreshes at the hinted time

- **WHEN** a response carries `nextRefreshAt` 120 s in the future and the tab stays visible
- **THEN** exactly one new client-config request starts at that time

#### Scenario: Hidden tab does not poll

- **WHEN** the tab is hidden before `nextRefreshAt`
- **THEN** no request starts while it stays hidden, and one starts when it becomes visible again

#### Scenario: Focus and resume refresh

- **WHEN** the window regains focus, or the page is restored with `pageshow` `persisted`, at least 15 s after the last load started
- **THEN** a new client-config request starts

#### Scenario: Bursts are coalesced

- **WHEN** `visibilitychange`, `focus` and `online` fire within one second
- **THEN** a single request starts

#### Scenario: No hint keeps today's behavior

- **WHEN** the accepted response has no `metadata.nextRefreshAt`
- **THEN** visibility, focus, resume and time trigger no request

### Requirement: useFeatureFlag hook returns false while loading or on error

The system SHALL export `useFeatureFlag(key: string): boolean` from `AppConfigContext.tsx`. It SHALL return `false` when `status` is `'loading'` or `'error'` — never `undefined`. It SHALL return the value from `features[key]` when `status='ready'`, defaulting to `false` if the key is absent.

**RTL impact:** None. **i18n impact:** None.

**Memoization:** `useFeatureFlag` is a derived value from context — no additional memoization needed beyond the `useMemo` on the context value.

#### Scenario: Returns false while loading

- **WHEN** `AppConfigProvider` is in `status='loading'`
- **THEN** `useFeatureFlag('features.asrEnabled')` returns `false`

#### Scenario: Returns true when feature enabled

- **WHEN** `AppConfigProvider` is in `status='ready'` and `features['features.asrEnabled']=true`
- **THEN** `useFeatureFlag('features.asrEnabled')` returns `true`

#### Scenario: Returns false for unknown key even when ready

- **WHEN** `AppConfigProvider` is in `status='ready'` and the key is not in the `features` map
- **THEN** `useFeatureFlag('features.unknownFlag')` returns `false`

---

### Requirement: AppConfigProvider is mounted before RequireAuth in AppRoot.tsx

`AppConfigProvider` SHALL be moved to wrap `<Routes>` before `RequireAuth` in `apps/chat/src/AppRoot.tsx`. It SHALL appear inside `UserProvider` (whose status gates the load) and after `ThemeProvider`, but before `RequireAuth`, so config is available on the login page and in auth error boundaries.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Config loads before RequireAuth renders

- **WHEN** `AppRoot.tsx` renders
- **THEN** `AppConfigProvider` is a descendant of `UserProvider` and an ancestor of `RequireAuth` in the component tree
- **AND** `useFeatureFlag` is callable from within the login page components without throwing

---

### Requirement: useAppConfig config fields remain backward-compatible for existing callers

Callers currently access `useAppConfig().asrModelId` and `useAppConfig().transcribeSizeLimitBytes`. After this change, these fields move to `useAppConfig().config.asrModelId` and `useAppConfig().config.transcribeSizeLimitBytes`. All callers in `apps/chat` SHALL be updated in the same PR.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Transcription component uses new config shape

- **WHEN** the transcription-related component reads the ASR model ID
- **THEN** it accesses `useAppConfig().config.asrModelId`, NOT `useAppConfig().asrModelId`

#### Scenario: No callers of the old flat shape remain

- **WHEN** `apps/chat/src` is inspected
- **THEN** no caller accesses the flat `useAppConfig().asrModelId` or `useAppConfig().transcribeSizeLimitBytes` shape

---

### Requirement: AppConfigContext exposes overlay eligibility fields

`AppConfigState.config` SHALL add `overlayEnabled: boolean` and `overlayAllowedOrigins: string[]`, populated from the corresponding `client-config-endpoint` response fields, with safe defaults (`overlayEnabled: false`, `overlayAllowedOrigins: []`) in both the initial (`loading`) and `error` states — no change to `AppConfigState.status`'s existing three-value shape or to any other existing field.

**RTL impact:** None. **i18n impact:** None. **Memoization:** Covered by the existing context-value `useMemo` — no additional memoization needed for these two fields.

#### Scenario: Defaults while loading

- **WHEN** `AppConfigProvider` mounts and the API call has not yet resolved
- **THEN** `useAppConfig().config.overlayEnabled` returns `false` and `useAppConfig().config.overlayAllowedOrigins` returns `[]`

#### Scenario: Populated on success

- **WHEN** the API call resolves with `config.overlayEnabled: true` and `config.overlayAllowedOrigins: ["https://partner.example.com"]`
- **THEN** `useAppConfig().config.overlayEnabled` returns `true` and `useAppConfig().config.overlayAllowedOrigins` returns `["https://partner.example.com"]`

#### Scenario: Defaults on error

- **WHEN** the API call rejects
- **THEN** `useAppConfig().config.overlayEnabled` returns `false` and `useAppConfig().config.overlayAllowedOrigins` returns `[]`, alongside the existing error-state defaults for the other config fields

---

### Requirement: AppConfigContext exposes the announcement message

`AppConfigState.config` SHALL include an `announcementHtml: string | null` field. The initial (loading) value SHALL be `null`. On a successful `GET /api/v1/client-config` response, `config.announcementHtml` SHALL be populated from the response's `config.announcementHtml` field. On error, or when the backend omits the field, `config.announcementHtml` SHALL retain the `null` default.

#### Scenario: announcementHtml is null before config loads

- **WHEN** `AppConfigProvider` has mounted but the API call has not resolved
- **THEN** `useAppConfig().config.announcementHtml` returns `null`

#### Scenario: announcementHtml is populated from a successful response

- **WHEN** the API call resolves with `config.announcementHtml: "Welcome to DIAL!"`
- **THEN** `useAppConfig().config.announcementHtml` returns `"Welcome to DIAL!"`

#### Scenario: announcementHtml stays null when the backend omits it or the call fails

- **WHEN** the response omits `config.announcementHtml`, or the API call rejects
- **THEN** `useAppConfig().config.announcementHtml` returns `null`

---

### Requirement: AppConfigContext exposes customVisualizers

`AppConfigContext` (`apps/chat/src/context/AppConfigContext.tsx`) SHALL surface the `customVisualizers: CustomVisualizer[]` field from the `GET /api/v1/client-config` response to client consumers.

Behaviour:

- The field SHALL live on `AppConfigState.config`, readable as `useAppConfig().config.customVisualizers` and via a dedicated `useCustomVisualizers()` hook exported from `apps/chat/src/hooks/attachment/useCustomVisualizers.ts` (see the `custom-visualizers` capability).
- While the config request is loading OR on error, both accessors SHALL return `[]`.
- The array reference SHALL remain stable across renders as long as the underlying config has not changed. The not-ready branch of `useCustomVisualizers()` SHALL return a module-level constant rather than an inline `[]`, so a consumer's `useMemo`/`useCallback` dependencies are not invalidated on every render while config loads.
- The type imported by the app SHALL be the same `CustomVisualizer` type exported from `@epam/ai-dial-chat-shared`.

Libs SHALL NOT read `AppConfigContext` for the registry — the app resolves the registry and passes concrete `VisualizerCanvasContent` values into libs.

**Feature flag:** none. The empty-array default keeps the field dark.

**RTL impact:** none.

**i18n impact:** none.

#### Scenario: customVisualizers is exposed when config is ready

- **WHEN** `AppConfigProvider` has fetched a config with `customVisualizers: [{ contentType: 'application/x-my-viz', url: 'https://viz.example.com' }]`
- **THEN** `useAppConfig().config.customVisualizers` returns that same array
- **AND** `useCustomVisualizers()` returns the same array (identical reference)

#### Scenario: customVisualizers defaults to empty during loading and on error

- **WHEN** the config request is in flight
- **THEN** both `useAppConfig().config.customVisualizers` and `useCustomVisualizers()` return `[]`
- **AND** the same holds after the request rejects

---

### Requirement: AppConfigContext exposes the announcement title and description

`AppConfigState.config` SHALL include `announcementTitle: string | null` and `announcementDescription: string | null`.

The initial (loading) value of each SHALL be `null`. On a successful `GET /api/v1/client-config` response, each SHALL be populated from the response's `config.announcementTitle` and `config.announcementDescription` fields. On error, or when the backend omits a field, each SHALL retain the `null` default.

The context SHALL NOT re-sanitize or otherwise transform these values — it surfaces what the backend returned, and the banner component applies its own client-side sanitization pass (see the `announcement-banner` capability).

#### Scenario: Announcement fields are null before config loads

- **WHEN** `AppConfigProvider` has mounted but the API call has not resolved
- **THEN** `useAppConfig().config.announcementTitle` returns `null` and `.announcementDescription` returns `null`

#### Scenario: Announcement fields are populated from a successful response

- **WHEN** the API call resolves with `config.announcementTitle: "🎉 Welcome to DIAL! 🎉"` and `config.announcementDescription: "Explore our AI offerings with your data."`
- **THEN** `useAppConfig().config` exposes those exact values

#### Scenario: Announcement fields stay null when the backend omits them or the call fails

- **WHEN** the response omits both fields, or the API call rejects
- **THEN** `useAppConfig().config.announcementTitle` returns `null` and `.announcementDescription` returns `null`

#### Scenario: One field populated, the other absent

- **WHEN** the response carries `config.announcementTitle` but omits `config.announcementDescription`
- **THEN** `useAppConfig().config.announcementTitle` returns the response value and `.announcementDescription` returns `null`

---

### Requirement: AppConfigContext exposes the announcements list

`AppConfigState.config` SHALL include an `announcements: AnnouncementListItem[]` field, typed with the `AnnouncementListItem` interface exported from `@epam/ai-dial-chat-hooks`.

The initial (loading) value SHALL be `[]`. On a successful `GET /api/v1/client-config` response, it SHALL be populated from the response's `config.announcements` field. On error, or when the backend omits the field, it SHALL retain the `[]` default. A `null` or non-array value SHALL be normalized to `[]`.

The returned array reference SHALL remain stable across renders as long as the underlying config has not changed. The context SHALL NOT re-validate, re-sanitize, or re-order entries — the backend is the authority on which entries are safe to render.

Each entry's `severity` SHALL be mapped from the generated `AnnouncementSeverity` union onto the `AnnouncementSeverity` string enum exported from `@epam/ai-dial-chat-hooks` through `mapAnnouncementSeverity` (also exported from `@epam/ai-dial-chat-hooks`), because a TypeScript string enum is not assignable from the generated string-literal type. This mapping is the only per-entry transformation the context performs; `title`, `description` and `link` SHALL pass through unchanged. The mapping SHALL run once per config load, inside the existing response-to-state step in `apps/chat/src/context/AppConfigContext.tsx`, so the array reference stays stable across renders. `mapAnnouncementSeverity` SHALL return `AnnouncementSeverity.Info` for any value it does not recognise, so an older backend that omits the field still yields `info`. The `AppConfigContext` owns this state; no new context or hook is introduced.

#### Scenario: Announcements default to an empty array before config loads

- **WHEN** `AppConfigProvider` has mounted but the API call has not resolved
- **THEN** `useAppConfig().config.announcements` returns `[]`

#### Scenario: Announcements are populated from a successful response

- **WHEN** the API call resolves with an entry in `config.announcements`
- **THEN** `useAppConfig().config.announcements` returns that entry

#### Scenario: Announcements stay empty when the backend omits them or the call fails

- **WHEN** the response omits `config.announcements`, or the API call rejects
- **THEN** `useAppConfig().config.announcements` returns `[]`

#### Scenario: A non-array announcements value is normalized

- **WHEN** the response carries `config.announcements: null`
- **THEN** `useAppConfig().config.announcements` returns `[]` rather than `null`

#### Scenario: The announcements array reference is stable across renders

- **WHEN** a consumer re-renders without the underlying config changing
- **THEN** `useAppConfig().config.announcements` returns the same array reference as the previous render

#### Scenario: Entry severity is mapped onto the lib enum

- **WHEN** the API call resolves with `config.announcements: [{ title: "Upcoming maintenance", description: null, link: null, severity: "warning" }]`
- **THEN** `useAppConfig().config.announcements[0].severity` is `AnnouncementSeverity.Warning` and its `title`, `description` and `link` equal the response values

#### Scenario: A response without severity yields info

- **WHEN** the API call resolves with an announcements entry that has no `severity` field, as an older backend returns
- **THEN** `useAppConfig().config.announcements[0].severity` is `AnnouncementSeverity.Info`

---

### Requirement: AppConfigContext exposes the welcome-screen description

`AppConfigState.config` SHALL include a `welcomeScreenDescription: string | null` field. The initial (loading) value SHALL be `null`. On a successful `GET /api/v1/client-config` response, it SHALL be populated from the response's `config.welcomeScreenDescription` field. On error, or when the backend omits the field, it SHALL retain the `null` default.

The context SHALL NOT transform this value — it surfaces what the backend returned. The start screen renders it as plain text below the greeting heading (see the `start-view-greeting` capability).

#### Scenario: welcomeScreenDescription is null before config loads

- **WHEN** `AppConfigProvider` has mounted but the API call has not resolved
- **THEN** `useAppConfig().config.welcomeScreenDescription` returns `null`

#### Scenario: welcomeScreenDescription is populated from a successful response

- **WHEN** the API call resolves with `config.welcomeScreenDescription: "Your secure, all-in-one AI assistant."`
- **THEN** `useAppConfig().config.welcomeScreenDescription` returns `"Your secure, all-in-one AI assistant."`

#### Scenario: welcomeScreenDescription stays null when the backend omits it or the call fails

- **WHEN** the response omits `config.welcomeScreenDescription`, or the API call rejects
- **THEN** `useAppConfig().config.welcomeScreenDescription` returns `null`

### Requirement: AppConfigContext exposes maxAttachmentFileSizeBytes

`AppConfigContext` (`apps/chat/src/context/AppConfigContext.tsx`) SHALL surface the `maxAttachmentFileSizeBytes: number` field from the `GET /api/v1/client-config` response to client consumers.

Behaviour:

- The field SHALL live on `AppConfigState.config`, readable as `useAppConfig().config.maxAttachmentFileSizeBytes`.
- A module-level `DEFAULT_MAX_ATTACHMENT_FILE_SIZE_BYTES = 536_870_912` constant SHALL be used as the initial value (before the API call completes) and SHALL be preserved on a first-load failure, matching `AppConfigState`'s existing error-preservation semantics for other config fields.
- On success, the value SHALL be set from `response.config?.maxAttachmentFileSizeBytes ?? DEFAULT_MAX_ATTACHMENT_FILE_SIZE_BYTES`.

**Feature flag:** none. **RTL impact:** none. **i18n impact:** none.

#### Scenario: maxAttachmentFileSizeBytes is exposed when config is ready

- **WHEN** `AppConfigProvider` has fetched a config with `maxAttachmentFileSizeBytes: 104857600`
- **THEN** `useAppConfig().config.maxAttachmentFileSizeBytes` returns `104857600`

#### Scenario: maxAttachmentFileSizeBytes defaults to 512 MB during loading and on error

- **WHEN** the config request is in flight, or has just rejected on first load
- **THEN** `useAppConfig().config.maxAttachmentFileSizeBytes` returns `536870912`

#### Scenario: A failed re-fetch preserves the last successfully loaded value

- **WHEN** a config re-fetch fails after an earlier successful load returned `maxAttachmentFileSizeBytes: 104857600`
- **THEN** `useAppConfig().config.maxAttachmentFileSizeBytes` still returns `104857600`, not the module default

### Requirement: AppConfigContext exposes applicationVisualizers

`AppConfigContext` (`apps/chat/src/context/AppConfigContext.tsx`) SHALL surface the
`applicationVisualizers: ApplicationVisualizerRegistry` field (`Record<string, ApplicationVisualizer>`) from the
`GET /api/v1/client-config` response to client consumers.

Behaviour:

- The field SHALL live on `AppConfigState.config`, readable as
  `useAppConfig().config.applicationVisualizers` and via a dedicated
  `useApplicationVisualizers()` hook exported from
  `apps/chat/src/hooks/attachment/useApplicationVisualizers.ts` (see the
  `application-visualizers` capability).
- While the config request is loading OR on error, both accessors SHALL return an empty
  registry.
- The registry reference SHALL remain stable across renders as long as the underlying
  config has not changed. The not-ready branch of `useApplicationVisualizers()` SHALL
  return a module-level constant rather than an inline `{}`, so a consumer's
  `useMemo`/`useCallback` dependencies are not invalidated on every render while config
  loads.
- The type imported by the app SHALL be the same `ApplicationVisualizerRegistry` type
  exported from `@epam/ai-dial-chat-shared`.

Libs SHALL NOT read `AppConfigContext` for the registry — the app resolves the registry,
partitions the attachments, and passes a concrete `GroupedVisualizerCanvasContent` value
into libs.

**Feature flag:** none. The empty-registry default keeps the field dark.

**RTL impact:** none.

**i18n impact:** none.

#### Scenario: applicationVisualizers is exposed when config is ready

- **WHEN** `AppConfigProvider` has fetched a config with `applicationVisualizers: { 'app-1': { title: 'my-viz', url: 'https://viz.example.com' } }`
- **THEN** `useAppConfig().config.applicationVisualizers` returns that same object
- **AND** `useApplicationVisualizers()` returns the same object (identical reference)

#### Scenario: applicationVisualizers defaults to an empty registry during loading and on error

- **WHEN** the config request is in flight
- **THEN** both `useAppConfig().config.applicationVisualizers` and `useApplicationVisualizers()` return an empty registry
- **AND** the same holds after the request rejects

#### Scenario: Not-ready reference is stable

- **WHEN** `useApplicationVisualizers()` is called on two consecutive renders while the config status is not ready
- **THEN** both calls return the identical object reference

### Requirement: AppConfigContext exposes the project context limits

`AppConfigContext` (`apps/chat/src/context/AppConfigContext.tsx`) SHALL surface the project configuration fields from the `GET /api/v1/client-config` response on `AppConfigState.config`:

- `projectContextMaxFiles?: number` (omitted by older servers);
- `projectContextFileMaxBytes: number`;
- `projectContextTotalMaxBytes: number`;
- `projectContextAllowedExtensions: string[]`.

Behaviour:

- Three module-level defaults SHALL be used as the initial values, before the API call completes: `DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES = 5_242_880`, `DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES = 66_060_288` and `DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS = ['csv', 'pdf', 'xlsx']`. They are kept on a first-load failure, matching the existing error-preservation semantics.
- On success, each byte or extension value is taken from the response when present and valid, and falls back to its default otherwise:
  - a byte limit must be a positive finite number;
  - the extension list must be an array of non-empty strings, lower-cased on read.
- A failed re-fetch keeps the last successfully loaded values.

The create and edit pages pass the optional count and the byte limits to `ProjectCreateForm`. When an older server omits the count, it enforces the count on save.

**Feature flag:** none. **RTL impact:** none. **i18n impact:** none.

#### Scenario: Values are exposed when config is ready

- **WHEN** the provider has fetched a config with `projectContextFileMaxBytes: 2097152` and `projectContextAllowedExtensions: ['csv', 'md']`
- **THEN** `useAppConfig().config.projectContextFileMaxBytes` is `2097152`, and `projectContextAllowedExtensions` is `['csv', 'md']`

#### Scenario: Defaults during loading, on error, or for an older BFF

- **WHEN** the config request is in flight or has rejected on first load, or the response omits these fields
- **THEN** the byte and extension fields read `5242880`, `66060288` and `['csv', 'pdf', 'xlsx']`; the count is undefined

#### Scenario: Invalid value falls back

- **WHEN** the response carries `projectContextTotalMaxBytes: 0`
- **THEN** `useAppConfig().config.projectContextTotalMaxBytes` is `66060288`

### Requirement: AppConfigContext exposes additionalContentLocales

`AppConfigState.config` in `apps/chat/src/context/AppConfigContext.tsx` SHALL gain `additionalContentLocales: string[]`. It is initialised to `[]` in `INITIAL_STATE` and stays `[]` on fetch failure. `loadConfig` SHALL populate it from `response.config?.additionalContentLocales ?? []`. `AppConfigContext` owns this state. The value is part of the context value that is already memoised, so no consumer re-renders beyond what a config load already triggers.

The toolset and application editors SHALL read the list through `useAppConfig().config.additionalContentLocales`. They SHALL NOT read the former module constant `ADDITIONAL_CONTENT_LOCALE_CODES`, which is removed from `apps/chat/src/utils/locale.ts`.

#### Scenario: Configured locales are available after the initial fetch

- **WHEN** `AppConfigProvider` has resolved its initial `getClientConfig` call and the response carries `config.additionalContentLocales: ["de"]`
- **THEN** `useAppConfig().config.additionalContentLocales` is `["de"]`

#### Scenario: Fetch failure leaves the locale control hidden

- **WHEN** `getClientConfig` rejects
- **THEN** `useAppConfig().config.additionalContentLocales` is `[]`, so no additional locale is offered and stored translations are preserved

#### Scenario: Missing field in an older backend response

- **WHEN** the response's `config` lacks `additionalContentLocales`
- **THEN** `useAppConfig().config.additionalContentLocales` is `[]`

### Requirement: Background refresh keeps the ready state and rejects stale results

`AppConfigProvider` SHALL own the refresh state. Each load SHALL record a sequence number and the identity at its start. A newer load or an identity change SHALL abort the previous in-flight request. A result SHALL be applied only when its sequence number is the latest and the identity is unchanged.

A refresh started while `status` is `Ready` SHALL keep `status` `Ready` while it runs. It SHALL NOT reset `catalogCreationStatus` or `catalogCreationPermissions` unless the identity changed. A failed refresh SHALL keep the last accepted values and `status` `Ready`. A successful refresh SHALL replace the values atomically in one state update.

The context value SHALL stay memoized (`useMemo`). Fields a refresh returns unchanged SHALL keep their previous references, so consumers that compare a field by reference (memoized values, effect dependencies) see no change. Consumers of the whole context still re-render after every accepted refresh.

**Accessibility:** No new UI. Refreshed values reach existing components without focus changes. **RTL impact:** None. **i18n impact:** None. **Feature flag:** Not gated.

#### Scenario: Identity change discards an older result

- **WHEN** a refresh for user A is in flight and the user switches to B
- **THEN** A's request is aborted, its late result is ignored, and only B's response is applied

#### Scenario: Out-of-order responses

- **WHEN** refresh 1 and refresh 2 are started, and 2 resolves before 1
- **THEN** the values from 2 are kept, and the late result of 1 is ignored

#### Scenario: Failed refresh keeps features on

- **WHEN** `features.usageLimitsControl` is `true` in the accepted response and the next refresh fails with a network error
- **THEN** `status` stays `Ready` and `useFeatureFlag('usageLimitsControl')` stays `true`

#### Scenario: Identity reload is not superseded

- **WHEN** the identity changes, its load is still in flight after 15 seconds, and the window gains focus
- **THEN** no background refresh starts, and only the identity load's result is applied

#### Scenario: Refresh does not flicker

- **WHEN** a background refresh starts
- **THEN** `status` never becomes `Loading`, and `catalogCreationStatus` stays `Ready` for the same identity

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
