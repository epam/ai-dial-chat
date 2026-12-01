## MODIFIED Requirements

### Requirement: Detail page strings flow through react-i18next

Every user-visible string on the Scheduled Task Detail page (section titles, back control accessible label, Active switch label and status announcements, Delete action label, deletion confirmation dialog title/description/Cancel/confirm/loading labels, deletion success/error notifications, deleted-state label, run status labels, empty-history label, error/retry labels, loading-more indicator) MUST be resolved via `useTranslation().t()` in `ScheduledTaskDetailPage` and passed into `ScheduledTaskDetailView` as plain strings. New keys MUST live under a `scheduledTasks.detail` namespace in `apps/chat/src/i18n/locales/en.json` and be referenced through the existing `ScheduledTasksI18nKeys` enum (or a new enum in the same file) in `apps/chat/src/constants/translation-keys.ts`. Section titles and field labels shared with the create form reuse their `scheduledTasks.create.*` keys (`detailsSectionTitle`, `configurationSectionTitle`, `instructionsLabel`, `backButtonLabel`, `descriptionLabel`, `modelOrAgentLabel`, `skillLabel`), the Edit label reuses `ScheduledTasksI18nKeys.CardEditActionLabel`, the retry labels reuse `ScheduledTasksI18nKeys.ListRetryLabel`, and "Show more" reuses `ButtonsI18nKeys.ShowMore`. Existing generic labels (e.g. "Retry", "Loading…", `ButtonsI18nKeys.Delete`, `ButtonsI18nKeys.Cancel`) MUST be reused from `ButtonsI18nKeys` or another shared namespace where an equivalent already exists, rather than duplicated under a new key. The Active switch's visible label key (`scheduledTasks.detail.activeStatusLabel`) MUST be distinct from the existing `scheduledTasks.detail.activeWindowLabel` key (`ScheduledTasksI18nKeys.DetailActiveWindowLabel`), which refers to the cron activity date window shown in the Details column and is unrelated to this switch, even though both currently render the English word "Active".

#### Scenario: Detail keys are present in en.json

- **WHEN** the change is applied
- **THEN** `en.json` contains `scheduledTasks.detail.historyTitle`, `scheduledTasks.detail.historyEmptyLabel`, `scheduledTasks.detail.historyErrorLabel`, `scheduledTasks.detail.historyLoadingMoreLabel`, `scheduledTasks.detail.repeatsLabel`, `scheduledTasks.detail.errorLabel`, status labels `scheduledTasks.detail.statusSuccess`/`statusError`/`statusInProgress`/`statusMissed`, `scheduledTasks.detail.activeStatusLabel`, `scheduledTasks.detail.pauseSuccess`, `scheduledTasks.detail.resumeSuccess`, and `scheduledTasks.detail.activeStatusUpdateError`

#### Scenario: Delete-related keys are present in en.json

- **WHEN** the change is applied
- **THEN** `en.json` contains `scheduledTasks.detail.deleteConfirmTitle`, `scheduledTasks.detail.deleteConfirmDescription`, `scheduledTasks.detail.deleteConsequenceConversationsAccessible`, `scheduledTasks.detail.deleteSuccess`, `scheduledTasks.detail.deleteNotFoundError`, `scheduledTasks.detail.deleteRetryableError`, `scheduledTasks.detail.deleteGenericError`, and `scheduledTasks.detail.deletedStateLabel`
- **AND** the Delete action, confirm button, and Cancel reuse `buttons.delete` / `buttons.cancel`, while the "Cannot be undone" bullet and the in-flight "Deleting…" status reuse `basic.consequenceCannotBeUndone` / `basic.deletingStatus`, with no `scheduledTasks.detail.*` duplicate of any of them
- **AND** the delete confirmation identifies the task by its name only: the app passes no `typeLabel` to `ScheduledTaskDeleteConfirmation`, and the unused `scheduledTasks.typeLabel` key and its `ScheduledTasksI18nKeys.TypeLabel` member are removed from `en.json` and the enum

#### Scenario: Lib receives strings, not translation keys

- **WHEN** `ScheduledTaskDetailPage` renders `<ScheduledTaskDetailView />`
- **THEN** every string-typed prop passed to it is the result of `t(SomeI18nKeys.Member)`, never a raw i18n key or hard-coded English literal

#### Scenario: Active switch label is not the cron-window label

- **WHEN** the Active switch and the Details column's cron activity-window field both render on the same page
- **THEN** the switch's accessible name is resolved from `scheduledTasks.detail.activeStatusLabel`, and the Details column's window field is resolved from `scheduledTasks.detail.activeWindowLabel` — two distinct keys, not a shared key
