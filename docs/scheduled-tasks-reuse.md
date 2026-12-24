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

A host turns this behaviour on with one deployment flag (`SCHEDULED_TASK_BUDGETS_ENABLED` in `apps/chat-api`, exposed as
`features.scheduledTaskBudgetsEnabled`, off by default): only for a DIAL Scheduler that resolves task budgets. With it off
the app shows no Budget field, row or per-task view, sends no `properties`, and the BFF stores the request's `X-DIAL-BUDGET`
header in the task's `extra_headers` as it did before. With it on, a task runs on one budget: an explicit budget id, or Default, which follows the Scheduled tasks default. The BFF
stores an explicit budget in the schedule's `properties.dial.budget` and `extra_headers["X-DIAL-BUDGET"]`, and Default
as `properties.dial.budget = null` with no header; it reads a legacy schedule (no `properties.dial`) with a header as
explicit. The host never resolves Default for a task: DIAL Scheduler does that per run. A host that wants the user to
choose the budget:

- passes `budget={{ options, defaultBudget, isReadOnly, readOnlyDisplay, isLoading, labels }}` to
  `ScheduledTaskCreateForm` (`ScheduledTaskCreateFormBudget`) and keeps `budget` in the form values: `null` is Default,
  a string is a budget id. Without the prop the field is hidden;
- builds `options` with `mapBudgetsToOptions` and splits the translated Default option with
  `splitDefaultOptionTemplate` (`@epam/ai-dial-chat-hooks/usage-limits`), so the lib renders prefix, budget and suffix
  and stays string-only;
- names the Default option with `resolveTasksDefaultBudget` (`scheduler.budget` of the user config while held, else
  DIAL Core's default budget while held, else no name), computed from data the host already holds (user config and the
  budget list); no request is made for it;
- sends `properties: { dial: { budget } }` in the create body (`budget: null` for Default) and in the update body
  only when the user changed it, because an update without `properties.dial` keeps the stored budget.
  `mapFormValuesToCreateBody` includes `properties` whenever the form value is not `undefined`, and
  `mapScheduledTaskDtoToFormValues` hydrates it from the DTO's `properties.dial.budget` (`null` follows Default).
  The presence of `properties.dial` alone says whether a body sets the budget: `budget` is required whenever `dial`
  is present, so the BFF refuses `properties: { dial: {} }` and a top-level `budget` or `dial` with `400`, and treats
  `properties: {}` like no `properties`. The global `X-DIAL-BUDGET` header is ignored on these routes;
- maps the `budgetNotHeld` error code to `errors.budget`;
- passes the detail view's `budget` display and shows a warning when an update answers `repauseFailed: true`.

Budgets for many tasks at once go through `PUT /api/v1/scheduled-tasks/budgets` (the changed tasks only; the answer
lists `updated`, `repauseFailed` and `failed`) and `GET /api/v1/scheduled-tasks/budgets/tasks` (id, name and budget of
each live task). Neither depends on the Scheduled tasks default, which is a user-config value
(`PATCH /api/v1/user-config/budgets`), so changing it rewrites no schedule.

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
