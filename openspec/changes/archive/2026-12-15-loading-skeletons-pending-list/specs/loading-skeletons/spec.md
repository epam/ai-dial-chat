## MODIFIED Requirements

### Requirement: Each surface is checked against these rules

A surface SHALL count as covered only when it meets every requirement above; having some skeleton is not enough. Compliant surfaces:

- the model selector: dropdown, trigger icon and chip name (`libs/conversation-input/src/hooks/useModelSelector.tsx`, `libs/conversation-input/src/components/Input/ModelSelectorControl.tsx`), bottom sheet (`libs/conversation-input/src/components/ModelSelectorBottomSheet/ModelSelectorBottomSheet.tsx`), chunk-loading fallback (`apps/chat/src/components/DeploymentSelector/DeploymentSelectorSkeleton.tsx`) and the deployment selector panel (`libs/catalog/src/components/DeploymentSelectorPanel/DeploymentSelectorPanel.tsx`);
- the sidebar conversation list, including the first load of pinned project trees (`libs/conversation-panel/src/components/ConversationList/ConversationList.tsx`);
- the catalog: the Browse grid and Favorites (`libs/catalog/src/components/Catalog/Catalog.tsx`), the details tabs and content preview (`libs/catalog/src/components/Details/DetailsTabs.tsx`), application credentials (`libs/catalog/src/components/ApplicationCredentials/ApplicationCredentials.tsx`), and the model and prompt catalog dialogs (`apps/chat/src/components/CatalogView/CatalogViewSkeleton.tsx`);
- the prompt selector (`libs/prompts/src/components/FavoritePromptsPanel/FavoritePromptsPanel.tsx`);
- Settings → Extensions (`libs/settings-panel/src/components/ExtensionsSection/ExtensionsSection.tsx`);
- the file manager dialogs: the grid, tree and metadata skeletons of the file manager package, with translated announcements (`libs/chat-shared/src/file-manager/DialFileManagerShell/DialFileManagerShell.tsx`);
- the share dialog (`libs/share/src/components/SharePopover/SharePopover.tsx`);
- publish-panel version history and existing access rules (`libs/publish-panel/src/components/VersionHistorySection/VersionHistorySection.tsx`, `libs/publish-panel/src/components/PublishAccessRules/PublishAccessRules.tsx`);
- image attachments (`libs/attachment-input/src/components/AttachmentCard/Attachments/Image.tsx`);
- the attachment canvas while its content loads, PDF included (`libs/attachment-canvas/src/components/CanvasLoadingSkeleton/CanvasLoadingSkeleton.tsx`);
- opening a conversation, in a project too (`apps/chat/src/components/ConversationView/ConversationViewSkeleton.tsx`);
- the prompt, skill, application and toolset editors, through the `EntityEditor` loading skeleton (`libs/builder-form/src/components/EntityEditor/EntityEditor.tsx`);
- scheduled tasks: the task list (`libs/scheduled-tasks/src/components/ScheduledTasks/ScheduledTasks.tsx`), the detail view with its title, details and configuration values (`libs/scheduled-tasks/src/components/ScheduledTaskDetailView/ScheduledTaskDetailView.tsx`) and the run history (`libs/scheduled-tasks/src/components/ScheduledTaskRunHistoryList/ScheduledTaskRunHistoryList.tsx`). The list's load-more placeholder cards fill the last row of the loaded grid and stay static, because a shimmer over them would also sweep the loaded cards;
- the Usage page: cost limit cards (`libs/usage-dashboard/src/components/UsageLimitCardGroup/UsageLimitCardGroup.tsx`), spending budgets (`libs/usage-dashboard/src/components/SpendingBudgetsSection/SpendingBudgetsSection.tsx`) and the model limits table, through the kit `Grid` skeleton (`libs/usage-dashboard/src/components/ModelLimitsSection/ModelLimitsSection.tsx`).

These need no skeleton, because nothing on them loads from the server or their only wait is an action in progress: sidebar navigation, the conversation and pinned project action dialogs, and the message editor. The new-conversation starters have none by decision: many deployments have no starters, so a placeholder would show and collapse.

Still pending, and tracked only in this list: the scheduled-task conversation banner; the agent description and the usage gauge in the new-conversation input area; HTML, OOXML and MCP App content in the attachment canvas and its code and MCP chunk fallbacks, which still show a spinner; and the PDF viewer's own loader inside the PDF highlighter package.

#### Scenario: A new skeleton is added

- **WHEN** a skeleton is added to a surface from the pending list
- **THEN** the change meets every requirement in this spec, updates that surface's own spec, and takes the surface off the pending list
