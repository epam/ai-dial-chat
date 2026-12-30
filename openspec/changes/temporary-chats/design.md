# Design

## Context

See proposal.md for the problem and the chosen option (C: hidden folder, delete on exit, sweep). Facts the design builds on:

- Conversation paths with a leading dot segment already pass every conversation endpoint: `IsConversationPath` (`apps/chat-api/src/common/validators/conversation-path.validator.ts`) rejects only `.`/`..`, and `.scheduler/...` paths use the same endpoints today.
- The conversation list is one recursive metadata read with a single post-filter (`HIDDEN_FILE`) in `apps/chat-api/src/conversations/listing/conversation-listing.service.ts`; sidebar search filters that list on the client. My files hides `RESERVED_ROOT_FOLDER_NAMES` (`apps/chat-api/src/files/files.constants.ts`).
- `CreateConversationDto` accepts no folder; `buildNewConversation` (`apps/chat-api/src/conversations/utils/conversation.utils.ts`) always writes at the bucket root.
- The conversation page reads everything through `ConversationDataSource` (`libs/chat-hooks/src/conversation/conversation-data-source.ts`); `ProjectChatPage` already overrides the provider for its own store.
- All per-chat actions (pin, rename, share, publish, export, delete) live in the sidebar row menu (`apps/chat/src/hooks/conversation-panel/useConversationRowActions.tsx`); a chat absent from the list cannot reach any of them.
- Upload paths are hardcoded to `uploads/{YYYY-MM}` in `libs/chat-hooks/src/conversation/conversation-transfer/build-upload-path.ts` and `useTranscribeAudio`.
- DIAL Core deletes are per resource; a folder `DELETE` answers 400. No backend job holds a user token, so cleanup is client-triggered.

## Goals / Non-Goals

**Goals:**
- Reuse the regular streaming, generation, recovery and handler stack unchanged; only storage location, list visibility and lifecycle differ.
- Keep every temporary-only rule keyed on one path segment, so a check is a pure function of the path.
- Cleanup never touches a file the user owned before the chat.

**Non-Goals:**
- Guaranteed deletion on browser crash within 24 h (the sweep is the backstop).
- Hiding temporary chats from DIAL Core admins, analytics or logs, or from other clients that list DIAL Core directly.

## Decisions

### 1. One reserved segment, `.temporary`, for conversations and files

Conversations go to `conversations/{bucket}/.temporary/{name}`; uploads to `files/{bucket}/.temporary/{sessionId}/{name}`. A shared helper `isTemporaryConversationPath(relativePath)` takes a path relative to the bucket and lives next to `parseScheduledTaskConversationPath` in `apps/chat-api/src/conversations/utils/`. Callers that hold the full `conversations/{bucket}/{path}` form (`markUnviewed` gets `buildConversationUrl` output) first strip the prefix with a second small helper. Segments are compared as received, with no extra decoding: the path is plain text that `toConversationRequestPath` encodes as is, and the DTO validators already reject encoded dot segments. The helper is used by the list filter, naming skip, read-state skip, the delete validator and title parsing. On the client, `libs/chat-hooks` exports `TEMPORARY_SEGMENT` and `isTemporaryConversationId` (pure path logic over DIAL Core ids is lib material per `.claude/rules/apps.md`), used by `get-model-id-from-conversation-id.ts` the same way it skips `.scheduler`.

*Alternatives:* a separate bucket or `appdata` folder (not writable by the user token without an app); a metadata flag inside the conversation JSON (the list would have to read every body to filter). Rejected.

### 2. `isTemporary` on create, not a new create endpoint

The create path (name derivation, first message, attachments, application ids) stays one code path; `isTemporary` only changes `folderId`/`toId` passed to `buildNewConversation`. One extra optional DTO field regenerates `CreateConversationDto`.

### 3. Cleanup endpoints live in chat-api, not the browser

`DELETE /conversations/temporary` and `POST /conversations/temporary/sweep` (spec `conversations-api`) go into a new `TemporaryConversationsService` under `apps/chat-api/src/conversations/temporary/` with its own controller, using `DialClientService` for metadata listing and deletes. Doing it server-side keeps the appdata rule (only assistant attachments under `files/{bucket}/appdata/`, via `collectOwnedAttachmentRefs`) and the "never outside `.temporary/` or `appdata/`" guard in one tested place, and lets `pagehide` send one request instead of N. Deletes run with bounded concurrency (reuse the limit used by `deleteAllConversations` in `conversation-lifecycle.service.ts`); 404 counts as success. The sweep cutoff is a constant `TEMPORARY_SWEEP_AGE_MS = 24 h`; no env var until someone needs one.

The service also owns four rules:

- **Stop first.** Before deleting a conversation it asks the generation service to stop any generation active for that path (the principal-scoped stop that `POST /conversations/completions/stop` uses), so a running answer cannot write its terminal state after the delete. Task 2.1 first proves with a test that a late terminal write after the delete does not re-create the file; if it can, the writer gets an update-only guard.
- **Appdata is deleted only when it is provably this chat's.** An `appdata/` file is deleted only when an assistant message of this chat references it and its DIAL Core `createdAt` is not earlier than the conversation's `createdAt`. An older file (an agent re-referencing an asset, or app state shared across chats) is kept. That the user token may delete under `appdata/` is confirmed by reading the `ai-dial-core` source (read-only) before slice 2 and recorded here; if it cannot, appdata cleanup moves to a follow-up and the rest of the change stands.
- **The sweep keeps what a live chat uses.** It deletes a stale conversation (`updatedAt` older than 24 h) with its appdata, then deletes stale files under `.temporary/` that no retained temporary conversation references. A file uploaded 25 h ago and still used by a chat updated 5 minutes ago is kept.
- **Listings are paged.** Both endpoints loop `limit`/`token` like `deleteAllConversations` in `conversation-lifecycle.service.ts`.

Authorization follows the session: any authenticated user, own bucket only. There is no feature guard. The query DTO reuses the existing conversation-path validators, including `IsNotProjectConversationLocator` (as `ConversationPathDto` does), and the `.temporary/` check runs after normalization, not on the raw string.

*Alternative:* the client lists and deletes files itself through existing files endpoints. Rejected: the client cannot list `.temporary` (hidden from My files by design), and `pagehide` cannot await N requests.

### 4. No feature flag

The feature is on for every signed-in user of the main app. There is no `FeatureKey`, `TEMPORARY_CHATS_ENABLED`, role list or `ENABLED_UI_FEATURES` key (the latter holds overlay-protocol `OverlayFeature` values, and the overlay is out of scope anyway). The single entry point is the toggle, which the app hides in overlay mode and outside the home route; removing it is the rollback.

### 5. Client state: `TemporaryChatContext` + a temporary data source

`apps/chat/src/context/TemporaryChatContext.tsx` (mounted in `AppRoot.tsx` inside auth, next to `ConversationDataSourceProvider`) holds:

- `isTemporaryMode` and `setTemporaryMode`;
- `sessionId` — `crypto.randomUUID()` once per page load, kept in memory only;
- `activeConversation` (id + in-memory copy for first render) and `endTemporaryChat()`.

The value is `useMemo`-wrapped and the setters `useCallback`-wrapped. `/temporary` is a lazy route (`apps/chat/src/pages/TemporaryChatPage/TemporaryChatPage.tsx`) that wraps `ConversationPage` in `ConversationDataSourceContext.Provider` with `createTemporaryConversationDataSource` (`apps/chat/src/hooks/conversation/temporary-conversation-data-source.ts`, modelled on `regular-conversation-data-source.ts`): regular transport and get/save, `listSync: NO_CONVERSATION_LIST_SYNC`, `canDuplicate: false`, `getConversationRoute` → `/temporary`, `getExitRoute` → `/`, `watchTitle` no-op. `ConversationPage` receives `conversationId` from the context instead of the URL. The route is registered before any conversation route so `/temporary` never matches an id.

*Alternative:* render the chat inside the home route like `AppPreviewChat`. Rejected: it duplicates the page wiring that `ConversationPage` already owns (the reason the preview is a follow-up to migrate).

### 6. Ending the chat

A temporary chat ends on an explicit list of events, not on page unmount, so opening Settings or the Catalog from it does not destroy it.

- **New chat or another chat:** `TemporaryChatContext` watches the location and calls `endTemporaryChat()` when the user reaches the home route or a conversation route (`/conversations/...`). Pressing New chat, opening a chat from the sidebar and starting a chat from the Catalog all land there. Other routes (Settings, the Catalog, the rest) keep the chat, and the user returns with the browser Back button. The chat is not in the sidebar, so there is no in-app link back to `/temporary` (see follow-up F.5). The call is fire-and-forget (`void`, errors swallowed and logged at debug).
- **Toggle off, or leaving home without sending:** there is no conversation yet, but files may already be uploaded. `endTemporaryChat()` then deletes only the session upload folder (`sessionId` without `path`), and the composer attachments are cleared when the mode flips, so a regular chat never references a `.temporary` file.
- **Logout:** `useLogout` awaits `endTemporaryChat()` with a short timeout before `logout()`, while the token is valid.
- **Page hide:** a `pagehide` listener in the context sends the delete with `keepalive: true`. Edge cases, accepted on purpose: `pagehide` also fires on full-page navigation away (for example the auth redirect), where ending the chat is right; mobile app-switch or kill sends no event, and a stale CSRF token fails silently because `keepalive` cannot run the retry in `base.ts`; the sweep covers both. A `pageshow` event with `persisted: true` (back-forward cache restore) means the chat was deleted while the page was frozen, so the app navigates home with the mode off.
- **Navigation hygiene:** creating the chat navigates with `replace`, and the first message kept in `history.state` for the first render is cleared when the chat ends. Ending is not tied to effect cleanup, so React StrictMode's double effect run in development cannot delete a fresh chat.
- **Sweep:** a `TemporaryChatSweeper` effect inside the context runs once per load via `scheduleAfterLoadIdle`. A tab that stays open for days never sweeps again; the next load does.

### 7. What the client skips in temporary mode

| Concern | Where | How |
| --- | --- | --- |
| Upload folder | `useAttachmentUpload`, `useTranscribeAudio`, `useConversationHandlers` in `libs/chat-hooks` | New optional `uploadFolder?: string` (default `uploads/{YYYY-MM}`), threaded into `createUploadPathAllocator`; the app passes `.temporary/{sessionId}`. The lib learns no host detail: it receives a folder string |
| Drafts | `useComposerDraftWiring` (`apps/chat/src/hooks/conversation/useComposerDraftWiring.ts`) | New `isDraftDisabled` input; true in temporary mode and on `/temporary` |
| Last-used agent | `ConversationRoute.tsx` `onDeploymentChange`, `ConversationView` | In temporary mode, on the home route and on `/temporary`, the agent change calls the non-persisting `restoreSelectedItemId` (`apps/chat/src/context/DeploymentsContext.tsx`) instead of `setSelectedItemId`. The tools config and `selectedDeploymentDetails` derive from the context's `selectedItemId`, so a purely local state would desync them; nothing is written to the user config. Task 3.5 confirms the semantics |
| Welcome text | `NewConversationComposer` | `welcomeText` and description come from `temporaryChat.*` keys when the mode is on |
| Indicators | `ChatLayout`, `Header`, new `TemporaryChatHeaderLabel` (portal into `ChatLayoutHeaderSlotContext`) | Rendered only when the context says so |
| Banner | App component `apps/chat/src/components/TemporaryChatBanner/TemporaryChatBanner.tsx` | Kit `Notification` (info variant, `NotificationType.SectionMessage`, neutral surface) with the text from `t()`. No lib component: the kit already provides the surface, and nothing here is reusable by another host |

### 8. Toggle placement and accessibility

`TemporaryChatToggle` (`apps/chat/src/components/TemporaryChatToggle/TemporaryChatToggle.tsx`) renders the kit `GhostIconButton` with `IconGhost` and `aria-pressed`; `ChatLayout` and `Header` render it in their end cell before `SourcesSidebarToggle` when `isRootRoute` and the app is not in overlay mode. A `LiveRegion` (always mounted in the toggle) announces on/off. No new loading surface (spec `temporary-chats`).

## Risks / Trade-offs

- [A crash or a lost `keepalive` leaves the chat stored up to 24 h + next sign-in] → Hidden from every list meanwhile; level 1 holds. Documented as expected.
- [Sweep deletes a temporary chat open in a tab idle > 24 h] → Acceptable: the chat ends; the next send in that tab returns 404 and the page shows the existing not-found state. A chat updated recently is never swept, and neither are its files.
- [Assistant attachment in `appdata/` is also used elsewhere (e.g. the app reuses a file)] → Only files attached to this chat's assistant messages and created at or after the chat's own `createdAt` are deleted (Decision 3). Covered by tests with an older appdata file and a non-appdata reference.
- [User-message attachments picked from My files] → Never deleted: only `.temporary/{sessionId}/` and `appdata/` qualify.
- [List filter forgotten on a new listing path] → `isTemporaryConversationPath` is the one helper; the spec scenario for the list guards regressions.
- [`deleteAllConversations` also removes temporary chats] → Harmless and desired.
- [Background generation (`store: true`) keeps a Responses record in Core for 30 days] → Not user-visible; level 1 holds. Noted, not changed.
- [Two tabs in temporary mode share one bucket folder] → Each tab has its own `sessionId`, so deleting one session's folder leaves the other's.
- [Without a flag, every user's app load now sends one sweep request, even if they never used the feature] → The request runs after the post-load idle point and, with no `.temporary` folder, costs one empty metadata read and returns `{0, 0}`. Accepted; throttling it in the browser can come later if the cost shows up.
- [Leaving during generation] → The delete stops the active generation first; Core may keep its own job or Responses record, which is not user-visible.
- [Other clients that list DIAL Core directly (DIAL Chat 1.0, admin tools) show `.temporary` items] → Not verified. Level 1 is defined for this app; noted, not changed.
- [Opening Settings or the Catalog keeps the chat, but the only way back is the browser Back button] → Accepted for v1; follow-up F.5.

## Migration Plan

1. Ship the backend slices first: nothing creates a `.temporary` path until the toggle exists, so they change no behavior.
2. Ship the UI slice. There is no flag, so the toggle is live for everyone on release.
3. Rollback: revert the UI slice only (the toggle and the `/temporary` route). Keep the list filters, the naming and read-state skips, and the cleanup endpoints and sweep, so earlier `.temporary` data stays hidden and is still cleared. A revert of the backend filters would show leftovers in the sidebar and My files.

## Open Questions

- Whether `keepalive` passes through the generated client or needs the documented `base.ts` exception. Task 2.4 settles it at the start of slice 2, because the page-hide delete depends on it; it does not change specs.
