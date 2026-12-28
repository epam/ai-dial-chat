# @epam/ai-dial-settings-panel

## Overview

Provides presentational, host-agnostic surfaces for a chat application's Settings area:

- `SettingsPanel`, a vertical navigation panel: an optional 64px section header followed by
  icon + label rows, with the active row highlighted. The panel uses the raised background token;
  its header uses `dial-h1-text` and the primary text token. It takes already-localized labels,
  host-resolved icons, and the active/selected state via props, and calls back via `onSelect`. It
  implements the ARIA "automatic activation" tabs pattern adapted to a vertical layout: roving
  `tabIndex`, `ArrowUp`/`ArrowDown` move focus and selection between enabled rows (wrapping at the
  ends), `Home`/`End` jump to the first/last enabled row, and disabled rows are skipped entirely
  by keyboard navigation. A single row remains semantically selected but uses the neutral visual
  state because there is no alternative tab to distinguish it from.
- `ExtensionsSection`, the Extensions services table: a Name / Description / Actions header row
  (the Actions header is screen-reader-only text over a visually empty column) plus one row per
  service. Each row renders an initials avatar with an optional corner warning badge, the service
  name, the service description, and a host-supplied trailing action or limited-access badge. All user-visible
  strings, the warning flag, and the action arrive via props — the host owns `t()`, service state, and the
  login/logout wiring. While the host loads, the table shows a row skeleton.
- `ExtensionServiceAction`, the row's Log in / Log out button.
- `SettingsDialog`, the Settings dialog layout (a `SettingsPanel` rail beside the active section in
  a kit `Popup`), and `SettingsFieldGroup`, a titled 400px column of fields. The host supplies the
  buttons, the active section, its content and any draft/Save policy.

- `BudgetCardList`, a headed list of read-only budget cards (DIAL Core spending budgets): each card shows
  a name, a subtitle, the month spend with its percent and a bar, an optional "on pace" projection and the
  reset date. Each card is the kit `CardShell` with its hover lift cancelled, since a card cannot be picked.
  Every figure and string is prepared by the host; the lib knows nothing of DIAL Core or the endpoint.
- `BudgetAssignments`, the Assignments rows of the Budget Assignments tab: a Chats row and an optional Scheduled
  tasks row, each with a borderless selector or, when read-only, plain text; a "Change for each task"
  link on the Scheduled tasks row. The rows are built from data the host already holds, so they have no loading state.
- `TaskBudgetList`, the "Budget for each task" view that "Change for each task" opens: a header with a back
  control, a live "N/M changed" counter and a reset action, and one row per scheduled task with its name, a link
  that opens the task in a new tab, and a budget selector whose first option is Default.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-settings-panel": "*"
  }
}
```

Import the stylesheet once in the consuming app:

```ts
import '@epam/ai-dial-settings-panel/styles.css';
```

## Peer Dependencies

- `react` ^19.2.8
- `@epam/ai-dial-ui-kit`
- `@epam/ai-dial-chat-shared`

## Components

### SettingsPanel

```tsx
import { IconLayoutGrid, IconUser } from '@tabler/icons-react';
import { SettingsPanel } from '@epam/ai-dial-settings-panel';

<SettingsPanel
  sectionLabel="Settings"
  activeId="usage"
  onSelect={(id) => setActiveTab(id)}
  items={[
    {
      id: 'general',
      label: 'General',
      icon: <IconUser size={18} />,
      disabled: true,
    },
    { id: 'usage', label: 'Usage', icon: <IconLayoutGrid size={18} /> },
  ]}
/>;
```

When the panel sits under a heading of its own (a dialog title), omit `sectionLabel` and pass
`ariaLabel` to name the list instead. Pass `styles={{ colors, typography }}` to override the
panel background (`colors.background`, as a CSS custom property defaulting to `--bg-layer-raised`) and the
section-header typography class. The rows are
drawn by the UI kit's `Tabs`, so their colors and typography (`dial-small-text` /
`dial-small-semi-text`) come from the kit and are not overridable here.

### ExtensionsSection

```tsx
import { ExtensionsSection } from '@epam/ai-dial-settings-panel';

<ExtensionsSection
  rows={[
    {
      id: 'dial-native',
      displayName: 'DIAL Scheduler',
      description: 'Run tasks on a timetable.',
      isWarningVisible: false,
      action: <button type="button">Log in</button>,
    },
  ]}
  labels={{
    tableAriaLabel: 'Extensions',
    nameColumnLabel: 'Name',
    descriptionColumnLabel: 'Description',
    actionsColumnLabel: 'Actions',
  }}
/>;
```

The section renders the table shell (ARIA `table`/`row`/`columnheader` roles, the divider rules,
and the desktop column grid) and one row per `rows` entry. The header row is hidden below the
`desktop:` breakpoint, where the rows stack. `action` is the trailing cell's content and is owned
entirely by the host — an empty `null` renders an empty cell with no layout shift.

While the host is still resolving the services, pass `isLoading`. The table and its header row
stay; the row group shows `skeletonRowCount` placeholder rows (default `1`: avatar circle, name
bar, two description bars, empty action cell) under one kit `SkeletonShimmer` timed by
`useSkeletonTiming`, so a fast load draws nothing. The name bars cycle the kit's
`SKELETON_BAR_WIDTHS` and alternate dark and light row by row. Once the skeleton is drawn its
status region announces `labels.loadingLabel` (default `'Loading extensions'`). When loading
ends, `rows` fade in on one wrapper while the skeleton fades out over them (the kit's
crossfade), so rows added later do not replay the fade. Do not render a separate spinner for the
same load.

```tsx
<ExtensionsSection
  rows={rows}
  isLoading={isChecking}
  labels={{ ...labels, loadingLabel: 'Loading extensions' }}
/>
```

Pass `styles={{ colors, typography }}` to override the container background, column-header,
name, description, and warning-badge colors (as CSS custom properties) and the column-header,
name, description, and limited-access tooltip (`tooltipTitleClassName`,
`tooltipDescriptionClassName`) and avatar-initials (`avatarInitialsClassName`) typography classes. `descriptionColor` and `descriptionClassName`
apply to both the service description and the visible limited-access explanation. Without
a color override, the explanation uses `--text-primary` with a `#161b2d` fallback.

### ExtensionServiceAction

```tsx
import {
  ExtensionServiceAction,
  ExtensionServiceActionKind,
} from '@epam/ai-dial-settings-panel';

<ExtensionServiceAction
  kind={ExtensionServiceActionKind.LogIn}
  labels={{ logIn: 'Log in', loggingIn: 'Logging in…', logOut: 'Log out' }}
  isLoggingIn={isLoggingIn}
  onLogIn={logIn}
  onLogOut={openLogoutDialog}
/>;
```

The trailing Log in / Log out button of a service row; pass it as `ExtensionServiceItem.action`.
`LogOut` renders the kit `Button` as danger outlined with `IconLogout`; `LogIn` renders it neutral
with `IconLogin`, disabled and labelled `labels.loggingIn` while `isLoggingIn`; `None` renders
nothing. Each label falls back to its English default (`'Log in'`, `'Logging in…'`, `'Log out'`).
The component holds no login state and only calls the host's callbacks. `chat-hooks`'
`resolveExtensionServiceRow` returns the `kind` from the offline-credentials gate.

### BudgetCardList

```tsx
import {
  BudgetCardList,
  BudgetStatus,
  type BudgetCardItem,
} from '@epam/ai-dial-settings-panel';

const items: BudgetCardItem[] = [
  {
    id: 'ORG/personal',
    title: 'Personal',
    subtitle: 'ORG',
    amountLabel: '$420',
    amountCaption: 'used of $500 this month',
    percentLabel: '84%',
    progress: { fillPercent: 84, valueText: '$420 of $500 used, 84%' },
    status: BudgetStatus.RunningLow,
    onPaceLabel: 'On pace for about $504 by Dec 1',
    resetLabel: 'Resets Dec 1',
  },
];

<BudgetCardList
  items={items}
  labels={{ title: 'Budgets', listLabel: 'Budgets' }}
/>;
```

The component renders an `<h3>` (`labels.title`, default `'Budgets'`) over a `<ul>` named by `labels.listLabel`
(default `'Budgets'`); every card is a non-interactive `<li>` holding the title, subtitle and month block as text,
with no radio, no selection and no hover state. The only focus stop in a card is the per-model info button.

**Breaking change from `PackageSelector`:** `PackageSelector`, `PackageStatus`,
`PACKAGE_SELECTOR_CLASS` and the `Package*` prop types are gone. Use `BudgetCardList` with `BudgetCardItem`,
`BudgetStatus` (same members) and `BUDGET_ASSIGNMENTS_CLASS`; `value` and `onChange` no longer exist, `labels.title`
is new and the CSS custom properties are `--sp-budget-*` (were `--sp-package-*`).

Public class names a host may have styled change too. Every class keeps its `dial-settings…` prefix (shortened
here, because the docs check accepts only the full class names the lib declares today); the suffix changes, from the
old `PACKAGE_SELECTOR_CLASS` key to the new `BUDGET_ASSIGNMENTS_CLASS` key:

| Was (`PACKAGE_SELECTOR_CLASS`)                 | Now (`BUDGET_ASSIGNMENTS_CLASS`)          |
| ---------------------------------------------- | ----------------------------------------- |
| `list`: suffix `package-list`                  | `list`: `dial-settings-panel-budget-list` |
| `card`: suffix `package-card`                  | `card`: `dial-settings-panel-budget-card` |
| `cardSelected`: suffix `package-card-selected` | none                                      |

`cardSelected` has no replacement: budget cards are read-only and never selected. `assignments` and
`assignmentRow` are new.

Per card, all prepared by the host: `amountLabel`, `amountCaption` and `percentLabel` form the month line;
`progress` draws the kit `ProgressBar` as a `meter` (omit it for an unlimited budget or one with no
spend); `status` colours the bar and the percent (`BudgetStatus.WithinLimits` by default); `onPaceLabel`
adds a line with a trending-up icon that is mirrored in RTL; `resetLabel` adds a line with a refresh icon
that is not, shown exactly as the host words it (a per-model budget's host adds "Per model" itself). `sliceLines` adds an info button beside the title (the title shrinks and truncates, the button never does), named
`labels.perModelInfo` whose tooltip lists the lines, and it opens on focus. `hasNoSpend` shows
`labels.noSpend` (default `'No spend yet'`) in place of the figures. `iconTint` sets the colours of the
icon square. On desktop a card has two columns: a fixed-width left one with the icon, the title and the subtitle, and a right one with
the amount row (the percent at its end edge), the bar, and the projection and reset lines on one row (reset at the end
edge). On a phone everything stacks in one column, and the month, projection and reset lines wrap instead of truncating;
only the title truncates, with a tooltip.

Card and bar colours are themed through `styles.colors`
(`BudgetCardListColors`, CSS custom properties `--sp-budget-*` with the theme token as fallback):
`cardBackground` (`--bg-layer-raised`),
`iconBackground` (`--bg-layer-sunken`) and `iconForeground` (`--text-primary`) colour the icon tile of every card, and a card's own `iconTint` overrides both; `titleColor` and `amountColor` (`--text-primary`), `detailColor` (`--text-secondary`, for the subtitle, caption, percent and the On pace and reset lines),
`progressTrack` (`--bg-layer-sunken`), `progressDefault`
(`--text-control-accent-hover`), `progressWarning` (`--text-warning-icon`), `progressError`
(`--bg-control-error-active`), `percentWarning` (`--text-warning`) and `percentError` (`--text-error`).
`styles.typography` (`BudgetCardListTypography`) takes `headingClassName` (`'dial-h3-text'`), `titleClassName` (`'dial-body-semi-text'`),
`subtitleClassName` (`'dial-tiny-text'`), `detailClassName` (`'dial-small-text'`), `amountClassName`
(`'dial-display3-text'`) and `captionClassName` (`'dial-small-text'`).

### BudgetAssignments

```tsx
import {
  BudgetAssignments,
  type BudgetOption,
} from '@epam/ai-dial-settings-panel';

const options: BudgetOption[] = [
  {
    id: 'ORG/personal',
    title: 'Personal',
    costObject: 'ORG',
    iconTint: { background: '#fde8d8', foreground: '#b45309' },
  },
];

<BudgetAssignments
  options={options}
  defaultBudget={options[0]}
  chats={{ value: chatsDraft }}
  scheduledTasks={{ value: tasksDraft, isChangeForEachTaskVisible: true }}
  onChatsChange={setChatsDraft}
  onScheduledTasksChange={setTasksDraft}
  onOpenTaskList={openTaskList}
  labels={{
    title: 'Assignments',
    chats: 'Chats',
    scheduledTasks: 'Scheduled tasks',
  }}
/>;
```

The component renders `labels.title` as an `<h3>` and one row per assignment (`role="group"` named by its row
label). A row shows a borderless selector (the kit `Select`, standard size; hover and an open list tint it, no border is drawn) whose first option is Default
(`labels.defaultOptionPrefix` + the `defaultBudget` title and cost object in secondary text +
`labels.defaultOptionSuffix`, or `labels.defaultOptionNone` when `defaultBudget` is omitted), then `options` in the
given order, each as the tinted package icon, the title and the cost object in secondary text. A `value` of `null`
selects the Default option, a `value` that is not in `options` shows its raw id with no icon, and picking Default
calls the change callback with `null`. With `isReadOnly` the row shows the same value as plain text, with no
control. Omit `scheduledTasks` to render only the Chats row. The rows have no loading state: the host builds them
from data it already holds.

On the Scheduled tasks row `isChangeForEachTaskVisible` shows a link-styled button (`labels.changeForEachTask`,
`'Change for each task'`, with an edit icon) before the selector, which calls `onOpenTaskList`; it is never shown
for a read-only row. On a phone each row stacks the label above the value; on desktop they sit side by side: the label keeps its width on one line, and the link and the selector take the rest of the row aligned to the end edge (the link never wraps; the selector keeps its width and cuts its value only when the row is too narrow).

`styles.colors` (`BudgetAssignmentsColors`) takes `titleColor` (`--text-primary`, heading and row labels),
`valueColor` (`--text-primary`) and `costObjectColor` (`--text-secondary`) for the budget text,
`rowDivider` (`--stroke-tertiary`) and `selectorOpenBackground` (`--bg-accent-primary-alpha`, the selector tint under the pointer, on keyboard focus and while its list is open).
`styles.typography` (`BudgetAssignmentsTypography`) takes `headingClassName` (`'dial-h3-text'`),
`rowLabelClassName` (`'dial-small-text'`), `valueClassName` (`'dial-small-text'`) and `costObjectClassName`
(`'dial-small-text'`).

### TaskBudgetList

```tsx
import {
  TaskBudgetList,
  type TaskBudgetRow,
} from '@epam/ai-dial-settings-panel';

const tasks: TaskBudgetRow[] = [
  {
    id: 'task-1',
    name: 'Weekly Report',
    value: null,
    taskHref: 'https://chat.example.com/scheduled-tasks/task-1',
  },
];

<TaskBudgetList
  options={options}
  defaultBudget={options[0]}
  tasks={tasks}
  isReadOnly={isReadOnly}
  banner={isReadOnly ? accessBanner : undefined}
  onTaskChange={(taskId, budgetId) => setDraft(taskId, budgetId)}
  onResetToDefault={resetAll}
  onBack={closeView}
  onRetry={loadAgain}
/>;
```

Each row's `value` is the drafted budget id, or `null` for the Default option; an id that is not in `options` is
shown as its raw id with no icon. The selector is named by the task name; its options are first the Default option
(`labels.defaultOptionPrefix` + the `defaultBudget` title and cost object in secondary text +
`labels.defaultOptionSuffix`, or `labels.defaultOptionNone` when `defaultBudget` is omitted), then `options` in the
given order. The row's link (`taskHref`, `target="_blank"`, `rel="noopener noreferrer"`, named by
`labels.openTask(name)`) is hidden until the row is hovered or holds focus on desktop and always shown on a phone;
the lib only renders the URL, the host builds it. A task name stays on one line, truncated with an ellipsis and a tooltip with the full name while it is clipped; the selector takes its natural width up to half of the row (on desktop) and cuts a long budget id the same way.

The header shows the back control (named `labels.back`, mirrored in RTL), the title and the counter
`labels.changedCount(changed, total)`, where `changed` counts rows whose `value` is not `null`. The counter sits in
a kit `LiveRegion` that is always mounted, so a change is announced. `labels.resetToDefault` calls
`onResetToDefault` and is disabled while `changed` is `0`. While `isLoading` the title and back control stay, the
counter and reset action are hidden, and the rows are a kit `SkeletonListRows` timed by `useSkeletonTiming` and
announced with `labels.loadingLabel` only once drawn. Once loading ends, `hasError` shows `labels.errorText` with a
`labels.retry` button that calls `onRetry`; no tasks shows `labels.emptyText`. With `isReadOnly` every row shows its
value as text (the Default option's wording for `null`), no selector renders and the reset action is hidden; `banner`
renders between the header and the rows in either mode, so the host puts its access banner there.

`styles.colors` (`TaskBudgetListColors`) takes `titleColor` (`--text-primary`), `counterColor`
(`--text-secondary`), `taskNameColor` and `valueColor` (`--text-primary`), `costObjectColor`
(`--text-secondary`), `rowDivider` (`--stroke-tertiary`), `rowHoverBackground` (`--bg-layer-base`) and
`selectorOpenBackground` (`--bg-accent-primary-alpha`, the selector tint under the pointer, on keyboard focus and while its list is open). `styles.typography` (`TaskBudgetListTypography`) takes
`titleClassName` (`'dial-h3-text'`) and `counterClassName`, `taskNameClassName`, `valueClassName` and
`costObjectClassName` (all `'dial-small-text'`).

### SettingsDialog and SettingsFieldGroup

```tsx
import { ButtonVariant, Select } from '@epam/ai-dial-ui-kit';
import {
  SETTINGS_SELECT_LIST_CLASS_NAME,
  SettingsDialog,
  SettingsFieldGroup,
} from '@epam/ai-dial-settings-panel';

<SettingsDialog
  title="Settings"
  items={items}
  activeId={activeId}
  onSelect={setActiveId}
  mainButtons={[
    { label: 'Close', variant: ButtonVariant.Primary, onClick: onClose },
  ]}
  isDismissBlocked={isLoggingOut}
  onClose={onClose}
>
  {activeId === 'preferences' ? (
    <SettingsFieldGroup title="General">
      <Select
        labelProps={{ label: 'Theme' }}
        options={themeOptions}
        value={theme}
        onChange={(next) => setTheme(next as string)}
        listClassName={SETTINGS_SELECT_LIST_CLASS_NAME}
      />
    </SettingsFieldGroup>
  ) : (
    <ExtensionsTab />
  )}
</SettingsDialog>;
```

`SettingsDialog` opens a kit `Popup` (`PopupSize.Lg`, 1200 × 840px capped to the viewport) named
by `title`. The `SettingsPanel` rail sits at 240px beside the section on desktop and above it on a
phone, where it is hidden when `items` has fewer than two entries. While `isDismissBlocked` is
true the header close control is hidden, and Escape and outside clicks do not call `onClose`.
`labels.closeAriaLabel` names the close control (the kit default is `'Close dialog'`);
`colors.railBackground` overrides the rail background (fallback `--bg-layer-base`) and
`className` the dialog size.

`SettingsFieldGroup` renders an `<h3>` (`titleClassName`, default `'dial-small-semi-text'`;
`colors.titleColor`, fallback `--text-primary`) over a 400px, `max-w-full` column with a 20px gap.
Pass `SETTINGS_SELECT_LIST_CLASS_NAME` as kit `Select`'s `listClassName` there, so the open list
keeps a visible edge until the kit's overlay draws its own border.

## Enums

- `BudgetStatus` — `WithinLimits` (`'within-limits'`), `RunningLow` (`'running-low'`), `LimitReached` (`'limit-reached'`)
- `ExtensionServiceActionKind` — `None` (`'none'`), `LogIn` (`'log-in'`), `LogOut` (`'log-out'`)

## Types

- `SettingsPanelItem` — `{ id, label, icon?, disabled? }`
- `SettingsPanelProps` — `{ items, activeId, onSelect, sectionLabel?, ariaLabel?, styles?, className? }`
- `SettingsPanelStyles` — `{ colors?, typography? }`
- `SettingsPanelColors` — `{ background? }`
- `SettingsPanelTypography` — `{ sectionLabelClassName? }`
- `ExtensionServiceItem` — `{ id, displayName, avatarColor?, description, isWarningVisible, limitedAccessLabel?, limitedAccessTooltipTitle?, limitedAccessTooltipDescription?, action }` — `avatarColor` is an `AVATAR_PALETTE` entry (`@epam/ai-dial-ui-kit`) pinned by the host; omitted keeps the name-derived colour — while `limitedAccessLabel` is set the row renders the red limited-access `Badge` with a two-line hover tooltip (bold `limitedAccessTooltipTitle`, normal `limitedAccessTooltipDescription`) instead of the `action`; `limitedAccessTooltipDescription` also remains visible below the badge at every breakpoint, wrapping within the action cell so keyboard and touch users can read it without hovering. The `Badge` references this visible explanation through `aria-describedby` for screen readers
- `ExtensionsLabels` — `{ tableAriaLabel, nameColumnLabel, descriptionColumnLabel, actionsColumnLabel, loadingLabel? }`
- `ExtensionsSectionProps` — `{ rows, labels, styles?, isLoading?, skeletonRowCount? }`
- `ExtensionsStyles` — `{ colors?, typography? }`
- `ExtensionServiceActionProps` — `{ kind, labels?, isLoggingIn?, isDisabled?, onLogIn?, onLogOut?, className? }`
- `ExtensionServiceActionLabels` — `{ logIn?, loggingIn?, logOut? }`
- `SettingsDialogProps` — `{ title, items, activeId, onSelect, mainButtons?, onClose, isDismissBlocked?, labels?, colors?, className?, children }`
- `SettingsDialogLabels` — `{ closeAriaLabel? }`
- `SettingsDialogColors` — `{ railBackground? }`
- `SettingsFieldGroupProps` — `{ title, children, titleClassName?, colors? }`
- `SettingsFieldGroupColors` — `{ titleColor? }`

- `BudgetCardItem` — `{ id, title, subtitle, iconTint?, amountLabel?, amountCaption?, percentLabel?, progress?, status?, onPaceLabel?, resetLabel?, sliceLines?, hasNoSpend? }`
- `BudgetCardListProps` — `{ items, labels?, styles?, className? }`
- `BudgetCardListLabels` — `{ title?, listLabel?, perModelInfo?, noSpend? }`
- `BudgetCardListStyles` — `{ colors?, typography? }`
- `BudgetCardListColors`, `BudgetCardListTypography` — the fields listed under `BudgetCardList`
- `BudgetIconTint` — `{ background, foreground }`; `BudgetProgress` — `{ fillPercent, valueText }`
- `BudgetOption` — `{ id, title, costObject, iconTint }`
- `BudgetAssignmentRow` — `{ value, isReadOnly? }`; `BudgetScheduledTasksRow` — the same plus `{ isChangeForEachTaskVisible? }`
- `BudgetAssignmentsProps` — `{ options, defaultBudget?, chats, scheduledTasks?, onChatsChange, onScheduledTasksChange, onOpenTaskList?, labels?, styles?, className? }`
- `BudgetAssignmentsLabels` — `{ title?, chats?, scheduledTasks?, changeForEachTask?, defaultOptionPrefix?, defaultOptionSuffix?, defaultOptionNone? }`
- `BudgetAssignmentsStyles` — `{ colors?, typography? }`
- `BudgetAssignmentsColors`, `BudgetAssignmentsTypography` — the fields listed under `BudgetAssignments`
- `TaskBudgetRow` — `{ id, name, value, taskHref }`
- `TaskBudgetListProps` — `{ options, defaultBudget?, tasks, isLoading?, hasError?, isReadOnly?, banner?, onTaskChange, onResetToDefault, onBack, onRetry, labels?, styles?, className? }`
- `TaskBudgetListLabels` — `{ title?, back?, changedCount?, resetToDefault?, openTask?, defaultOptionPrefix?, defaultOptionSuffix?, defaultOptionNone?, loadingLabel?, errorText?, retry?, emptyText? }`; `changedCount` and `openTask` are functions
- `TaskBudgetListStyles` — `{ colors?, typography? }`
- `TaskBudgetListColors`, `TaskBudgetListTypography` — the fields listed under `TaskBudgetList`

## Constants

- `SETTINGS_SELECT_LIST_CLASS_NAME` — `'border border-tertiary'`, the `listClassName` for kit `Select` inside `SettingsFieldGroup`
- `ExtensionsColors` — `{ containerBackground?, columnHeaderColor?, rowDividerColor?, nameColor?, descriptionColor?, warningBadgeColor? }`
- `ExtensionsTypography` — `{ columnHeaderClassName?, nameClassName?, descriptionClassName?, tooltipTitleClassName?, tooltipDescriptionClassName?, avatarInitialsClassName? }`

## Public class names

A host embedding this package cannot style it through its CSS-module locals —
they are hashed at build time — nor through DOM order or ARIA attributes, which
are structure and accessibility contracts rather than styling ones. Selected
elements therefore carry a stable public class.

| Key             | Class                                       | Element                                        |
| --------------- | ------------------------------------------- | ---------------------------------------------- |
| `panel`         | `dial-settings-panel-panel`                 | The panel root                                 |
| `tabList`       | `dial-settings-panel-tab-list`              | The vertical tab list holding the section rows |
| `tab`           | `dial-settings-panel-tab`                   | Every section row, selected or not             |
| `list`          | `dial-settings-panel-budget-list`           | The `BudgetCardList` list holding the cards    |
| `card`          | `dial-settings-panel-budget-card`           | Every `BudgetCardList` card                    |
| `assignments`   | `dial-settings-panel-budget-assignments`    | The `BudgetAssignments` section root           |
| `assignmentRow` | `dial-settings-panel-budget-assignment-row` | Every `BudgetAssignments` row                  |

```tsx
import {
  BUDGET_ASSIGNMENTS_CLASS,
  SETTINGS_PANEL_CLASS,
} from '@epam/ai-dial-settings-panel';

SETTINGS_PANEL_CLASS.tab; // 'dial-settings-panel-tab'
// BUDGET_ASSIGNMENTS_CLASS.card, .list, .assignments and .assignmentRow name the budget components
```

`role="tablist"` and `role="tab"` stay accessibility contracts — these classes
are what a host selects on instead.

The classes carry no declarations of their own: nothing in `styles.css`
selects on them, so they change nothing until a host writes a rule. Renaming
one, or moving it to a different element, is a breaking change. The convention
is in [`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

Write host overrides with CSS logical properties (`margin-inline-start`,
`inset-inline-end`) so they keep working under `dir="rtl"`.
