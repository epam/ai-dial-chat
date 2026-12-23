## ADDED Requirements

### Requirement: A canvas that replaces the sources panel keeps the width the user gave the panel

On a tablet or desktop conversation route, when the attachment canvas opens while the conversation sources panel is open (opened from the panel, or from a message while the panel is open), the canvas SHALL open at the width the user last resized the sources panel to, clamped first to the panel's own bounds (`312 px` to `useSourcesPanelMaxWidth()`) and then to the canvas's minimum (the route's `minWidth`, `CONVERSATION_CANVAS_MIN_WIDTH` = 600 px on a conversation) and `usePanelMaxWidth()`. The width SHALL be read once, when the canvas opens, and kept until it opens again (`useSourcesPanelHandOffWidth`, `resolveCanvasHandOffWidth` in `apps/chat/src/utils/canvas-width.ts`).

The canvas SHALL open at the route default from "Width defaults" when:

- the user never resized the sources panel (no width is stored under `StorageKey.ConversationSourcesWidth`; the panel writes the key only on resize, never its default);
- the sources panel was closed when the canvas opened;
- the viewport is a phone, where both the panel and the canvas fill the viewport.

This narrows "Width defaults" only: the canvas still persists no width of its own between sessions.

The sources panel and the hand-off SHALL read the panel width from one source, `useSourcesPanelWidth` (`apps/chat/src/hooks/sources-sidebar/useSourcesPanelWidth.ts`): a stored finite number or numeric string is the width, anything else counts as not resized, and a width that storage rejects is kept in memory for the session.

#### Scenario: A resized panel hands its width to the canvas

- **GIVEN** the user resized the sources panel to 814 px on a desktop conversation
- **WHEN** they open an attachment from the panel
- **THEN** the panel closes and the canvas opens at 814 px

#### Scenario: An untouched panel leaves the canvas at its default

- **GIVEN** the user never resized the sources panel
- **WHEN** they open an attachment from the open panel
- **THEN** the canvas opens at the route default width

#### Scenario: A closed panel leaves the canvas at its default

- **GIVEN** the sources panel is closed
- **WHEN** the user opens an attachment from a message
- **THEN** the canvas opens at the route default width

#### Scenario: The hand-off survives a storage failure

- **GIVEN** storage rejects writes
- **WHEN** the user resizes the sources panel and then opens an attachment from it
- **THEN** the canvas opens at the width the user resized the panel to
