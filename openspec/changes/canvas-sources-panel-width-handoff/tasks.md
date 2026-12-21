## 1. Hand-off

- [x] 1.1 `useSourcesPanelHandOffWidth` reads the sources panel width on the canvas's opening edge; `resolveCanvasHandOffWidth` clamps it to the panel's and the canvas's bounds; `app.tsx` uses it on tablet and desktop and resolves the canvas minimum once (`effectiveCanvasMinWidth`).
  - Verification: `npx vitest run src/hooks/sources-sidebar src/utils/tests/canvas-width.spec.ts src/app/tests/app.spec.tsx` from `apps/chat`
- [x] 1.2 `useSourcesPanelWidth` and `useSourcesPanelMaxWidth` are the one source of the panel width and bound for the panel and the hand-off; an absent key means "not resized" and the canvas keeps its default.
  - Verification: `npx vitest run src/hooks/sources-sidebar src/components/ConversationSourcesPanel` from `apps/chat`

## 2. Docs and close

- [x] 2.1 `docs/architecture.md`: describe the hand-off in the responsive layout section (tablet and desktop, phone excluded), not under the Desktop navigation bullet. Run `npm run validate:docs`.
- [ ] 2.2 On archive, sync this requirement into `openspec/specs/canvas/spec.md` and reword its "Width defaults" bullet: the canvas persists no width of its own, but opens at the sources panel's resized width when it replaces the panel.
