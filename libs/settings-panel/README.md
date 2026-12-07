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

- `PackageSelector`, a single-select group of package cards (DIAL Core spending budgets): each card shows
  a name, a subtitle, the month spend with its percent and a bar, an optional "on pace" projection and the
  reset date, and the picked card has a gradient border. Each card is the kit `CardShell`, so its radius, resting shadow and hover lift match the catalog cards. Every figure and string is
  prepared by the host; the lib knows nothing of DIAL Core or the endpoint.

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

### PackageSelector

```tsx
import {
  PackageSelector,
  PackageStatus,
  type PackageCardItem,
} from '@epam/ai-dial-settings-panel';

const items: PackageCardItem[] = [
  {
    id: 'ORG/personal',
    title: 'Personal',
    subtitle: 'ORG',
    amountLabel: '$420',
    amountCaption: 'used of $500 this month',
    percentLabel: '84%',
    progress: { fillPercent: 84, valueText: '$420 of $500 used, 84%' },
    status: PackageStatus.RunningLow,
    onPaceLabel: 'On pace for about $504 by Dec 1',
    resetLabel: 'Resets Dec 1',
  },
];

<PackageSelector
  items={items}
  value={draftId}
  onChange={setDraftId}
  labels={{ listLabel: 'Packages' }}
/>;
```

The group is `role="radiogroup"` named by `labels.listLabel` (default `'Packages'`); each card is a visually
hidden native radio inside an empty, card-sized `<label>` that makes the whole card clickable, named by the title and described by the subtitle and the month
block. The browser's own radio behaviour gives Tab entering the group once, arrow keys moving the pick
and Space picking. `onChange` is not called for the card that is already picked, so the pick cannot be
cleared; with `value={null}` no card is checked.

Per card, all prepared by the host: `amountLabel`, `amountCaption` and `percentLabel` form the month line;
`progress` draws the kit `ProgressBar` as a `meter` (omit it for an unlimited package or one with no
spend); `status` colours the bar and the percent (`PackageStatus.WithinLimits` by default); `onPaceLabel`
adds a line with a trending-up icon that is mirrored in RTL; `resetLabel` adds a line with a refresh icon
that is not, shown exactly as the host words it (a per-model package's host adds "Per model" itself). `sliceLines` adds an info button beside the title, in the same row and outside the `<label>` (the title shrinks and truncates, the button never does), named
`labels.perModelInfo` whose tooltip lists the lines, and it opens on focus. `hasNoSpend` shows
`labels.noSpend` (default `'No spend yet'`) in place of the figures. `iconTint` sets the colours of the
icon square. On desktop a card has two columns: a fixed-width left one with the icon, the title and the subtitle, and a right one with
the amount row (the percent at its end edge), the bar, and the projection and reset lines on one row (reset at the end
edge). On a phone everything stacks in one column, and the month, projection and reset lines wrap instead of truncating;
only the title truncates, with a tooltip.

Shadow, selected-card border, focus ring and bar colours are themed through `styles.colors`
(`PackageSelectorColors`, CSS custom properties `--sp-package-*` with the theme token as fallback):
`cardBackground` (`--bg-layer-raised`), `selectedGradientStart` /
`selectedGradientEnd` (`--stroke-gradient-1` / `--stroke-gradient-2`), `focusRing` (`--stroke-focus`),
`iconBackground` (`--bg-layer-sunken`) and `iconForeground` (`--text-primary`) colour the icon tile of every card, and a card's own `iconTint` overrides both; `titleColor` and `amountColor` (`--text-primary`), `detailColor` (`--text-secondary`, for the subtitle, caption, percent and the On pace and reset lines),
`progressTrack` (`--bg-layer-sunken`), `progressDefault`
(`--text-control-accent-hover`), `progressWarning` (`--text-warning-icon`), `progressError`
(`--bg-control-error-active`), `percentWarning` (`--text-warning`) and `percentError` (`--text-error`).
`styles.typography` (`PackageSelectorTypography`) takes `titleClassName` (`'dial-body-semi-text'`),
`subtitleClassName` (`'dial-tiny-text'`), `detailClassName` (`'dial-small-text'`), `amountClassName`
(`'dial-display3-text'`) and `captionClassName` (`'dial-small-text'`).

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

- `PackageStatus` — `WithinLimits` (`'within-limits'`), `RunningLow` (`'running-low'`), `LimitReached` (`'limit-reached'`)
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

- `PackageCardItem` — `{ id, title, subtitle, iconTint?, amountLabel?, amountCaption?, percentLabel?, progress?, status?, onPaceLabel?, resetLabel?, sliceLines?, hasNoSpend? }`
- `PackageSelectorProps` — `{ items, value, onChange, labels?, styles?, className? }`
- `PackageSelectorLabels` — `{ listLabel?, perModelInfo?, noSpend? }`
- `PackageSelectorStyles` — `{ colors?, typography? }`
- `PackageSelectorColors`, `PackageSelectorTypography` — the fields listed under `PackageSelector`
- `PackageIconTint` — `{ background, foreground }`; `PackageProgress` — `{ fillPercent, valueText }`

## Constants

- `SETTINGS_SELECT_LIST_CLASS_NAME` — `'border border-tertiary'`, the `listClassName` for kit `Select` inside `SettingsFieldGroup`
- `ExtensionsColors` — `{ containerBackground?, columnHeaderColor?, rowDividerColor?, nameColor?, descriptionColor?, warningBadgeColor? }`
- `ExtensionsTypography` — `{ columnHeaderClassName?, nameClassName?, descriptionClassName?, tooltipTitleClassName?, tooltipDescriptionClassName?, avatarInitialsClassName? }`

## Public class names

A host embedding this package cannot style it through its CSS-module locals —
they are hashed at build time — nor through DOM order or ARIA attributes, which
are structure and accessibility contracts rather than styling ones. Selected
elements therefore carry a stable public class.

| Key            | Class                                       | Element                                        |
| -------------- | ------------------------------------------- | ---------------------------------------------- |
| `panel`        | `dial-settings-panel-panel`                 | The panel root                                 |
| `tabList`      | `dial-settings-panel-tab-list`              | The vertical tab list holding the section rows |
| `tab`          | `dial-settings-panel-tab`                   | Every section row, selected or not             |
| `list`         | `dial-settings-panel-package-list`          | The `PackageSelector` radio group root         |
| `card`         | `dial-settings-panel-package-card`          | Every `PackageSelector` card, picked or not    |
| `cardSelected` | `dial-settings-panel-package-card-selected` | The picked card, in addition to `card`         |

```tsx
import {
  PACKAGE_SELECTOR_CLASS,
  SETTINGS_PANEL_CLASS,
} from '@epam/ai-dial-settings-panel';

SETTINGS_PANEL_CLASS.tab; // 'dial-settings-panel-tab'
// PACKAGE_SELECTOR_CLASS.card, .cardSelected and .list name the package cards
```

`role="tablist"` and `role="tab"` stay accessibility contracts — these classes
are what a host selects on instead.

The classes carry no declarations of their own: nothing in `styles.css`
selects on them, so they change nothing until a host writes a rule. Renaming
one, or moving it to a different element, is a breaking change. The convention
is in [`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

Write host overrides with CSS logical properties (`margin-inline-start`,
`inset-inline-end`) so they keep working under `dir="rtl"`.
