## ADDED Requirements

### Requirement: The host can start select mode with rows already picked

`ConversationListSectionProps` (`libs/conversation-panel/src/models/conversation-list-section.ts`) SHALL add `initialSelectedIds?: string[]`: the ids picked when select mode turns on. The section SHALL apply it once per activation, before the first select-mode paint, so no row shows unchecked first. A change of the prop while the mode is on SHALL be ignored. Ids missing from `conversations` SHALL be dropped by the usual pruning.

#### Scenario: Mode turns on with a pre-picked row

- **GIVEN** the section lists chats A, B and C
- **WHEN** the host sets `isSelectionMode` to `true` with `initialSelectedIds` of `['B']`
- **THEN** B is checked, A and C are not, and the header reads "1 selected"

#### Scenario: The prop is applied once

- **GIVEN** select mode is on with B picked from `initialSelectedIds`
- **WHEN** the user unchecks B and the host re-renders the section with the same or a different `initialSelectedIds`
- **THEN** B stays unchecked

#### Scenario: Re-entering without ids starts empty

- **GIVEN** the user left select mode after entering it with B picked
- **WHEN** the host turns the mode on again with no `initialSelectedIds`
- **THEN** nothing is checked

#### Scenario: An id the list does not contain

- **WHEN** the mode turns on with `initialSelectedIds` of `['gone']`, an id that is not in `conversations`
- **THEN** nothing is checked and no error is raised

### Requirement: `onSelectionModeChange` can carry the ids to pre-pick

`onSelectionModeChange` SHALL have the signature `(isSelectionMode: boolean, initialSelectedIds?: string[]) => void`. Exit and Escape SHALL keep calling it with `false` and no second argument. A long-press on a row SHALL call it with `true` and an array holding that row's id. The host decides whether to apply the change and passes the ids back as `initialSelectedIds`.

#### Scenario: Exit passes no ids

- **WHEN** the user presses Exit or Escape in select mode
- **THEN** `onSelectionModeChange` is called once with `false` and no second argument

#### Scenario: Long-press passes the row

- **WHEN** a long-press completes on the row of chat B
- **THEN** `onSelectionModeChange` is called once with `true` and `['B']`

### Requirement: A long touch on a row asks to enter select mode

A touch held on a conversation row for 500 ms without moving more than 10 px SHALL, outside select mode, call `onSelectionModeChange(true, [id])`. The gesture SHALL work only while select mode can start: `selectionActions` is non-empty, the section is not loading and the mode is off. Otherwise holding a row SHALL do nothing. Mouse and keyboard input SHALL NOT start it.

#### Scenario: Press and hold

- **GIVEN** select mode is available and a chat row is shown
- **WHEN** a touch pointer stays on the row for 500 ms without moving
- **THEN** select mode is requested with that row's id

#### Scenario: A tap, a scroll or a drag does not start it

- **WHEN** the touch ends before 500 ms, or moves more than 10 px, or the browser cancels the pointer (scroll), or a drag of the row starts
- **THEN** `onSelectionModeChange` is not called

#### Scenario: A mouse press is ignored

- **WHEN** a mouse button is held on the row for longer than 500 ms
- **THEN** `onSelectionModeChange` is not called

#### Scenario: Not available

- **WHEN** `selectionActions` is empty, or `isLoading` is `true`
- **THEN** holding a row does nothing

### Requirement: A completed long-press does not also open the chat

After a long-press has fired, the click or the context menu the browser then produces for the same touch SHALL NOT activate the row link, open the row's action menu or show the browser's own link menu. The suppression SHALL end with that touch: the next tap on a row SHALL work normally. Right-click with a mouse SHALL keep the browser menu.

#### Scenario: Release after a long-press

- **WHEN** the user lifts the finger after a long-press fired
- **THEN** the router does not navigate and the chat is not opened

#### Scenario: The next tap is normal

- **GIVEN** a long-press fired and the user left select mode
- **WHEN** the user taps a chat row
- **THEN** the chat opens

### Requirement: The long-press is not the only way in

The long-press SHALL be a shortcut only. Every action it offers SHALL also be reachable by a single pointer without a hold or path gesture, and by keyboard: the host's row menu item and header menu item. The section SHALL NOT use Ctrl, Cmd or Shift with a click to enter select mode, because outside select mode rows are links and those modifiers open them in a new tab or window.

#### Scenario: Modified click on a row

- **WHEN** the user Ctrl-clicks, Cmd-clicks or Shift-clicks a row outside select mode
- **THEN** the browser's own handling applies and `onSelectionModeChange` is not called

### Requirement: Entering select mode from a row keeps the focus and announcement rules

When select mode is started from a row, the section SHALL follow the existing entry rules: focus moves to the Select all checkbox one animation frame after the mode turns on, and the live region announces the selected count. Starting with one row picked SHALL announce "1 selected" (the `selectedCountLabel` text).

#### Scenario: Announcement on entry

- **WHEN** select mode turns on with one row picked
- **THEN** the always-mounted live region reads the count for one selected chat and focus is on Select all
