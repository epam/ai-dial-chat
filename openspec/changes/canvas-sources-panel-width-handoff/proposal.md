## Why

The conversation sources panel and the attachment canvas share the right-hand
column and replace each other. A user who resized the sources panel and then
opens an attachment from it sees the column jump to the canvas's default width
(about half of the room the navigation sidebar leaves). Issue
[#10361](https://github.com/epam/ai-dial-chat/issues/10361) asks the canvas to
keep the width the user gave the panel.

## What Changes

- A canvas that replaces the open sources panel on a tablet or desktop opens
  at the width the user resized the panel to (`StorageKey.ConversationSourcesWidth`),
  kept within the canvas's own minimum and maximum.
- The hand-off applies only to a width the user chose: a panel the user never
  resized, a closed panel and a phone (where both fill the viewport) leave the
  canvas at the route default, so the default for users who never resize the
  panel does not change.
- The panel and the hand-off read that width from one source,
  `useSourcesPanelWidth` (`apps/chat/src/hooks/sources-sidebar/useSourcesPanelWidth.ts`),
  with one decoder and an in-memory fallback when storage rejects the write,
  and the panel's bound from one `useSourcesPanelMaxWidth`.
- This narrows the canvas "Width defaults" rule ("width is not persisted
  between sessions"): the canvas still stores no width of its own, but it can
  open at the sources panel's persisted width.

## Capabilities

### Modified Capabilities

- `canvas`: adds the sources-panel width hand-off.

## Impact

- `apps/chat/src/app/app.tsx`, `apps/chat/src/utils/canvas-width.ts`,
  `apps/chat/src/constants/layout.ts`,
  `apps/chat/src/components/ConversationSourcesPanel/ConversationSourcesPanel.tsx`,
  `apps/chat/src/hooks/sources-sidebar/useSourcesPanelHandOffWidth.ts`,
  `apps/chat/src/hooks/sources-sidebar/useSourcesPanelWidth.ts`.
- `docs/architecture.md` (responsive layout section).
- No lib, API or i18n change. No server-loaded surface is added, so no loading
  skeleton changes.
