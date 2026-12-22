## 1. Conversation switching

Vertical slice covering the composer and its integration tests.

- [x] 1.1 Clear active skill mentions on navigation and restore the destination's text and mentions independently.
- [x] 1.2 Save menu insertions immediately and cover switching away before the next keystroke.

### Verification

Run `npm run test:file -- apps/chat/src/components/ConversationView/tests/ConversationView.draft.spec.tsx` to check both navigation paths with the real skill overlay.
