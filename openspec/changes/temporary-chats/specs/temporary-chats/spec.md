# Spec Delta

## Purpose

Lets a user hold a one-off conversation in the main DIAL Chat app that never reaches their history, search, My files or URL, and is deleted with its files when they leave.

## ADDED Requirements

### Requirement: Temporary chats are available to every signed-in user of the main app

The feature SHALL NOT be gated by a feature flag, an environment variable or a role list: every signed-in user of the main app has it. It is NOT an `OverlayFeature` key and SHALL NOT be offered inside the overlay (`libs/chat-overlay` host) or inside projects. The temporary endpoints (see `conversations-api`) need only an authenticated session and act on the caller's own bucket.

#### Scenario: Available without configuration
- **WHEN** a signed-in user opens the home page of the main app with no feature-related environment variable set
- **THEN** the "Turn on temporary chat" toggle is shown

#### Scenario: Overlay never shows the toggle
- **WHEN** the app runs in overlay mode
- **THEN** no temporary-chat toggle renders

### Requirement: Temporary mode is toggled on the home route only

`TemporaryChatContext` (`apps/chat/src/context/TemporaryChatContext.tsx`, new; `ThemeContext` pattern, `useMemo`-wrapped value, `useTemporaryChat()` throws outside the provider) SHALL own whether temporary mode is on, the browser-session id used for the upload folder, and the active temporary conversation. When the app is not in overlay mode, a toggle (kit `GhostIconButton`, Tabler `IconGhost` with `stroke={DIAL_KIT_ICON_STROKE}`, `aria-hidden` icon) SHALL render in the end cell of the desktop top bar (`apps/chat/src/components/ChatLayout/ChatLayout.tsx`) and of the mobile header (`apps/chat/src/components/Header/Header.tsx`) on the home route only. It SHALL expose `aria-pressed` and the label `temporaryChat.turnOn` ("Turn on temporary chat") when off or `temporaryChat.turnOff` ("Turn off temporary chat") when on. Turning the mode on or off SHALL announce `temporaryChat.turnedOn` ("Temporary chat on") or `temporaryChat.turnedOff` ("Temporary chat off") through an always-mounted kit `LiveRegion`. The mode SHALL NOT persist: it is off after New chat, after leaving the home route without sending, and after a reload.

#### Scenario: Toggling on the home route
- **WHEN** the user presses "Turn on temporary chat" on the home route
- **THEN** the button reports `aria-pressed="true"`, its label becomes "Turn off temporary chat", and "Temporary chat on" is announced

#### Scenario: Toggle absent inside a chat
- **WHEN** the user is on `/conversations/...`, `/temporary` or any non-home route
- **THEN** no temporary-chat toggle renders

#### Scenario: Mode not remembered
- **WHEN** the user turns temporary mode on, then opens a regular chat and presses New chat
- **THEN** the home route shows the regular greeting and the toggle is off

### Requirement: Home route shows temporary welcome text

While temporary mode is on, `NewConversationComposer` (`apps/chat/src/components/NewConversationComposer/NewConversationComposer.tsx`) SHALL replace the time-of-day greeting with the heading `temporaryChat.title` ("Temporary chat") and the description `temporaryChat.description` ("This chat won't appear in your history. It and its files are deleted when you leave."). Starter buttons, agent selection, tools, attachments and voice input SHALL work as on a regular new chat. The project picker and the schedule action SHALL NOT be offered.

#### Scenario: Welcome text swaps
- **WHEN** temporary mode is turned on
- **THEN** the greeting is replaced by "Temporary chat" and its description, and turning the mode off restores the greeting

### Requirement: A temporary chat opens on /temporary without a conversation id

Sending the first message in temporary mode SHALL create the conversation through `POST /api/v1/conversations` with `isTemporary: true` (see `conversations-api`) and navigate to the lazy-loaded route `/temporary`, which renders the conversation page with a temporary conversation data source provided through `ConversationDataSourceContext` (the `ProjectChatPage` pattern). The URL and browser history SHALL NOT contain the conversation id or title. The temporary data source SHALL use `NO_CONVERSATION_LIST_SYNC`, SHALL report `canDuplicate: false`, and SHALL route its exit to the home route. Opening `/temporary` with no active temporary conversation (for example after a reload) SHALL redirect to the home route.

#### Scenario: First send
- **WHEN** the user sends "hello" in temporary mode
- **THEN** the address bar shows `/temporary`, the answer streams, and the conversation list in the sidebar does not change

#### Scenario: Reload ends the chat
- **WHEN** the user reloads the page on `/temporary`
- **THEN** the app shows the home route with temporary mode off

### Requirement: A temporary chat is marked in the header and above the messages

On `/temporary` the header start slot (`ChatLayoutHeaderSlotContext`) SHALL show the label `temporaryChat.title` ("Temporary chat") with the same ghost icon, and a banner above the messages SHALL show `temporaryChat.bannerText` ("This chat isn't saved. It is deleted when you leave."). The banner SHALL be the kit `Notification` (info variant, section message, neutral surface) rendered by an app component with the text from `t()`; no new lib component is added. The chat SHALL offer no download or export action (the export lives in the sidebar row menu, which a temporary chat is not in). Layout SHALL use logical properties only; the ghost icon is symmetric and SHALL NOT be mirrored in RTL.

#### Scenario: Indicators present
- **WHEN** a temporary chat is open
- **THEN** the header shows "Temporary chat" and the banner shows the not-saved text, with no download button

#### Scenario: RTL layout
- **WHEN** the language is Arabic
- **THEN** the label and the banner content start at the right edge and the icon is not mirrored

### Requirement: Temporary chats keep no user-visible trace while open

A temporary conversation SHALL NOT appear in the conversation list, sidebar search, pinned chats, unread indicators, or My files (see `conversations-api`, `regular-conversation-read-state`, `file-list`). Its attachments and voice recordings SHALL be uploaded under `files/{bucket}/.temporary/{sessionId}/`, the folder passed by the app to the chat-hooks upload hooks. No composer draft SHALL be stored for it (see `conversation-draft-persistence`). Choosing an agent in temporary mode SHALL NOT change the remembered last-used agent for regular chats. The conversation SHALL NOT be renamed by the naming model (see `llm-conversation-naming`).

#### Scenario: Attached file stays out of My files
- **WHEN** the user attaches `notes.pdf` in a temporary chat and opens My files
- **THEN** `notes.pdf` is not listed

#### Scenario: Agent choice not remembered
- **WHEN** the user picks agent B in temporary mode while agent A is the last-used agent, then starts a regular chat
- **THEN** agent A is preselected

### Requirement: Leaving a temporary chat deletes it without confirmation

The app SHALL end the active temporary chat by calling `DELETE /api/v1/conversations/temporary` with its path and session id when the user reaches the home route (New chat) or a conversation route (another chat, including one started from the Catalog), or logs out (before the logout request, in `apps/chat/src/hooks/logout/useLogout.ts`). Opening any other route, such as Settings or the Catalog, SHALL NOT end the chat. No confirmation dialog SHALL be shown. When temporary mode is turned off, or the user leaves the home route, before any message was sent, the app SHALL delete only the session upload folder (`sessionId` without `path`) and SHALL clear the composer attachments, so a regular chat never references a `.temporary` file. On `pagehide` the app SHALL send the same request best-effort with `keepalive`; when a page is restored from the back-forward cache (`pageshow` with `persisted: true`) the app SHALL navigate to the home route with temporary mode off. Creating the chat SHALL navigate with `replace` and ending it SHALL clear the first message kept in `history.state`. A failed delete SHALL NOT block navigation or logout; the leftovers fall to the sweep.

#### Scenario: New chat deletes
- **WHEN** the user presses New chat in a temporary chat
- **THEN** the home route opens immediately, and the temporary conversation and its session uploads no longer exist in DIAL Core

#### Scenario: Settings or Catalog keeps the chat
- **WHEN** the user opens Settings or the Catalog from a temporary chat and presses the browser Back button
- **THEN** the same temporary chat is shown with its messages, and nothing was deleted

#### Scenario: Another chat or a Catalog chat ends it
- **WHEN** the user opens a regular chat from the sidebar, or starts a chat from the Catalog, while a temporary chat is open
- **THEN** the temporary conversation and its session uploads no longer exist in DIAL Core

#### Scenario: Logout deletes
- **WHEN** the user logs out from a temporary chat
- **THEN** the delete request is sent before the logout request

#### Scenario: Leaving during an answer
- **WHEN** the user presses New chat while the temporary chat's answer is still streaming
- **THEN** the generation is stopped, and the conversation does not reappear in DIAL Core afterwards

#### Scenario: Toggle off after attaching a file
- **WHEN** the user attaches `notes.pdf` in temporary mode on the home route, then turns the mode off
- **THEN** `notes.pdf` is removed from the composer and no longer exists under `.temporary/` in DIAL Core

#### Scenario: Back-forward cache restore
- **WHEN** a page hidden on `/temporary` is restored from the back-forward cache
- **THEN** the app shows the home route with temporary mode off

#### Scenario: Delete failure
- **WHEN** the delete request fails
- **THEN** navigation completes and no error notification is shown

### Requirement: Leftover temporary data is swept after sign-in

Once per app load, after the post-load idle point (`scheduleAfterLoadIdle`, `apps/chat/src/utils/load-idle.ts`), the app SHALL call `POST /api/v1/conversations/temporary/sweep`. The sweep SHALL delete only temporary conversations last updated more than 24 hours ago and the files under `.temporary/` that are older than 24 hours and not referenced by a retained temporary conversation, so a temporary chat open in another tab, and the files it uses, are kept. A failed sweep SHALL be silent.

#### Scenario: Old leftovers removed
- **WHEN** a temporary conversation updated 30 hours ago exists and the user signs in
- **THEN** after the page settles it no longer exists in DIAL Core

#### Scenario: Recent chat in another tab kept
- **WHEN** another tab holds a temporary chat updated 5 minutes ago and the user loads the app in a new tab
- **THEN** that conversation still exists

#### Scenario: Old file of a live chat kept
- **WHEN** a temporary chat updated 5 minutes ago still references a file uploaded 25 hours ago
- **THEN** the sweep keeps that file

### Requirement: Temporary chat surfaces add no loading skeleton

The toggle, welcome text, header label and banner render no server-loaded data, so they SHALL render without a skeleton. The `/temporary` page SHALL reuse the conversation page's existing loading behavior (`openspec/specs/loading-skeletons/spec.md`).

#### Scenario: Banner renders immediately
- **WHEN** `/temporary` opens with the active conversation in memory
- **THEN** the banner and header label render in the first paint with no skeleton
