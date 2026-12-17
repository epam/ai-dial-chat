# Proposal

## Why

Deleting a project deletes its chats: each project chat is a file in the project's `conversations/` folder,
and `ProjectsService.deleteProject` removes the whole project folder. The delete confirmation does not say so.
It shows the catalog copy ("All shared configurations will be lost", "Users who rely on it will lose access"),
and the user learns that the chats are gone only after confirming (epam/ai-dial-chat#10278).

## What Changes

- `ProjectDeleteConfirmation` takes the project's `conversationCount`. When the project has chats, the first
  consequence bullet says how many are deleted with it: "The 1 chat in this project will be deleted" or
  "All N chats in this project will be deleted". A project without chats shows the same bullets as before.
- Both callers pass `ProjectDetailsDto.conversationCount`, which they already hold: `ProjectViewPage`, and
  `PinnedProjectActionOverlays` for the sidebar's Delete. The count changes only on load or a watch event,
  and the watch may be unavailable, so opening Delete silently re-reads the project: `refresh()` on the view
  page, `refresh(projectId)` in `usePinnedProjectsPanel` for the sidebar.
- New `en.json` keys `projects.actions.deleteChatsConsequence_one` / `_other` with the `ProjectsI18nKeys`
  member `ActionsDeleteChatsConsequence`.

The other bullets and the confirm flow are unchanged. The BFF and the libs are not touched.

## Capabilities

### Modified Capabilities

- `project-view-ui`: the project delete confirmation names the chats deleted with the project.

## Impact

- `apps/chat/src/components/ProjectDeleteConfirmation/ProjectDeleteConfirmation.tsx`
- `apps/chat/src/pages/ProjectViewPage/ProjectViewPage.tsx`
- `apps/chat/src/components/PinnedProjectActionOverlays/PinnedProjectActionOverlays.tsx`
- `apps/chat/src/hooks/projects/usePinnedProjectsPanel.ts`
- `apps/chat/src/constants/i18n-keys/projects.ts`, `apps/chat/src/i18n/locales/en.json`
- Tests: `ProjectDeleteConfirmation.spec.tsx`, `ProjectViewPage.spec.tsx`, `PinnedProjectActionOverlays.spec.tsx`,
  `usePinnedProjectsPanel.spec.ts`
