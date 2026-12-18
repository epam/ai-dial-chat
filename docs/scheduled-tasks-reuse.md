# Scheduled Tasks reuse

`@epam/ai-dial-scheduled-tasks` supplies presentation; hosts own routes,
feature gates, i18n, notifications and configured API clients. Import its
`styles.css` once (it includes builder-form structural CSS) and import UI Kit
base/theme styles once at the host root.

## Migration map

| Finding                                              | Public replacement                                                                                                                                                                                                                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F01 form observer / editor placeholder patch         | `ScheduledTaskCreateForm.labels.instructionsPlaceholder`                                                                                                                                                                                                                 |
| F02/F10 duplicated form validation                   | `@epam/ai-dial-scheduled-tasks/validation` and checked preparation in `@epam/ai-dial-chat-hooks/scheduled-tasks`                                                                                                                                                         |
| F03/F13 local request and retry state                | `useScheduledTasks` / `useScheduledTaskRuns` with an injected configured client                                                                                                                                                                                          |
| F04/F05 local schedule formatter                     | trigger descriptor and host formatter from the hooks entry                                                                                                                                                                                                               |
| F06-F08/F14/F15 private layout/icon/status selectors | documented form, list, detail/history and delete-confirmation props                                                                                                                                                                                                      |
| F09 provider-bound model field                       | `DeploymentSelectorField` with host-resolved records and callbacks                                                                                                                                                                                                       |
| F11 deep CSS imports                                 | `@epam/ai-dial-scheduled-tasks/styles.css`                                                                                                                                                                                                                               |
| F12 detail model label shows the raw deployment id   | `ScheduledTaskDetailView.modelLabel` — a display name the host resolves from its deployment records, falling back to the raw stored id                                                                                                                                   |
| F13 Custom every-N-weeks interval (`everyWeeks`)     | Custom now picks several weekdays: `ScheduledTaskCreateFormValues.daysOfWeek` and `ScheduledTaskCreateFormLabels.daysOfWeekLabel`; `everyWeeks`, `everyLabel`, `everyWeekOptions`, `ScheduledTaskEveryWeekOption` and the hooks' `everyNWeeks`/`EveryNWeeks` are removed |
| F14 browser-offset UTC conversion of schedules       | `ScheduledTaskCreateFormValues.timezone` plus the `timezone` prop of `ScheduledTaskCreateForm`; the mapping in `@epam/ai-dial-chat-hooks/scheduled-tasks` sends wall time and the zone, and `getTimezoneOptions` builds the picker list                                  |

The fixture at `tools/scheduled-tasks-consumer-fixture` proves this boundary
against packed artifacts, rather than workspace aliases. It imports scheduler
and catalog public entries only; host adapters provide resolved deployment
records, callbacks, labels, and a configured scheduler client. The parent uses
the same field for desktop dropdowns and mobile sheets, supplying its favorites
panel through `renderPanel`; `renderOverlay` wraps that panel without replacing it.
UI Kit base and
theme styles remain singleton host imports, while the scheduler stylesheet
includes its builder-form structural dependency.

## Time zones

Every schedule carries an IANA `timezone`, and all its wall-clock values — cron
`hour`/`minute`/`day_of_week`/`day`, a one-time `date`, and the activity-window
`startDate`/`endDate` — are read in it by DIAL Scheduler, so a task keeps its
local time across daylight-saving changes. A host therefore:

- sends `values.timezone` on every create **and** update (the scheduler resets
  an omitted zone to `UTC`), through `mapFormValuesToCreateBody` /
  `mapFormValuesToUpdateBody`, which no longer shift anything by the browser's
  offset;
- passes `timezone={{ options, browserTimezoneId, labels }}` to
  `ScheduledTaskCreateForm` to show the picker, with `options` from
  `getTimezoneOptions` (`@epam/ai-dial-chat-hooks/scheduled-tasks`) and every
  string translated at its own edge;
- starts new tasks in the viewer's zone (`getBrowserTimezone`, resolved to a
  listed row with `findTimezoneOption`);
- opens tasks saved before schedules had a zone as `UTC`, showing their stored
  fields unchanged — it must not reinterpret them in the browser's zone;
- passes `labels.withTimezone` to `toScheduledTaskItems` / `buildScheduleLabel`
  so a task in another zone shows it next to its schedule.

The kit `Calendar`'s `showTimezone` hint always shows the viewer's zone, so the
form does not use it; the selected zone is shown beside the "Change timezone"
link instead.

## Task budget field

A task runs on one budget, stored in its schedule. A host that wants the user to choose it:

- passes `budget={{ options, defaultBudget, isReadOnly, readOnlyDisplay, isLoading, labels }}` to
  `ScheduledTaskCreateForm` (`ScheduledTaskCreateFormBudget`) and keeps `budget` in the form values: `null` is Default,
  a string is a budget id. Without the prop the field is hidden;
- builds `options` with `mapBudgetsToOptions` and splits the translated Default option with
  `splitDefaultOptionTemplate` (`@epam/ai-dial-chat-hooks/usage-limits`), so the lib renders prefix, budget and suffix
  and stays string-only;
- sends `budget` in the create body (`null` for Default) and in the update body only when the user changed it, because an
  update without `budget` keeps the stored budget and its Default mark. `mapFormValuesToCreateBody` includes `budget`
  whenever the form value is not `undefined`, and `mapScheduledTaskDtoToFormValues` hydrates it from `budget` and
  `budgetFollowsDefault`;
- reads the Default budget's name from the light `GET /api/v1/scheduled-tasks/budgets` summary, which makes no DIAL
  Scheduler call, and maps the `scheduledTaskBudgetNotHeld` error code to `errors.budget`;
- passes the detail view's `budget` display and shows a warning when an update answers `repauseFailed: true`.

The public APIs are additive, except for the Custom every-N-weeks removal (F13), which only shipped in `1.3.0-dev.*` prereleases. The form value `timezone` is required, and the schedule mapping and `getNextCronOccurrence(cron, timezone, from?)` now read stored fields as wall time in the task's zone (F14). Omitted icons retain defaults; `null` suppresses
only the decorative node. Per-instance `styles` and layout values override
their component CSS variables and theme-token fallbacks without leaking to a
second instance. Hooks expose no feature-key strings: the host keeps feature
and role gating at its application edge and passes `enabled`.

Rollback the scheduled-tasks, builder-form, catalog and chat-hooks package set
together with its adapters. No API data migration is involved.

## Release notes

- Added reusable scheduled-task validation, checked request preparation, request
  lifecycle hooks, trigger descriptions, and host-configurable form, dashboard,
  detail/history, delete-confirmation, and deployment-picker presentation APIs.
- Fixed recurrence-day validation, stale list/history responses, incremental
  retry preservation, trigger formatting independence, edit load states, and
  resolved model-name fallback.
- Changed CSS distribution so the scheduler stylesheet includes its builder-form
  structural dependency and scopes responsive layout against host utility CSS.
- Changed the Custom repeat to several weekdays at one time with the optional
  activity window, and removed its every-N-weeks interval (F13).
