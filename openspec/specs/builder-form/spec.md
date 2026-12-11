# builder-form Specification

## Purpose
Specifies `libs/builder-form`'s host-agnostic builder/editor form building blocks: the `BuilderFormContainer` page shell, the `EditorLayout`/`EditorSection` two-column editor layout, the `AddAvatar`/`AvatarPickerModal` avatar controls, and the `DeploymentCreationForm`/`DeploymentLocalesField` shared General-step field set with its validation — public package surface, host-isolation boundary (no i18n/routing/API knowledge), responsive layout behaviour, RTL/accessibility support, and the host/library division of responsibility shared by the scheduled-task, prompt, skill, toolset, Quick App, and Custom App editors.
## Requirements
### Requirement: Public package surface
`libs/builder-form/src/index.ts` SHALL export `BuilderFormContainer`, `EditorLayout`, `EditorSection`, `AddAvatar`, `AvatarPickerModal`, `DeploymentCreationForm`, `DeploymentLocalesField`, `EntityEditor`, `MetadataForm`, `MetadataFormSkeleton`, `FormFieldSkeleton`, `FormControlSkeletonFallback`, `useMetadataForm`, `MetadataField`, `FormFieldSkeletonControl`, `validateDeploymentCreationFields` with its patterns (`NAME_PATTERN`, `VERSION_PATTERN`, `STORED_VERSION_PATTERN`), `DeploymentCreationFieldErrorCode`, the `BUILDER_FORM_CLASS` public class-name map, `DEFAULT_METADATA_FORM_LABELS`, and every TypeScript type reachable through their props: `BuilderFormContainerProps`, `BuilderFormContainerStyles`, `BuilderFormContainerColors`, `BuilderFormActionsLabels`, `BuilderFormHeaderLabels`, `BuilderFormHeaderStyles`, `BuilderFormHeaderColors`, `BuilderFormHeaderTypography`, `EditorLayoutProps`, `EditorLayoutLabels`, `EditorLayoutStyles`, `EditorLayoutColors`, `EditorSectionProps`, `EditorSectionStyles`, `EditorSectionColors`, `AddAvatarProps`, `AddAvatarColors`, `AddAvatarStyles`, `AvatarPickerModalProps`, `AvatarPickerModalLabels`, `AvatarPickerFileManagerModalProps`, `DeploymentCreationFormProps`, `DeploymentCreationFormValues`, `DeploymentCreationFormLabels`, `DeploymentCreationFormFieldLabels`, `DeploymentCreationFormIconLabels`, `DeploymentCreationFormFieldErrors`, `DeploymentCreationFormLocaleEntry`, `DeploymentCreationFormLocaleOption`, `DeploymentCreationFormLocaleLabels`, `DeploymentCreationFormStyles`, `DeploymentCreationFormErrorCodes`, `DeploymentCreationFormValidationOptions`, `DeploymentLocalesFieldProps`, `EntityEditorProps`, `EntityEditorLabels`, `EntityEditorStyles`, `MetadataFormProps`, `MetadataFormLabels`, `MetadataFormAvatarPicker`, `MetadataFormSkeletonProps`, `FormFieldSkeletonProps`, `FormControlSkeletonFallbackProps`, `UseMetadataFormOptions`, `UseMetadataFormResult`. Internal-only helpers (the header and body components inside `BuilderFormContainer`) SHALL NOT be exported from the barrel. The package `libs/builder-form/package.json` SHALL declare `name: "@epam/ai-dial-builder-form"` with `description`, `license: "Apache-2.0"`, an `exports` map with `./package.json`, `./styles.css` (`./dist/index.css`), and `.` (source/types/import/default), peer dependencies on `react`, `@epam/ai-dial-ui-kit`, and `@epam/ai-dial-chat-shared`, and `@tabler/icons-react` as a regular dependency.

#### Scenario: Consumer imports the library's public surface
- **WHEN** a consumer writes `import { EditorLayout, EditorSection, EditorLayoutProps, EditorLayoutLabels } from '@epam/ai-dial-builder-form'`
- **THEN** the import resolves successfully and every named type is defined

#### Scenario: Internal helper is not part of the public surface
- **WHEN** code outside `libs/builder-form` attempts to import an unexported internal helper from `@epam/ai-dial-builder-form`
- **THEN** the import fails to resolve, since the barrel does not re-export it

### Requirement: No host, routing, i18n, or API dependency
`libs/builder-form/src/**` SHALL NOT import `react-i18next`, `i18next`, `react-router`, `react-router-dom`, any module under `apps/chat/src`, `@epam/ai-dial-chat-api-client`, or any environment/feature-flag/analytics module. All user-visible strings SHALL be supplied via `labels` props with English-language defaults.

#### Scenario: No i18n import
- **WHEN** `libs/builder-form/src/**` is searched for `react-i18next`/`i18next` imports
- **THEN** none are found; all copy is passed via `labels` props

#### Scenario: No routing import
- **WHEN** `libs/builder-form/src/**` is searched for `react-router` imports
- **THEN** none are found; back-navigation is exposed only via `onBack` callback prop

### Requirement: BuilderFormContainer — page shell
`BuilderFormContainer` SHALL render a full-height, non-scrolling page shell: a header (back control, title, cancel/submit action pair shown at desktop only, while a sticky bottom footer holds the same pair below desktop, with a `role="status"` region announcing `labels.submittingLabel` while `isSubmitting` is `true`) above a three-column body — `left`, the main column (`children`), and `metadata`. The header SHALL use the same responsive padding as the scheduled-task detail header: `px-4 py-2` below desktop and `px-8 py-0` with a 64 px height at desktop. On mobile the stacked body SHALL own the single vertical scrollbar. On desktop the body SHALL be a non-wrapping clipped row and each populated column SHALL scroll independently, keeping the page root and header fixed. Side columns are full width on mobile and a fixed 400 px on desktop; supplying `left` without `metadata` reserves an empty end column of the same width so the main column stays optically centered. An optional `footerActionsOrder` prop (`BuilderFormActionsOrder.CancelFirst` by default, or `SubmitFirst`) sets the order of the pair in the mobile footer only; `BuilderFormActions` takes the same `order` prop and swaps the DOM order, so the tab order follows the visual one, and the header always lists Cancel first. An optional `layout` prop (`sideColumnWidth`, default `'400px'`; `columnGap`, default `'0px'`; `reserveEndColumn`, default `true`) overrides that sizing. The container SHALL hold no state of its own; all strings, disabled flags, and callbacks are host-supplied.

#### Scenario: Submit-first footer

- **WHEN** a host passes `footerActionsOrder={BuilderFormActionsOrder.SubmitFirst}`
- **THEN** the mobile footer lists the submit action before Cancel, the header still lists Cancel first, and the default (`CancelFirst`) keeps Cancel first in both

#### Scenario: Default responsive shell

- **WHEN** a host provides left content and main children without layout overrides
- **THEN** side columns span the available width below 1280px and occupy 400px from 1280px, with a matching reserved end column when metadata is absent
- **AND** the mobile body owns one scrollbar while desktop left/main columns scroll independently without moving the header
- **AND** the header and mobile footer expose one visible action pair at their respective breakpoints, independent of host utility CSS.

### Requirement: EditorLayout — header row
`EditorLayout` SHALL render a header row containing:
- A `GhostIconButton` with an `IconArrowNarrowLeft` icon on the inline-start side, labelled by `backAriaLabel` (English default `'Back'`), that calls `onBack` when clicked
- A `title` text rendered as an `h1` heading element
- An `actions` ReactNode slot on the inline-end side, rendered as-is (the host supplies the actual `GhostButton` / `PrimaryButton` instances), visible only at the `desktop` breakpoint and above
- A `role="status"` aria-live polite SR-only region that announces `labels.savingStatusLabel` (default `'Saving'`) when `isSaving` is `true` and an empty string otherwise

The back-button and title portion of the header row SHALL be visible at all viewport widths. The back arrow icon SHALL carry `rtl:scale-x-[-1]` so it mirrors in RTL layouts.

#### Scenario: Back button calls onBack
- **WHEN** a user clicks the back-arrow button in the header
- **THEN** `onBack` is called exactly once

#### Scenario: Actions slot renders host content on desktop
- **WHEN** the host passes `actions={<><GhostButton label="Cancel" /><PrimaryButton label="Save" /></>}` at ≥ desktop width
- **THEN** those two buttons appear in the header's inline-end area

#### Scenario: Saving status is announced
- **WHEN** `isSaving` transitions to `true`
- **THEN** the `role="status"` region's text becomes the `savingStatusLabel` value and screen readers announce it

#### Scenario: Back arrow mirrors in RTL
- **WHEN** `EditorLayout` renders inside a `dir="rtl"` ancestor
- **THEN** the back arrow icon visually points in the reading-direction-correct "back" direction

### Requirement: EditorLayout — mobile/tablet action bar
Below the `desktop` breakpoint, `EditorLayout` SHALL render the same `actions` content in a dedicated bar pinned to the bottom of the page, outside the scrollable body container, instead of in the header. The bar SHALL only render when `actions` is provided, and SHALL NOT overlap `leftContent`/`centerContent` — the scrollable body occupies the remaining vertical space above it via normal flex layout, not absolute/fixed positioning. Each direct child of `actions` SHALL grow to share the bar's width equally (accounting for the bar's padding and inter-button gap). The bar SHALL reverse the DOM order of `actions`' direct children, so the last child (the primary action, e.g. Save/Create) renders at the inline-start side and the first child (e.g. Cancel) renders at the inline-end side — the mirror of the header's inline-end-anchored order — using a writing-mode-aware reversal (`flex-row-reverse`) so the placement stays correct in RTL.

#### Scenario: Actions render in a bottom bar on mobile/tablet
- **WHEN** the host passes `actions` and `EditorLayout` renders below desktop width
- **THEN** the header shows only the back button and title, and the action buttons appear in a bordered bar at the bottom of the page

#### Scenario: Bottom bar does not cover content
- **WHEN** the mobile/tablet action bar is rendered
- **THEN** it occupies its own space in the layout and the scrollable body's content is never hidden underneath it

#### Scenario: No bottom bar when actions are absent
- **WHEN** `actions` is not provided
- **THEN** no bottom bar is rendered on any viewport width

#### Scenario: Primary action renders at the inline-start side
- **WHEN** the host passes `actions={<><NeutralButton label="Cancel" /><PrimaryButton label="Save" /></>}` and `EditorLayout` renders below desktop width
- **THEN** the Save button appears at the inline-start side of the bottom bar and the Cancel button appears at the inline-end side

### Requirement: EditorLayout — two-column responsive body
`EditorLayout` SHALL render its body as a two-column layout on desktop and a single stacked column on mobile:

- **Desktop** (≥ `desktop` breakpoint): `leftContent` occupies a fixed 400 px column on the inline-start side; `centerContent` (when provided) occupies the remaining `flex-1` space, separated by a `border-e` divider. The body container is `overflow-hidden` and each column scrolls independently through its own `overflow-y-auto`.
- **Mobile** (below `desktop` breakpoint): `leftContent` renders first (top), `centerContent` renders below it; both span full width. The body container is a single scrollable column.
- When `centerContent` is absent or `undefined`, `leftContent` expands to full width at all viewport sizes.

#### Scenario: Two columns on desktop
- **WHEN** `EditorLayout` renders with both `leftContent` and `centerContent` at ≥ desktop width
- **THEN** the two panels appear side by side, separated by a vertical divider

#### Scenario: Single column on mobile
- **WHEN** `EditorLayout` renders with both `leftContent` and `centerContent` at < desktop width
- **THEN** the two panels stack vertically, `leftContent` on top

#### Scenario: Single-panel mode
- **WHEN** `centerContent` is absent
- **THEN** `leftContent` fills the full available width at all viewport sizes

### Requirement: EditorLayout — optional host side panel

`EditorLayout` SHALL accept an optional `rightContent?: ReactNode`, and `EntityEditor` SHALL provide it from its `asideData` section (see "EntityEditor — the standard entity editor layout"). When it is omitted, the layout SHALL be exactly the existing two-column layout. When it is provided, the library SHALL render it verbatim in a plain column wrapper (no landmark role of its own, like the other columns), with no knowledge of what it contains; the host owns the content and its inner spacing.

On desktop the panel SHALL be a third column at the inline end, below the header row, with its own vertical scroll and a divider on its inline-start edge drawn with a logical border (`border-s`). Its width SHALL be a fixed `400px`, not configurable. The divider color SHALL reuse `styles.colors.sidebarBorderColor`, so no separate color override exists. On mobile and tablet the panel SHALL be stacked after the other content. The panel SHALL use logical direction utilities only.

#### Scenario: No panel keeps the two-column layout
- **WHEN** a host renders `EditorLayout` or `EntityEditor` without `rightContent`
- **THEN** no side column is rendered and the layout is unchanged

#### Scenario: Host content is rendered in a side panel after the columns
- **WHEN** a host passes `rightContent={<QualityCheck />}`
- **THEN** `<QualityCheck />` renders in a column that follows the left and right columns in the DOM

### Requirement: EditorSection — visual section wrapper
`EditorSection` SHALL render a bordered/card visual region with:
- An optional `title` string rendered as a section heading
- `children` rendered verbatim inside the card body
- Optional `styles?: EditorSectionStyles` for color/typography overrides (following the same `buildCssVars` pattern as other libs)

`EditorSection` SHALL own no state and contain no interactive controls of its own.

#### Scenario: Title renders when provided
- **WHEN** `<EditorSection title="Metadata">…</EditorSection>` renders
- **THEN** the heading "Metadata" appears above the children content

#### Scenario: No title renders when absent
- **WHEN** `<EditorSection>…</EditorSection>` renders without a `title`
- **THEN** no heading element appears and only the children are visible

### Requirement: AddAvatar delegates file selection to the host
`AddAvatar` SHALL render an avatar preview box, an "Add avatar" button, and a format/size caption. It SHALL NOT open a file picker or file manager itself: clicking the button SHALL call the host-supplied `onAddAvatarClick` prop, and the host SHALL report the picked file back through its own state (e.g. `onChange({ iconUrl })` on the surrounding form). When `avatarUrl` is set it fills the preview box instead of the placeholder photo icon; the "Add avatar" button remains visible so the user can replace it.

#### Scenario: Add avatar button delegates to the host
- **WHEN** a user clicks the "Add avatar" button
- **THEN** `AddAvatar` calls `onAddAvatarClick` and does not open any file picker of its own

#### Scenario: Preview box shows the host-resolved URL
- **WHEN** the host passes a non-empty `avatarUrl`
- **THEN** the avatar preview box renders that URL instead of the placeholder photo icon

### Requirement: AvatarPickerModal is host-wired
`AvatarPickerModal` SHALL render the host-supplied `FileManagerModal` component restricted to a single image attachment up to `maxFileSizeBytes`, with `allowedMimeTypes` and `bucket` supplied by the host. It SHALL NOT import a file-manager implementation, talk to a backend, or resolve a storage identifier itself; `onAttach` hands the picked file to the host, which resolves it to a DIAL resource URL and closes the modal. All strings SHALL be pre-translated through `labels`.

#### Scenario: Host handles a selected image

- **WHEN** the supplied file manager reports a selected image within the host-provided restrictions
- **THEN** the modal forwards the attachment to the host callback, and the host owns URL resolution and closing the modal.

### Requirement: Shared general creation form fields
`libs/builder-form` SHALL export a controlled presentation component (`DeploymentCreationForm`) providing the
field set common to Quick App and Toolset creation: avatar, name, description, version, and
topics. The component SHALL accept the current field values, field-level errors, and an
`onChange` callback as props, and SHALL NOT hold its own copy of field state, call any
network API, or trigger submission. The component SHALL NOT render an Intro field.

`DeploymentCreationFormFieldErrors` SHALL carry optional `name`, `version` and `description`
messages, already translated by the host. Each one SHALL render inline under its field
through the kit field's `error`/`invalid` props.

#### Scenario: Component renders all shared fields
- **WHEN** a host app renders the shared component with a set of values
- **THEN** it displays the avatar picker plus inputs for name, description, version, and
  topics reflecting those values

#### Scenario: Description error renders under the description field
- **WHEN** the host passes `errors.description`
- **THEN** the Description textarea is marked invalid and shows that message beneath it

### Requirement: Avatar field delegates file selection to the host
The icon/avatar field of `DeploymentCreationForm` SHALL render `AddAvatar` — a preview
box plus an "Add avatar" button, exported from the same package — instead of a plain URL text input. The library SHALL NOT open
a file picker or file manager itself: clicking the button SHALL call the host-supplied
`onAddAvatarClick` prop, and the host SHALL report the picked file back through
`onChange({ iconUrl })`. The avatar preview box SHALL render `iconPreviewUrl`, a separate
host-supplied prop — the host resolves this from `values.iconUrl` (which MAY be a DIAL file id
rather than a directly displayable URL); the library itself SHALL NOT resolve storage
identifiers.

#### Scenario: Field edits are reported through onChange
- **WHEN** a user edits any shared field
- **THEN** the component calls `onChange` with a patch containing only the changed field, and
  does not mutate its own internal state

#### Scenario: Passed-in errors are surfaced per field
- **WHEN** a host app passes a field-level error for name or version
- **THEN** the component displays that error next to the corresponding field without
  performing its own validation pass

### Requirement: Shared field validation function
`libs/builder-form` SHALL export a pure `validateDeploymentCreationFields` function that
takes the shared field values and an options object, and returns field-level errors. It SHALL
return:

- a required-name error when the name is empty;
- a too-long name error (`DeploymentCreationFieldErrorCode.TooLong`) when the trimmed name is
  longer than `ENTITY_NAME_MAX_LENGTH` (256, from `@epam/ai-dial-chat-shared`);
- a name-format error (opt-in via `validateNamePattern`) when the name contains characters
  outside letters, digits, spaces, underscores, dots, and dashes (`NAME_PATTERN`);
- a control-character name error (`DeploymentCreationFieldErrorCode.ControlCharacters`) when the
  name contains a line break, tab or other control character;
- a too-long description error (`description: TooLong`) when the description is longer than
  `ENTITY_DESCRIPTION_MAX_LENGTH` (2000);
- a version-format error (opt-in via `validateVersionPattern`) for a non-empty version that
  fails the applicable version pattern.

The length and control-character checks SHALL always run. For a name, the first failing check
wins, in the order required, too long, pattern, control characters. A non-empty version never
produces a required error. The function SHALL NOT validate an `intro` field. The function SHALL
have no side effects and SHALL NOT depend on i18n, routing, or network state.

`validateVersionPattern` SHALL accept either `true` — checking the non-empty version against the
exported default `VERSION_PATTERN` — or a `RegExp`, checked instead of the default. `VERSION_PATTERN`
SHALL be the shared resource version rule (`resource-version-pattern`: one to 64 letters, digits,
underscores, dots, plus signs and hyphens, not ending with a dot, not containing `__` and not starting with `_`), taken from
`@epam/ai-dial-chat-shared` (`RESOURCE_VERSION_PATTERN`) and re-exported under this name.
`STORED_VERSION_PATTERN` SHALL be `STORED_RESOURCE_VERSION_PATTERN` from the same package, re-exported under this name, and hosts pass it as `validateVersionPattern` in edit mode so a version stored under the earlier rules is not rejected. The library
SHALL NOT export `SEMVER_VERSION_PATTERN`.

#### Scenario: Valid values produce no errors
- **WHEN** the function is called with a non-empty, correctly formatted name
- **THEN** it returns no error for name

#### Scenario: Name is required
- **WHEN** the function is called with an empty name
- **THEN** it returns a required-field error for name

#### Scenario: Name over the shared limit
- **WHEN** the function is called with a 257-character name
- **THEN** it returns a too-long error for name; a 256-character name produces no error

#### Scenario: Name with a control character
- **WHEN** the function is called with a name containing a line break
- **THEN** it returns a control-characters error for name

#### Scenario: Description over the shared limit
- **WHEN** the function is called with a 2001-character description
- **THEN** it returns a too-long error for description

#### Scenario: Default version pattern check
- **WHEN** the function is called with `validateVersionPattern: true` and a non-empty version
  containing a character outside `VERSION_PATTERN`
- **THEN** it returns a version-format error; a version following the shared rule (e.g. `abc` or
  `beta-2`) produces no error, and a version ending with a dot, containing `__`, starting with `_` or longer than 64 characters returns a
  version-format error

#### Scenario: Stricter version pattern override
- **WHEN** the function is called with `validateVersionPattern` set to a `RegExp` that only accepts
  dot-separated numeric segments and a non-empty version such as `abc`
- **THEN** it returns a version-format error; a version such as `0.0.1` or `2.0` produces no error

#### Scenario: Empty version is never flagged
- **WHEN** the function is called with `validateVersionPattern` set (either `true` or a `RegExp`)
  and an empty version
- **THEN** it returns no error for version

### Requirement: Library isolation boundary
`libs/builder-form` SHALL NOT import `react-i18next`, `@epam/ai-dial-chat-api-client`,
`apps/chat/src/server-api`, routing utilities, browser storage, feature-flag clients, file
manager/upload components, or any DIAL Core/application-specific integration detail. All
display strings SHALL be supplied by the host app through a `labels` prop; all request-body
mapping, network calls, and file-picker wiring SHALL happen in host app-level containers, not
inside the library. `AvatarPickerModal`'s file-manager component is passed in by the host as a
prop, which does not violate this boundary.

#### Scenario: No generated client or i18n imports
- **WHEN** the library's source is inspected
- **THEN** no file under `libs/builder-form/src` imports `@epam/ai-dial-chat-api-client`,
  `react-i18next`, or an application route/path constant

### Requirement: Name and description resolve to plain strings before reaching the library
`libs/builder-form` SHALL only ever receive and operate on plain string values for
the name and description fields, even though DIAL Core MAY store an entity's
`displayName`/`name` and `description` as either a plain string or a map of locale code to
translated value when the entity has localized text configured. Resolving a locale map to a
single string SHALL happen in the host app before the value is passed into the shared
component's `values` prop, consistent with the library isolation boundary (the library SHALL
NOT import i18n to perform this resolution itself). The primary Name/Description fields
represent a fixed primary content locale, not the viewer's active UI locale: the host SHALL
resolve `values.name`/`values.description` to the entity's primary locale (exact match, then
base language, then the first available value), so that editing an existing localized entity
while the UI is displayed in a different language does not silently load a translation into the
primary field and overwrite the original on save.

#### Scenario: Host resolves a localized name before prefill
- **WHEN** a host app opens the General step to edit an existing application or toolset whose
  `displayName`/`description` from DIAL Core is a locale map rather than a plain string
- **THEN** the host resolves that map to a single string for the entity's primary locale before
  passing it to `libs/builder-form`, and the library receives and displays only
  that resolved plain string, regardless of the viewer's own active UI language

### Requirement: Editable additional-locale entries for name and description
`libs/builder-form` SHALL export a `DeploymentLocalesField` component and an
`otherLocales` array field on `DeploymentCreationFormValues`, allowing a host app to present a
summary of which additional locales have translated name/description values and to open a popup
for adding, editing, and deleting per-locale name/description entries (language, name,
description) alongside the single active-locale name/description fields. The component SHALL
follow the same controlled, host-supplied-labels pattern as the rest of the shared form: it
SHALL NOT hold authoritative state beyond the open/closed popup, SHALL report changes to
`otherLocales` through `onChange`, and SHALL NOT itself call any network API or persist
anything — composing the entered locale entries back into a DIAL Core locale map for saving is
the host app's responsibility. The link that opens the popup SHALL show the host-supplied
`labels.addLabel` (e.g. "Add locales") while `otherLocales` is empty, and switch to
`labels.editLabel` (e.g. "Edit locales") once at least one entry exists.

A **retained** entry is an entry in `value` whose `language` is not the `code` of any
`availableLocaleOptions` item — typically a translation stored under a code the host no longer
configures. Retained entries SHALL be derived by the component from `value`; the host SHALL NOT
have to pass them separately. A retained entry SHALL be rendered like any other row, with its
language select listing that entry's own code (labelled through `formatLocaleLabel`) as the
selected option in addition to `availableLocaleOptions`; the author MAY edit its name and
description, switch it to a configured language, or delete it. A retained code SHALL NOT be
listed in any other row's language select and SHALL NOT be pre-selected for a new row, so it can
be kept or removed but never newly added.

`DeploymentLocalesField` SHALL accept an optional `formatLocaleLabel?: (code: string) => string`
prop, defaulting to `code.toUpperCase()`, used to label retained codes; `DeploymentCreationForm`
and `MetadataForm` SHALL accept and forward the same prop. Labels for configured codes still come
from each option's `label`. The summary row SHALL show each entry's code uppercased
(`[DE]`, `[PT-BR]`), independent of option labels, so it stays compact when a host supplies
full language names.

`availableLocaleOptions` together with `value` SHALL govern whether the control exists at all.
`availableLocaleOptions` defaults to an empty list. When `availableLocaleOptions` is empty **and**
`value` holds no retained entry, `DeploymentLocalesField` SHALL render nothing — no summary row, no
popup-opening link. A popup with no selectable language and no existing row could never be
satisfied: every row requires both a language and a name before Save enables, so the field would
offer a control whose Save is permanently disabled. When `value` holds a retained entry the
control SHALL render even if `availableLocaleOptions` is empty, so the author can still see, edit,
or delete that translation. In every case, rendering or hiding the control SHALL NOT call
`onChange`, so `otherLocales` entries the host loaded from an existing entity — retained ones
included — survive unmodified and are written back untouched on the next save unless the author
changes them in the popup.

The popup's "Add locale" action SHALL be disabled when every `availableLocaleOptions` code is
already used by a row in the popup (retained rows do not count toward that limit), including when
`availableLocaleOptions` is empty.

Within the popup, both the per-locale language and the per-locale name SHALL be marked required
through the ui-kit `Label`'s own `required` prop (which renders the asterisk plus a visually hidden
"(required)"), the same mechanism the primary Name field in `DeploymentCreationForm` uses — not a
hand-rolled `aria-hidden` asterisk, which marks the field visually but leaves the requirement
unannounced. A new row SHALL pre-select the first configured language not already used by another
row, so a row is never seeded into the invalid state the required marker describes.

The language control SHALL be wide enough to show a full BCP-47 tag (`EN-US`, `PT-BR`) without
truncation. Below the `desktop` breakpoint the language and name controls SHALL stack to one column
rather than share a row, so widening the language control does not squeeze the name field on a
phone.

#### Scenario: Summary reflects the configured additional locales
- **WHEN** `otherLocales` contains entries for one or more locales
- **THEN** the summary row displays each entry's locale code uppercased next to the "Locales" label,
  e.g. `Locales: [FR], [UA]`, and the link to open the popup reads `labels.editLabel`

#### Scenario: Summary shows codes even when options carry language names
- **WHEN** `availableLocaleOptions` is `[{ code: 'de', label: 'Deutsch' }]` and `otherLocales`
  holds a `de` entry
- **THEN** the summary reads `Locales: [DE]`

#### Scenario: Popup-opening link reads "Add locales" before any locale exists
- **GIVEN** `availableLocaleOptions` is non-empty
- **WHEN** `otherLocales` is empty
- **THEN** the link that opens the popup shows `labels.addLabel` instead of `labels.editLabel`

#### Scenario: The whole control is absent when no language can be picked
- **WHEN** `DeploymentLocalesField` renders with an empty (or omitted) `availableLocaleOptions`
  and no retained entry in `value`
- **THEN** it renders nothing at all — no summary row and no popup-opening link — rather than a
  link onto a popup whose Save can never enable

#### Scenario: Untouched entries are written back unchanged
- **GIVEN** `otherLocales` holds entries loaded from an existing entity
- **WHEN** the field renders and the host saves without the author opening the popup
- **THEN** `onChange` is never called and those entries are written back unchanged

#### Scenario: A retained entry keeps the control visible
- **GIVEN** `availableLocaleOptions` is empty and `otherLocales` holds an `it` entry
- **WHEN** the field renders
- **THEN** the summary row `Locales: [IT]` and the `labels.editLabel` link are shown, and the
  popup's "Add locale" action is disabled

#### Scenario: A retained entry is labelled through formatLocaleLabel and cannot be re-added
- **GIVEN** `availableLocaleOptions` is `[{ code: 'de', label: 'Deutsch' }]`, `otherLocales` holds
  an `it` entry, and `formatLocaleLabel` maps `it` to `italiano`
- **WHEN** the author opens the popup and adds a row
- **THEN** the `it` row's language select shows `italiano` as selected, and the new row's select
  lists only `Deutsch`

#### Scenario: Deleting a retained entry
- **GIVEN** `otherLocales` holds a retained `it` entry
- **WHEN** the author deletes that row and saves the popup
- **THEN** `onChange` is called with an `otherLocales` array without the `it` entry, and if no
  configured option and no other entry remains the control is no longer rendered

#### Scenario: Language and name are both marked required
- **WHEN** a user opens the popup
- **THEN** each row's language and name controls are labelled as required, with the requirement
  exposed to assistive technology and not only as a visual asterisk

#### Scenario: Adding a locale entry
- **WHEN** a user opens the popup, selects a language not already used by another row, and
  fills in a name (description is optional), then saves
- **THEN** `onChange` is called with an `otherLocales` array including the new entry

#### Scenario: A language already used by another row cannot be selected again
- **WHEN** a user opens the language selector for one row
- **THEN** languages already assigned to other rows in the popup are unavailable for
  selection

#### Scenario: Deleting a locale entry
- **WHEN** a user removes a row from the popup and saves
- **THEN** `onChange` is called with an `otherLocales` array that no longer includes that entry

#### Scenario: Popup opens with one unconfigured row when no locales exist yet
- **WHEN** a user opens the "Add locale" popup while `otherLocales` is empty
- **THEN** the popup pre-seeds one row, with the first available language pre-selected and an
  empty name and description, instead of showing an empty list that requires clicking
  "Add locale" first

### Requirement: Host composes additional locales into the write payload
A host app that saves an entity SHALL compose `values.otherLocales` into the request fields DIAL
Core's write API expects for additional locale text (a `locales` array of `{language, name,
description}` entries plus a `primaryLocale` marker identifying which locale `name`/`description`
are written in) — persisting `otherLocales` is the host app's responsibility, not the library's,
omitting both fields entirely when `otherLocales` is empty so an unrelated save is byte-identical
to a save made before this feature existed. A host app that loads an existing entity SHALL
decompose a returned locale map back into `otherLocales`, excluding the primary locale's own key
since that value is already the primary Name/Description field.

#### Scenario: Saving without additional locales sends no locale fields
- **WHEN** a host app saves an entity whose `otherLocales` is empty
- **THEN** the request sent to DIAL Core's write API omits the `locales` and `primaryLocale`
  fields entirely, matching the request shape used before additional-locale support existed

#### Scenario: Loading an entity with additional locales populates the popup
- **WHEN** a host app loads an entity whose `displayName`/`description` are locale maps
- **THEN** `otherLocales` is populated with one entry per locale key present in either map,
  excluding the primary locale's own key

### Requirement: Visual composition without duplicated logic
The library SHALL render its field stack using neutral default layout classes and SHALL
accept an optional `styles` prop (`DeploymentCreationFormStyles`: `root` and `field` class names) for per-slot style overrides, without requiring host apps
to fork or duplicate the shared field/validation logic to achieve a different visual layout
around the shared fields.

#### Scenario: Host apps compose different surrounding layouts
- **WHEN** two different host containers render the shared component with different
  surrounding layout (e.g. a two-column layout with a preview panel vs. a single-column
  stacked layout)
- **THEN** both containers use the same shared component and validator without either
  reimplementing the field set

### Requirement: RTL and accessibility
`EditorLayout`, `EditorSection`, `AddAvatar`, and `BuilderFormContainer` SHALL use CSS logical properties (`padding-inline-start/end`, `margin-inline-start/end`, `border-inline-start/end`) and Tailwind logical utilities (`ps-*`, `pe-*`, `ms-*`, `me-*`, `border-s-*`, `border-e-*`) for all directional spacing. The back-arrow icons SHALL carry `aria-hidden`; their accessible names come from `GhostIconButton`'s `aria-label`. The `title` heading SHALL be an `h1`. The `actions` slot content is owned entirely by the host and is not wrapped in any additional landmark by `EditorLayout`.

#### Scenario: No physical direction Tailwind classes
- **WHEN** `libs/builder-form/src/**` is searched for `ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`, `border-l-`, `border-r-`, `text-left`, `text-right`
- **THEN** none are found (except where an explicit `rtl:` counterpart is placed alongside)

#### Scenario: Back icon is aria-hidden
- **WHEN** `EditorLayout` renders
- **THEN** the `IconArrowNarrowLeft` inside the back button carries `aria-hidden`, and the button's accessible name comes from `aria-label={backAriaLabel}`

### Requirement: Builder form back icon is a supported composition option

BuilderFormHeader and its containing public shell SHALL accept and forward optional backIcon. Undefined SHALL preserve the generic default, null SHALL omit the decorative icon, and a supplied ReactNode SHALL render without DOM interception. Existing labels/actions/styles SHALL remain compatible.

#### Scenario: A feature supplies its own back icon

- **WHEN** ScheduledTaskCreateForm supplies IconArrowNarrowLeft through the shell
- **THEN** the header renders it and preserves the existing back callback and accessible name.

#### Scenario: Legacy editors retain the default

- **WHEN** another editor does not provide backIcon
- **THEN** its header icon and navigation behavior remain unchanged.

#### Scenario: Directional defaults mirror in RTL

- **WHEN** a built-in back arrow renders under dir=rtl
- **THEN** it mirrors while preserving keyboard focus and its accessible label.

### Requirement: EntityEditor — the standard entity editor layout

`@epam/ai-dial-builder-form` SHALL export `EntityEditor`, with its props types `EntityEditorProps`, `EntityEditorLabels` and `EntityEditorStyles`. It composes `EditorLayout` into the standard entity editor.

**Header**

- A back arrow calling `onBack`.
- An `<h1>` showing `title`.
- In the `actions` slot, in this order:
  1. `extraActions`, when provided.
  2. A `NeutralButton` Cancel (`labels.cancelLabel`, default `'Cancel'`) calling `onCancel`.
  3. A `PrimaryButton` (`submitLabel`) calling `onSubmit`.
- When `hideStandardActions` is `true`, Cancel and the primary button SHALL NOT render, and only `extraActions` remain.
- The primary button and Cancel SHALL be disabled while `isSubmitting`. The primary button SHALL additionally be disabled while `isSubmitDisabled`, and while the entity loads (see "EntityEditor — loading skeleton").
- `isSubmitting` SHALL be forwarded to `EditorLayout.isSaving`.

**Left column (`leftContent`)**

- An `EditorSection` titled `metadataTitle ?? labels.metadataTitle` (default `'Metadata'`) that contains `metadata`; `metadataTitle={null}` renders the section without a heading.
- When `setup` is absent, `alert` (wrapped in `role="alert"`) renders above that section instead.
- `metadataFooter`, when provided, below that section.

**Center column (`centerContent`)**

- When `setup` is provided: `alert` (wrapped in `role="alert"`, when provided), then an `EditorSection` titled `setupTitle ?? labels.setupTitle` (default `'Setup'`) that contains `setup`.
- When `setup` is absent, `centerContent` SHALL be omitted so the left column fills the width.

**Right column (`rightContent`)**

- When `asideData` is provided, `EntityEditor` SHALL pass `rightContent` an `EditorSection` that contains `asideData`, with a heading only when `asideTitle` is set, the shared section padding, `asideSectionClassName` merged onto it and the public class `BUILDER_FORM_CLASS.asideSection`. The `<aside>` landmark is rendered by `EditorLayout` and named `labels.asideAriaLabel` (default `'Side panel'`).
- When `asideData` is absent, `rightContent` SHALL be omitted and the layout is the existing two columns.

Mobile behaviour (sections stacked, Metadata first, actions in the bottom bar) is inherited from `EditorLayout`.

`metadataSectionClassName` and `setupSectionClassName` SHALL be added to the respective section roots, so an embedding editor keeps its own public classes.

`EntityEditor` SHALL hold no state beyond the skeleton timing of `useSkeletonTiming` and SHALL NOT import i18n, routing or any host API. Every string has an English default and is overridable through props.

#### Scenario: Screenshot layout at desktop width
- **WHEN** `EntityEditor` renders with `title="Create toolset"`, `submitLabel="Create"`, a `metadata` node and a `setup` node at desktop width
- **THEN** the header shows a back button, the "Create toolset" heading, and Cancel and Create buttons at the inline end
- **AND** a "Metadata" `<h2>` section renders in the 400 px left column
- **AND** a "Setup" `<h2>` section renders in the right column

#### Scenario: Extra actions and preview mode
- **WHEN** `extraActions` holds a Preview button and `hideStandardActions` is `true`
- **THEN** only the Preview button renders in the header actions

#### Scenario: Metadata-only editor
- **WHEN** `setup` is not provided
- **THEN** no right column renders and the Metadata section spans the available width

#### Scenario: Submit disabled only by external state
- **WHEN** `isSubmitDisabled` is `false` and `isSubmitting` is `false`
- **THEN** the primary button is enabled, whatever validation state the host holds

### Requirement: EntityEditor — loading skeleton

`EntityEditor` SHALL accept `isLoading` (default `false`), `metadataSkeleton`, `setupSkeleton` and `labels.loadingLabel` (default `'Loading'`), and follow the `loading-skeletons` capability while the edited entity loads:

- Timing comes from `useSkeletonTiming(isLoading, { crossfade: true })` of `@epam/ai-dial-ui-kit`. Inside the Metadata and the Setup section, one slot holds the skeleton and the content as siblings: a `SkeletonShimmer` rendered on `showPlaceholder` with `placeholderClassName`, and a content layer rendered on `showContent` with `contentClassName`. The slot is `relative`, unpadded and laid out like the section itself (a column with the section's gap that fills the rest of it), so content renders as it would as the section's direct children and the leaving skeleton fades out over it.
- `metadata` and `setup` SHALL render only on `showContent`; an error state a host passes as content therefore appears only once the skeleton is gone.
- The Metadata section draws `metadataSkeleton` (default `<MetadataFormSkeleton />`), the Setup section `setupSkeleton` (default three `FormFieldSkeleton` inputs). The header, the section titles, Back, Cancel, `extraActions`, `alert`, `metadataFooter` and `asideData` stay real and usable; the primary button SHALL be disabled until `showContent`.
- Only the Metadata shimmer carries `labels.loadingLabel`, and only while `showSkeleton`, so one load is announced once and a fast load is not announced.

`MetadataFormSkeleton` (`fields`, default every `MetadataField`) draws placeholders shaped like `MetadataForm`'s fields: label bars and input-shaped bars with the same rows, gaps and column ratios. Its `hasLocales` (default `true`) SHALL drop only the Locales row when `false`; a host whose `availableLocaleOptions` is empty passes `false`, because `DeploymentLocalesField` then renders nothing for an entity without saved locales. `FormFieldSkeleton` draws one field — a label bar (`hasLabel`, default `true`) above a control bar sized for `FormFieldSkeletonControl.Input` (40 px), `Textarea` (120 px) or `Editor` (the height `MARKDOWN_EDITOR_FILL_HEIGHT_CLASS_NAME` gives a markdown editor). Bars use `Skeleton`, `SkeletonTone`, `SKELETON_BAR_HEIGHT`, `SKELETON_SHORT_BAR_WIDTH` and `SKELETON_BAR_CLASS_NAME`; the control heights are the kit controls' own, and neither component draws a shimmer. `FormControlSkeletonFallback` (`control`, default `Editor`; `loadingLabel`, default `'Loading editor'`) is a `Suspense` fallback for a lazily loaded control: one `SkeletonShimmer` around a label-less `FormFieldSkeleton`, timed by `useSkeletonTiming(true)`, whose minimum display time cannot apply because the fallback unmounts when its chunk resolves.

#### Scenario: Header stays live while the entity loads
- **WHEN** `EntityEditor` renders with `isLoading`
- **THEN** the title, the section titles, Back and Cancel are rendered and usable, both sections are `aria-busy`, `metadata` and `setup` are absent, and the primary button is disabled

#### Scenario: The load is announced once after the delay
- **WHEN** loading lasts `SKELETON_DELAY_MS`
- **THEN** `labels.loadingLabel` appears in one status region that was mounted before it

#### Scenario: Content follows the minimum display time
- **GIVEN** the skeleton has been drawn
- **WHEN** `isLoading` turns `false`
- **THEN** `metadata` and `setup` appear only once `SKELETON_MIN_DURATION_MS` has passed, the announcement is cleared and the primary button is enabled

#### Scenario: No Locales row is drawn for a deployment without locales
- **WHEN** a host with an empty `availableLocaleOptions` passes `<MetadataFormSkeleton hasLocales={false} />` as `metadataSkeleton`
- **THEN** the skeleton draws every default row except Locales, the same rows `MetadataForm` then renders

### Requirement: MetadataForm — shared Metadata field set with field visibility

`@epam/ai-dial-builder-form` SHALL export `MetadataForm`, with `MetadataFormProps`, `MetadataFormLabels` and the string enum `MetadataField` (members `Avatar`, `Name`, `Version`, `Description`, `Locales`, `Tags`).

`MetadataForm` renders `DeploymentCreationForm` plus `AvatarPickerModal`. It takes `values`, `errors`, `onChange`, `onNameBlur`, `onVersionBlur`, `availableLocaleOptions`, and `labels` with optional `form` and `avatarPicker` groups.

The avatar picker is configured by one optional `avatarPicker` prop (`MetadataFormAvatarPicker`), whose fields are all host-injected: `bucket`, `FileManagerModal`, `resolveIconUrl` (preview URL for the current icon), `resolveAttachedIconUrl(result: AttachResult) => string | undefined` (the icon URL for a picked file), `allowedMimeTypes` and `maxFileSizeBytes`. The lib SHALL NOT build DIAL storage paths or import `@epam/ai-dial-chat-hooks`; turning a picked file into a URL is the host's job.

It adds the following props:

- `fields?: MetadataField[]`. The default is all six fields. The fields render in the fixed order Avatar, Name + Version (side by side), Description, Locales, Tags. A field absent from `fields` SHALL NOT render. When Version is absent, Name takes the full row.
- `isNameReadOnly?: boolean`, which renders Name disabled.
- `nameReadOnlyTooltip?: string`, the tooltip over Name while `isNameReadOnly` is set. When it is omitted, the tooltip shows the field value.
- `nameCaption?: string`, helper text under Name.
- `isDescriptionRequired?: boolean`, which marks Description required.
- `errors.description?: string`.
- `renderDescription?: (textarea: ReactNode, fieldId: string) => ReactNode`, which wraps the Description textarea (for example in a label row with an AI refine action). When it is set, the textarea SHALL render without its own label, and the wrapper labels the control whose id is `fieldId`.

The Avatar field SHALL render only when `fields` includes `MetadataField.Avatar` and `avatarPicker` is provided. When `resolveAttachedIconUrl` returns `undefined`, the icon SHALL stay unchanged.

`DeploymentCreationForm` SHALL accept the same `fields`, `isNameReadOnly`, `nameReadOnlyTooltip`, `nameCaption`, `isDescriptionRequired` and `renderDescription` options, and SHALL extend `DeploymentCreationFormFieldErrors` with `description?`. On an error transition, focus-first-invalid SHALL consider Name, then Version, then Description.

The default Tags placeholder SHALL be `'Add tags, comma separated'`.

#### Scenario: Prompt-style metadata
- **WHEN** `MetadataForm` renders with `fields={[MetadataField.Name, MetadataField.Description]}` and no `avatarPicker`
- **THEN** only Name and Description render, Name spans the full row, and no avatar, version, locales or tags controls exist in the DOM

#### Scenario: Default renders the full screenshot field set
- **WHEN** `MetadataForm` renders without `fields`
- **THEN** Avatar ("Add avatar", "PNG, JPG or SVG (max 1 MB)"), Name* with Version on the same row, Description, Locales and Tags ("Add tags, comma separated") render in that order

#### Scenario: Picked avatar is resolved by the host
- **WHEN** the user picks a file in the avatar picker and `avatarPicker.resolveAttachedIconUrl` returns `'files/b/icon.png'`
- **THEN** `onChange({ iconUrl: 'files/b/icon.png' })` is called and the picker closes

#### Scenario: Host wraps the Description field
- **WHEN** `MetadataForm` renders with `renderDescription` returning a label for `fieldId`, a Refine button and the textarea
- **THEN** the textarea is named by the host label, the Refine button renders beside it, and the default Description label does not render

#### Scenario: Description error receives focus when it is the only invalid field
- **WHEN** `errors` changes from empty to `{ description: 'Description is required' }`
- **THEN** focus moves to the Description textarea

### Requirement: useMetadataForm — headless metadata state

`@epam/ai-dial-builder-form` SHALL export `useMetadataForm({ initialValues, validationOptions, reseedKey? })`. It returns:

- `values` and `setValues(patch)`.
- `touched` and `markTouched(field)`.
- `errorCodes`: the full result of `validateDeploymentCreationFields(values, validationOptions)`.
- `visibleErrorCodes`: only the touched fields, or every field once `attemptSubmit()` has been called. A `TooLong` or `ControlCharacters` code is visible immediately, without a touch; only a `Required` or `InvalidFormat` code waits for touch or submit.
- `attemptSubmit(): boolean`: marks every field touched and returns whether `errorCodes` is empty.
- `isDirty` and `reset(values?)`, which re-seeds from the given values or, when omitted, from the latest `initialValues`.

`initialValues` SHALL seed `values` once per `reseedKey`, so a host re-render never overwrites edits. The hook SHALL also return `submitAttemptCount`, incremented on every `attemptSubmit()`.

`DeploymentCreationForm` and `MetadataForm` SHALL accept `focusRequestKey?: number`. When it is set, focus SHALL move to the first invalid field each time the key changes, and SHALL NOT move when errors appear for any other reason (for example on blur). When it is unset, focus moves when errors first appear, as before. The hook SHALL return error codes, not messages. All returned callbacks SHALL be referentially stable (`useCallback`), and the returned object SHALL be memoised.

#### Scenario: Errors surface only for touched fields until submit
- **WHEN** Name is empty, untouched, and `attemptSubmit` has not been called
- **THEN** `visibleErrorCodes.name` is undefined while `errorCodes.name` is `DeploymentCreationFieldErrorCode.Required`
- **AND** after `attemptSubmit()` returns `false`, `visibleErrorCodes.name` equals `Required`

#### Scenario: Re-render does not overwrite edits
- **WHEN** the host re-renders with a new `initialValues` object but the same `reseedKey` after the user typed a name
- **THEN** `values.name` keeps the typed value

#### Scenario: A blur-time error does not pull focus back
- **WHEN** `MetadataForm` renders with `focusRequestKey={metadata.submitAttemptCount}` and the user leaves an invalid Name for Version
- **THEN** the Name error appears and focus stays in Version

#### Scenario: Validation options are respected
- **WHEN** the hook is configured with `validateVersionPattern: true` and the version is `1.0.`
- **THEN** `errorCodes.version` is the invalid-version code

### Requirement: Shared default deployment version
`@epam/ai-dial-builder-form` SHALL export `DEFAULT_DEPLOYMENT_VERSION`, the string `'1.0.0'`, from `libs/builder-form/src/index.ts`, defined next to `VERSION_PATTERN` in `libs/builder-form/src/utils/validate-deployment-creation-fields.ts`. It is the single frontend source for the Version value a deployment create form opens with, and it SHALL satisfy `VERSION_PATTERN`. The library SHALL NOT apply it on its own: `useMetadataForm`, `MetadataForm` and `validateDeploymentCreationFields` keep using the values the host passes, and a host opts in by seeding its create-mode values with the constant.

#### Scenario: Constant is exported and SemVer-valid
- **WHEN** a consumer writes `import { DEFAULT_DEPLOYMENT_VERSION, VERSION_PATTERN } from '@epam/ai-dial-builder-form'`
- **THEN** `DEFAULT_DEPLOYMENT_VERSION` equals `'1.0.0'` and `validateDeploymentCreationFields` with `validateVersionPattern: true` returns no version error for it

#### Scenario: The library does not inject the default
- **WHEN** `useMetadataForm` is seeded with `version: ''`
- **THEN** the Version field renders empty; the library does not substitute `DEFAULT_DEPLOYMENT_VERSION`

### Requirement: EditorLayout — resizable left column
`EditorLayout` SHALL accept an optional host-controlled prop `resizableLeftColumn?: { width: number; onWidthChange: (width: number) => void; defaultWidth?: number; minWidth?: number; maxWidth?: number }` plus `labels.resizeHandleLabel` and `labels.resizeHandleTooltip`, which make the left column resizable on desktop. `EntityEditor` SHALL forward them. When `resizableLeftColumn` is omitted, or `centerContent` is absent, the layout SHALL be exactly the existing fixed 400 px layout and no handle SHALL render.

When enabled, at and above the `desktop` breakpoint the library SHALL render a handle between the left and center columns, and below it the handle SHALL NOT be rendered (the columns stack). The left column width SHALL be `width` clamped to `[minWidth, maxWidth]` (defaults 280 and 640 px) and additionally to the container width minus a 360 px minimum for the center column. The center column SHALL fill the remainder and SHALL NOT cause horizontal scroll. The library SHALL hold only transient pointer-drag state; it SHALL NOT read or write storage, import i18n, or know where the width comes from. During a drag it SHALL call `onWidthChange` with the clamped width on each move.

The handle SHALL:
- have `role="separator"`, `aria-orientation="vertical"`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax`, an `aria-label` from `labels.resizeHandleLabel`, and `tabIndex={0}`;
- have an 8 px wide hit area with a thin visible line, drawn with logical properties only;
- be keyboard operable: the arrow keys change the width by 16 px (the key pointing toward the inline end widens the column, mirrored under `dir="rtl"`), and Home and End jump to min and max;
- reset to `defaultWidth` (default 400) on double-click;
- use pointer capture so a drag continues outside the handle, and suppress text selection while dragging;
- show, once the pointer has rested on it for more than 1 s, an accent-colored line, a `col-resize` cursor and a `labels.resizeHandleTooltip` tooltip; show the active accent color while pressed and keep the accent line while dragging.

Drag direction SHALL follow the inline axis: dragging toward the inline end widens the left column in both LTR and RTL.

#### Scenario: Dragging resizes live
- **WHEN** the user presses the handle at desktop width and moves the pointer 100 px toward the inline end
- **THEN** `onWidthChange` is called with a width 100 px larger, clamped to the limits, and the center column shrinks without horizontal scroll

#### Scenario: Width is clamped
- **WHEN** the pointer is dragged beyond `minWidth` or `maxWidth`
- **THEN** the left column stops at the limit and `aria-valuenow` equals that limit

#### Scenario: Keyboard resize
- **WHEN** the handle is focused and the user presses the arrow key pointing toward the inline end
- **THEN** the width grows by 16 px; under `dir="rtl"` the opposite physical key does so

#### Scenario: Double-click resets
- **WHEN** the user double-clicks the handle
- **THEN** `onWidthChange` is called with `defaultWidth`

#### Scenario: No handle below desktop
- **WHEN** the viewport is below the `desktop` breakpoint
- **THEN** no separator is rendered and the columns stack as before

#### Scenario: Opt-out keeps the existing layout
- **WHEN** `resizableLeftColumn` is not passed
- **THEN** the left column is a fixed 400 px and no separator is rendered

### Requirement: MetadataForm can render the Version field read-only
`MetadataForm` (`libs/builder-form/src/components/MetadataForm/MetadataForm.tsx`) SHALL accept `isVersionReadOnly?: boolean` (default `false`) and `versionReadOnlyTooltip?: string`, declared on `MetadataFormProps` in `libs/builder-form/src/models/metadata-form-props.ts`. They mirror `isNameReadOnly` / `nameReadOnlyTooltip`:

- the Version input renders with the native `readOnly` attribute, so it stays focusable and assistive tech announces it as read-only (unlike Name, which `isNameReadOnly` renders disabled);
- the tooltip is passed to the kit `Input` as `tooltipText`;
- typing reports no `onChange`, and `onVersionBlur` is not called.

Both props are forwarded unchanged to `DeploymentCreationForm` (`libs/builder-form/src/models/deployment-creation-form.ts`), which owns the default.

The tooltip default is the English `'The version is changed with "Save as new version"'`. The lib reads no i18n, and the host passes the translated string. RTL impact: none beyond the existing field, since the tooltip placement uses logical sides.

#### Scenario: Read-only version
- **WHEN** `MetadataForm` renders with `isVersionReadOnly`
- **THEN** the Version input is read-only, keeps its value, and fires no `onChange` on typing

#### Scenario: Default is editable
- **WHEN** `isVersionReadOnly` is omitted
- **THEN** the Version input is editable, as before

### Requirement: MetadataForm generates an icon through a host callback

`MetadataFormProps` SHALL accept an optional `avatarGeneration` (type `MetadataFormAvatarGeneration`, exported from the package): `{ onGenerate: IconGenerationCallback; isDisabled?: boolean; labels?: MetadataFormAvatarGenerationLabels }`, where `IconGenerationCallback` is `(values: DeploymentCreationFormValues, signal: AbortSignal) => Promise<string>` and resolves with the icon reference to store. When set, the Avatar field SHALL render, beside the existing "Add avatar" control and without changing its behavior, a kit button with a sparkle icon. Activating it SHALL call `onGenerate` with the form's current values and apply the resolved reference through the form's own `onChange({ iconUrl })`, exactly as a picked file is applied, so nothing is saved until the author saves. The form SHALL own the request state: a spinner, the pending label and `aria-busy` on the avatar preview while pending; after a failure an error text referenced by the button's `aria-describedby` and an unchanged icon; after a success an announcement through a kit live region that is mounted before its text. A new request SHALL supersede a running one, and unmounting the form, removing `avatarGeneration` or setting `isDisabled` (for example when the editor starts saving) SHALL cancel it and drop its result, so a late icon never changes a form that is being saved. The button SHALL be disabled while the Name is blank, while `isDisabled` is set, and while a request runs. Labels default to 'Generate icon', 'Generating icon', 'Could not generate the icon. Please try again.' and 'Icon generated'. When the prop is omitted nothing changes. The library SHALL contain no endpoint, model, storage, i18n or feature-flag knowledge, and the action SHALL use logical (RTL-safe) spacing and the kit `stroke` constant on its icon.

`AddAvatar` (`action`) and `DeploymentCreationForm` (`avatarAction`) stay presentational and take the resulting `AddAvatarAction` (`label`, `onClick`, `isPending`, `pendingLabel`, `isDisabled`, `errorMessage`, `statusAnnouncement`). The action renders only when the Avatar field itself renders (that is, when `avatarPicker` is set and `fields` includes `Avatar`).

#### Scenario: Generated icon is applied

- **WHEN** the host passes `avatarGeneration` and the author activates "Generate icon"
- **THEN** `onGenerate` receives the current values, and the resolved reference is applied through `onChange({ iconUrl })` with the success announced

#### Scenario: Pending

- **WHEN** a request is running
- **THEN** the button shows a spinner and "Generating icon" and cannot be activated, while the avatar picker stays usable

#### Scenario: Failure keeps the icon

- **WHEN** `onGenerate` rejects
- **THEN** the icon is unchanged and the error text renders, referenced by the button's `aria-describedby`

#### Scenario: Blank Name

- **WHEN** the Name is blank
- **THEN** the button is disabled

#### Scenario: Cancelled on unmount

- **WHEN** the form unmounts, the host removes `avatarGeneration`, or the host sets `isDisabled` because Save started, while a request runs
- **THEN** the request's signal is aborted and its result is not applied

#### Scenario: No Avatar field

- **WHEN** `avatarGeneration` is passed but `avatarPicker` is not set, or `fields` excludes `Avatar`
- **THEN** no action renders

#### Scenario: Omitted

- **WHEN** `avatarGeneration` is not passed
- **THEN** the Avatar field renders exactly as before
