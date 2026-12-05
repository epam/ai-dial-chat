## MODIFIED Requirements

### Requirement: Each surface is checked against these rules

A surface SHALL count as covered only when it meets every requirement above; having some skeleton is not enough. Compliant surfaces: the model selector (dropdown, bottom sheet and trigger icon: `libs/conversation-input/src/components/ModelSelectorSkeleton/ModelSelectorSkeleton.tsx`, `libs/conversation-input/src/components/ModelSelectorBottomSheet/ModelSelectorBottomSheet.tsx`, `apps/chat/src/components/DeploymentSelector/DeploymentSelectorSkeleton.tsx`), the sidebar conversation list (`libs/conversation-panel/src/components/ConversationListSkeleton/ConversationListSkeleton.tsx`) and the Usage page (cost cards, spending budgets and model limits table: `libs/usage-dashboard/src/components/UsageLimitCardSkeleton/UsageLimitCardSkeleton.tsx`, `libs/usage-dashboard/src/components/ModelLimitsSection/ModelLimitsSection.tsx`, `apps/chat/src/pages/SettingsPage/UsageTab/UsageTab.tsx`). Each of the following has not yet been checked against, or does not yet have, a skeleton and is tracked in issue #9927: PDF preview, the catalog card grid and details tabs, scheduled tasks (cards, run history, conversation banner), the share dialog, publish-panel version history, image attachments, sidebar navigation, the conversation message list, conversation action dialogs, the new-conversation input area, the model and prompt catalog dialogs, the prompt selector, the file manager dialogs, pinned project action dialogs, the application, prompt and skill editors, and the message editor.

#### Scenario: A new skeleton is added

- **WHEN** a skeleton is added to a surface from the pending list
- **THEN** the change meets every requirement in this spec, updates that surface's own spec, and ticks the surface in issue #9927
