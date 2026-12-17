# settings-package-tab Specification

## Purpose

Lets a signed-in user see the DIAL Core spending budgets ("packages") they hold and pick the one that pays for
their calls, from a Package tab in the Settings dialog, and shows the pick in the sidebar user menu.

## Requirements

### Requirement: Package list and pick are app state loaded at startup

The app SHALL load the caller's packages once the user is signed in. It calls `GET /api/v1/user/budgets`
(operation `getUserBudgets`, normal non-`Raw` generated method, response `UserBudgetsResponseDto`) through an
app-level wrapper in `apps/chat/src/server-api/`. The response is held by one app context,
`apps/chat/src/context/UserBudgetsContext.tsx`, whose value is memoised. That context is the only owner of:

- `budgets` — DIAL Core's entries, in Core's order, unfiltered;
- `selectedBudget` — the response's `defaultBudget` (`null` when Core sends `null`; tested with `== null`);
- `budgetMandatory` — forwarded as received. The response's `autoBudgetSelection` is not held: no consumer
  reads it (see "Select-a-package state" in `conversation-input-usage-limit-banner`);
- `costObject` — the response's top-level `costObject` when DIAL Core sends it (epam/ai-dial-core#2523), and
  `undefined` otherwise;
- `hasLoaded` — `true` once any read has succeeded;
- `loadError` — the error of the latest settled read when it failed. It stays set while the next read is in flight, is cleared when a read succeeds, and is replaced by a new `Error` when a read fails.

The context SHALL reload the list:

- when the Settings dialog opens;
- when the Usage page opens, and when a window the Usage page shows resets (see "Refresh at budget window
  resets" in `usage-spending-budgets`);
- after a successful Save;
- once after each model response completes. The app has no app-wide generation event, so the surfaces that own
  a stream report its end to the context: the conversation page (`apps/chat/src/pages/Conversation/Conversation.tsx`)
  and the application editor preview (`apps/chat/src/pages/ApplicationEditor/setup/AppPreviewChat.tsx`). They
  call it when their streaming flag goes from on to off. The context coalesces requests that overlap, so one
  completed response causes at most one reload. Banners do not trigger reloads.

The BFF response is `Cache-Control: private, no-store`, and the client keeps no cache beyond the context value.
A failed load SHALL keep the last value. On the first load, a failure leaves the list empty, so the feature
stays off. `hasLoaded` and `loadError` change nothing for the Package tab, the user menu or the
`X-DIAL-BUDGET` header; only the Usage page reads them, to tell a failed read from an empty list.

#### Scenario: Pick loaded at startup

- **WHEN** a signed-in user's `GET /api/v1/user/budgets` answers `{ "defaultBudget": "PRJ/team-a", "budgets": [ ... ] }`
- **THEN** `selectedBudget` is `PRJ/team-a` before the user opens Settings

#### Scenario: No pick

- **WHEN** the response has `"defaultBudget": null`
- **THEN** `selectedBudget` is `null` and no package is shown as picked anywhere

#### Scenario: Load failure on startup

- **WHEN** the first load answers `503`
- **THEN** there is no Package tab and no package line in the user menu, no `X-DIAL-BUDGET` is sent, `hasLoaded` is `false` and `loadError` is set

#### Scenario: Failed reload keeps the list

- **WHEN** a read has succeeded with two packages and a later reload answers `502`
- **THEN** `budgets` still holds the two packages, `hasLoaded` stays `true` and `loadError` stays set until a later read succeeds

#### Scenario: Cost object forwarded

- **WHEN** the response carries `"costObject": "ORG"`
- **THEN** the context's `costObject` is `"ORG"`; when the response carries no `costObject`, it is `undefined`

#### Scenario: Usage page open reloads

- **WHEN** the Usage page mounts while the context already holds a successful read
- **THEN** the context reads `GET /api/v1/user/budgets` once more and keeps the held value until the answer arrives

### Requirement: Package tab visibility and order

`useSettingsTabConfig` (`apps/chat/src/hooks/useSettingsTabConfig.tsx`) SHALL add a `SettingsTabs.Package`
entry. It is first in the list, labelled `settings.package` ("Package"), with an outline package icon.

When the entry is present:
- Only while the context holds at least one package. With an empty list — DIAL Core limits off, or a user
  without packages — the entry SHALL be withheld, as the Extensions entry is when its feature is off.
- Only in the Settings dialog. The legacy `/settings` page (`apps/chat/src/pages/SettingsPage/SettingsPage.tsx`)
  applies changes immediately and has no Save, so the config SHALL withhold the entry there. `/settings/package`
  then redirects to the page's default tab, as for any withheld tab.

The tab is not gated by `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES` and adds no feature flag.

#### Scenario: Packages held

- **WHEN** the user holds two packages and opens Settings
- **THEN** the rail lists Package, Preferences (and Extensions when enabled), in that order, and Package is active

#### Scenario: No packages

- **WHEN** `budgets` is `[]`
- **THEN** the rail has no Package entry and the dialog opens on Preferences

#### Scenario: Legacy settings page

- **WHEN** a user who holds packages opens `/settings/package` by URL
- **THEN** the page redirects to its default tab, and its rail lists no Package entry

### Requirement: Package cards

The tab SHALL render one card per entry of `budgets`, in DIAL Core's order. Each card shows:

- **Icon:** an outline package icon on a tinted square. The tint pair comes from `pickAvatarColor` in
  `libs/chat-shared/src/utils/avatar-color.ts`, keyed by the entry's `budget`.
- **Title:** `displayName` when it is non-blank, otherwise the entry's `budget` (the field is optional, as in the
  Usage page precedent). One shared rule produces the title for the card, its radio name and the user-menu
  caption.
- **Subtitle:** `costObject`.
- **Month line** from the entry's month window:
  - the spend, formatted with `formatCost`, as the prominent amount;
  - `settings.packages.usedOfTotal` ("used of {{total}} this month");
  - the used percent, through the existing `usage.usedPercentLabel` ("{{percent}}%"), which the Usage page cards also use;
  - a progress bar.
- **Reset line:** `settings.packages.resets` ("Resets {{date}}") from the month `resetsAt`. It is parsed as an
  instant with its own offset, shown in the viewer's locale and time zone, with the year only when it is not the current one (the
  same short date as the usage banner, `formatUsageResetDate`), and omitted when `resetsAt` is absent or
  unparseable.
- **On pace line:** see the "On pace" requirement.

The status color of the bar and percent SHALL use the thresholds of the Usage page cards: running low from 75%,
reached at 100%. The visual fill is clamped to 100%, while the accessible value states the real percent. The tab
SHALL show no day window, no caps and no other figure.

A month `total` at or above `2^53` is unlimited. Such a card SHALL show the spend with
`settings.packages.spentThisMonth` ("spent this month"), and no percent, bar or On pace line.

#### Scenario: Finite month window

- **WHEN** an entry has `displayName: "Personal"`, `costObject: "ORG"` and `windows.month: { "used": 420, "total": 500, "resetsAt": "2026-12-01T00:00:00Z" }`
- **THEN** for a viewer in UTC, its card reads "Personal", "ORG", "$420 used of $500 this month", "84%", shows a running-low bar, and "Resets Dec 1"

#### Scenario: Non-UTC reset offset

- **WHEN** `resetsAt` is `"2026-12-01T00:00:00+01:00"` and the viewer is in UTC
- **THEN** the reset date is computed from that instant (Nov 30, 23:00 UTC) and reads "Resets Nov 30", not the date part of the string

#### Scenario: Missing display name

- **WHEN** an entry has no `displayName` and `budget: "ORG/t-17"`
- **THEN** the card title, its radio name and the user-menu caption read "ORG/t-17"

#### Scenario: Unlimited month

- **WHEN** `windows.month.total` is `9223372036854776000`
- **THEN** the card shows the spend and "spent this month", and no percent, bar or On pace line

### Requirement: Per-model packages

An entry that carries `slices` instead of `windows` SHALL render the same card, built from the slice whose
month window has the highest used percent. A tie goes to the first slice in Core's order, and an unlimited
slice is never picked over a finite one. Next to the title it SHALL show an info button, named
`settings.packages.perModelInfo` ("Limits per model"). Its tooltip lists every slice as
`settings.packages.sliceLine` ("{{model}}: {{used}} of {{total}}"), with the model's localized deployment display
name, or the slice id when the deployment is unknown. The reset line SHALL read
`settings.packages.resetsPerModel` ("Resets {{date}} · Per model") instead of `settings.packages.resets`.

An entry with `slices: []` has spent nothing on any model yet: DIAL Core lists only objects with spend. Its card
SHALL show `settings.packages.noSpendPerModel` ("No spend yet"), with no amount, percent, bar, On pace line or
info button.

#### Scenario: Worst slice drives the card

- **WHEN** an entry has slices `gpt-4o` at $61 of $300 and `claude` at $290 of $300
- **THEN** the card shows $290 used of $300 and 97%, and the tooltip lists both slices

#### Scenario: No slices yet

- **WHEN** an entry has `slices: []`
- **THEN** the card shows its title, cost object and "No spend yet", and no bar

### Requirement: On pace projection

The card SHALL show `settings.packages.onPace` ("On pace for about {{amount}} by {{date}}"), with a
trending-up icon, mirrored in RTL. The projection SHALL be:

- the month `used` divided by the elapsed share of the month window;
- the window ends at `resetsAt` and starts one calendar month earlier, at the same local time and offset;
- the result is formatted with `formatCost`;
- `{{date}}` is the reset date.

The line SHALL be omitted when:

- the window is unlimited;
- `resetsAt` is absent or unparseable;
- less than 24 hours of the window have elapsed.

The projection is a pure function in `libs/chat-hooks`.

#### Scenario: Mid-month projection

- **WHEN** `used` is 420, the month window runs from Nov 1 to Dec 1, and 25 of its 30 days have elapsed
- **THEN** the card reads "On pace for about $504 by Dec 1"

#### Scenario: First day of the window

- **WHEN** less than 24 hours of the month window have elapsed
- **THEN** the card shows no On pace line

### Requirement: Picking and saving a package

The cards SHALL form one single-select group. The picked card has the gradient border drawn from the
`--stroke-gradient-1` / `--stroke-gradient-2` tokens, as in the mockup, and no extra pick icon. A card holding
keyboard focus SHALL show a visible focus ring outside its border, only for keyboard focus (`:focus-visible` on
its radio), never after a mouse click. With `selectedBudget` `null`, no card is picked. A user
SHALL NOT be able to clear the pick: activating the picked card keeps it.

The pick is a draft until Save. While the Package tab is active, the dialog footer SHALL show Cancel and Save,
as for Preferences.

- **Save** calls `PUT /api/v1/user/budgets/default` (operation `putUserDefaultBudget`, normal method), with
  `{ "budget": "<picked budget>" }`. Example:
  `PUT /api/v1/user/budgets/default` `{ "budget": "PRJ/team-a" }` → `200 { "budget": "PRJ/team-a" }`.
  On `200` it updates `selectedBudget` and closes the dialog.
- When the draft equals `selectedBudget`, Save closes the dialog without a request.
- On any error (`400` "You hold no budget …", `401`, `502`, `503`) the dialog stays open on the draft and shows
  the translated `settings.packages.saveError` ("Could not save the package. Try again."). DIAL Core's text is not
  shown.
- **Cancel**, the close button and Escape discard the draft.

Save on either tab SHALL apply both drafts. The package is saved first; when its save fails, no Preferences
change is applied and the dialog stays open on both drafts.

#### Scenario: Change and save

- **WHEN** Personal is picked, the user activates Team A and presses Save, and the PUT answers 200
- **THEN** the dialog closes, and the next model call carries `X-DIAL-BUDGET: PRJ/team-a`

#### Scenario: Save fails

- **WHEN** the PUT answers `400` with "You hold no budget PRJ/team-a"
- **THEN** the dialog stays open on the draft, shows the translated save error, and `selectedBudget` is unchanged

#### Scenario: Nothing picked yet

- **WHEN** `selectedBudget` is `null` and the user opens the tab
- **THEN** no card is picked, and Save without a pick closes the dialog without a request

### Requirement: List changes while the dialog is open

The tab exists only when the list is already loaded, so it has no loading state. A reload on open SHALL keep the
cards on screen and update them in place. When a reload changes the list while the dialog is open:

- **Package entry appears** (for example after a failed first load): it joins the rail, and the active tab does
  not change.
- **List becomes empty while Package is active:** the dialog SHALL switch to the first remaining tab and drop
  the package draft.
- **Drafted entry disappears:** the draft SHALL reset to `selectedBudget`, or to no pick.
- **`defaultBudget` changes and the draft equals the old pick:** the draft SHALL follow the new pick. A draft
  the user changed SHALL be kept.

#### Scenario: Drafted package withdrawn

- **WHEN** the user drafts Team A and a reload no longer lists it
- **THEN** the draft returns to the current pick, and Save sends no request for the withdrawn package

#### Scenario: All packages withdrawn while the tab is open

- **WHEN** a reload answers `budgets: []` while the Package tab is active
- **THEN** the dialog shows Preferences and the Package entry is gone

### Requirement: Package tab accessibility, direction and layout
- **Group semantics.** The card group SHALL be a radio group named by `settings.packages.listLabel` ("Packages").
  Each card is a radio, whose accessible name is the title and whose description is the subtitle and the month
  line.
- **Keyboard.** Tab enters the group once, the arrow keys move the pick, and Space picks.
- **Progress bar.** It carries the accessible label `settings.packages.progressLabel`
  ("{{used}} of {{total}} used, {{percent}}%").
- **Info button.** It is reachable by keyboard and opens its tooltip on focus.
- **Contrast.** Every text meets WCAG 2.1 AAA.
- **RTL.** Logical properties only: the bar fills from the start edge and the icons sit at the start. The
  trending-up icon is mirrored; the reset icon is not.
- **Phone.** The cards stack at full width, and the month, On pace and reset lines wrap instead of truncating.
- **Lib boundary.** The card component lives in a hand-authored lib and receives every string through a
  `*Labels` prop, every color through a `*Colors` prop with `var(--…, fallback)` defaults, and the prepared values
  (amounts, percent, dates, tint pair) as props. It knows nothing of DIAL Core or the endpoint.

#### Scenario: Keyboard pick

- **WHEN** focus is on the picked card and the user presses Arrow Down
- **THEN** the next card becomes the draft pick and is announced as checked

#### Scenario: Right-to-left

- **WHEN** the UI language is Arabic
- **THEN** the icon sits at the right edge, the bar fills from the right, and the trending-up icon is mirrored

### Requirement: Picked package in the user menu

While `selectedBudget` names an entry of `budgets`, the sidebar's expanded user-menu trigger SHALL show that
entry's title (its non-blank `displayName`, else its `budget`) under the user's name, truncated with an ellipsis and a tooltip when it overflows. With no
pick, or a pick not in the list, the line SHALL be absent. The collapsed (avatar-only) trigger shows no package.

#### Scenario: Package line shown

- **WHEN** the pick is "Team A" and the sidebar is expanded
- **THEN** the footer trigger shows the user's name with "Team A" under it

#### Scenario: Long package name

- **WHEN** the package name does not fit the trigger width
- **THEN** it ends in an ellipsis and its full text is shown in a tooltip
