# Proposal

## Why

Issue #10104: a user signs a private toolset in from the toolset editor with an API key, adds the toolset to a Quick app, and the Quick app shows it as "not logged in". The editor always writes the credential at `USER` level, while the Quick app (and the catalog, the sign-in dialog and the publish flow) read a private toolset at `GLOBAL` level. The same level rule is already specified and implemented everywhere else; the editor is the one surface that was missed.

Fixing the level has a side effect that the change must handle in the same step: a private toolset signed in only at `USER` level (a key saved by the old editor) will show as logged out in the editor, and today the editor refuses to save an API-key toolset that is logged out unless the key is typed again. The key is never shown, so a user who no longer has it would be locked out of every edit of that toolset.

## What Changes

- The toolset editor resolves one credentials level per toolset from its id, with the same rule the catalog, the sign-in dialog and the Quick app host bridge use: a public toolset at `USER` level, a private toolset at `GLOBAL` level.
- That level is used for every credential write the editor makes: the Log In button (API key), the automatic post-save API-key login, Log Out, and the OAuth popup flow.
- The editor's "logged in" state is read from the same level it writes, so the Log In / Log Out controls and the post-save auto-login decision agree with what the Quick app shows.
- `libs/toolset-editor` stops hard-coding `USER`: it takes a `resolveCredentialsLevel` callback from the host. Without it, the lib keeps today's behavior (`USER`), so other hosts are unaffected.
- Saving a toolset that was already saved with API-key authentication and login no longer requires the API key. If the user types a key, the post-save login runs as before (now at the resolved level); if not, the configuration is saved, no login is attempted, and the toolset stays logged out until the user presses Log In. Creating a toolset, switching an existing toolset to API-key login, and the Log In button still need the key, and the key field's "required" marker follows the same rule.
- A private toolset that is signed in only at `USER` level shows as logged out in the editor. Its edits save freely, the old `USER` credential is left alone, and the credential moves to `GLOBAL` whenever the user logs in again.
- No change to chat-api, DIAL Core, the generated client or `ai-dial-quickapps-frontend`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `toolset-authoring`: the editor's Log In, Log Out, post-save login and OAuth login act on the level resolved from the toolset id; its logged-in state is read at that level; saving a toolset that was already saved as API-key with login does not need the key.
- `toolset-editor-library`: the lib receives the credentials level from the host through a callback instead of choosing `USER` itself; saving a toolset that was already saved as API-key with login, without a key, is valid and skips the post-save login (the "Save and persist orchestration" requirement is modified for the conditional `onPostSaveLogin`).
- `toolset-authentication`: three requirements change. The OAuth redirect-and-callback requirement says the editor's `credentialsLevel` is `USER`; it becomes the level resolved from the toolset id. "API Key credential fields" requires the key on every save; it becomes required for a new toolset and for Log In, optional when saving an existing one. "Login mode selection" says saving triggers a post-save login for API Key with login; it adds "when a key was entered". Deltas are MODIFIED requirements because the old sentences would otherwise contradict this change.

## Impact

- `libs/toolset-editor/src/components/AuthSection/AuthSection.tsx` (login and logout bodies), `src/components/ToolsetEditor/ToolsetEditor.tsx` (prop pass-through, `validateSetup`, skipping the post-save login without a key), `src/components/SettingsForm/SettingsForm.tsx` and the three props models (prop threading), `src/utils/toolsets.ts` (a save-only validity check next to `isToolsetAuthValid`, which keeps gating Log In and the tool list), `README.md`.
- `apps/chat/src/pages/ApplicationEditor/toolset/ToolsetApplicationEditor.tsx` (post-save login, prop wiring, form load), `apps/chat/src/utils/toolsets.ts` (`isLoggedIn` mapping), `apps/chat/src/hooks/toolsets/useToolsetEditorOAuthLogin.ts` (OAuth level).
- Reuses `resolveToolsetCredentialsLevel` and `selectToolsetAuthStatus` from `@epam/ai-dial-chat-hooks/oauth`; no new helper outside the lib.
- The lib's exported `isToolsetFormValid` gets an optional third parameter (the auth the toolset was last saved with); without it the function behaves exactly as before, and `isToolsetAuthValid` is unchanged.
- **Not breaking** for stored data. Rollback is a revert. A credential saved at `GLOBAL` by the new behavior stays in DIAL Core after a revert and is simply not shown by the old editor.

## Closest existing pattern

- `libs/catalog/src/utils/toolset-credentials.ts` (`getDirectCredentialsLevel`) and `openspec/specs/catalog-toolset-credentials/spec.md`: same public/private rule, from the catalog.
- `apps/chat/src/pages/ApplicationEditor/setup/AppEditorIframe.tsx` (`handleToolsetLoginRequest`): the editor-side bridge that already resolves the level with `resolveToolsetCredentialsLevel`.
- `openspec/specs/toolset-signin-interrupt/spec.md`, "Private toolset uses GLOBAL level".
- For saving without retyping a credential: `isToolsetAuthValid(auth, isEditMode)` in `libs/toolset-editor/src/utils/toolsets.ts` already lets an existing OAuth toolset save without its client secret, and the "Without login" scenario of `toolset-authentication` already lets an API-key toolset save with no credential and no login. The OAuth case rests on the server keeping the stored secret; for the API key nothing is stored with the toolset (only the header name goes in the save body), so here "no key" simply means "no login on this save".

## Alternatives considered

| Option | Verdict |
| --- | --- |
| **A. Resolve the level per toolset id; the editor's logged-in state is read at that level only; an existing API-key toolset saves without the key** | **Chosen.** Consistent with the catalog, Quick app and publish flow, and it does not lock anyone out of editing. |
| A1. Same as A, but saving a logged-out API-key toolset still requires the key (the editor's behavior today) | Rejected. A legacy toolset would need its key to save any edit, and the key is never shown, so a user who lost or rotated it could not edit the toolset at all. |
| B. Same as A, but a private toolset already signed in at `USER` keeps `USER` (catalog parity, `getDirectCredentialsLevel`) | Rejected. It keeps the editor "logged in" while the Quick app shows "not logged in", and keeps writing `USER` for exactly the toolsets the issue is about. |
| C. Quick app reads `USER` status as a fallback for a private toolset | Rejected. It changes another repo, contradicts the `GLOBAL`-only rule that the publish flow depends on (Core copies only the global credential), and I did not verify how DIAL Core resolves a toolset credential at call time. |
| D. Editor logs in at both levels | Rejected. Doubles every login and logout and leaves two credentials to keep in sync. |
| E. Editor treats either level as logged in | Rejected. The existing comment in `apps/chat/src/utils/toolsets.ts` explains why: a user could look logged in only because someone else configured global auth on a public toolset. |

## Facts and unknowns

- Observed: the editor hard-codes `USER` in `AuthSection.tsx` (login and logout), in `ToolsetApplicationEditor.tsx` (`handlePostSaveLogin`) and in `useToolsetEditorOAuthLogin.ts`; `isLoggedIn` reads only `userLevelAuthStatus`.
- Observed: the Quick app maps a private toolset to `globalAuthStatus` (`ai-dial-quickapps-frontend`, `src/utils/dial-client.ts`).
- Observed: DIAL Core requires full access to the resource (read, write and share) for a `GLOBAL` login (`ResourceCredentialsController.verifyAccess`), while `USER` needs read only. The owner of a private toolset has full access; for a public toolset that means admin, which is why a public toolset stays at `USER`.
- Observed: the save body carries only the key header name; the key itself is sent only by the login request. The editor requires the key on save only because a save of an API-key toolset with login is followed by an automatic login. The requirement dates from a large refactoring commit (#8670), and no spec or discussion records a decision about it for an existing toolset.
- Observed: `isToolsetAuthValid` is shared by three callers (the Save button through `isToolsetFormValid`, the Log In button, and the tool-name list loader), so it cannot be relaxed in place.
- Unknown: whether DIAL Core prefers a `USER` credential over a `GLOBAL` one at call time. This change does not depend on the answer.
- Scope note: touching `libs/toolset-editor` is a shared-lib change. The lib stays host-agnostic: the host passes the rule in through a callback.
