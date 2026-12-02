# Design

## Context

See `proposal.md` for the problem. Today the editor chooses `USER` in six places, and none of them is covered by a spec:

- `libs/toolset-editor/src/components/AuthSection/AuthSection.tsx`: the Log In body (API key) and the Log Out body.
- `apps/chat/src/pages/ApplicationEditor/toolset/ToolsetApplicationEditor.tsx`: `handlePostSaveLogin`.
- `apps/chat/src/hooks/toolsets/useToolsetEditorOAuthLogin.ts`: `settleInitiation` and the three popup calls (`navigateToolsetOAuthPopup` twice, `initiateOAuthLogin` once, the last through its default level).
- `apps/chat/src/utils/toolsets.ts`: `authSettingsDtoToForm` sets `isLoggedIn` from `userLevelAuthStatus` only, with a comment that explains the choice for a public toolset.

The rule already exists and is shared: `resolveToolsetCredentialsLevel` and `selectToolsetAuthStatus` in `libs/chat-hooks/src/oauth/toolset-id.ts`. The Quick app host bridge (`AppEditorIframe.tsx`) and `useToolsetLogin` use them. DIAL Core accepts a `GLOBAL` login only from a caller with full access to the resource (`ResourceCredentialsController`), which is the owner for a private toolset.

## Goals / Non-Goals

**Goals:**
- One level per toolset in the editor, from the existing rule, for every write and for the logged-in read.
- Saving a toolset that was already saved as API-key with login never needs the key; a new toolset, a toolset being switched to API-key login, and the Log In button do.
- `libs/toolset-editor` stays host-agnostic and backward compatible.

**Non-Goals:**
- No level chooser in the editor, no admin "manage credentials" panel there (that is the catalog's).
- No migration or cleanup of credentials already saved at `USER` level.
- No change in chat-api, DIAL Core, the generated client or `ai-dial-quickapps-frontend`.
- No change to the catalog's `getDirectCredentialsLevel` rule.

## Coverage

Every place that picks a toolset credentials level or reads a toolset's per-level status was checked (`ToolsetCredentialsLevel`, `CredentialsLevel`, `userLevelAuthStatus`, `globalAuthStatus` across `apps/` and `libs/`).

In scope, because the editor reaches them:

| Place | Today | After |
| --- | --- | --- |
| `AuthSection.tsx` Log In body | `USER` | host callback |
| `AuthSection.tsx` Log Out body | `USER` | host callback |
| `ToolsetApplicationEditor.tsx` `handlePostSaveLogin` | `USER` | resolved from id |
| `useToolsetEditorOAuthLogin.ts` `settleInitiation` wait options | `USER` | resolved from id |
| `useToolsetEditorOAuthLogin.ts` both `navigateToolsetOAuthPopup` calls | `USER` | resolved from id |
| `useToolsetEditorOAuthLogin.ts` `initiateOAuthLogin` call | default `USER` | resolved from id (passed explicitly) |
| `apps/chat/src/utils/toolsets.ts` `isLoggedIn` (shared by edit-mode load and `fetchToolsetAuthSettings`) | reads `userLevelAuthStatus` | reads the resolved level |
| `libs/toolset-editor/src/components/ToolsetEditor/ToolsetEditor.tsx` `validateSetup` | requires the API key whenever not logged in | requires it only for a new toolset |
| `libs/toolset-editor/src/utils/toolsets.ts` `isToolsetFormValid` (Save button) | requires the API key whenever not logged in | requires it only for a new toolset, through a new save-only check |
| `libs/toolset-editor/src/components/ToolsetEditor/ToolsetEditor.tsx` `handleSave` | always calls `onPostSaveLogin` | skips it for an API-key toolset with login and no key typed |

Already correct, nothing to change: the catalog (`getDirectCredentialsLevel`, `getSignedInLevel`, `useCatalogToolsetCredentials`), the sign-in dialog (`signin-row-info.ts`, `useToolsetLogin`), the Quick app host bridge (`AppEditorIframe.tsx` login and logout), `useOAuthCallbackCompletion` (reads the level from the popup's redirect state, so it follows what the editor now sends), the Quick app's own mapping in `ai-dial-quickapps-frontend`, and chat-api (it forwards `credentialsLevel` and sets no default).

Deliberately left at `USER`, because the level is not a per-toolset choice there:

- `useOfflineCredentialsLogin.ts`: platform-wide offline credentials, `USER` by definition (DIAL Core reads them only at `USER` level for on-behalf-of use).
- External-service credentials (`useExternalServiceLogin.ts`, `useApplicationCredentialActions.ts`, the iframe's external-service login): a separate credential model with `USER`/`APPLICATION` levels.
- `popup.ts` parameter defaults: kept for hosts that do not pass a level; the editor passes one explicitly.

`ToolsetAuthActions.fetchAuthSettings` is declared in the lib's model but no lib code calls it; the host wiring uses `fetchToolsetAuthSettings`, which this change fixes through `authSettingsDtoToForm`.

## Decisions

### 1. The host passes a `resolveCredentialsLevel(toolsetId)` callback; the lib only uses it

`ToolsetEditor` gets an optional `resolveCredentialsLevel?: (toolsetId: string) => ToolsetCredentialsLevel`, passed to `AuthSection`, which calls it with the persisted id right before building the login or logout body. Default: `USER`.

- Why a callback and not a fixed `credentialsLevel` prop: a new toolset has no id until the first persist, and the level depends on the id's bucket.
- Alternative, rejected: leave the lib alone and let `authActions.login` in the app overwrite `body.credentialsLevel`. It needs no lib change, but the body the lib builds would then be wrong on purpose, and the next host would copy the lib's `USER`.
- Alternative, rejected: the lib calls `resolveToolsetCredentialsLevel` itself. It already imports enums from `@epam/ai-dial-chat-hooks`, but the public/private rule is DIAL Core convention that the host owns; this also follows the isolation rule (the lib takes behavior through callbacks).
- The default stays `USER` so no other consumer of the lib changes.

### 2. The editor reads `isLoggedIn` at the level it writes

`authSettingsDtoToForm` takes the level and reads it with `selectToolsetAuthStatus`. Its callers pass the level resolved from the id they already have: `toolsetDtoToForm` (the edit-mode load in `ToolsetApplicationEditor.tsx`, which has `routeToolsetId`) and `fetchToolsetAuthSettings(toolsetId)` (the OAuth flows). `toolsetDtoToForm` gets the toolset id as a second argument. `AppEditorIframe.tsx` uses the returned `auth` for the OAuth configuration and its `authenticationType` and never reads `isLoggedIn`, so it only needs the new argument and passes `encodedToolsetId`, the id it already normalizes (the level reads only the bucket, so the form of the id does not matter).

The existing comment in `toolsets.ts` ("Folding in `globalAuthStatus` would make the button disappear ... because an admin configured global auth") is still right for a public toolset, which stays on `USER`. The comment is rewritten to say that, not deleted.

- The level is read once per loaded toolset and stays valid for the editor session: a login that persists first updates the toolset in place and never changes its id, and the post-save login is called with the id the save returned, so it resolves the level of the toolset as saved. A Save that moves the toolset or saves a new version then leaves the editor. So within one editor session the id, and with it the level, cannot change between a login and the logout or status read that follows it. Re-reading the status after an id change is therefore out of scope. Not verified: the admin direct-write path (`saveIntoOrgUnit`) and whether it can land a toolset in the public bucket; the post-save login would still resolve its level from the saved id.
- Alternative, rejected: `isLoggedIn` = either level. That is the case the comment warns about.
- Alternative, rejected: catalog parity, where a private toolset signed in at `USER` keeps `USER`. See "Legacy credentials" below.

### 3. The OAuth hook resolves the level after the save

`useToolsetEditorOAuthLogin` gets the toolset id from `ensureSaved()`. It resolves the level from that id and passes it to `navigateToolsetOAuthPopup`, `initiateOAuthLogin` and the `waitForToolsetOAuthResult` options, so the popup, the callback route state and the "Cancelled, but check the backend" reconciliation all agree. The callback page (`ToolsetAuthCallback`) already completes either level for the Quick app bridge, so it needs no change; the implementation checks this with a test of the state round trip.

### 4. Legacy credentials are not migrated and do not block edits

A private toolset signed in only at `USER` level shows as logged out in the editor. The Quick app, the catalog's global row and the publish flow already treat that toolset as logged out, so the editor now shows the truth. The old `USER` credential is left untouched; it can still be removed from the catalog (`getSignedInLevel` logs out the level that is signed in). Edits to such a toolset save without the key (decision 5), and the credential moves to `GLOBAL` when the user presses Log In or types the key at a save.

- Alternative, rejected: keep `USER` for a toolset already signed in at `USER` (catalog parity). The editor would say "logged in" while the Quick app says "not logged in", which is the issue.
- Alternative, rejected: on the first login, also log out the stale `USER` credential. It deletes a secret the user did not ask to delete, and it needs an extra request that can fail halfway.
- Alternative, rejected: keep requiring the key to save a logged-out API-key toolset. A key is never shown after it is stored, so a user who lost or rotated it could not edit a legacy toolset at all. The requirement comes from the post-save login only; the save body does not carry the key.

### 5. A toolset already saved as API-key with login saves without the key; Log In still needs it

Three callers share `isToolsetAuthValid`: the Save button (through `isToolsetFormValid`), the Log In button (`AuthSection`'s `canLogIn`) and the tool-name list loader in `SettingsForm`. The last two must keep requiring a key, so the function stays as it is and a new save-only check, not exported from the package, sits next to it in `libs/toolset-editor/src/utils/toolsets.ts`.

The relaxation applies only when all of these hold: the editor is in edit mode, the toolset was last saved as API key with login (the lib already keeps that in `baselineForm`), and the form is still API key with login. `isEditMode` alone is not enough, because it is true for any loaded toolset: without the baseline condition a user could switch an existing None or OAuth toolset to API-key login and save it with no key, which is blocked today and would silently leave a logged-out toolset. The key header name is still required, since it goes in the save body.

How the rule is used:

- `isToolsetFormValid(form, isEditMode, savedAuth?)` gets the optional third parameter; `ToolsetEditor` passes `baselineForm.auth`. Without it, the function behaves as before, so an outside caller of the exported function sees no change.
- `validateSetup` raises the `apiKey` error only when the rule does not apply.
- The key field's `required` marker in `AuthSection` follows the same rule, through one boolean prop threaded next to `resolveCredentialsLevel` (the client secret field already does this with `!isEditMode`). Log In still needs the key; its disabled state is unchanged.
- `ToolsetEditor.handleSave` skips `onPostSaveLogin` when the toolset is API key with login and no key was typed; it still calls `onSaveComplete`. The host's `isLoggedIn` guard in `handlePostSaveLogin` stays.

A toolset created by a Log In persist in the same session has a draft id and `isEditMode` stays false for it, so the create-mode rule keeps applying (the key is typed, or the toolset is logged in). If that user then logs out and clears the key, Save is disabled until a key is typed. This is intended: the toolset is new in this session. `isEditMode` must not be switched to `Boolean(persistedToolsetId)` for this, because that would also change the OAuth client-secret rule.

- Alternative, rejected: relax `isToolsetAuthValid` in place. It would enable Log In without a key and load the tool list without credentials.
- Alternative, rejected: relax on `isEditMode` alone. It lets an existing toolset switch to API-key login and save logged out.
- Alternative, rejected: let the host skip the login (an empty key then never reaches `authActions.login`). Another host of the lib would get a 400 after a successful save, and the lib already owns the "does a post-save login make sense" decision (it knows `withLogin` and the key).
- Precedent and its limit: `isToolsetAuthValid(auth, isEditMode)` already lets an existing OAuth toolset save without its client secret because the server keeps the stored secret. For an API key nothing is stored with the toolset, so here "no key" means "no login on this save" rather than "keep the old key". The `toolset-authentication` scenario "Without login mode" already allows a save with no credential and no login.

## Risks / Trade-offs

- [A user with a working `USER` key on a private toolset sees it as logged out in the editor] → Intended: the key did not work for the Quick app, so the status is now the same in both. Nothing is forced: edits save without the key. The Quick app keeps showing "not logged in" until the user logs in again. Noted in the PR text.
- [A user who can edit a private toolset without full access can no longer log in from the editor] → DIAL Core allows a `GLOBAL` sign-in only when the caller holds every access type on the resource (`ResourceCredentialsController.verifyAccess`, `ResourceAccessType.ALL` is read, write and share), while `USER` needs read only. A user shared on the toolset with write but not share therefore gets a 403 where `USER` login used to succeed. Accepted: that `USER` credential is the one the Quick app ignores, and the catalog and the sign-in dialog already behave this way for the same user. The editor shows the existing login-failure notification and does not fall back to `USER` (specified in `toolset-authoring`).
- [Saving a logged-out API-key toolset without a key leaves it logged out, for every such toolset and not only legacy ones] → That is the true state and the same one the catalog's Log out produces. The Log In button stays available, and creating a toolset still needs the key. If the user types a key and the `GLOBAL` login is then refused (the 403 case above), the metadata is already saved, the editor shows the login-failure notification and stays open.
- [The tool-name list loader waits for a valid auth state, so a legacy toolset shows no allowed-tools list until the user logs in again] → `SettingsForm` loads names only when `isToolsetAuthValid` passes, which needs `isLoggedIn` or a typed key. Before this change a legacy toolset counted as logged in and loaded the list. Accepted: the list needs credentials at the level the toolset is read at, and the user can log in from the same screen. Pinned by a test so a later edit does not start loading the list without credentials.
- [Saving a toolset without a key gives no hint that no login happened] → Accepted and specified: the editor keeps showing the logged-out state and the Log In button. The PR description says so.
- [A Save that saves a new version starts the new version with no credentials] → Not a regression: it already happens today whenever the host's `isLoggedIn` guard returns early.
- [Not verified: whether DIAL Core clears stored credentials when a toolset's auth settings or endpoint change on update] → No such code was found in `ToolSetService`; the change does not rely on it.
- [The id's bucket is read from the toolset id string] → Same helper and same assumption as the catalog and the Quick app bridge. An id that is not `toolsets/<bucket>/...` resolves to `GLOBAL`, the same as there. `ai-dial-quickapps-frontend` keeps its own copy of the helper (`src/utils/api.ts`), so parity with chat is by convention only; a spec scenario and a unit test pin the cases that matter here (encoded and unencoded names, a non-`toolsets/` id).
- [Stale `USER` credential remains next to the new `GLOBAL` one] → Which one DIAL Core prefers at call time is not verified. The Quick app shows the `GLOBAL` status either way, and the credential can be removed from the catalog.

## Migration Plan

Frontend-only. Deploy with the normal chat release. Roll back by reverting; credentials saved at `GLOBAL` in the meantime stay in DIAL Core and the old editor ignores them.

## Open Questions

- Should the editor later offer to remove a stale `USER` credential? Deferrable: it changes no spec in this change.
