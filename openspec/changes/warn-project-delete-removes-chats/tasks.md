# Tasks

## 1. Name the deleted chats in the project delete confirmation

- [x] 1.1 Add `projects.actions.deleteChatsConsequence_one` / `_other` to `apps/chat/src/i18n/locales/en.json` and `ActionsDeleteChatsConsequence` to `ProjectsI18nKeys` (`apps/chat/src/constants/i18n-keys/projects.ts`).
- [x] 1.2 Give `ProjectDeleteConfirmation` a required `conversationCount: number`. When it is above `0`, prepend the pluralized chats bullet to the consequences.
- [x] 1.3 Pass `project.conversationCount` from `ProjectViewPage` and from `PinnedProjectActionOverlays`.
- [x] 1.4 Tests: in `apps/chat/src/pages/ProjectViewPage/tests/ProjectViewPage.spec.tsx`, a project with chats lists the chats bullet first, and a project without chats keeps the old bullets. In `apps/chat/src/components/PinnedProjectActionOverlays/tests/PinnedProjectActionOverlays.spec.tsx`, the sidebar's delete lists the chats bullet first. Verification: both spec files, `nx lint`, the app typecheck, `npm run validate:specs`.
- [x] 1.5 Re-read the project silently when Delete opens, so a chat created or deleted without a watch event is counted: `refresh()` in `ProjectViewPage` (leaving on not found or access lost), `refresh(projectId)` in `usePinnedProjectsPanel`. Tests: `ProjectViewPage.spec.tsx` (a chat created and the only chat deleted without a watch), `apps/chat/src/hooks/projects/tests/usePinnedProjectsPanel.spec.ts` (Delete re-reads the project).
- [x] 1.6 `apps/chat/src/components/ProjectDeleteConfirmation/tests/ProjectDeleteConfirmation.spec.tsx` renders the real English copy for `conversationCount` 0, 1 and 2, so a missing `count` or a wrong threshold fails.
