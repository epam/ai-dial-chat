# @epam/ai-dial-toolset-editor

Host-agnostic form for authoring and editing a DIAL MCP toolset: the composed
`ToolsetEditor` (the shared `EntityEditor` Metadata + Setup layout from
`@epam/ai-dial-builder-form`, validation, save/persist orchestration, and the
API-key login flow).

The lib is deliberately passive about everything a host owns. It holds the form
state, the dirty-field/error state, and the draft toolset id created by the
first persist of a create session — and nothing else: it never calls an API
(persistence, login, logout, and auth-settings reads arrive through
`onPersist`/`onPostSaveLogin`/`authActions`), never runs the OAuth flow
(`onOAuthLogin` hands the whole flow — popup, callback route, credentials
level, redirect coordination — to the host and gets back a
`ToolsetOAuthLoginResult`), never reads a route or context (navigation is
`onBack`/`onSaveComplete`), never constructs the MCP connect URL
(`buildMcpUrl` is a host resolver, because the URL depends on the draft id the
lib itself creates), and never resolves a translation (every string arrives via
optional `labels` groups with English defaults). Validation delegates the
name/version checks to `@epam/ai-dial-builder-form`'s
`validateDeploymentCreationFields`, so the toolset editor and the Quick/Custom
App editors share one field contract. A version must be 1-64 letters, digits, underscores, dots, plus signs or hyphens; it cannot end with a dot, contain two underscores in a row, or start with an underscore (`RESOURCE_VERSION_PATTERN` from `@epam/ai-dial-chat-shared`, the rule the chat API applies to a new version). An existing toolset keeps the looser `STORED_RESOURCE_VERSION_PATTERN` (the same characters, no length limit), so a version stored under the earlier rules saves unchanged.

`SettingsForm`, `AuthSection`, and `ConnectMcpUrlContent` are internal — they
are rendered by `ToolsetEditor` and are not exported. Only their `*Labels`
types are exported so a host can type the label groups it threads into
`ToolsetEditorProps.labels`.

This library depends on `@epam/ai-dial-chat-hooks` for shared form vocabulary
only — `ToolsetAuthTypes`, `WithLogin`, `ToolsetCredentialsLevel` and
`getApiErrorDetails`. The OAuth transport helpers live on the host side of
`onOAuthLogin`. The library imports only the `@epam/ai-dial-chat-hooks/oauth`
and `@epam/ai-dial-chat-hooks/utils` entries, never the root barrel, so it
reaches only those entries' peers.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-toolset-editor": "*"
  }
}
```

Import the stylesheet once in the consuming app:

```ts
import '@epam/ai-dial-toolset-editor/styles.css';
```

## Peer Dependencies

- `react` `^19.2.8`
- `@epam/ai-dial-ui-kit` `^0.17.10`
- `@epam/ai-dial-chat-shared` `*`
- `@epam/ai-dial-chat-hooks` `*`

## Components

### `ToolsetEditor`

```tsx
import {
  ToolsetAuthTypes,
  ToolsetCredentialsLevel,
} from '@epam/ai-dial-chat-hooks';
import {
  getDefaultToolsetForm,
  ToolsetEditor,
} from '@epam/ai-dial-toolset-editor';
import type {
  ToolsetAuthActions,
  ToolsetFormData,
} from '@epam/ai-dial-toolset-editor';

const ToolsetEditorPage = () => {
  // Loaded by the host; a new object identity re-seeds the editor.
  const [initialForm, setInitialForm] = useState<ToolsetFormData | undefined>();
  // A stable stand-in while the toolset loads.
  const pendingForm = useMemo(() => getDefaultToolsetForm(), []);
  // Fed by `onDirtyChange`; the host's own leave guard reads it.
  const [isDirty, setIsDirty] = useState(false);

  const authActions: ToolsetAuthActions = {
    login: (toolsetId, body) => api.loginToolset(toolsetId, body),
    logout: (toolsetId, body) => api.logoutToolset(toolsetId, body),
    fetchAuthSettings: (toolsetId) => api.fetchToolsetAuthSettings(toolsetId),
  };

  // The host's rule for the level a toolset's credentials live at.
  const resolveCredentialsLevel = (toolsetId: string) =>
    isPublicToolset(toolsetId)
      ? ToolsetCredentialsLevel.User
      : ToolsetCredentialsLevel.Global;

  return (
    <ToolsetEditor
      initialForm={initialForm ?? pendingForm}
      isLoading={!initialForm}
      toolsetId={routeToolsetId}
      onPersist={async (form, toolsetId) => {
        const body = mapFormToRequestBody(form);
        const saved = toolsetId
          ? await api.updateToolset(toolsetId, body)
          : await api.createToolset(body);
        return saved.id;
      }}
      onPostSaveLogin={async (toolsetId, auth) => {
        if (auth.authenticationType === ToolsetAuthTypes.ApiKey) {
          await api.loginToolset(toolsetId, {
            ...buildLoginBody(auth),
            credentialsLevel: resolveCredentialsLevel(toolsetId),
          });
        }
      }}
      resolveCredentialsLevel={resolveCredentialsLevel}
      onToolsetsChanged={() => refetchToolsets()}
      onSaveSuccess={(form) => toast(`${form.name} saved`)}
      onSaveComplete={() => navigate(returnUrl)}
      onBack={() => navigate(returnUrl)}
      onDirtyChange={setIsDirty}
      buildMcpUrl={
        externalCoreUrl &&
        ((toolsetId) => `${externalCoreUrl}/mcp/${toolsetId}`)
      }
      listToolNames={(toolsetId) => api.listMcpToolNames(toolsetId)}
      authActions={authActions}
      onOAuthLogin={runOAuthLogin}
      onNotifySuccess={(message) => toast(message)}
      onNotifyError={(message, requestId) => showError(message, requestId)}
      avatarPicker={avatarPicker}
      availableLocaleOptions={localeOptions}
      formatLocaleLabel={resolveLanguageName}
      labels={labels}
    />
  );
};
```

`avatarPicker` is a `MetadataFormAvatarPicker` from `@epam/ai-dial-builder-form` — the same object `MetadataForm` takes: the user's `bucket`, the host `FileManagerModal`, `resolveIconUrl`, `allowedMimeTypes`, `maxFileSizeBytes`, and `resolveAttachedIconUrl`, which turns the picked file into the stored icon URL. The editor passes it to `MetadataForm` unchanged and never builds a DIAL file path itself.

`availableLocaleOptions` and the optional `formatLocaleLabel` are forwarded to `MetadataForm` unchanged. `formatLocaleLabel` names a stored locale code that is not among the options (default `code.toUpperCase()`); see `DeploymentLocalesField` in `@epam/ai-dial-builder-form`.

`initialForm` re-seeds the editor whenever its object identity changes, so a
host that loads asynchronously should memoize it and produce a new object only
once the data has arrived. The re-seed — values, baseline, errors, dirty fields
and draft id — happens in the render that receives the new object, so the
loaded form never renders against the placeholder's Setup and a load never
reports `onDirtyChange(true)`.

While `isLoading`, the Metadata and Setup sections show a skeleton (the shared
`EntityEditor` loading state of `@epam/ai-dial-builder-form`; the Metadata
skeleton draws a Locales row only when `availableLocaleOptions` is not empty,
as `MetadataForm` does for an entity without saved locales): the title, Back
and Cancel stay usable, Save is disabled, and `labels.layout.loadingLabel`
(default `'Loading toolset'`) is announced once the skeleton is drawn. Pass a
stable placeholder `initialForm` meanwhile and the loaded form, a new identity,
when it arrives; a fast load draws nothing, and a drawn skeleton stays its
minimum time before the form fades in. Create mode passes `toolsetId=""`; the editor then
owns the draft id returned by the first `onPersist` and uses it for the
auth flows, the allowed-tools fetch, and the Connect section.

The optional `resolveCredentialsLevel(toolsetId)` maps a persisted toolset id
to the `ToolsetCredentialsLevel` that the Log In and Log Out requests carry in
`credentialsLevel`. It is called with the persisted id the action acts on: the
id `onPersist` returned for Log In (so a toolset created by that Log In is
resolved by its new id), the editor's current persisted id for Log Out. The
rule that picks the level stays in the host; the editor never reads the id.
When omitted, both requests use `ToolsetCredentialsLevel.User`. The host
applies the same level to `onPostSaveLogin` and to the OAuth flow it runs
through `onOAuthLogin`; the editor does not set either.

**API key on save.** An existing toolset that was last saved as API key with
login and is still API key with login can be saved without an API key: Save
stays enabled, the API-key-required error is not raised, and the key field is
not marked required. The key header stays required. In that case, when no key
is typed, the editor saves the configuration and does not call
`onPostSaveLogin`, so the toolset stays logged out until the user logs in.
When a key is typed, `onPostSaveLogin` runs as before. The relaxation does not
apply to a toolset being created (including one created by a Log In persist in
the same session), nor to an existing toolset being switched to API key with
login from OAuth, no authentication or API key without login: those still need
the key. Log In and the allowed-tools list keep requiring a typed key or a
logged-in state.

`onPersist` returns the persisted toolset id, or `null` when the request
failed (the host surfaces its own failure notification — the editor stays
open with the user's input). Save ordering is: `onPersist` →
`onToolsetsChanged` → `onSaveSuccess` → `onPostSaveLogin` →
`onSaveComplete`; a rejected `onPostSaveLogin` shows a login-failure error
and does not navigate. The login step is skipped, and `onSaveComplete` still
runs, when the auth is API key with login and no key was typed (see "API key
on save" below). The Log In flow persists unsaved changes first
(`buildMcpUrl`'s and every subsequent call in that attempt use the id the
persist resolved) and skips the request entirely when the form is unchanged
since the last persist. The third `onPersist` argument,
`ToolsetPersistReason`, is `Save` for the primary action and `LogIn` for that
draft persist.

The optional `onDirtyChange(isDirty)` reports whether the form — Metadata and
Setup alike — differs from the values it was seeded with or last persisted. It
is called on mount and whenever that changes, so a host can guard leaving the
page with unsaved edits; the editor shows no unsaved-changes dialog of its own.
A successful Log In draft persist reports `false` straight away, before the
login continues, as does a successful save.

The Connect toolset section renders only when `buildMcpUrl` is supplied and a
persisted id exists; omit `buildMcpUrl` (e.g. no external core URL
configured) and the section stays hidden in every mode. When `listToolNames`
is omitted, the "Allowed tools" field falls back from the Select to a
free-text tag input.

For an OAuth "Custom login" toolset opened in edit mode, a host that knows the
saved client secret's hint (the last characters the backend reports) passes it
as `ToolsetAuthFormData.clientSecretHint`. While the Client secret field is
empty, the field shows the hint masked as its placeholder (`******d4c6`) and is
described by a "keep" caption; typing a new secret replaces both. The hint is
display-only: it never becomes `clientSecret`, is not read by validation, and
is shown neither in create mode nor without a hint. Its copy comes from
`labels.settings.auth.clientSecretHintPlaceholder` (`(hint) => string`,
default `` (hint) => `******${hint}` ``) and
`labels.settings.auth.clientSecretKeepCaption` (default
`'Leave empty to keep the saved secret.'`).

OAuth "Custom login" (static client registration) also shows an optional
Resource field after Scopes, bound to `ToolsetAuthFormData.resource` — the
RFC 8707 resource indicator the backend sends on the token exchange and the
host puts on the authorize URL. It is not rendered for "Standard login"
(dynamic registration), API key or no authentication, because DIAL Core
rejects a supplied value there. A blank value is valid; anything else must be
an absolute URI of at most 2048 characters without whitespace or a
`#fragment`, or the field shows
`labels.validation.resourceInvalid` (default
`'Enter an absolute URI without a fragment'`) and blocks save and login. Its
label and placeholder come from `labels.settings.auth.resourceLabel` (default
`'Resource'`) and `labels.settings.auth.resourcePlaceholder` (default
`'Enter resource URI'`). The library only edits the value; whether a blank
field is sent as "clear" or left out is the host's mapping.

`labels` is a nested `ToolsetEditorLabels` object whose `layout`, `general`,
`settings`, `validation`, and `refinement` groups are each optional and
replaced as a whole; an omitted group falls back to the library's English
defaults.

`colors` (`ToolsetEditorColors`) is grouped the same way. `colors.settings`
(`SettingsFormColors`) sets, as CSS custom properties on the Setup section,
`connectTitle` (default `--text-primary`), `connectDescription` (default
`--text-secondary`), `connectDivider` (the line above the Connect toolset block,
default `--stroke-tertiary`) and `openAccessDescription` (the "None" auth
text, default `--text-secondary`).

`typography` (`ToolsetEditorTypography`) follows the same grouping.
`typography.settings` (`SettingsFormTypography`) sets the type classes of the
Setup section: `authTitleClassName` (default `'dial-h3-text'`),
`openAccessDescriptionClassName` (default `'dial-small-text'`),
`connectTitleClassName` (default `'dial-body-semi-text'`) and
`connectDescriptionClassName` (default `'dial-small-text'`).

The optional `onRefineDescription` callback,
`(value: string, signal: AbortSignal) => Promise<string>`, adds a Refine with
AI action (and, after a result, Restore original and Regenerate) beside the Description label; omit it to hide the action.
The host owns transport, availability, and translations, passing the copy
through `labels.refinement` (`TextRefinementLabels` from
`@epam/ai-dial-chat-shared`). Save is disabled while a request is pending.

`onGenerateDescription` (a `DescriptionGenerationCallback` from `@epam/ai-dial-chat-shared`) writes a Description for an empty field: the action then reads `labels.refinement.generateWithAiLabel` ("Generate with AI") and calls it with the current `{ name, topics }`; a filled Description is still refined by `onRefineDescription`. The generate action is disabled while the Name is blank; Refine on a filled Description is not.

`avatarGeneration` (`MetadataFormAvatarGeneration` from `@epam/ai-dial-builder-form`) is forwarded unchanged to the editor's `MetadataForm`, which shows "Generate icon" beside the avatar control, calls `onGenerate` with the current Metadata values and applies the returned icon the way a picked file is applied, so the form becomes changed and nothing is saved until the author saves. Both props are optional, and without them the editor behaves as before. The library holds no endpoint, model, translation or feature-flag knowledge: the host owns the requests, the labels and whether to pass them.

```tsx
<ToolsetEditor
  {...editorProps}
  onRefineDescription={refineDescription}
  onGenerateDescription={({ name, topics }, signal) =>
    generateDescription(name, topics, signal)
  }
  avatarGeneration={{
    onGenerate: (values, signal) => generateIcon(values, signal),
  }}
/>
```

`isVersionReadOnly` (default `false`) renders the Version field read-only —
for a host that changes versions another way while editing, such as a save
panel's "Save as new version". `labels.versionReadOnlyTooltip` replaces the
field's tooltip, which otherwise keeps `MetadataForm`'s English default.
`isNameReadOnly` renders the Name field disabled, so a save cannot rename the toolset, and `isSaveDisabled` disables the Save button for a host that knows the user may not save it. Both default to `false` and the lib infers no policy from them.

`onPersist` may resolve later than the click that started it: a host can open
its own save step there and resolve with the id it saved, or `null` when the
user cancels. Open it only when the reason is `ToolsetPersistReason.Save`.

```tsx
<ToolsetEditor
  {...editorProps}
  isVersionReadOnly={isEditMode}
  labels={{ ...labels, versionReadOnlyTooltip: t('…') }}
/>
```

### Migrating from `GeneralForm`

The deprecated `GeneralForm` wrapper and `GeneralFormProps` were removed. Render `MetadataForm` from `@epam/ai-dial-builder-form` and pass it an `avatarPicker` (including `resolveAttachedIconUrl`) and `labels`. `GeneralFormLabels` stays exported as the type of `ToolsetEditorLabels.general`; `ToolsetEditor` falls back to toolset-flavoured English field labels when `labels.general.form` is omitted.

## Utilities

### `getDefaultToolsetForm`

```ts
import { getDefaultToolsetForm } from '@epam/ai-dial-toolset-editor';

const form = getDefaultToolsetForm();
// → empty name, version '1.0.0', protocol HTTP,
//   auth: None / WithoutLogin / not logged in
```

Returns the form state a brand-new toolset editor opens with. The name starts
empty, as on every other deployment create form, so Create stays disabled
until the user enters one.

### `isValidEndpointUrl`

```ts
import { isValidEndpointUrl } from '@epam/ai-dial-toolset-editor';

isValidEndpointUrl('https://mcp.example.com/sse'); // true
isValidEndpointUrl('sse://mcp.example.com'); // false
isValidEndpointUrl('ftp://mcp.example.com'); // false
```

Validates a toolset endpoint URL: `http(s)` scheme, parseable, no trailing `.`
or `//`. An `sse://` URL is invalid — DIAL Core stores only `http`/`https`
endpoints, and the SSE transport is selected through the form's `protocol`
field, not through the URL scheme.

### `normalizeReturnedEndpointUrl`

```ts
import { normalizeReturnedEndpointUrl } from '@epam/ai-dial-toolset-editor';

normalizeReturnedEndpointUrl('https:/mcp.example.com'); // 'https://mcp.example.com'
```

Normalizes an endpoint URL as returned by the backend: repairs a
single-slash scheme and decodes percent-encoding when either produces a
valid URL; otherwise returns the trimmed value unchanged.

### `isToolsetAuthValid`

```ts
import { isToolsetAuthValid } from '@epam/ai-dial-toolset-editor';

isToolsetAuthValid(form.auth, isEditMode);
```

Returns whether the auth form state can be saved without surfacing
validation errors. `isEditMode` relaxes the OAuth `clientSecret`
requirement — the backend never returns a stored secret, so an existing
OAuth-with-config toolset stays saveable without retyping it.

### `isToolsetFormValid`

```ts
import { isToolsetFormValid } from '@epam/ai-dial-toolset-editor';

isToolsetFormValid(form, isEditMode, savedAuth);
```

`savedAuth` is optional and is the auth the toolset was last saved with. When
it is given, an existing (`isEditMode`) API-key-with-login toolset that is
still API key with login is valid without an API key (the key header is still
required). Without `savedAuth` the function behaves as if the key were always
required for API key with login.

Returns whether the whole editor form can be saved (name/version via
`builder-form`'s shared validation, endpoint URL, and auth block).

## Constants

- `DEFAULT_TOOLSET_VERSION` — `'1.0.0'`, the display version seeded into a
  new form; an alias of `DEFAULT_DEPLOYMENT_VERSION` from
  `@epam/ai-dial-builder-form`.
- `AUTH_TYPE_ICONS` — icon per `ToolsetAuthTypes` segment; segment labels
  arrive through the auth labels, not this map.

## Enums

### `ToolsetTransportType`

| Member | Value    | Meaning                          |
| ------ | -------- | -------------------------------- |
| `Http` | `'HTTP'` | Streamable HTTP MCP transport    |
| `Sse`  | `'SSE'`  | Server-sent events MCP transport |

### `ToolsetOAuthLoginStatus`

How the host's OAuth flow settled, returned from `onOAuthLogin`.

| Member          | Value              | The editor's reaction                             |
| --------------- | ------------------ | ------------------------------------------------- |
| `Success`       | `'success'`        | Marks the toolset logged in, success notification |
| `Cancelled`     | `'cancelled'`      | Silent — nothing failed                           |
| `PopupBlocked`  | `'popup-blocked'`  | `labels.errorPopupBlocked` notification           |
| `InvalidConfig` | `'invalid-config'` | `labels.errorOAuthConfigMissing` notification     |
| `Failed`        | `'failed'`         | `labels.errorLoginFailed` notification            |

### `ToolsetPersistReason`

Passed as the third argument of `onPersist`.

| Member  | Value      | When the editor persists                                    |
| ------- | ---------- | ----------------------------------------------------------- |
| `Save`  | `'save'`   | The user pressed Save/Create                                |
| `LogIn` | `'log-in'` | Log In needs the current settings stored before it proceeds |

A host that opens its own save step from `onPersist` should open it only for
`Save`: persist a `LogIn` draft directly — in place for an existing toolset,
at a default location for a new one — so the login is never blocked behind a
save dialog.

The auth enums the form model uses (`ToolsetAuthTypes`, `WithLogin`,
`ToolsetCredentialsLevel`) are owned by `@epam/ai-dial-chat-hooks` and are
imported from there — this lib never re-declares them.

## Types

All types reachable through the public props are exported from the barrel:
`ToolsetEditorProps`, `ToolsetEditorColors`, `SettingsFormColors`,
`ToolsetEditorTypography`, `SettingsFormTypography`,
`ToolsetEditorLabels` (with its `layout`, `general`,
`settings`, `validation` groups), `GeneralFormLabels`,
`SettingsFormLabels`, `AuthSectionLabels`, `ConnectMcpUrlContentLabels`,
`ToolsetFormData`, `ToolsetAuthFormData`, `DeploymentGeneralFormData`,
`ToolsetFormErrors`, `ToolsetLoginRequest`, `ToolsetLogoutRequest`,
`ToolsetAuthActions`, `ToolsetOAuthLoginHandler`, `ToolsetOAuthLoginRequest`,
and `ToolsetOAuthLoginResult`.

`ToolsetLoginRequest`/`ToolsetLogoutRequest` are structural shapes for the
credentials bodies; a host with a generated API client maps them onto its own
DTOs at the app edge, field by field.

`onOAuthLogin` is a `ToolsetOAuthLoginHandler`. It receives the current `auth`
state and an `ensureSaved` continuation that persists the form and resolves
the toolset id (or `false`), and it returns a `ToolsetOAuthLoginResult` — a
`status`, plus optional `auth` fields the flow resolved (dynamic client
registration) and a `traceId` for a failure notification. The editor calls it
synchronously from the click, before any `await`, so the host can open a popup
inside the user gesture.

```tsx
const runOAuthLogin: ToolsetOAuthLoginHandler = async ({
  auth,
  ensureSaved,
}) => {
  const popup = window.open('', '_blank');
  if (!popup) return { status: ToolsetOAuthLoginStatus.PopupBlocked };

  const toolsetId = await ensureSaved();
  if (!toolsetId) {
    popup.close();
    return { status: ToolsetOAuthLoginStatus.Cancelled };
  }

  const isLoggedIn = await authorize(popup, auth, toolsetId);
  return {
    status: isLoggedIn
      ? ToolsetOAuthLoginStatus.Success
      : ToolsetOAuthLoginStatus.Failed,
  };
};
```

## Public class names

A host embedding this package cannot style it through its CSS-module locals —
they are hashed at build time — nor through DOM order or ARIA attributes, which
are structure and accessibility contracts rather than styling ones. Selected
elements therefore carry a stable public class.

| Key               | Class                                  | Element                                                           |
| ----------------- | -------------------------------------- | ----------------------------------------------------------------- |
| `metadataSection` | `dial-toolset-editor-metadata-section` | The metadata column, inside the shared editor layout              |
| `setupSection`    | `dial-toolset-editor-setup-section`    | The setup column beside it, holding the connection and auth forms |

```tsx
import { TOOLSET_EDITOR_CLASS } from '@epam/ai-dial-toolset-editor';

TOOLSET_EDITOR_CLASS.setupSection; // 'dial-toolset-editor-setup-section'
```

The classes carry no declarations of their own: nothing in `styles.css`
selects on them, so they change nothing until a host writes a rule. Renaming
one, or moving it to a different element, is a breaking change. The convention
is in [`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

Write host overrides with CSS logical properties (`margin-inline-start`,
`inset-inline-end`) so they keep working under `dir="rtl"`.
