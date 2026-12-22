# @epam/ai-dial-scheduled-tasks

## Overview

Presentational components for a host app's Scheduled Tasks feature: a page shell (`ScheduledTasks`) with a header, search/sort toolbar, and a flat grid of task cards (`ScheduledTaskCardGrid`, `ScheduledTaskCard`), plus a create-task form (`ScheduledTaskCreateForm`). All user-visible strings, callbacks, and state (loading, error, search query, sort key, form values, validation errors) are provided by the consuming app via props; this lib has no knowledge of routing, feature flags, i18n, or any backend API — it performs no date/locale formatting or data fetching of its own.

Use this lib when building a host app's Scheduled Tasks pages: wire up i18n, feature-flag gating, data fetching, and local UI state (search query, sort key, form values) at the app level, then render `<ScheduledTasks />` for the list page and `<ScheduledTaskCreateForm />` for the create page with the resolved strings, items, and handlers.

## Installation

Requires UI Kit ^0.16.0-dev.20 or later with the public `/editors` entry.
The Markdown loader uses that entry, and library builds keep UI Kit subpaths
external to preserve the editor's dynamic boundary in consuming applications.

```json
{
  "dependencies": {
    "@epam/ai-dial-scheduled-tasks": "*"
  }
}
```

## Peer Dependencies

Import `@epam/ai-dial-scheduled-tasks/styles.css` once in the host. It includes
the structural CSS required by `@epam/ai-dial-builder-form`; import UI Kit
base/theme styles once at the host root.

- `react`
- `@epam/ai-dial-ui-kit`
- `@epam/ai-dial-chat-shared`

## Components

The optional `className`, icon, `styles`, and layout props are per-instance.
Typed values take precedence over the package's CSS-variable fallbacks, which
then use host theme tokens. Omitting an icon retains the default; `null` hides
it while preserving the control's accessible name and keyboard behaviour.

### ScheduledTasks

Page shell: header with title/subtitle and an optional create action (the header renders the create button only while `onCreateClick` is provided — omit the callback to withdraw the affordance entirely), a search + sort toolbar, an optional `banner` slot, and a content region that shows placeholder cards, an error with retry, the empty state, a no-results state, or a flat card grid, depending on `isLoading`/`error`/`items`. While `isLoading` is `true` the region renders `skeletonCount` (default `6`) `ScheduledTaskCardSkeleton` cards under one kit `SkeletonShimmer`, timed by the kit's `useSkeletonTiming`: nothing is drawn for a load that ends within the kit's delay (the cards hold the space invisibly), a drawn skeleton stays for the kit's minimum display time, and the error, empty and no-results states wait until it is gone. When the content is ready the placeholder cards crossfade into it inside one content slot. The header, search, sort and banner stay rendered and usable. The page's always-mounted status region announces `labels.loadingAriaLabel` (default `'Loading scheduled tasks'`) from the moment the skeleton is drawn. While `isLoadingMore` is `true` the same placeholder cards trail the loaded cards inside their grid, so they fill its last row; they are drawn static, because one shimmer cannot span the grid's cells. They have their own `useSkeletonTiming`: a page that arrives within the kit's delay draws no cards and announces nothing, and drawn cards stay for the minimum display time. `labels.loadingMoreLabel` is announced only while they are drawn.

The sort control is an icon-only button (`SortMenuButton` from `@epam/ai-dial-chat-shared`) named and tooltipped by `labels.sortLabel`, whichever option is applied; `sortIcon` replaces its glyph and `styles.colors.sortButtonText` colours it (fallback `--text-secondary`). Inside the menu each option is a `menuitemradio` whose `aria-checked` marks the sort currently in effect, with a trailing check carrying the same meaning visually; picking one reports through `onSortChange` and closes the menu. The lib never sorts `items` — it renders them in the order it receives them.

`banner` renders between the toolbar and the content region, in every content-region state (loading, error, empty, populated), inside a wrapper capped to the card grid's `maxWidth` (`gridLayout?.maxWidth`, default `SCHEDULED_TASKS_GRID_DEFAULT_MAX_WIDTH` = `'1600px'`) so the banner stays aligned with the cards; pass no `banner` while it would render nothing visible, so the hidden slot adds no gap between the toolbar and the content. It is opaque `ReactNode` content — the host app decides what it contains (e.g. a status notice); the lib attaches no behavior or styling to it beyond layout placement.

The create button collapses to an icon-only 40px circle below 1280px. With no `onCreateClick` callback the header renders no create button at all.

```tsx
import {
  ScheduledTasks,
  ScheduledTasksSortKey,
} from '@epam/ai-dial-scheduled-tasks';

<ScheduledTasks
  labels={{
    title: 'Scheduled tasks',
    subtitle:
      'Automate recurring tasks with scheduled runs, or execute them on demand whenever you need.',
    createButtonLabel: 'New task',
    searchPlaceholder: 'Search scheduled tasks...',
    searchAriaLabel: 'Search scheduled tasks by name',
    clearSearchLabel: 'Clear scheduled tasks search',
    sortLabel: 'Sort',
    sortOptions: [
      { value: ScheduledTasksSortKey.FirstToRun, label: 'First to run' },
      { value: ScheduledTasksSortKey.LastToRun, label: 'Last to run' },
    ],
    emptyStateLabel: 'No scheduled tasks yet',
    emptyStateDescription:
      'Scheduled tasks will appear here once you create one.',
    noResultsLabel: 'No scheduled tasks found',
    noResultsDescription: 'Try a different search term or check your filters.',
    errorLabel: 'Something went wrong',
    retryLabel: 'Retry',
    loadingAriaLabel: 'Loading scheduled tasks',
  }}
  onCreateClick={() => {}}
  searchQuery=""
  onSearchQueryChange={() => {}}
  sortKey={ScheduledTasksSortKey.FirstToRun}
  onSortChange={() => {}}
  items={[]}
  banner={<div>Log in required to run scheduled tasks offline.</div>}
/>;
```

### ScheduledTaskCard

A single scheduled task rendered as a card: title, optional description/prompt preview, a status pill, and optional location breadcrumb and "new" badge. The status pill is resolved by `getScheduledTaskStatus`: an explicit `item.presentationStatus` wins over the derived statuses; otherwise `item.isCompleted: true` renders a "Completed" badge (check icon), `item.isActive: false` renders a "Paused" badge, and otherwise the schedule label renders as the schedule pill — exactly one of the three, never two together. When `onCardClick` is supplied, the title renders as a native `<button>` stretched over the whole card (the card stays an unroled `<article>`), so a click anywhere or Enter/Space on the button reports the task id; keyboard focus outlines the card with `styles.colors.focusOutline` (var `--stc-focus-outline`, default `--stroke-focus`).

Supply `labels.completedBadgeLabel` for localized completed-state copy.

The "new" badge reads `labels.newBadgeLabel` (default `'NEW'`); `item.newBadgeLabel` overrides it for one card, e.g. with an unread-run count (`'3 NEW'`).

The description/prompt-preview line defaults to `dial-small-paragraph-text` (14px/24px) and clamps to three lines on desktop cards (two below the desktop breakpoint); override it with `styles.typography.descriptionClassName`. Whitespace in the preview collapses (unlike the detail view's description, which preserves the author's line breaks): the preview is typically the raw `description` field, and preserved blank lines would spend the whole clamp budget before any text.

The Completed badge mirrors the Paused badge's theming contract: `styles.colors.completedBadgeBackground` / `completedBadgeBorder` / `completedBadgeText` (CSS vars `--stc-completed-*`, set on the card root; the badge background defaults to transparent — only the schedule pill keeps a filled background) and `styles.typography.completedBadgeClassName` (defaults to `'dial-tiny-text'`).

```tsx
import { ScheduledTaskCard } from '@epam/ai-dial-scheduled-tasks';

<ScheduledTaskCard
  item={{
    id: 'sched_1',
    displayName: 'Competitor Updates',
    scheduleLabel: 'Every Monday 12:00',
    isCompleted: true,
  }}
  labels={{ completedBadgeLabel: 'Completed' }}
  onCardClick={(id) => {}}
/>;
```

### ScheduledTaskCardGrid

`ScheduledTaskCardGrid` renders a responsive grid of `ScheduledTaskCard`s for a list of items, in the order received — no grouping or client-side sorting. `trailingSkeletonCount` appends that many `ScheduledTaskCardSkeleton` cards inside the same grid, and `trailingSkeletonClassName` adds classes to each of them (for example the `placeholderClassName` of `useSkeletonTiming`).

### ScheduledTaskCardSkeleton

A card-shaped placeholder for `ScheduledTaskCard`: a title bar, a two-line description and a status bar, drawn from the kit's `Skeleton` with `SkeletonTone` and the `SKELETON_*` sizes. Its bars are static; put the cards of a loading region under one kit `SkeletonShimmer`, as `ScheduledTasks` does. `index` (default `0`) picks the title bar's width from the kit's `SKELETON_BAR_WIDTHS`, so neighbouring cards differ. `className` adds classes to the card, such as the `placeholderClassName` of `useSkeletonTiming`. The former `styles.colors.skeletonColor` field and the `ScheduledTaskCardSkeletonStyles` / `ScheduledTaskCardSkeletonColors` types, `ScheduledTaskCardGrid`'s `skeletonStyles` and `ScheduledTasks`' `styles.colors.skeletonColor` have been removed: the skeleton takes its colours from the kit's tones, so a host that set them can drop them.

```tsx
import { ScheduledTaskCardSkeleton } from '@epam/ai-dial-scheduled-tasks';
import { SkeletonShimmer } from '@epam/ai-dial-ui-kit';

<SkeletonShimmer className="grid gap-5">
  {[0, 1, 2].map((index) => (
    <ScheduledTaskCardSkeleton key={index} index={index} />
  ))}
</SkeletonShimmer>;
```

### ScheduledTaskCreateForm

Presentational create-task form: a back-navigable header, display name, a one-shot/recurring schedule section (with an optional Start date / End date pair bounding a recurring schedule's activity window), a Model or Agent field, a description field, and a markdown Instructions editor. Field values and validation errors are supplied by the host app; the Model or Agent field's control is a fully-composed `modelSelector` element the host renders — the lib wraps it with the field's required label and error message. Other fields, including the masked time-of-day picker (shown when `repeat` is "daily", "weekly", "monthly", or "custom"), is lib-owned: the picker validates its visible draft on blur, since the ui kit's masked time input only reports complete `HH:mm` values through `onChange` — while that blur error is set, Save stays disabled so a half-typed draft cannot be saved as the stale last-complete value. Every blur reports the visible draft through `onFieldChange('time', …)` — complete or not — so a host that clears a field's error on change also clears its own `errors.time` without the value having to change; the blur pass validates the draft separately and keeps showing its own message for incomplete ones. The one-shot run-at picker is the internal `ScheduledTaskRunAtField` component: it cannot select a moment earlier than the field's mount time — the earliest selectable moment is pinned when the field mounts (and read in `values.timezone` when the host supplies a `timezone` prop), so past days render unselectable while the mount date and future days stay selectable. Its popover footer's time control opens an hour/minute list from a clock button, besides accepting typed `HH:mm`. The Start date / End date pair is bounded the same way: both pickers pin the earliest selectable day at the form's mount date in `values.timezone`, so days before it render unselectable. Every recurring cadence, `custom` included, renders the same date-only pair, so a repeat switch between them keeps both boundaries. The form's only internal state is the time field's blur error, which resets when a repeat switch hides the field.

When `repeat` is `ScheduledTaskRepeat.Custom`, the schedule section renders the time-of-day picker, below it a multi-select day-of-week button row under a visible required "Days" label (`labels.daysOfWeekLabel`, also the row's accessible name via `aria-labelledby`), and the Start date / End date pair. The row is circular 40×40px kit `Button`s at a 2px gap — Primary Solid selected, Neutral Solid unselected — built from `labels.customDayOptions`, each button carrying its full day name as the accessible name and an `aria-pressed` selection state. Activating a day toggles it in `values.daysOfWeek` (APScheduler `'0'`=Monday–`'6'`=Sunday, kept sorted Monday first), except that the only selected day stays selected; `errors.daysOfWeek` renders under the row. One time applies to every selected day, and Custom blocks Save until a day is selected.

**Migration:** the former Custom every-N-weeks interval is removed — `values.everyWeeks`, `labels.everyLabel`, `labels.everyWeekOptions` and the `ScheduledTaskEveryWeekOption` type no longer exist. Pass `labels.daysOfWeekLabel` and read `values.daysOfWeek` instead of `values.dayOfWeek` for Custom.

`isSubmitting` disables Cancel and Save **and** gives Save a busy affordance — a spinner, `aria-busy`, and an announcement of `labels.submittingLabel` (default `'Saving'`). While the lazy Instructions editor loads, a spinner named `labels.editorLoadingAriaLabel` (default `'Loading editor'`) stands in for it. Save is equally disabled whenever a required field is empty or the time draft is invalid, so the affordance is the only thing that separates "submitting" from "not ready".

Pass `initialValues` — the values the form was opened with — to guard unsaved edits: while `values` differs from it (compared by `hasScheduledTaskFormChanges`, which treats empty strings, `undefined` and empty skill lists as equal), Back and Cancel open a discard confirmation instead of calling `onBack` / `onCancel`, and the browser warns before the page unloads. The confirmation's copy comes from the optional `labels.discardTitle`, `discardMessage`, `discardConfirmLabel`, `discardConfirmMobileLabel` (used below the desktop breakpoint, default `'Discard'`) and `discardCancelLabel` (English defaults). Omit `initialValues` to handle unsaved changes in the host.

```tsx
import {
  ScheduledTaskCreateForm,
  ScheduledTaskRepeat,
} from '@epam/ai-dial-scheduled-tasks';

<ScheduledTaskCreateForm
  labels={{/* ... */}}
  initialValues={{
    displayName: '',
    repeat: ScheduledTaskRepeat.Daily,
    time: '09:00',
    minute: '0',
    startDate: '',
    endDate: '',
    modelId: '',
    prompt: '',
  }}
  values={{
    displayName: '',
    repeat: ScheduledTaskRepeat.Daily,
    time: '09:00',
    minute: '0',
    startDate: '',
    endDate: '',
    modelId: '',
    prompt: '',
  }}
  errors={{}}
  modelSelector={<button type="button">Select Model or Agent</button>}
  modelLabelId="model-label"
  onFieldChange={(field, value) => {}}
  onBack={() => {}}
  onCancel={() => {}}
  onSubmit={() => {}}
  isSubmitting={false}
  markdownEditorTheme="light"
/>;
```

#### Time zone

`ScheduledTaskCreateFormValues.timezone` is the IANA zone the schedule is evaluated in. Every wall-clock value in the form — `time`, `runAt`, `minute`, the day pickers and the activity-window dates — is read in it, so a daily 09:00 task keeps running at 09:00 local time across daylight-saving changes. Pass the optional `timezone` prop (`ScheduledTaskCreateFormTimezone`: `options`, `browserTimezoneId`, `labels`, `colors`, `classNames`) to show the picker; without it the picker is hidden and the host owns the zone. The picker sits under the Time field (daily, weekly, monthly, custom), the Run-at field (one-time) or the Minute field (hourly). In the time-of-day field the selected zone is written inside the input at its trailing edge, as `(GMT+01:00) Europe/Berlin`, just before the clock button, with the link below it. A zone too long for the field ends in an ellipsis, and hovering it shows the full name in the kit `EllipsisTooltip` (only while it is clipped); a click on it focuses the input; the kit `Calendar`'s own `showTimezone` hint is not used, because it always names the viewer's zone. The one-time and hourly fields show the zone beside the link instead. `validateScheduledTaskFormValues` reads "now" and "today" in `values.timezone` and reports `ScheduledTaskValidationErrorCode.TimezoneInvalid` for an empty or unknown zone; the form shows that error under the picker and links it to the link through `aria-describedby`.

When a one-time run time does not exist in the zone (it falls in a spring-forward gap), a non-blocking `ScheduledTaskTimezoneGapHint` names the time the task will run at; saving stays allowed.

```tsx
import {
  ScheduledTaskCreateForm,
  type ScheduledTaskTimezoneOption,
} from '@epam/ai-dial-scheduled-tasks';

const options: ScheduledTaskTimezoneOption[] = [
  {
    id: 'Europe/Berlin',
    offsetLabel: 'GMT+01:00',
    offsetMinutes: 60,
    abbreviation: 'CET',
    searchTerms: ['gmt+01:00', 'europe/berlin', 'europe berlin', 'cet', 'cest'],
  },
];

<ScheduledTaskCreateForm
  {...formProps}
  values={{ ...values, timezone: 'Europe/Berlin' }}
  timezone={{ options, browserTimezoneId: 'Europe/Berlin' }}
/>;
```

#### Budget

`ScheduledTaskCreateFormValues.budget` is the budget the task runs on: a budget id, or `null`/`undefined` for Default. Pass the optional `budget` prop (`ScheduledTaskCreateFormBudget`) to show the Budget field in the Details column after the schedule fields; without it the field is hidden and the host owns the budget. The lib knows nothing of DIAL Core or the BFF: the host passes ready options.

| Field           | Type                                   | Meaning                                                                                                                                                                                                                                    |
| --------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `options`       | `ScheduledTaskBudgetOption[]`          | The budgets the user holds, in the order listed after the Default option. Each has `id`, `title`, `costObject` and an `iconTint` pair.                                                                                                     |
| `defaultBudget` | `ScheduledTaskBudgetOption` (optional) | The budget the Default option stands for. Without it the Default option reads `labels.defaultOptionNone`.                                                                                                                                  |
| `isReadOnly`    | `boolean` (optional, `false`)          | Show the form's `budget` value as text under the label instead of a selector, for a user who holds one budget: the held option it names, else its raw id, else the Default wording for `null`.                                             |
| `isLoading`     | `boolean` (optional, `false`)          | Draw a placeholder bar in the field slot, timed by the kit's `useSkeletonTiming`, while the host is still preparing the budgets and the Default option (also for a read-only group, which then keeps its label without the required mark). |
| `labels`        | `ScheduledTaskBudgetLabels`            | `label` (`'Budget'`), `defaultOptionPrefix` (`'Default ('`), `defaultOptionSuffix` (`')'`), `defaultOptionNone` (`'Default'`), `loadingLabel` (`'Loading budgets'`).                                                                       |
| `colors`        | `ScheduledTaskBudgetColors`            | `title`, `costObject` and `neutralIcon` colors, set as the `--bol-*` custom properties of `BudgetOptionLabel`.                                                                                                                             |
| `classNames`    | `ScheduledTaskBudgetClassNames`        | `titleClassName`, `costObjectClassName` (both inherit by default) and `readOnlyValueClassName` (`'dial-small-text'`).                                                                                                                      |

The selector is the kit 2.0 `Select`. Its first option is Default: a neutral outline package icon, then the prefix, the default budget's title, its cost object in secondary text and the suffix, so a host that translated "Default ({{name}})" cuts the sentence around its placeholder and translators keep the word order. The other options lead with a tinted package icon. Picking Default reports `onFieldChange('budget', null)`, picking a budget reports its id. A `values.budget` that is not among `options` (a budget the user no longer holds) is shown as its raw id and is not offered, in the selector and in the read-only state alike. While `isLoading` the label stays real, a skeleton bar announced with `labels.loadingLabel` stands in for the selector, and the other fields stay usable. `errors.budget` shows under the selector, and a changed budget counts as an unsaved change. Icons are not mirrored in RTL.

The details view takes the matching `budget` prop (`ScheduledTaskBudgetDisplay`: `title`, optional `costObject`, `icon` as a `BudgetOptionIcon`, `iconTint`, `prefix`, `suffix`) and `budgetColors`, and renders a "Budget" row (`labels.budgetLabel`, default `'Budget'`) after Repeats; omit `budget` to hide the row. The Details skeleton holds 4 placeholder fields, or 5 when the host passes `showBudgetRow` (default `false`): pass it as soon as the host knows the row will exist, which is before the task loads.

### ScheduledTaskTimezoneField

A "Change timezone" link (with the selected zone written beside it unless `isSummaryShown` is `false`) that opens a searchable, grouped list of zones: a popover on desktop, a bottom sheet under `useIsPhone`. The host passes already-sorted `options` (the list is rendered in the order given, with `browserTimezoneId` repeated first under "Your time zone"), the selected `value`, and `onChange(timezoneId)`. Typing filters by substring against each option's `searchTerms` and highlights the match in the offset, identifier and abbreviation; with a query the two group headings give way to one flat list, the result count is announced through a live region, and an empty result shows an announced empty state. Arrow keys move between rows, Enter selects, and Escape closes and returns focus to the link. A row reads `GMT+01:00  Europe/Berlin • CET`; the bullet and abbreviation are omitted when `abbreviation` is not set. The lib builds no zone list itself — `getTimezoneOptions` in `@epam/ai-dial-chat-hooks` does.

Every string comes from `labels` (`ScheduledTaskTimezoneLabels`, each with an English default), colors from `colors` (`linkColor`, `headingColor`, `offsetColor`, `nameColor`, `abbreviationColor`, `hintColor`, `shadowColor`) and typography from `classNames` (`linkClassName` `'dial-small-semi-text'`, `headingClassName` `'dial-tiny-lead-semi-text'`, `rowClassName` `'dial-small-text'`, `hintClassName` `'dial-tiny-text'`).

```tsx
import { ScheduledTaskTimezoneField } from '@epam/ai-dial-scheduled-tasks';

<ScheduledTaskTimezoneField
  id="task-timezone"
  options={options}
  value={timezone}
  browserTimezoneId="Europe/Berlin"
  onChange={setTimezone}
/>;
```

### ScheduledTaskDetailView

The header can opt into host-owned Start now behavior with `onStartNow`,
`isStarting`, `isStartNowDisabled`, and `labels.startNowButtonLabel`; use the
optional `labels.startingLabel` while the request is pending. Set
`isStartNowBusy` while a run is already in progress: the action renders
disabled and, when `labels.startNowBusyLabel` is supplied, exposes that reason
as its tooltip and accessible description (the button stays focusable via
`aria-disabled` so the tooltip can open). The host owns
execution, eligibility, errors, translations, and live announcements. Below
1280px Delete, Edit and Start now collapse to icon-only 44px targets (their
labels stay as accessible names), and the back arrow stays on the first row if
the actions wrap. The back arrow mirrors in RTL, while the Start now play icon
does not.

While `isLoading` is `true` the view shows a skeleton instead of the task's
own data: a title bar in both title copies, five label-and-value placeholder
fields in Details (the fifth stands for the budget row), and a label with paragraph lines in Configuration, each in
the slot its content takes, and each crossfading into its content when the task
arrives. The back control, section titles, the mobile tab
row and the History panel stay rendered; the header actions whose callbacks are
supplied render disabled, and the Active switch renders disabled and off while
`isActive` is still `undefined`. Timing comes from the kit's
`useSkeletonTiming` (delay, minimum display time, reveal fade), and the
page-level error waits for a drawn skeleton to finish. An always-mounted status
region announces `labels.loadingAriaLabel` (default `'Loading scheduled task'`)
once the skeleton is drawn, and `labels.errorLabel` once the page-level error is
shown; the visible error message is hidden from assistive technology, so it is
read once. After the task arrives, `isModelLoading` and
`isSkillsLoading` keep the model/agent and skill fields' labels and show a
placeholder value bar while the host resolves their display names, each
announcing its own label: `labels.modelLoadingLabel` (default
`'Loading model or agent'`) and `labels.skillsLoadingLabel` (default
`'Loading skills'`). The History panel times its own first-page skeleton
(`runsIsLoading` with no `runs`) the same way and announces
`labels.historyLoadingLabel` (default `'Loading run history'`). The model and
skill placeholders crossfade into their names, and the run history skeleton
into the runs, the same way.

Presentational detail page for a single scheduled task: a back-navigable header with an optional Edit action, a Details/Configuration body (description, model/agent, recurrence, activity window, read-only markdown instructions), and a paginated History panel listing past runs with a status icon, timestamp, and duration per row, with a "Show more" button (not scroll-triggered) for loading further pages. A run row renders as clickable only when its item carries a non-empty `conversationId` and `onRunClick` is supplied — rows without a `conversationId` stay static even if `onRunClick` is passed for the list. A row whose item has `isUnread: true` renders its timestamp semibold and a small unread dot in a fixed slot at the row's end. An `Error` row whose item carries non-empty `errorText` is expandable. Clicking it, or pressing Enter or Space, toggles the error text under the row, and a chevron in the row's end slot shows whether it is open. The row header exposes `aria-expanded`/`aria-controls`, and the error text is not part of its accessible name. When that run also has a `conversationId` and `onRunClick` is supplied, the expanded details add a link labelled `labels.openConversationLabel` (default `'Open conversation'`) that calls `onRunClick`; the header itself only toggles. Rows start collapsed, and the run list keeps which rows are expanded in its own local state. The details text takes `historyStyles.colors.errorDetailsTextColor` (var `--strhl-error-details-text`, default `--text-secondary`) and `ScheduledTaskHistorySection`'s `errorDetailsClassName` (default `'dial-tiny-text'`). The chevron takes `historyStyles.colors.chevronIconColor` (var `--strhl-chevron-icon`, default `--text-secondary`). An expanded header uses `historyStyles.rowExpandedBackground` (var `--strhl-row-expanded-bg`, default `--bg-control-accent-alpha-active`). At the desktop breakpoint the Details, Configuration, and History sections render side by side in a three-column layout and scroll independently beneath the fixed header; below it (mobile and tablet) they render as a tab row — Details active by default — inside one body scroll container, with one section visible at a time and the History panel in standard top-to-bottom page flow (inline "Show more", no self-scrolling card). The page root clips overflow so the document itself does not become the scrolling surface. The header title ellipsizes instead of stretching the header — capped at 600px on every breakpoint (phones never reach the cap and truncate at the row edge; tablets and the desktop header stop the line at 600px) — so a long title never pushes the action buttons out or overflows the header; the title text renders through the kit's `EllipsisTooltip` (the same mechanism as the card title), showing the full name in a tooltip only when actually clipped. The Details description renders at the field-value step (`dial-small-text`, 14px/20px, via `styles.typography.fieldValueClassName`) alongside every other value in the section, while the built-in instructions render at the 14px/24px prose step (`dial-small-paragraph-text` — the same step as the card description and run timestamps, list items included) through a lib-scoped `MarkdownRendererClassNames` record spread from `COMPACT_MARKDOWN_CLASS_NAMES`; the shared presets themselves are untouched, so no other markdown surface changes. The header can render an Active switch and a Delete action when their props are supplied; a task with `isCompleted: true` renders no Active switch at all — the completed line in the Details summary carries the state. Field values, runs, and markdown rendering are all supplied by the host app; this component performs no routing, i18n, or network calls. Its internal state is the selected mobile tab, whether the reveal fade is done, and the kit's skeleton timing (plus the run list's set of expanded failed rows).

```tsx
import {
  ScheduledTaskDetailView,
  ScheduledTaskRunStatus,
} from '@epam/ai-dial-scheduled-tasks';

<ScheduledTaskDetailView
  labels={{
    /* ...the required labels, plus: */
    unreadIndicatorLabel: 'Unread',
    openConversationLabel: 'Open conversation',
    loadingAriaLabel: 'Loading scheduled task',
    historyLoadingLabel: 'Loading run history',
    modelLoadingLabel: 'Loading model or agent',
    skillsLoadingLabel: 'Loading skills',
  }}
  onBack={() => {}}
  onEdit={() => {}}
  onStartNow={() => {}}
  isStarting={false}
  isStartNowDisabled={false}
  isStartNowBusy={false}
  displayName="Daily summary"
  description="Summarizes unread inbox items every morning"
  modelLabel="GPT-4.1 mini"
  isModelLoading={false}
  isSkillsLoading={false}
  repeatsLabel="Every Monday 12:00"
  nextRunLabel="Next run: Jul 31 at 9:00 AM"
  instructionsMarkdown="Summarize my inbox"
  runs={[
    {
      id: 'run_1',
      status: ScheduledTaskRunStatus.Success,
      timestampLabel: 'today at 9:01 AM',
      durationLabel: '(99s)',
      conversationId: 'conversations/bucket/.scheduler/sched_123/run_1',
      isUnread: true,
    },
  ]}
  onRunsLoadMore={() => {}}
  onRunClick={(run) => navigateToConversation(run.conversationId)}
/>;
```

When the host omits `renderInstructions`, `instructionsMarkdown` is rendered by
the built-in `MDMessageViewer` from `@epam/ai-dial-chat-shared` at the
summary's small 14/20 scale (paragraphs and lists at `dial-small-text`,
headings at `dial-small-semi-text`). Change the type step through
`styles.typography.instructionsTextClassName` /
`instructionsHeadingClassName`, or pass `instructionsClassNames` (a
`MarkdownRendererClassNames` map merged key by key over the defaults). Name the viewer's controls through the optional
`labels.codeBlockCopyLabel`, `labels.codeBlockCopiedLabel`,
`labels.codeBlockDownloadLabel`, `labels.tableScrollRegionAriaLabel` and
`labels.mathScrollRegionAriaLabel` (the `ScheduledTaskInstructionsMarkdownLabels`
fields); each falls back to the renderer's English default (`'Copy code'`,
`'Copied!'`, `'Download code'`, `'Scrollable table'`, `'Scrollable formula'`).
`ScheduledTaskDetailsSummary` takes the same fields as its `markdownLabels`
prop. A host-supplied `renderInstructions` owns its own labels and classNames,
and these are ignored. `styles.colors.fieldLabel`
(`ScheduledTaskDetailsSummaryColors`) sets the field labels' color through
`--stds-field-label` (default `--text-secondary`); `styles.typography` sets
their type step (default `'dial-tiny-text'`).

```tsx
import {
  ScheduledTaskDetailsSummary,
  type ScheduledTaskInstructionsMarkdownLabels,
} from '@epam/ai-dial-scheduled-tasks';

const markdownLabels: ScheduledTaskInstructionsMarkdownLabels = {
  codeBlockCopyLabel: t('buttons.copy'),
  codeBlockCopiedLabel: t('buttons.copied'),
  codeBlockDownloadLabel: t('buttons.download'),
  tableScrollRegionAriaLabel: t('chat.scrollableTable'),
  mathScrollRegionAriaLabel: t('chat.scrollableFormula'),
};

<ScheduledTaskDetailsSummary
  modelLabel="Model"
  instructionsLabel="Instructions"
  modelDisplayName="GPT-4.1 mini"
  instructionsMarkdown="Summarize my inbox"
  markdownLabels={markdownLabels}
/>;
```

### ScheduledTaskConversationBanner

Compact card above a scheduled-task conversation: the task's `displayName`
with an optional pre-formatted `timestampLabel` (own line on mobile, inline on
desktop) and a "Task details" link the host renders through
`renderDetailsLink`, so the route and router element stay in the host. The
link receives `className`, `aria-label` and `children` (label plus a
chevron mirrored in RTL).

- `isLoading` shows a skeleton instead of the name.
- `isUnavailable` shows `labels.unavailableLabel`, plus a retry button when
  `onRetry` is set.
- `isTaskDeleted` replaces the link with `labels.taskDeletedLabel`.

Two polite `LiveRegion`s stay mounted in every state: a visually hidden one
announces `labels.loadingLabel` while loading, and the visible unavailable
message is the other. Strings come from `ScheduledTaskConversationBannerLabels`
(English defaults); colors from `ScheduledTaskConversationBannerColors` — CSS
vars `--stcb-surface`, `--stcb-border`, `--stcb-text`,
`--stcb-details-link`, `--stcb-details-link-hover-surface`,
`--stcb-focus-outline`, `--stcb-deleted-text` on the card root; typography
from `nameClassName` (default `'dial-small-semi-text'`), `textClassName`
(default `'dial-small-text'`) and `actionClassName` (default
`'dial-tiny-semi-text'`).

```tsx
import { ScheduledTaskConversationBanner } from '@epam/ai-dial-scheduled-tasks';
import { Link } from 'react-router';

<ScheduledTaskConversationBanner
  isLoading={isLoading}
  isUnavailable={isUnavailable}
  displayName={task.displayName}
  timestampLabel={runTimeLabel}
  renderDetailsLink={({ children, ...linkProps }) => (
    <Link to={`/scheduled-tasks/${scheduleId}`} {...linkProps}>
      {children}
    </Link>
  )}
  onRetry={hasFailed ? retry : undefined}
/>;
```

### ScheduledTasksLoginBanner

Non-dismissible warning banner (kit `WarningMessageNotification`, neutral
surface) asking the user to log in so scheduled tasks keep running offline.
`isVisible` draws it; `isLoggingIn` disables the button and shows
`labels.loggingIn`; a `retryMessage` switches the button to `labels.retry` and
is announced. A visually hidden `LiveRegion` stays mounted whether or not the
banner is visible and announces `retryMessage` or, without one,
`liveAnnouncement`. Omitting `onLogIn` hides the button. Strings come from
`ScheduledTasksLoginBannerLabels` with English defaults.

```tsx
import { ScheduledTasksLoginBanner } from '@epam/ai-dial-scheduled-tasks';

<ScheduledTasksLoginBanner
  isVisible={needsLogin}
  isLoggingIn={isLoggingIn}
  retryMessage={retryMessage}
  liveAnnouncement={announcement}
  onLogIn={logIn}
/>;
```

### ScheduledTasksLimitedAccessBanner

Non-dismissible error section message for missing scheduler access, with the
bold title and the body on one line. Strings come from
`ScheduledTasksLimitedAccessBannerLabels` (English defaults); typography from
`titleClassName` (default `'dial-small-paragraph-semi-text'`) and
`bodyClassName` (default `'dial-small-paragraph-text'`).

```tsx
import { ScheduledTasksLimitedAccessBanner } from '@epam/ai-dial-scheduled-tasks';

<ScheduledTasksLimitedAccessBanner labels={{ title, body }} />;
```

### ScheduledTaskDeleteConfirmation

Controlled deletion presentation that leaves mutations, routing, notifications,
and translated copy to the host. The dialog frame is the kit's `Popup`; the
identity row, the warning sentence, the consequence bullets, and the action row
are [`ResourceSummary`, `ConfirmationView` and
`ConfirmationFooter`](../chat-shared/README.md#confirmationview) from
`@epam/ai-dial-chat-shared`. The identity row sits on the danger-tinted
`ResourceSummary` surface — background defaults to `--bg-error` (`#F3D6D8`) and
border to `--stroke-error-alpha` (`#AE2F2F73`), overridable through
`styles.colors.summaryBackground` / `styles.colors.summaryBorder`.

`title` is a string rather than a node so the kit names the dialog with it.
`body` is a node, which is how the host emphasises the task name inside its own
translated sentence. The task modal also drops the content view's top padding
and the action row's top border, so the copy sits close under the identity row
and the actions sit on the plain dialog surface. `isDeleting` disables both actions — and the header close
control, Escape and an outside click — puts a spinner in the confirm button, and
announces `pendingLabel` politely. Use `styles.popupClassName` to apply a host
popup width.

```tsx
import { ScheduledTaskDeleteConfirmation } from '@epam/ai-dial-scheduled-tasks';

<ScheduledTaskDeleteConfirmation
  open={isDeleteOpen}
  taskName={task.displayName}
  icon={<TaskIcon />}
  typeLabel="Scheduled task"
  title="Delete task"
  body={
    <>
      Are you sure you want to delete <strong>{task.displayName}</strong>? This
      action is permanent and cannot be undone.
    </>
  }
  consequences={[
    'All run conversations will still be accessible',
    'Cannot be undone',
  ]}
  cancelLabel="Cancel"
  confirmLabel="Delete"
  pendingLabel="Deleting…"
  isDeleting={isDeleting}
  onClose={closeDelete}
  onConfirm={deleteTask}
/>;
```

`icon` and `typeLabel` are optional; the card falls back to the task name alone
when neither is given. Pass `typeLabel` in sentence case — the label uppercases
itself.

### ScheduledTaskConversationHistorySection

History accordion of a task conversation's sources panel: the schedule's
paginated runs with the current run highlighted and a "Show more" footer. It is
the accordion-wrapped counterpart of `ScheduledTaskRunHistoryList` — expanded by
default, resetting to expanded whenever `scheduleId` changes — while the list
itself stays bare for hosts that need their own chrome. Runs, loading/error
state, pagination callbacks, and labels are all supplied by the host; a run row
renders as clickable only when its item carries a `conversationId` and
`onRunClick` is supplied. An `Error` row whose item carries non-empty
`errorText` is expandable instead. Activating it toggles the error text under
the row, behind a chevron at the row's end. When the run has a `conversationId`,
the expanded details add a `labels.openConversationLabel` link (default
`'Open conversation'`) that calls `onRunClick`. `errorText` is never part of the
row's accessible name, and is ignored for every other status.
`colors.unavailableText` (`ScheduledTaskConversationHistorySectionColors`,
var `--stch-unavailable-text`, default `--text-secondary`) colors the
unavailable message; `unavailableTextClassName` sets its type step (default
`'dial-body-text'`). Set
`isUnavailable` when the history exists but cannot be shown to the viewer (for
example a task shared by its owner): `labels.unavailableLabel` then replaces the
runs, the error message, the retry action and the footer — mirroring
`ScheduledTaskConversationDetailsSection`'s `state: 'unavailable'`.
While `isLoading` is `true` and there are no `items`, the run list shows
`skeletonCount` placeholder rows under one kit `SkeletonShimmer`, timed by the
kit's `useSkeletonTiming`, and announces `labels.loadingLabel` (default
`'Loading run history'`) once they are drawn; the empty and error states wait
until the skeleton is gone, and the skeleton crossfades into the runs. A
load-more appends placeholder rows below the loaded ones instead, as one hidden
list item under one shimmer, timed by their own `useSkeletonTiming`: a page that
arrives within the kit's delay draws none (the rows hold their space
invisibly), and drawn rows stay for the kit's minimum display time while the new
runs append above them. Consecutive placeholder rows alternate the kit's dark
and light tones.

```tsx
import {
  ScheduledTaskConversationHistorySection,
  ScheduledTaskRunStatus,
} from '@epam/ai-dial-scheduled-tasks';

<ScheduledTaskConversationHistorySection
  scheduleId={schedule.id}
  items={[
    {
      id: 'run_1',
      status: ScheduledTaskRunStatus.Success,
      timestampLabel: 'today at 9:01 AM',
      durationLabel: '(99s)',
      conversationId: 'conversations/bucket/.scheduler/sched_123/run_1',
    },
  ]}
  isLoading={false}
  isLoadingMore={false}
  error={null}
  onRetry={refetchRuns}
  isUnavailable={false}
  hasMore={true}
  onLoadMore={loadMoreRuns}
  currentRunId="run_1"
  onRunClick={(run) => navigateToConversation(run.conversationId)}
  labels={{
    title: 'History',
    emptyLabel: 'No runs yet',
    errorLabel: 'Failed to load history',
    retryLabel: 'Retry',
    unavailableLabel: 'History is unavailable',
    showMoreLabel: 'Show more',
    runStatusLabels: {
      [ScheduledTaskRunStatus.Success]: 'Succeeded',
      [ScheduledTaskRunStatus.Error]: 'Failed',
      [ScheduledTaskRunStatus.InProgress]: 'Running',
      [ScheduledTaskRunStatus.Missed]: 'Missed',
    },
    currentRunLabel: 'Current run',
    unreadIndicatorLabel: 'Unread',
    openConversationLabel: 'Open conversation',
  }}
/>;
```

### ScheduledTaskConversationDetailsSection

Details accordion of a task conversation's sources panel: the run's own
Model/Skill/Instructions summary via `ScheduledTaskDetailsSummary`, or the
scoped unavailable message while the task's details cannot load — `state:
'error'` additionally renders a retry action wired to `onRetry`, `state:
'unavailable'` does not. Collapsed by default; resets to collapsed whenever
`scheduleId` changes. All field values and labels are supplied by the host.
When `renderInstructions` is omitted, the summary's built-in
`MDMessageViewer` renders the instructions at the summary's small 14/20 scale —
name its controls through `markdownLabels`
(`ScheduledTaskInstructionsMarkdownLabels`, the same prop
`ScheduledTaskDetailsSummary` takes) and rescale it through
`instructionsClassNames` (the same prop `ScheduledTaskDetailsSummary` takes);
both are ignored when `renderInstructions` is supplied.
`colors.unavailableText` (`ScheduledTaskConversationDetailsSectionColors`,
var `--stcd-unavailable-text`, default `--text-secondary`) colors the
unavailable message; `unavailableTextClassName` sets its type step (default
`'dial-body-text'`).

```tsx
import {
  ScheduledTaskConversationDetailsSection,
  ScheduledTaskConversationDetailsState,
} from '@epam/ai-dial-scheduled-tasks';

<ScheduledTaskConversationDetailsSection
  scheduleId={schedule.id}
  state={ScheduledTaskConversationDetailsState.Ready}
  onRetry={refetchTask}
  modelDisplayName="GPT-4.1 mini"
  skillDisplayNames={['Daily digest skill', 'Report skill']}
  instructionsMarkdown={task.prompt}
  markdownLabels={{
    codeBlockCopyLabel: 'Copy code',
    codeBlockCopiedLabel: 'Copied!',
    codeBlockDownloadLabel: 'Download code',
    tableScrollRegionAriaLabel: 'Scrollable table',
    mathScrollRegionAriaLabel: 'Scrollable formula',
  }}
  labels={{
    title: 'Details',
    modelLabel: 'Model',
    instructionsLabel: 'Instructions',
    skillLabel: 'Skill',
    unavailableLabel: 'Task details are unavailable',
    retryLabel: 'Retry',
  }}
/>;
```

## Validation entry point

### Optional skill configuration

`ScheduledTaskCreateForm` accepts `skillSelector?: ReactNode` and
`labels.skillLabel`. The slot appears above Instructions; the host-composed
selector owns its visible label and associated error. When the slot is absent,
the form still renders `errors.skillUrls` as a live form-level error.
`values.skillUrls?: string[]` holds the selection and `errors.skillUrls?: string`
holds a localized error. Model remains in Details. Selection belongs to the
host; `SkillSelectorField` from the skills package supplies the array control.

Instructions only, skill only, or both satisfy the content requirement. Save is
disabled for empty content or a skill error. Pass `isSkillsSupported: true` to
`validateScheduledTaskFormValues` only when support is explicitly confirmed for
the draft model. Omitted/false support rejects any selected reference, even
without resolved metadata. Codes `SkillUnsupported` and
`InstructionsOrSkillRequired` are translated by the host; `PromptRequired`
remains exported for compatibility. Revalidate on model or selection changes
and use checked request preparation before submission.

`ScheduledTaskConfigurationSection` and `ScheduledTaskDetailsSummary` accept
optional `skillLabel` / `skillDisplayNames`. `ScheduledTaskDetailView` accepts
`skillDisplayNames` and `labels.skillLabel`. Supply `skillDisplayNames: string[]`, using the full reference as fallback
for each unresolved name. Skill appears before Instructions as plain text; absent
skills and empty instructions render no field. Libraries perform no lookup.
All four preview components (including `ScheduledTaskConversationDetailsSection`)
accept `renderSkillName(name, index)` to render host-resolved availability,
localized text, and tooltips. Without it, names remain plain text.
`ScheduledTaskDetailView`, `ScheduledTaskDetailsSection`,
`ScheduledTaskDetailsSummary` and `ScheduledTaskConversationDetailsSection` also
accept `renderModelName(name)` for host-resolved model availability. Omit the
model value or pass an empty skill list while the host is resolving metadata.

Use the pure validation entry before an app submits a task. It returns typed
error codes rather than translated text, and accepts an injected clock for
deterministic validation.

```ts
import { validateScheduledTaskFormValues } from '@epam/ai-dial-scheduled-tasks/validation';

const errors = validateScheduledTaskFormValues(values, { now: new Date() });
```

A one-shot `runAt` must lie at least `minimumLeadMs` ahead of `now`. The default is the exported
`SCHEDULED_TASK_MINIMUM_LEAD_MS` (one minute); pass `minimumLeadMs` only to apply a different lead.

For a recurring schedule, an activity-window boundary earlier than the
injected clock's local today is rejected with `StartDateInPast` /
`EndDateInPast` — the same rule the form's date pickers enforce by making past
days unselectable. An edit flow passes the hydrated boundary in
`originalStartDate`/`originalEndDate`, and a value equal to that original is
exempt: an older task opened for editing stays savable while its prefilled past
window is unchanged, and only a boundary changed into the past is rejected.
`validateScheduledTaskTextField` checks a single free-text field against the
limits shared by every entity editor — display name 256 characters without
control characters, description 500, instructions 50000 — so a host can
surface an over-limit value while the user is still typing:

```ts
import {
  ScheduledTaskTextField,
  validateScheduledTaskTextField,
} from '@epam/ai-dial-scheduled-tasks/validation';

const code = validateScheduledTaskTextField(
  ScheduledTaskTextField.DisplayName,
  values.displayName,
);
```

## Public class names

A host embedding this package cannot style it through its CSS-module locals —
they are hashed at build time — nor through DOM order or ARIA attributes, which
are structure and accessibility contracts rather than styling ones. Selected
elements therefore carry a stable public class.

| Key        | Class                            | Element                              |
| ---------- | -------------------------------- | ------------------------------------ |
| `card`     | `dial-scheduled-tasks-card`      | One task card                        |
| `cardGrid` | `dial-scheduled-tasks-card-grid` | The responsive grid the cards sit in |

```tsx
import { SCHEDULED_TASKS_CLASS } from '@epam/ai-dial-scheduled-tasks';

SCHEDULED_TASKS_CLASS.card; // 'dial-scheduled-tasks-card'
```

The card is a `CardShell` from [`@epam/ai-dial-ui-kit`](https://www.npmjs.com/package/@epam/ai-dial-ui-kit),
so `dial-kit-card-shell` is on the same element — this class is what tells a
task card apart from any other card in the same host. Its accessible name is
the task's display name, so the role and name were never usable as a selector.

The classes carry no declarations of their own: nothing in `styles.css`
selects on them, so they change nothing until a host writes a rule. Renaming
one, or moving it to a different element, is a breaking change. The convention
is in [`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

Write host overrides with CSS logical properties (`margin-inline-start`,
`inset-inline-end`) so they keep working under `dir="rtl"`.

## Utilities

### getScheduledTaskStatus

Resolves a `ScheduledTaskItem`'s visual status with fixed precedence: an explicit `presentationStatus` wins over `isCompleted`, which wins over `isActive === false`, which wins over the schedule pill. The card uses it internally; it is exported so a host (or test) resolves the same status the card renders.

```ts
import {
  getScheduledTaskStatus,
  ScheduledTaskStatus,
} from '@epam/ai-dial-scheduled-tasks';

getScheduledTaskStatus({ isCompleted: true, isActive: false }); // ScheduledTaskStatus.Completed
getScheduledTaskStatus({ isActive: false }); // ScheduledTaskStatus.Paused
getScheduledTaskStatus({ isActive: true }); // ScheduledTaskStatus.Scheduled
```

### ScheduledTaskStatus

String enum of card visual statuses: `Scheduled = 'scheduled'` (schedule pill), `Paused = 'paused'` ("Paused" badge), `Completed = 'completed'` ("Completed" badge). Returned by `getScheduledTaskStatus`.

### ScheduledTaskPresentationStatus

String enum of host-supplied status overrides — the optional `presentationStatus` input on `ScheduledTaskItem`, not a duplicate of `ScheduledTaskStatus`: `Active = 'active'`, `Paused = 'paused'`, `Completed = 'completed'`. `getScheduledTaskStatus` maps it onto `ScheduledTaskStatus` (`Active` → `Scheduled`), and it wins over the derived `isCompleted`/`isActive` fields. Reach for it only when the host's own status source disagrees with what those fields derive.

### runAtToCalendarValue / calendarValueToRunAt / dateValueToCalendarValue / calendarValueToDateValue

Converters between the kit `Calendar`'s value and the form's strings, for a
host that drives its own `Calendar` the way the create form does.
`runAtToCalendarValue(runAt)` and `calendarValueToRunAt(value)` go to and from
a `datetime-local`-style `YYYY-MM-DDTHH:mm` run time;
`dateValueToCalendarValue(date)` and `calendarValueToDateValue(value)` go to
and from a date-only `YYYY-MM-DD` value. An empty value maps to `null`, and
`null` maps back to an empty string.

```ts
import {
  calendarValueToRunAt,
  runAtToCalendarValue,
} from '@epam/ai-dial-scheduled-tasks';

<Calendar
  value={runAtToCalendarValue(values.runAt)}
  onChange={(value) => setRunAt(calendarValueToRunAt(value))}
/>;
```

### getTimezoneSummary

`getTimezoneSummary(options, timezoneId)` returns the selected zone as `(GMT+01:00) Europe/Berlin`, or the bare id when the zone is not among `options`. The create form uses it for the text inside the time input.

### getZonedNow / instantToZonedDateTime / isNonexistentLocalTime / shiftForwardOverGap / wallClockToLocalDate / isAbsoluteInstant

Wall-clock helpers for a task's IANA zone, built on `Intl` alone. Values are zone-local `YYYY-MM-DDTHH:mm` strings, so the same input gives the same answer wherever the page runs. `getZonedNow(now, timezone)` returns `{ date, dateTime, dateTimeWithSeconds }` for the zone (it throws a `RangeError` for an unknown zone). `instantToZonedDateTime(iso, timezone)` shows an absolute instant in the zone, or returns `undefined` for a non-date. `isNonexistentLocalTime(dateTime, timezone)` is `true` only inside a spring-forward gap (a repeated autumn time exists), and `shiftForwardOverGap` returns the time the task then runs at (`02:30` becomes `03:30` in `Europe/Berlin`). `wallClockToLocalDate(dateTime)` builds a `Date` in the process's zone with the same fields, for a kit picker's `minDate`. `isAbsoluteInstant(value)` tells an ISO value with `Z` or an offset from zone-local wall time.

```ts
import {
  getZonedNow,
  shiftForwardOverGap,
} from '@epam/ai-dial-scheduled-tasks';

getZonedNow(new Date(), 'Asia/Tokyo').date; // today's date in Tokyo
shiftForwardOverGap('2027-03-28T02:30', 'Europe/Berlin'); // '2027-03-28T03:30'
```

## Constants

### TIME_OF_DAY_PATTERN

24-hour `HH:mm` time-of-day pattern matching the `Calendar` time control's value shape. The create form's blur validation uses it internally; it is exported so a host's submit-time validation and the lib's field agree on what a valid time is.

```ts
import { TIME_OF_DAY_PATTERN } from '@epam/ai-dial-scheduled-tasks';

TIME_OF_DAY_PATTERN.test('09:30'); // true
TIME_OF_DAY_PATTERN.test('9:5'); // false
```

### SCHEDULED_TASK_CREATE_DEFAULT_VALUES

The `ScheduledTaskCreateFormValues` a new task starts with: a daily run at
`09:00` (`minute: '0'`) in `UTC` — a host replaces `timezone` with the
viewer's own zone — with name, model and prompt empty and no activity window.

```ts
import { SCHEDULED_TASK_CREATE_DEFAULT_VALUES } from '@epam/ai-dial-scheduled-tasks';

const [values, setValues] = useState(SCHEDULED_TASK_CREATE_DEFAULT_VALUES);
```

### DESCRIPTION_MAX_LENGTH

Maximum length of the create form's description field: `500` characters.

```ts
import { DESCRIPTION_MAX_LENGTH } from '@epam/ai-dial-scheduled-tasks';
```

## Review corrections: layout, history and package boundaries

Import UI Kit base/theme CSS once and the public scheduler stylesheet:

```ts
import '@epam/ai-dial-ui-kit/styles.css';
import '@epam/ai-dial-scheduled-tasks/styles.css';
```

The scheduler stylesheet includes the **built CSS Modules** of builder-form.
Do not import builder source styles: compiling a module as plain CSS loses
the class names used by the published JavaScript.

- `gridLayout` (or CardGrid's `layout`) supports `maxColumns` (3),
  `minCardWidth` (372px), `maxWidth` (`SCHEDULED_TASKS_GRID_DEFAULT_MAX_WIDTH`,
  1600px, which also caps the page column around the heading, toolbar and banner; the column's inline padding sits inside that cap, as on Catalog and Projects), `gap` (20px) and
  `cardHeight` (232px). Columns respond to the available container width;
  skeletons inherit the same height. `cardHeight` applies from the desktop
  breakpoint (1280px) up; below it cards and skeletons size to their content,
  the title wraps to two lines and the description clamps to two lines. A
  description value too long to break at a space (a long URL and the like)
  wraps inside the card instead of stretching it past its grid track, and a
  long Description in the detail view's Details section preserves the
  author's line breaks while wrapping long tokens the same way.
- CardGrid accepts every card badge label.
- Form `styles.layout.detailsWidth` and `columnGap` configure the shared
  builder layout. The scheduler uses two wrapping columns without an empty
  third column. Generic builder forms retain their existing default layout.
- Detail columns wrap when their requested sizes cannot fit. Existing mobile
  tabs remain. History width excludes its surrounding 24px padding.
- Detail accepts `runsLoadMoreError` and `onRunsRetryLoadMore`; the standalone
  HistorySection accepts `loadMoreError` and `onRetryLoadMore`. These show a
  footer error without replacing loaded runs. `historyLoadMoreErrorLabel`
  defaults to `historyErrorLabel`.
- Delete confirmation `cancelAppearance` defaults to UI Kit
  `ButtonAppearance.Ghost`. Existing title/action class settings still apply.
- Scheduler forms/details default to a narrow back arrow; explicit
  `backIcon` replaces it, and `null` hides it.

The `/validation` subpath ships its own JavaScript and declaration entry and
can be imported without mounting UI. The packed consumer's test target checks
installed tarball resolution, the runtime validation import, and isolated
TypeScript compatibility:

```sh
npm exec -- nx run scheduled-tasks-consumer-fixture:test
```

Responsive visibility and spacing in scheduler surfaces and their builder shell
use scoped CSS with the package's 1280px desktop threshold. Host utility styles
using a different desktop threshold do not expose duplicate titles/actions or
show the Create label inside its mobile icon button. The packed fixture supports
manual checks of skill selection/removal, focus and responsive RTL layouts;
application scenarios belong in the separate e2e suite.

## AI text refinement

The form accepts optional `onRefineDescription` and `onRefineInstructions` callbacks, each `(value: string, signal: AbortSignal) => Promise<string>`. Each callback independently opts its field into refinement; omit it to hide the action. The host owns transport, availability, purpose selection, and translations. Instructions updates the controlled `prompt` field through `onFieldChange`; Description updates `description`. Remount the form with a draft/entity `key` when switching drafts, including equal-text entities.

While a field refines, its control is read-only and keeps showing the text that was sent, and its action reads "Refining" with a spinner; the other field stays editable. An edit that still reaches the refining field (a Markdown toolbar action) aborts and invalidates its request. Both Refine actions and Save are disabled during a request; Cancel/Back abort before invoking the host. Late responses are ignored even if the callback ignores its signal. After a result the field offers "Restore original" and "Regenerate" instead of "Refine with AI"; Regenerate refines the original draft again for a fresh variant, and Restore original restores that draft exactly. Manual/external edits, callback removal, submission, and leaving the editor clear the baseline. Errors preserve text and allow retry. Identical output announces no change without writing the value.

Optional label overrides (English defaults):

| Label                      | Default                                       |
| -------------------------- | --------------------------------------------- |
| `refineWithAiLabel`        | Refine with AI                                |
| `refineRefiningLabel`      | Refining                                      |
| `refineRegenerateLabel`    | Regenerate                                    |
| `refineUndoLabel`          | Restore original                              |
| `refineErrorLabel`         | Could not refine this text. Please try again. |
| `refinePendingAriaLabel`   | Refining text                                 |
| `refineSuccessAriaLabel`   | Text refined                                  |
| `refineUndoAriaLabel`      | Original text restored.                       |
| `refineUnchangedAriaLabel` | No changes were needed.                       |

`styles.colors.refineActionText` and `refineErrorText` set `--stcf-refine-action-text` and `--stcf-refine-error-text`; `refineErrorText` defaults to `--text-error` with standalone fallback `#ae2f2f`. `refineActionText` colors the visible status feedback (the no-change message; success and restore are announced only); unset, the status keeps the kit `CaptionText` styling (`dial-tiny-text`, `--text-secondary`), the same as input captions. The Refine with AI, Restore original, and Regenerate buttons are kit `GhostButton`s and keep the kit's styling. `styles.typography.refineFeedbackClassName` has no default; the kit caption class applies when it is unset. Direction is inherited; label rows wrap, and feedback uses live regions.

| Public class key | Class                                  | Element        |
| ---------------- | -------------------------------------- | -------------- |
| `refineFeedback` | `dial-scheduled-tasks-refine-feedback` | Field feedback |

`ScheduledTaskCreateForm.isSubmitDisabled` lets the host block Save while it
checks external selections. Model field errors also disable Save. The host
must enforce availability again in its submit handler.
