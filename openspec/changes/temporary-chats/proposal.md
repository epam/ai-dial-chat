# Proposal

## Why

Every chat a user starts is saved to their history from the first message, so a one-off or experimental question clutters the sidebar, search and My files for good ([#9065](https://github.com/epam/ai-dial-chat/issues/9065)). ChatGPT (Temporary Chat), Claude (Incognito chat) and Gemini (Temporary chat) all offer a mode that keeps such a chat out of the user's history; DIAL Chat has none.

## Problem

- DIAL Core has no temporary, TTL or incognito concept for conversations or files, no cascade from a conversation to its attachments, and no folder delete (`DELETE` on a folder answers 400). Anything the chat stores stays until the chat deletes it, file by file.
- `apps/chat-api` stores the conversation itself: `createConversation` in `apps/chat-api/src/conversations/lifecycle/conversation-lifecycle.service.ts` writes it at the bucket root on the first send, the completion path (`apps/chat-api/src/conversations/dto/send-completion.dto.ts` requires `path`) reads and writes the stored copy, `scheduleNaming` in `conversation-persistence.service.ts` sends it to the naming model and saves again, and `markUnviewed` touches `.viewed-conversations.json`.
- Attachments and voice recordings go to `files/{bucket}/uploads/{YYYY-MM}/` (`libs/chat-hooks/src/conversation/conversation-transfer/build-upload-path.ts`, `useTranscribeAudio`) and are never deleted.
- The closest precedent, the App Editor preview chat (`apps/chat/src/pages/ApplicationEditor/setup/AppPreviewChat.tsx`), creates a real root-level conversation and deletes it only on unmount: it shows in the sidebar while alive, survives a closed tab forever, and leaves its uploads behind.

## Solution

A temporary chat is a real DIAL Core conversation kept where no list looks, removed when the user leaves, with anything left over swept later.

- **Entry.** A ghost-icon toggle (main app only, never in the overlay, for every signed-in user) sits in the end cell of the top bar on the home route: `apps/chat/src/components/ChatLayout/ChatLayout.tsx` on desktop, `apps/chat/src/components/Header/Header.tsx` on mobile. While it is on, the welcome greeting is replaced by a "Temporary chat" title and a one-line explanation. The mode is not remembered: the next New chat is a regular one.
- **Inside the chat.** The chat opens on a dedicated `/temporary` route with no conversation id. The header start slot (`ChatLayoutHeaderSlotContext`, as the project breadcrumb uses it) shows a "Temporary chat" label and a banner above the messages (the kit `Notification`, as a section message) says the chat is not saved. A temporary chat has no download or export in this version (see Non-goals). Copy, regenerate, edit and likes work as usual. Agents, toolsets and quick apps can be used; projects and scheduled tasks cannot.
- **Storage.** The conversation lives under `conversations/{bucket}/.temporary/`, and its uploads under `files/{bucket}/.temporary/{sessionId}/`. chat-api leaves both out of the conversation list (which also feeds sidebar search) and of My files, skips LLM naming and unread tracking for them, and the browser keeps no draft and does not remember the agent picked for them.
- **Ending.** Leaving the chat (New chat, opening another chat, logging out) stops any running answer and deletes the conversation, its uploads, and the files its answers generated in the user's `appdata` that belong to this chat, with no confirmation. Opening Settings or the Catalog does not end it. On a page hide the same delete is sent best-effort. Reload or a closed tab ends the chat; whatever was left is swept after the next sign-in once it is older than 24 hours, so a temporary chat open in another tab is not touched.

Model: `ProjectChatPage` overriding `ConversationDataSourceContext` (`apps/chat/src/pages/ProjectChatPage/ProjectChatPage.tsx`) for a non-default conversation store; `.scheduler` (`SCHEDULER_SEGMENT` in `apps/chat-api/src/conversations/constants/conversation.constants.ts`) for a reserved folder segment; the kit `Notification` for the banner.

### Alternatives considered

| Option | Correctness | Delivery risk | Rollback | Verdict |
| --- | --- | --- | --- | --- |
| A. Conservative baseline: reuse the preview chat pattern as is (root-level chat, delete on unmount) | Fails level 1: shows in the sidebar, survives a closed tab, uploads stay | Lowest | Trivial | Rejected |
| B. Never store the chat: history in browser memory, new stateless streaming endpoint | Nothing stored for the chat; files still need upload and cleanup | High: a second streaming path beside foreground, background, recovery and replay | Medium | Rejected: duplicates the streaming stack for a mode the user cannot save anyway |
| C. Store in a hidden folder, delete on exit, sweep leftovers (chosen) | Level 1 met: nothing user-visible; a server copy can exist until the sweep | Medium: list filters, naming/unread skips, cleanup endpoints | Remove the toggle; the filters and the sweep stay and clear leftovers | **Chosen** |
| D. Ask DIAL Core for TTL or incognito resources | Best | Outside this repo | — | Out of scope (would be a Core issue) |

"No traces" means level 1: nothing reaches the user's history, search, My files or URL. This matches the competitors, which also keep a server copy (30 days at ChatGPT and Claude). DIAL Core analytics logs (GfLog), chat-api request logs and upstream provider retention are left as they are.

## Non-goals

- Converting a temporary chat into a regular one (ChatGPT's Save). The storage layout keeps it possible later (a move out of `.temporary/`).
- Temporary chats in the overlay (`libs/chat-overlay`) or in projects.
- A feature flag or role restriction: the feature is on for every signed-in user of the main app.
- Downloading or exporting a temporary chat. The export lives in the sidebar row menu, which a temporary chat is not in; a follow-up can add it (tasks.md "Follow-ups").
- Disabling or scrubbing DIAL Core or chat-api logs, analytics, or provider-side retention.
- Removing toolset sign-ins, offline credentials or consents given during the chat: they belong to the user, not the chat.
- Moving the App Editor preview chat onto the temporary-chat mechanism: a follow-up (see tasks.md "Follow-ups").
- Any DIAL Core change.

## What Changes

- chat-api: `POST /api/v1/conversations` accepts `isTemporary`; new `DELETE /api/v1/conversations/temporary` (end one temporary chat with its files) and `POST /api/v1/conversations/temporary/sweep` (remove leftovers older than 24 h); `.temporary` hidden from the conversation list and My files; naming and unread tracking skipped for `.temporary` paths; app-deployment title parsing learns the `.temporary` prefix.
- chat-hooks: the upload hooks (`useAttachmentUpload`, `useTranscribeAudio`, `useConversationHandlers`) take an optional upload folder from the host instead of always using `uploads/{YYYY-MM}`.
- apps/chat: `TemporaryChatContext`, a temporary conversation data source, the `/temporary` route, the toggle, the welcome text, the header label, the banner, the sweep after sign-in, and the delete on leave, logout and page hide.
- New user-visible strings in a `temporaryChat` i18n namespace.

## Capabilities

### New Capabilities

- `temporary-chats`: entering, using and ending a temporary chat in the main app: toggle, indicators, allowed and hidden actions, lifecycle and cleanup.

### Modified Capabilities

- `conversations-api`: create accepts `isTemporary`; new temporary delete and sweep endpoints; the list leaves `.temporary` out.
- `llm-conversation-naming`: no naming for `.temporary` conversations.
- `regular-conversation-read-state`: no unread or viewed entries for `.temporary` conversations.
- `file-list`: My files and recursive listings leave `.temporary` out.
- `file-manager-search`: file search never returns `.temporary` files.
- `conversation-draft-persistence`: no composer draft for a temporary chat.

## Acceptance criteria

All criteria apply to any signed-in user of the main app; there is no environment variable to set.

1. The "Turn on temporary chat" toggle is visible on the home page in the main app and nowhere in the overlay (`libs/chat-overlay` host).
2. On the home page, pressing "Turn on temporary chat" replaces the greeting with "Temporary chat" and its description; pressing it again restores the greeting. The toggle is not shown inside any chat.
3. Sending a message in temporary mode opens `/temporary`; the sidebar, sidebar search and the browser URL show no new chat; the header shows "Temporary chat"; a banner above the messages says the chat is not saved. There is no download or export action for it.
4. A file attached in a temporary chat does not appear in My files, including My files search; after the user clicks New chat it no longer exists in DIAL Core (`files/{bucket}/.temporary/...` is empty for that session).
5. After New chat, opening another chat, or Log out, the temporary conversation no longer exists in DIAL Core; no confirmation dialog appears. If an answer was still streaming, it is stopped and the conversation does not reappear.
6. Opening Settings or the Catalog from a temporary chat and pressing the browser Back button returns to the same chat with its messages.
7. A file attached on the home page in temporary mode is removed when the mode is turned off, and a regular chat started afterwards does not reference it.
8. A temporary chat is never renamed by the naming model and never appears as unread.
9. After a reload on `/temporary` the user lands on the home page. A temporary conversation left behind by a closed tab is deleted after the next sign-in once it is older than 24 hours; a chat updated recently, and its files, are kept.
10. The model picked in temporary mode is not remembered as the last-used agent for regular chats.
11. All new strings are translated keys; the toggle, label and banner render correctly in Arabic (RTL).

## Rollback / backward compatibility

Not breaking: `isTemporary` is optional, and existing conversations, uploads and lists are unchanged. There is no flag, so rolling back means removing the one entry point (the toggle) in a follow-up commit or revert of the UI slice only. The list filters, the naming and read-state skips, the cleanup endpoints and the sweep stay in place, so data created earlier stays hidden and is still cleared. A full code revert would remove the list filters, and any `.temporary` leftovers would then show up in the sidebar and My files until deleted by hand; avoid it, or revert the UI slice only.

## Impact

- **apps/chat-api:** `conversations` domain (create DTO, lifecycle, listing filter, two new endpoints, naming and read-state skips, title parsing), `files` listing. OpenAPI and `libs/chat-api-client` regenerate. No new environment variable.
- **libs/chat-hooks (shared lib):** upload folder option on three hooks; no host knowledge enters the lib — the app passes the folder string.
- **apps/chat:** new context (`apps/chat/src/context/TemporaryChatContext.tsx`), route, data source, components in `ChatLayout`/`Header`/`NewConversationComposer`/`ConversationView`; `useLogout`.
- **i18n:** new `temporaryChat.*` keys in `apps/chat/src/i18n/locales/en.json`.
- **Loading surfaces:** none new. The `/temporary` page renders through `ConversationPage`, whose existing skeleton covers loading; the toggle, label and banner show no server data.
- **Docs:** `docs/architecture.md` (new context, route, endpoints), `libs/chat-hooks/README.md` (upload folder option).
