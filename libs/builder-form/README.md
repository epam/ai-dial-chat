# @epam/ai-dial-builder-form

## Overview

Presentational building blocks shared by DIAL's builder/editor form pages — the surfaces where a user composes or edits an entity (a scheduled task, a deployment, a toolset, a prompt, a skill) through a titled page with a back control and save/cancel actions. The package provides:

- `BuilderFormContainer` — a full-height form page shell with fixed chrome and a responsive, scroll-owning three-column body;
- `EditorLayout` and `EditorSection` — a two-column editor shell with a header row and a bordered card wrapper for named field groups;
- `AddAvatar` and `AvatarPickerModal` — the avatar preview control and the host-wired file-manager modal behind it;
- `DeploymentCreationForm`, `DeploymentLocalesField`, and `validateDeploymentCreationFields` — the shared General-step field set (avatar, name, description, version, topics, per-locale translations) and its validation;
- `EntityEditor`, `MetadataForm`, and `useMetadataForm` — the standard entity editor page (header, Metadata column, Setup column), the Metadata field set with its avatar picker, and the headless state that decides when a metadata error shows.

Extracting these blocks keeps every builder page visually identical and lets a single fix reach all of them. Quick Apps, Toolsets, and other deployment kinds all open with the same first step — identify the thing being created — so the field order, validation rules, and the "Add locale" popup are owned once instead of drifting apart between editors.

Like every other lib in this workspace, it owns markup, layout, and interaction only: all user-visible strings, values, disabled states, and callbacks are supplied by the consuming app or lib through props. It holds no state of its own and has no knowledge of routing, i18n, feature flags, storage, or any backend API. Validation is split the same way — `validateDeploymentCreationFields` returns untranslated `DeploymentCreationFieldErrorCode` values, and the host maps those codes to messages in its own locale.

Use it when building a form page shell or a shared editor field set: wire up i18n, data fetching, and form state at the app level, then render these components with the resolved strings and handlers.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-builder-form": "*"
  }
}
```

Import the stylesheet once in the consuming app:

```ts
import '@epam/ai-dial-builder-form/styles.css';
```

## Peer Dependencies

- `react` `^19.2.8`
- `@epam/ai-dial-chat-shared` `*`
- `@epam/ai-dial-ui-kit` `^0.17.10`

## Components

### BuilderFormContainer

The whole builder form page shell — full height, non-scrolling, with the page background applied. Its body owns scrolling so the header and mobile action footer remain fixed.

It renders the header itself: a back control, the title, and a cancel/submit action pair, where submit is the primary action and both actions disable independently (e.g. submit disabled while required fields are empty, cancel disabled while a submission is in flight). Its responsive vertical and inline padding matches the scheduled-task detail header. Header styling is forwarded through `styles.header`.

The action pair is placed per breakpoint: in the header at the desktop breakpoint, and in a sticky footer pinned over the bottom of the scrolling form at mobile widths, so it stays thumb-reachable while the form scrolls. Both copies render the same actions from the same props — exactly one is visible (and in the tab order) at any width. The footer paints the page background and an elevation shadow (`shadow-sm`, from `--shadow-sm`) so scrolled content never shows through it, and its two actions split the row equally. At mobile the header row — back control and title — reads as the first row of the form rather than a page bar: its divider is drawn above the row (under the app shell's floating header) instead of below it.

`footerActionsOrder` (`BuilderFormActionsOrder.CancelFirst` by default) sets the order of the mobile footer pair; `BuilderFormActionsOrder.SubmitFirst` puts Submit before Cancel there, while the desktop header always lists Cancel first.

`isSubmitDisabled` covers both "not ready yet" and "already submitting", so it cannot on its own tell a user which of the two is happening. `isSubmitting` supplies the difference: it puts a spinner in the submit button, sets `aria-busy` on it, and announces `labels.submittingLabel` (default `'Submitting'`) through the header's `role="status"` region. The button's accessible name stays `labels.submitButtonLabel` throughout — the spinner is `aria-hidden`. Set both flags while a submit is in flight.

Below the header it lays out a three-column body: `left`, the main column (`children`), and `metadata`. On mobile the stacked body is the single vertical scroll container. On desktop the body is a non-wrapping clipped row and each populated column owns its vertical overflow, matching `EditorLayout`; the page root and header never scroll. Side columns are full width on mobile and a fixed 400px on desktop, with the main column taking the rest. Supplying `left` without `metadata` reserves an empty end column of the same width, so the main column stays optically centered. Column content carries its own padding, borders, and `flex-1`.

The `styles.cssVars` escape hatch sets arbitrary CSS custom properties on the root, so vars read anywhere inside the form cascade from one place.

```tsx
import { BuilderFormContainer } from '@epam/ai-dial-builder-form';

<BuilderFormContainer
  labels={{
    title: 'New task',
    backButtonLabel: 'Back',
    cancelButtonLabel: 'Cancel',
    submitButtonLabel: 'Save',
    submittingLabel: 'Saving',
  }}
  onBack={() => {}}
  onCancel={() => {}}
  onSubmit={() => {}}
  isCancelDisabled={isSubmitting}
  isSubmitDisabled={!isValid || isSubmitting}
  isSubmitting={isSubmitting}
  styles={{
    colors: { background: 'var(--bg-layer-base)' },
    header: { typography: { fontClassName: 'dial-h1-text' } },
    cssVars,
  }}
  left={<section className="flex flex-1 flex-col px-8 py-6">{fields}</section>}
  metadata={<aside className="flex flex-1 flex-col px-8 py-6">{summary}</aside>}
>
  <section className="flex flex-1 flex-col px-8 py-6">{editor}</section>
</BuilderFormContainer>;
```

`BuilderFormContainer`'s header is configured through `labels` (typed `BuilderFormHeaderLabels`) and styled through `styles.header` (typed `BuilderFormHeaderStyles`, holding `BuilderFormHeaderColors` and `BuilderFormHeaderTypography`). All four are exported for consumers building those objects. The header and body components themselves are internal to the container.

`backIcon` is optional: omit it for the generic mirrored arrow, pass `null` to
omit the decorative icon, or provide a `ReactNode`. Its accessible label and
callback remain the header's own contract.

### EditorLayout

Full-height editor shell with a header and a responsive two-column body (three with the optional `rightContent`). On desktop, `actions` render at the end of the header row. On mobile/tablet, `actions` instead render in a bordered bar pinned to the bottom of the page, outside the scrollable body, so they never overlap `leftContent`/`centerContent`; each button grows to share the bar's width equally, and the primary action (the last child, e.g. Save/Create) is placed on the inline-start side with Cancel on the inline-end side — the reverse of the header's order.

```tsx
import { EditorLayout } from '@epam/ai-dial-builder-form';
import { GhostButton, PrimaryButton } from '@epam/ai-dial-ui-kit';

<EditorLayout
  title="New Toolset"
  onBack={handleBack}
  backAriaLabel="Back to toolsets"
  actions={
    <>
      <GhostButton label="Cancel" onClick={handleCancel} />
      <PrimaryButton label="Save" onClick={handleSave} />
    </>
  }
  isSaving={isSubmitting}
  labels={{ savingStatusLabel: 'Saving' }}
  leftContent={<MetadataSection />}
  centerContent={<SetupSection />}
/>;
```

**Props**

| Prop                  | Type                  | Required | Default  | Description                                                                                                                                      |
| --------------------- | --------------------- | -------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `title`               | `string`              | ✓        | —        | Heading text rendered as `<h1>` in the header row.                                                                                               |
| `onBack`              | `() => void`          | ✓        | —        | Called when the back-arrow button is clicked.                                                                                                    |
| `backAriaLabel`       | `string`              |          | `'Back'` | Accessible label for the back-arrow button.                                                                                                      |
| `actions`             | `ReactNode`           |          | —        | Cancel + Save buttons. Rendered inline-end in the header on desktop, or in a pinned bottom bar on mobile/tablet.                                 |
| `leftContent`         | `ReactNode`           |          | —        | Left column (Metadata).                                                                                                                          |
| `centerContent`       | `ReactNode`           |          | —        | Center column (Setup). When absent, left content fills full width.                                                                               |
| `rightContent`        | `ReactNode`           |          | —        | Host-rendered side panel in an extra column at the inline end, below the header (stacked after the content on mobile/tablet). Rendered verbatim. |
| `resizableLeftColumn` | `ResizableLeftColumn` |          | —        | Makes the left column resizable on desktop (needs `centerContent`); see below.                                                                   |
| `isSaving`            | `boolean`             |          | `false`  | When `true`, announces `savingStatusLabel` via `aria-live`.                                                                                      |
| `labels`              | `EditorLayoutLabels`  |          | —        | Text overrides with English defaults.                                                                                                            |
| `styles`              | `EditorLayoutStyles`  |          | —        | CSS custom property overrides.                                                                                                                   |
| `dir`                 | `'ltr' \| 'rtl'`      |          | —        | Explicit direction override forwarded to the root element.                                                                                       |

When `centerContent` is omitted, `leftContent` expands to full width at all viewport sizes.

#### Resizable left column

Pass `resizableLeftColumn` to put a draggable `role="separator"` handle between the left and center columns on desktop (it is not rendered below the `desktop` breakpoint, where the columns stack). The host owns the width; the lib only reports changes. ai-dial-chat keeps it in component state and does not persist it, so each editor open starts at the default.

| Field           | Type                      | Required | Default | Description                                                       |
| --------------- | ------------------------- | -------- | ------- | ----------------------------------------------------------------- |
| `width`         | `number`                  | ✓        | —       | Current left column width in px.                                  |
| `onWidthChange` | `(width: number) => void` | ✓        | —       | Called with the clamped width on drag, key press or double-click. |
| `defaultWidth`  | `number`                  |          | `400`   | Width restored by a double-click.                                 |
| `minWidth`      | `number`                  |          | `280`   | Smallest width in px.                                             |
| `maxWidth`      | `number`                  |          | `640`   | Largest width in px; the center column also keeps at least 360px. |

The handle is keyboard operable (arrow keys change the width by 16px, mirrored in RTL; Home and End jump to the limits) and takes its accessible name and tooltip from `labels.resizeHandleLabel` (`'Resize columns'`) and `labels.resizeHandleTooltip` (`'Drag to resize'`).

```tsx
const [width, setWidth] = useState(400);

<EditorLayout
  title="Edit app"
  onBack={handleBack}
  leftContent={<Metadata />}
  centerContent={<Setup />}
  resizableLeftColumn={{ width, onWidthChange: setWidth }}
/>;
```

### EditorSection

Bordered card wrapper for a named group of form fields.

```tsx
import { EditorSection } from '@epam/ai-dial-builder-form';

<EditorSection title="Metadata">
  <NameField />
  <DescriptionField />
</EditorSection>;
```

**Props**

| Prop        | Type                  | Required | Default | Description                                                                                          |
| ----------- | --------------------- | -------- | ------- | ---------------------------------------------------------------------------------------------------- |
| `title`     | `string`              |          | —       | Optional heading rendered above the section body; it also names the `<section>` (`aria-labelledby`). |
| `children`  | `ReactNode`           |          | —       | Section body content.                                                                                |
| `styles`    | `EditorSectionStyles` |          | —       | CSS custom property overrides.                                                                       |
| `className` | `string`              |          | —       | Additional CSS class applied to the root element.                                                    |

### AddAvatar

Avatar preview box with an "Add avatar" button and a format/size caption. Opening a file picker and validating the chosen file (type, size) is the host's responsibility — this component only renders the current state and reports clicks.

```tsx
import { AddAvatar } from '@epam/ai-dial-builder-form';

<AddAvatar
  label="Avatar"
  avatarUrl={iconUrl}
  addAvatarLabel="Add avatar"
  captionText="PNG, JPG or SVG (max 1 MB)"
  onAddAvatarClick={handleOpenAvatarPicker}
/>;
```

**Props**

| Prop               | Type              | Required | Default                        | Description                                                                                                                                     |
| ------------------ | ----------------- | -------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `label`            | `string`          | ✓        | —                              | Field label rendered above the preview box and button.                                                                                          |
| `avatarUrl`        | `string`          |          | —                              | URL of the currently selected avatar image. When set, it fills the 64x64 preview box instead of the placeholder icon.                           |
| `avatarAlt`        | `string`          |          | `''`                           | Alt text for the avatar image.                                                                                                                  |
| `addAvatarLabel`   | `string`          |          | `'Add avatar'`                 | Label for the "Add avatar" button.                                                                                                              |
| `captionText`      | `string`          |          | `'PNG, JPG or SVG (max 1 MB)'` | Caption describing the accepted formats and max size.                                                                                           |
| `onAddAvatarClick` | `() => void`      | ✓        | —                              | Called when the "Add avatar" button is clicked. The host opens its own file picker/manager and passes the resulting URL back in as `avatarUrl`. |
| `action`           | `AddAvatarAction` |          | —                              | Extra action beside the "Add avatar" button, such as "Generate icon"; `MetadataForm` builds it from `avatarGeneration`.                         |
| `captionClassName` | `string`          |          | `'dial-tiny-text'`             | Typography class of the format/size caption.                                                                                                    |
| `styles`           | `AddAvatarStyles` |          | —                              | CSS custom property overrides.                                                                                                                  |
| `className`        | `string`          |          | —                              | Additional CSS class applied to the root element.                                                                                               |

### AvatarPickerModal

The host-side counterpart to `DeploymentCreationForm`'s `onAddAvatarClick`: a file manager modal restricted to a single image, for picking an entity's avatar. It never talks to a backend, a specific file-manager implementation, or a storage identifier itself — `FileManagerModal` is the host's own DIAL file manager modal component (rendered for the actual browsing/upload UI), `bucket` comes from the host's user/session, `onAttach` is where the host resolves the picked file to a DIAL resource URL (and closes the modal), and every string is pre-translated through `labels`.

`AVATAR_ALLOWED_MIME_TYPES` (PNG, JPEG, SVG) and `AVATAR_MAX_FILE_SIZE_BYTES` (1 MB) are the avatar limits both DIAL hosts pass; a host with other limits passes its own values.

```tsx
import {
  AVATAR_ALLOWED_MIME_TYPES,
  AVATAR_MAX_FILE_SIZE_BYTES,
  AvatarPickerModal,
} from '@epam/ai-dial-builder-form';

<AvatarPickerModal
  isOpen={isAvatarPickerOpen}
  onAttach={(result) => {
    const [file] = result.files;
    const attachment = file
      ? dialFileToAttachment(file, bucket, {
          resolvePreviewUrl: resolveCatalogIconUrl,
        })
      : null;
    if (attachment?.url) handleChange({ iconUrl: attachment.url });
    setIsAvatarPickerOpen(false);
  }}
  onClose={() => setIsAvatarPickerOpen(false)}
  bucket={bucket}
  FileManagerModal={DialFileManagerModal}
  allowedMimeTypes={AVATAR_ALLOWED_MIME_TYPES}
  maxFileSizeBytes={AVATAR_MAX_FILE_SIZE_BYTES}
  labels={{
    title: 'Add avatar',
    attachLabel: 'Attach',
    emptyTitle: 'No files',
    emptyDescription: '',
    errorMessage: 'Something went wrong',
    retryLabel: 'Retry',
    hiddenFilesLabel: 'Hidden files',
    showHiddenFilesLabel: 'Show hidden files',
    hideHiddenFilesLabel: 'Hide hidden files',
    getSelectionLabel: (count) =>
      count === 1 ? 'item selected' : 'items selected',
    uploadFilesLabel: 'Upload',
    newFolderLabel: 'New folder',
    downloadLabel: 'Download',
    deleteLabel: 'Delete',
    deletingLabel: 'Deleting',
    deleteConfirmTitleSingle: 'Delete file?',
    deleteConfirmTitleMultiple: 'Delete files?',
    deleteConfirmSingleText: 'Are you sure you want to delete',
    deleteConfirmMultipleText: 'Are you sure you want to delete',
    deleteConfirmItemsLabel: 'items?',
    deleteConfirmLabel: 'Delete',
    deleteCancelLabel: 'Cancel',
  }}
/>;
```

`confirmBodyClassName` (`'dial-small-text'`) sets the delete-confirmation body's typography. `styles.colors` (`AvatarPickerModalColors`) recolors the delete-confirmation body: `confirmText` (defaults to `--text-secondary`) and `confirmItemText` for the item name or count (defaults to `--text-primary`).

### EntityEditor

The standard entity editor page: `EditorLayout` with a back arrow and `<h1>` title, Cancel and a primary button in the header, a "Metadata" `EditorSection` in the 360px left column and a "Setup" `EditorSection` in the center column. `title`, `onBack`, `onCancel`, `onSubmit`, `submitLabel`, and `metadata` are required.

- `isSubmitting` disables Cancel and the primary button and announces `labels.savingStatusLabel`.
- `isSubmitDisabled` disables only the primary button. Use it for a host-owned readiness reason (an embedded editor that is not ready to save), not for validation — a submit attempt with invalid fields should show the errors instead.
- `extraActions` render before Cancel; `hideStandardActions` hides Cancel and the primary button so only they remain (e.g. while a preview is open).
- `metadataTitle` replaces the Metadata heading; `null` renders the section without one, for left-column content that carries its own heading.
- `metadataFooter` renders below the Metadata section in the left column.
- `setup` fills the Setup section; without it the left column takes the full width. `setupTitle` replaces the section heading; `null` renders the section without one, for Setup content that carries its own heading (e.g. an embedded editor). `hasSetupSectionPadding={false}` drops the Setup section's padding so its content runs edge to edge (e.g. an embedded editor once it has loaded); it defaults to `true`.
- `alert` renders in a `role="alert"` region above the Setup section (above Metadata when there is no Setup).
- `asideData` fills an Aside section in an extra, third column at the inline end, below the header (a fixed 400px wide on desktop, stacked after the content on mobile/tablet). `asideTitle` adds a heading (none by default, for content that carries its own), `asideSectionClassName` is merged onto the section root. Omit it for the default two-column layout.
- `resizableLeftColumn` makes the Metadata column resizable on desktop (see [Resizable left column](#resizable-left-column)); `labels.resizeHandleLabel` and `labels.resizeHandleTooltip` name the handle.
- `isLoading` draws a skeleton in the Metadata and Setup sections while the edited entity loads, timed by the kit's `useSkeletonTiming` with a crossfade: nothing is drawn for a fast load, a drawn skeleton stays its minimum time, then `metadata` and `setup` fade in under it. The header, section titles, Back, Cancel and `extraActions` stay usable; the primary button is disabled until the content shows. `metadataSkeleton` (default `<MetadataFormSkeleton />`) and `setupSkeleton` (default three `FormFieldSkeleton` inputs) shape the placeholders; `labels.loadingLabel` (default `'Loading'`) is announced once the skeleton is drawn — name what loads. An error state passed as `metadata` likewise appears only after the skeleton.

```tsx
import { EntityEditor, MetadataForm } from '@epam/ai-dial-builder-form';

<EntityEditor
  title="Create toolset"
  onBack={handleBack}
  onCancel={handleBack}
  onSubmit={handleSubmit}
  submitLabel="Create"
  isSubmitting={isSaving}
  alert={submitError}
  metadata={
    <MetadataForm values={values} errors={errors} onChange={handleChange} />
  }
  setup={<ToolsetSettings />}
  labels={{ backAriaLabel: 'Back to catalog' }}
/>;
```

While the entity loads:

```tsx
import {
  EntityEditor,
  MetadataField,
  MetadataForm,
  MetadataFormSkeleton,
} from '@epam/ai-dial-builder-form';

<EntityEditor
  title="Edit prompt"
  onBack={handleBack}
  onCancel={handleBack}
  onSubmit={handleSubmit}
  submitLabel="Save"
  isLoading={isLoading}
  metadataSkeleton={
    <MetadataFormSkeleton
      fields={[MetadataField.Name, MetadataField.Description]}
    />
  }
  metadata={
    <MetadataForm
      values={values}
      errors={errors}
      onChange={handleChange}
      fields={[MetadataField.Name, MetadataField.Description]}
    />
  }
  labels={{ loadingLabel: 'Loading prompt' }}
/>;
```

### Loading skeletons

Placeholders for `EntityEditor`'s `metadataSkeleton` and `setupSkeleton`, built from the kit's `Skeleton` primitives. They draw no shimmer of their own: `EntityEditor` wraps each section's placeholders in one `SkeletonShimmer`, which hides them from assistive technology.

- `MetadataFormSkeleton` mirrors `MetadataForm`: a label bar and an input-shaped bar per field, with the same rows, gaps and Name/Version ratio. Pass `fields` the list `MetadataForm` renders (default: every field). `hasLocales` (default `true`) draws the Locales row; pass `false` when `availableLocaleOptions` is empty, because `MetadataForm` then renders no Locales control for an entity without saved locales and the fields would move up when the skeleton gives way: `metadataSkeleton={<MetadataFormSkeleton hasLocales={localeOptions.length > 0} />}`.
- `FormFieldSkeleton` is one field: a label bar (`hasLabel`, default `true`) above a control bar whose height matches the kit control named by `control` — `FormFieldSkeletonControl.Input` (40px, the default), `Textarea` (120px) or `Editor` (the height `MARKDOWN_EDITOR_FILL_HEIGHT_CLASS_NAME` gives a markdown editor). `className` places it, e.g. as a flex item.
- `FormControlSkeletonFallback` is a `Suspense` fallback for a lazily loaded control under a real label: one shimmer around a label-less `FormFieldSkeleton` (`control`, default `Editor`), announcing `loadingLabel` (default `'Loading editor'`) once drawn. It unmounts as soon as the chunk resolves, so the skeleton's minimum display time does not apply.

```tsx
import {
  FormControlSkeletonFallback,
  FormFieldSkeleton,
  FormFieldSkeletonControl,
} from '@epam/ai-dial-builder-form';
import { Suspense } from 'react';

<EntityEditor
  {...editorProps}
  isLoading={isLoading}
  setupSkeleton={
    <>
      <FormFieldSkeleton />
      <FormFieldSkeleton control={FormFieldSkeletonControl.Textarea} />
    </>
  }
/>;

<Suspense
  fallback={<FormControlSkeletonFallback loadingLabel="Loading editor" />}
>
  <MarkdownEditor value={value} onChange={setValue} />
</Suspense>;
```

### MetadataForm

`DeploymentCreationForm` plus the avatar picker, with English default labels. `values`, `errors`, and `onChange` are required.

`fields` (a list of `MetadataField`) narrows the rendered fields; the order never changes. The Avatar field renders only when `avatarPicker` is supplied. Every value in it is host-resolved: the storage `bucket`, the host's `FileManagerModal`, `resolveIconUrl` for the preview, and `resolveAttachedIconUrl`, which turns the picked file into the icon value to store (return `undefined` to leave the icon unchanged). The lib never builds storage paths itself.

`avatarGeneration` (type `MetadataFormAvatarGeneration`) adds a "Generate icon" action beside "Add avatar". It renders only when the Avatar field renders. On click the form calls the host's `onGenerate(values, signal)` (an `IconGenerationCallback`) with its current values and applies the returned icon reference through `onChange({ iconUrl })`, exactly as a picked file would be. If the icon changes while the request runs (the author picks a file), the generated one is dropped. The form owns the request state: a spinner and `aria-busy` preview while pending, an error linked to the button by `aria-describedby` after a failure (the icon is left unchanged; the error clears when the icon changes), a success announcement in an always-mounted live region, cancellation on unmount, when `avatarGeneration` is removed, or when `isDisabled` turns on (for example when the editor starts saving), and a disabled button while the Name is blank or `isDisabled` is set. The host owns the transport and availability. Omit it and the Avatar field renders as before.

| `MetadataFormAvatarGeneration` field | Type                                 | Description                                                                                   |
| ------------------------------------ | ------------------------------------ | --------------------------------------------------------------------------------------------- |
| `onGenerate`                         | `IconGenerationCallback`             | Resolves with the icon reference to store in `iconUrl`; reject on failure.                    |
| `isDisabled`                         | `boolean`                            | Disables the action and cancels a running request, for example while saving. Default `false`. |
| `labels`                             | `MetadataFormAvatarGenerationLabels` | Copy overrides, each with an English default (see below).                                     |

| `MetadataFormAvatarGenerationLabels` field | Default                                            |
| ------------------------------------------ | -------------------------------------------------- |
| `generateLabel`                            | `'Generate icon'`                                  |
| `generatingLabel`                          | `'Generating icon'`                                |
| `errorLabel`                               | `'Could not generate the icon. Please try again.'` |
| `successAriaLabel`                         | `'Icon generated'`                                 |

```tsx
import { MetadataForm } from '@epam/ai-dial-builder-form';

<MetadataForm
  values={values}
  errors={errors}
  onChange={handleChange}
  avatarPicker={avatarPicker}
  avatarGeneration={{
    onGenerate: (current, signal) => generateIcon(current, signal),
    isDisabled: isSaving,
  }}
/>;
```

`AddAvatar` and `DeploymentCreationForm` stay presentational: they take the resulting `AddAvatarAction` (`label`, `onClick`, `isPending`, `pendingLabel`, `isDisabled`, `errorMessage`, `statusAnnouncement`) through `action` / `avatarAction`.

```tsx
import { MetadataField, MetadataForm } from '@epam/ai-dial-builder-form';

// Full field set with the avatar picker
<MetadataForm
  values={values}
  errors={errors}
  onChange={handleChange}
  onNameBlur={handleNameBlur}
  availableLocaleOptions={localeOptions}
  avatarPicker={{
    bucket,
    FileManagerModal,
    resolveIconUrl,
    resolveAttachedIconUrl: (result) => toIconUrl(result.files[0]),
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/svg+xml'],
    maxFileSizeBytes: 1024 * 1024,
  }}
/>;

// Name and Description only
<MetadataForm
  values={values}
  errors={errors}
  onChange={handleChange}
  fields={[MetadataField.Name, MetadataField.Description]}
  isDescriptionRequired
/>;
```

`isVersionReadOnly` and `versionReadOnlyTooltip` are forwarded to `DeploymentCreationForm`: the Version field stays focusable and readable, but typing changes nothing and `onVersionBlur` is not called — for an editor whose version changes only by saving a new one.

```tsx
<MetadataForm
  values={values}
  errors={errors}
  onChange={handleChange}
  isVersionReadOnly={isEditMode}
  versionReadOnlyTooltip="Use Save as new version to change it"
/>
```

`renderDescription(textarea, fieldId)` wraps the Description textarea, for example in a label row with an extra action. The textarea then renders without its own label, so the wrapper must label the control whose id is `fieldId`:

```tsx
import { MetadataField, MetadataForm } from '@epam/ai-dial-builder-form';
import { Label } from '@epam/ai-dial-ui-kit';

<MetadataForm
  values={values}
  errors={errors}
  onChange={handleChange}
  fields={[MetadataField.Name, MetadataField.Description]}
  renderDescription={(textarea, fieldId) => (
    <>
      <Label htmlFor={fieldId} label="Description" required />
      {textarea}
    </>
  )}
/>;
```

`DEFAULT_METADATA_FORM_LABELS` holds the English labels `MetadataForm` falls back to. `labels.form` replaces the whole group, so spread it to override only a few fields:

```tsx
import {
  DEFAULT_METADATA_FORM_LABELS,
  MetadataField,
  MetadataForm,
} from '@epam/ai-dial-builder-form';

<MetadataForm
  values={values}
  errors={errors}
  onChange={handleChange}
  fields={[MetadataField.Name, MetadataField.Description]}
  labels={{
    form: {
      ...DEFAULT_METADATA_FORM_LABELS,
      name: { label: 'Name', placeholder: 'Prompt name' },
    },
  }}
/>;
```

### DeploymentCreationForm

Renders the whole shared General-step field set. `values`, `errors`, `onChange`, `onAddAvatarClick`, and `labels` are required. The avatar field never opens a file picker itself — `onAddAvatarClick` is the host's hook to open its own file manager/upload flow, and the host reports the result back through `onChange({ iconUrl })`. `iconPreviewUrl` is the URL to actually render in the preview box; the host resolves it from `values.iconUrl` (which may be a DIAL file id rather than a directly displayable URL). `avatarAction` is forwarded to the avatar control and renders only while the Avatar field does. Supplying `labels.ariaLabel` wraps the root in a named `role="group"`, so the field set is discoverable as one region inside a larger host form.

`fields` renders a subset (Avatar, Name + Version, Description, Locales, Tags, in that fixed order); Name takes the full row when Version is hidden. `isNameReadOnly` (renders the Name field disabled; `nameReadOnlyTooltip` replaces its hover tooltip, which otherwise shows the value), `isVersionReadOnly` (renders the Version field read-only but focusable, ignoring typing and `onVersionBlur`; `versionReadOnlyTooltip` defaults to `'The version is changed with "Save as new version"'`), `nameCaption`, `isDescriptionRequired`, and `errors.description` cover editors whose name is fixed after creation or whose description is required. `descriptionCaption` renders helper text under the Description textarea (for example a `120/2000` counter); the textarea never caps its length, so an over-limit value stays in the field for the host to flag through `errors.description`. When errors first appear, focus moves to the first invalid field — Name, then Version, then Description. `labels.topics.placeholder` falls back to `'Add tags, comma separated'`.

```tsx
import { DeploymentCreationForm } from '@epam/ai-dial-builder-form';

<DeploymentCreationForm
  values={values}
  errors={errors}
  onChange={(patch) => setValues((prev) => ({ ...prev, ...patch }))}
  onNameBlur={handleNameBlur}
  onVersionBlur={handleVersionBlur}
  iconPreviewUrl={resolveIconPreviewUrl(values.iconUrl)}
  onAddAvatarClick={openAvatarPicker}
  availableLocaleOptions={localeOptions}
  labels={{
    name: { label: 'Name', placeholder: 'Enter a name' },
    description: { label: 'Description' },
    iconUrl: {
      label: 'Avatar',
      addAvatarLabel: 'Add avatar',
      captionText: 'PNG, JPG or SVG (max 1 MB)',
    },
    version: { label: 'Version', placeholder: '1.0.0' },
    topics: { label: 'Topics' },
    otherLocales: {
      summaryLabel: 'Locales',
      addLabel: 'Add locales',
      editLabel: 'Edit locales',
      popupTitle: 'Add locale',
      addLocaleLabel: 'Add locale',
      languageLabel: 'Language',
      nameLabel: 'Name',
      descriptionLabel: 'Description',
      deleteAriaLabel: 'Remove locale',
    },
    ariaLabel: 'General',
  }}
/>;
```

### DeploymentLocalesField

The additional-locales summary row plus its editing popup, usable on its own when a host needs the locale editor without the surrounding fields. `value`, `onChange`, and `labels` are required; `onChange` receives the full updated list when the user saves.

`availableLocaleOptions` and `value` together decide whether the control exists. With an empty list (its default) and no retained entry, the component renders `null` — no summary, no "Add locales" link. Every row needs a language and a name before Save enables, so a popup with nothing to pick from could never be satisfied. `value` is left untouched when the control hides, so locales already stored on the deployment survive.

A **retained** entry is one whose `language` is not among `availableLocaleOptions` — typically a translation stored under a code the host no longer offers. The component derives these from `value` itself. A retained row keeps its own code in its language select, labelled through `formatLocaleLabel` (default `code.toUpperCase()`), and can be edited, switched to a configured language, or deleted. Its code is never offered to another row, and it does not count toward the "Add locale" limit, which is reached once every configured code is in use. A retained entry keeps the control visible even when `availableLocaleOptions` is empty. The summary row always shows the uppercased codes (`Locales: [DE], [IT]`), whatever the option labels are. `DeploymentCreationForm` and `MetadataForm` forward `formatLocaleLabel` unchanged.

```tsx
import { DeploymentLocalesField } from '@epam/ai-dial-builder-form';

<DeploymentLocalesField
  value={values.otherLocales}
  onChange={handleLocalesChange}
  availableLocaleOptions={[{ code: 'de', label: 'Deutsch' }]}
  formatLocaleLabel={(code) => code.toUpperCase()}
  labels={localeLabels}
/>;
```

`summaryClassName` (`'dial-body-text'`) and `rowLabelClassName` (`'dial-tiny-lead-text'`) set typography only. Colors come from `colors` (`DeploymentLocalesFieldColors`): `summaryText` and `rowLabelText`, both defaulting to `--text-secondary`. `DeploymentCreationForm` forwards `styles.localesColors` to it.

## Utilities

### validateDeploymentCreationFields

Pure validation returning untranslated error codes. Length and control-character checks always run — the name must be at most `ENTITY_NAME_MAX_LENGTH` (256) characters with no line breaks or tabs, and the description at most `ENTITY_DESCRIPTION_MAX_LENGTH` (2000), both from `@epam/ai-dial-chat-shared`. Pattern checks are opt-in, because the allowed character set differs by deployment kind. Pass the translated `description` message back through `errors.description`; `DeploymentCreationForm` renders it under the field.

```tsx
import {
  validateDeploymentCreationFields,
  DeploymentCreationFieldErrorCode,
  NAME_PATTERN,
  STORED_VERSION_PATTERN,
  VERSION_PATTERN,
  withStoredVersionRule,
} from '@epam/ai-dial-builder-form';

const codes = validateDeploymentCreationFields(values, {
  validateNamePattern: true,
  validateVersionPattern: true, // or pass a RegExp for a stricter check
});

const errors = {
  name:
    codes.name === DeploymentCreationFieldErrorCode.Required
      ? t(AppsEditorI18nKeys.NameRequired)
      : undefined,
};
```

`NAME_PATTERN` allows letters, digits, spaces, underscores, dots, and dashes;
`VERSION_PATTERN` (the default when `validateVersionPattern: true`) is
`RESOURCE_VERSION_PATTERN` from `@epam/ai-dial-chat-shared`: 1-64 letters,
digits, underscores, dots, plus signs and hyphens, not ending with a dot, not
containing `__` and not starting with `_` (`__` separates the name from the
version in the stored path) — the rule the chat API applies to a version. `STORED_VERSION_PATTERN` is `STORED_RESOURCE_VERSION_PATTERN` from the same package: the same characters with no length limit and without the three exclusions. `withStoredVersionRule(options, isEditMode)` returns the options with `validateVersionPattern: true` switched to it in edit mode, so a host does not repeat that choice. Pass it as `validateVersionPattern` in edit mode, where the stored path keeps its version and only the display version is written, so a version saved under the earlier, looser rules is not rejected. Pass a `RegExp` instead of `true` for a
host that needs a stricter version format (for example dot-separated numeric
segments). Both patterns are exported so a host can pre-filter input with the
same rule the validator applies.

`DEFAULT_DEPLOYMENT_VERSION` (`'1.0.0'`) is the version a deployment create
form opens with. The library never applies it on its own; a host seeds it into
its create-mode values:

```ts
import {
  DEFAULT_DEPLOYMENT_VERSION,
  type DeploymentCreationFormValues,
} from '@epam/ai-dial-builder-form';

const createDefaults: DeploymentCreationFormValues = {
  name: '',
  description: '',
  iconUrl: '',
  version: DEFAULT_DEPLOYMENT_VERSION,
  topics: [],
  otherLocales: [],
};
```

## Hooks

### useMetadataForm

Headless metadata state: values, touched fields, and validation through `validateDeploymentCreationFields`. An error is visible once its field has been touched (`markTouched`, typically on blur) — a `TooLong` or `ControlCharacters` code shows as soon as the value is typed — and every error is visible after `attemptSubmit()`, which returns whether the values are valid. `initialValues` seed the form once per `reseedKey`, so a host re-render never overwrites the user's edits. It returns error codes, not messages.

Pass `submitAttemptCount` to `MetadataForm`'s `focusRequestKey`: focus then moves to the first invalid field on each submit attempt, and an error that appears on blur never pulls focus back from the field the user just moved to.

```tsx
import {
  MetadataField,
  MetadataForm,
  useMetadataForm,
} from '@epam/ai-dial-builder-form';

const metadata = useMetadataForm({
  initialValues,
  validationOptions: { validateVersionPattern: true },
  reseedKey: appId,
});

const handleSubmit = () => {
  if (!metadata.attemptSubmit()) return;
  void save(metadata.values);
};

<MetadataForm
  values={metadata.values}
  errors={toMessages(metadata.visibleErrorCodes)}
  onChange={metadata.setValues}
  onNameBlur={() => metadata.markTouched(MetadataField.Name)}
  onVersionBlur={() => metadata.markTouched(MetadataField.Version)}
  focusRequestKey={metadata.submitAttemptCount}
/>;
```

## Enums

```tsx
import { DeploymentCreationFieldErrorCode } from '@epam/ai-dial-builder-form';

DeploymentCreationFieldErrorCode.Required; // field left empty
DeploymentCreationFieldErrorCode.InvalidFormat; // value fails its pattern
DeploymentCreationFieldErrorCode.TooLong; // value exceeds its maximum length
DeploymentCreationFieldErrorCode.ControlCharacters; // name contains a line break, tab, …
```

```tsx
import { MetadataField } from '@epam/ai-dial-builder-form';

MetadataField.Avatar;
MetadataField.Name;
MetadataField.Version;
MetadataField.Description;
MetadataField.Locales;
MetadataField.Tags;
```

```tsx
import { FormFieldSkeletonControl } from '@epam/ai-dial-builder-form';

FormFieldSkeletonControl.Input; // a 40px kit Input
FormFieldSkeletonControl.Textarea; // a kit Textarea at its 120px minimum
FormFieldSkeletonControl.Editor; // a markdown editor filling the measured height
```

## Types

```tsx
import type {
  AvatarPickerModalProps,
  AvatarPickerModalLabels,
  AvatarPickerModalStyles,
  AvatarPickerModalColors,
  AvatarPickerFileManagerModalProps,
  DeploymentCreationFormProps,
  DeploymentCreationFormValues,
  DeploymentCreationFormLabels,
  DeploymentCreationFormFieldLabels,
  DeploymentCreationFormIconLabels,
  DeploymentCreationFormFieldErrors,
  DeploymentCreationFormLocaleEntry,
  DeploymentCreationFormLocaleOption,
  DeploymentCreationFormLocaleLabels,
  DeploymentCreationFormStyles,
  DeploymentCreationFormErrorCodes,
  DeploymentCreationFormValidationOptions,
  DeploymentLocalesFieldProps,
  DeploymentLocalesFieldColors,
  BuilderFormContainerProps,
  BuilderFormContainerStyles,
  BuilderFormContainerColors,
  BuilderFormActionsLabels,
  BuilderFormHeaderLabels,
  BuilderFormHeaderStyles,
  BuilderFormHeaderColors,
  BuilderFormHeaderTypography,
  EditorLayoutProps,
  EditorLayoutLabels,
  EditorLayoutStyles,
  EditorLayoutColors,
  EditorLayoutTypography,
  ResizableLeftColumn,
  EditorSectionProps,
  EditorSectionStyles,
  EditorSectionColors,
  EditorSectionTypography,
  AddAvatarProps,
  AddAvatarColors,
  AddAvatarStyles,
  EntityEditorProps,
  EntityEditorLabels,
  EntityEditorStyles,
  MetadataFormProps,
  MetadataFormLabels,
  MetadataFormAvatarPicker,
  MetadataFormSkeletonProps,
  FormFieldSkeletonProps,
  FormControlSkeletonFallbackProps,
  UseMetadataFormOptions,
  UseMetadataFormResult,
} from '@epam/ai-dial-builder-form';
```

`DeploymentCreationFormStyles` carries per-slot class names (`root`,
`field`) — the field set composes into a host layout rather than owning one —
plus `localesColors`, forwarded to `DeploymentLocalesField`.

`BuilderFormContainer`'s header is configured through `labels` (typed
`BuilderFormHeaderLabels`, which extends `BuilderFormActionsLabels` — the
cancel/submit labels shared by the header and the mobile footer) and styled
through `styles.header` (typed `BuilderFormHeaderStyles`, holding
`BuilderFormHeaderColors` and `BuilderFormHeaderTypography`). All of these are
exported for consumers building those objects. The header, body, and actions
components themselves are internal to the container.

## Public class names

A host embedding this package cannot style it through its CSS-module locals —
they are hashed at build time — nor through DOM order or ARIA attributes, which
are structure and accessibility contracts rather than styling ones. Selected
elements therefore carry a stable public class.

| Key               | Class                                | Element                                                                               |
| ----------------- | ------------------------------------ | ------------------------------------------------------------------------------------- |
| `layout`          | `dial-builder-form-layout`           | The editor layout root, holding the header and the columns                            |
| `section`         | `dial-builder-form-section`          | Every `EditorSection` box, titled or not                                              |
| `metadataSection` | `dial-builder-form-metadata-section` | The Metadata section `EntityEditor` renders in the left column                        |
| `setupSection`    | `dial-builder-form-setup-section`    | The Setup section `EntityEditor` renders in the center column                         |
| `asideSection`    | `dial-builder-form-aside-section`    | The Aside section `EntityEditor` renders in the third column, when `asideData` is set |

```tsx
import { BUILDER_FORM_CLASS } from '@epam/ai-dial-builder-form';

BUILDER_FORM_CLASS.section; // 'dial-builder-form-section'
```

Both classes reach every editor built on this package, so a host styling
`.dial-builder-form-section` restyles the prompt, skill and toolset editors at
once. To reach one of them only, pair this class with that editor's own —
`.dial-toolset-editor-setup-section`, for instance.

The classes carry no declarations of their own: nothing in `styles.css`
selects on them, so they change nothing until a host writes a rule. Renaming
one, or moving it to a different element, is a breaking change. The convention
is in [`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

Write host overrides with CSS logical properties (`margin-inline-start`,
`inset-inline-end`) so they keep working under `dir="rtl"`.

## Optional body layout

`BuilderFormBody` and `BuilderFormContainer` accept `layout` with
`sideColumnWidth` (400px), `columnGap` (0px) and `reserveEndColumn` (true).
Supplying layout enables wrapping columns based on the available container
width. Set `reserveEndColumn: false` for a two-column form. Omitting layout
preserves the existing responsive three-column behavior.
The public `styles.css` entry is the built stylesheet with matching CSS
Modules names; composed packages must include that entry, not source SCSS.

The composed form header, body and action footer use scoped 1280px responsive
rules. Host Tailwind screen definitions do not change which action set is visible.
Explicit body layout options still size and wrap columns by their container.
