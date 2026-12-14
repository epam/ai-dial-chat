# prompt-editor Specification

## Purpose

The prompt create/edit screen: the `@epam/ai-dial-prompt-editor` lib that owns the flat name/description/Instructions form, the lazy-loaded feature-gated route, create and update behaviour, and client validation mirroring the backend DTO constraints.

## Requirements

### Requirement: The editor's UI lives in `@epam/ai-dial-prompt-editor`

`PromptEditor` SHALL use `EntityEditor` from `@epam/ai-dial-builder-form` as its outer shell, the same shell every entity editor uses. `@epam/ai-dial-builder-form` SHALL be listed under `dependencies` (not `peerDependencies`) in `libs/prompt-editor/package.json`.

The prompt keeps its single-column arrangement on that shell. `EntityEditor` SHALL receive the following:

- `onBack`: the back navigation callback.
- `labels.backAriaLabel`: forwarded from `PromptEditorProps.labels.backButtonAriaLabel` (English default `'Back to prompts'`).
- `title`: the resolved create/edit title string.
- `metadataTitle={null}`, so the column has no section heading.
- `metadata`: one centred column (max 1180 px) holding the shared `MetadataForm` with `fields={[MetadataField.Name, MetadataField.Description]}`, then the Instructions `MarkdownEditor` with its label, lazy `Suspense` fallback, character-counter announcements and error. When the host supplies `onRefineDescription` / `onRefineInstructions`, the Description / Instructions label row carries the shared Refine with AI action and Undo (see `ai-text-refinement`); the app supplies both with purposes `prompt-description` / `prompt-instructions` only when `config.aiTextRefinementAvailable` is true. The Instructions editor fills the height left below the fields.
- No `setup`, so the column takes the full width.
- `onCancel`, `onSubmit` and `isSubmitting` (forwarded from `isSaving`).
- `submitLabel`: `labels.createLabel` in create mode and `labels.saveLabel` in edit mode. The host resolves both through i18n (`buttons.create` / `buttons.save`).

`PROMPT_EDITOR_CLASS.form` SHALL stamp the column.

Division of responsibility remains unchanged:

- The lib owns field values, character-counter announcements and a11y wiring.
- The app owns validation (`validatePrompt*` in `libs/chat-hooks/src/prompt/prompt.ts`), API calls, notifications, routing and i18n.

#### Scenario: Header row rendered by the shared shell
- **WHEN** `PromptEditor` renders
- **THEN** the header row (back arrow, title, Cancel, primary button) is rendered by `EntityEditor` from `@epam/ai-dial-builder-form`

#### Scenario: One column without section headings
- **WHEN** `PromptEditor` renders
- **THEN** Name, Description and Instructions render in one column, no "Metadata" or "Setup" heading renders, and no avatar, version, locales or tags controls exist

#### Scenario: Primary label follows the mode
- **WHEN** the host opens the editor without a prompt id
- **THEN** the primary button reads "Create"; with a prompt id it reads "Save"

#### Scenario: backButtonAriaLabel labels the back button
- **WHEN** the host passes `labels.backButtonAriaLabel = 'Back to prompts'`
- **THEN** the back-arrow button in the header has accessible name `'Back to prompts'`

### Requirement: `PromptEditor` is a lazy-loaded, feature-gated route

`apps/chat/src/types/routes.ts` SHALL add `PromptEditor = '/prompt-editor'` to `ROUTES`. `apps/chat/src/app/app.tsx` SHALL register it with `React.lazy` and a `Suspense` fallback, alongside `ApplicationEditorPage` and `SkillEditorPage`.

The page SHALL read its query through the shared `EditorQuery` string enum in `apps/chat/src/types/editor-query.ts`, which has a single member `Id = 'id'` and is shared by every entity editor route. There is no `returnUrl` query parameter; a `?returnUrl=` value is ignored.

Mode resolution: `?id=<full resource path>` opens edit mode, where `<full resource path>` is exactly the value `PromptResponseDto.id` returns — `prompts/{bucket}/{path}` whether the prompt is the caller's own or shared with them; an absent `id` opens create mode. There is no separate personal-vs-shared id shape to distinguish: the same `id` query value is passed straight to `getPrompt` regardless of whose bucket it names. On save or cancel the page always navigates to `ROUTES.Catalog`.

When `OverlayFeature.Prompts` is disabled the route SHALL redirect to `ROUTES.Catalog` without issuing any prompt request.

#### Scenario: Create mode opens with an empty form

- **WHEN** the user navigates to `/prompt-editor`
- **THEN** the page renders empty name, description, and content fields

#### Scenario: Edit mode loads the prompt by its full id

- **WHEN** the user navigates to `/prompt-editor?id=prompts%2Fmy-bucket%2FWork%2FAI%2Fsummarize`
- **THEN** `getPrompt('prompts/my-bucket/Work/AI/summarize')` is called and the form is populated with the prompt's name, description, and content (the prompt's stored folder is not shown or editable on this screen — see design.md D16)

#### Scenario: Shared edit mode loads the same way, by the prompt's own full id

- **WHEN** the user navigates to `/prompt-editor?id=prompts%2Fowner-bucket%2FWork%2FAI%2Fsummarize`
- **THEN** `getPrompt('prompts/owner-bucket/Work/AI/summarize')` is called — the identical call shape used for a personal prompt, with no separate owner-bucket argument
- **AND** no folder selector is rendered, consistently with the flattened editor layout

#### Scenario: Editing a non-existent prompt shows an error state

- **WHEN** `getPrompt` rejects with a 404
- **THEN** the page renders an error state with a retry affordance and a link back to the catalog, and does not render an empty create form

#### Scenario: Route is inaccessible when the feature is off

- **WHEN** `OverlayFeature.Prompts` is disabled and the user navigates directly to `/prompt-editor`
- **THEN** the app redirects to `/catalog` and no `/api/v1/prompts` request is issued

#### Scenario: Cancel returns to the catalog

- **WHEN** the user cancels, with or without a `?returnUrl=` query value present
- **THEN** the app navigates to `/catalog` and no mutation is dispatched

---

### Requirement: The editor creates and updates prompts

Create SHALL open the Save panel (see the `resource-save-panel` capability). On the panel's Save, the prompt SHALL be created through `promptsApi.createPrompt({ createPromptDto: { name, description, content, folderId } })` (`createPromptCreateAdapter` in `@epam/ai-dial-chat-hooks`), where `folderId` is the chosen Personal folder as a plain path and is omitted for the root; an Organization destination creates it at the root and then publishes it there. An update of the user's own prompt also goes through the panel (see "The editor moves a prompt through the Save panel"). An update of a writable shared prompt SHALL call `updatePrompt(id, { name, description, content })` directly, where `id` is the prompt's full resource path exactly as loaded; there is no separate owner-bucket argument to thread through.

On success the page SHALL call `refetchPrompts()` and navigate back only after the refetch settles; the panel shows the success notification (`EntityOperation.Created` / `EntityOperation.Edited`). A failed create or panel save is shown inside the panel, and the form keeps every value. A failed in-place update of a shared prompt shows an inline name error on `409`, and otherwise `showErrorNotification` with `promptEditor.saveError`.

#### Scenario: Creating a prompt in a folder

- **WHEN** the user fills name `summarize`, content `Summarize:`, clicks Create and confirms the panel with Personal `Work`
- **THEN** `createPrompt({ createPromptDto: { name: 'summarize', content: 'Summarize:', folderId: 'Work' } })` is dispatched
- **AND** the prompt appears in the catalog's Prompts tab under `Work`

#### Scenario: Creating a root-level prompt

- **WHEN** the user creates a prompt and confirms the panel with the Personal root
- **THEN** the create request carries no `folderId`

#### Scenario: Saving a writable shared prompt uses the same call shape as a personal one

- **WHEN** the user saves changes to `prompts/owner-bucket/Work/AI/summarize`
- **THEN** `updatePrompt('prompts/owner-bucket/Work/AI/summarize', <body>)` is dispatched directly, with no Save panel and no separate owner-bucket argument

#### Scenario: A failed create keeps the form

- **WHEN** the create request fails during the panel's Save
- **THEN** the panel shows the error, no navigation occurs, and the form retains every entered value

---

### Requirement: Client validation mirrors the backend DTO constraints exactly

The form SHALL block submission and show inline errors for:

| Field | Rule | Source |
| --- | --- | --- |
| name | trimmed; required; more than 255 UTF-8 bytes → `TooLong`; any of `: ; , = / \ { } % & " ? #`, a tab, NUL, control or bidi-override character, or the names `.` and `..` → `InvalidName`. Letters of any script, digits, spaces and emoji are allowed | `CreatePromptDto.name` |
| description | ≤ 2000 characters | `CreatePromptDto.description` |
| content | required, ≤ 50 000 characters | `CreatePromptDto.content` |

**Revised (see design.md D16):** the `folder name` row (`CreatePromptFolderDto.name`) applied to the editor's now-removed folder picker and is no longer part of this screen's contract; it still applies to `PromptFolderField` when a host composes it elsewhere.

Uniqueness is NOT validated client-side — it cannot be — so `409` responses always surface as inline field errors.

The content and description fields SHALL show a character counter. Per the a11y rules, the counter is announced only within the last 10 characters of the limit, not on every keystroke.

#### Scenario: A long non-Latin name shows the too-long error

- **WHEN** the user types 130 Cyrillic letters (260 UTF-8 bytes) into the name field and submits
- **THEN** the inline too-long error is shown, not the invalid-characters error, and no request is dispatched

#### Scenario: Name containing a slash is rejected before dispatch

- **WHEN** the user types `Work/summarize` into the name field and submits
- **THEN** an inline error lists the characters a name may not contain, including `/`, and no request is dispatched

#### Scenario: Name containing a backslash or percent sign is rejected before dispatch

- **WHEN** the user types `50%` or `a\b` into the name field and submits
- **THEN** the same inline error is shown and no request is dispatched

#### Scenario: A non-Latin name is accepted

- **WHEN** the user types `мой промт` into the name field and submits
- **THEN** no name error is shown and the create request is dispatched

#### Scenario: A dot-only name is rejected before dispatch

- **WHEN** the user types `.` or `..` into the name field and submits
- **THEN** the inline invalid-characters error is shown and no request is dispatched

#### Scenario: Names that other resources reserve are accepted

- **WHEN** the user types `files` or `v` into the name field and submits
- **THEN** no name error is shown and the create request is dispatched

#### Scenario: Content over the limit is rejected before dispatch

- **WHEN** the content field holds 50 001 characters and the user submits
- **THEN** an inline error naming the 50 000-character limit is shown and no request is dispatched

#### Scenario: Empty name blocks submission

- **WHEN** the name field is empty and the user submits
- **THEN** an inline required-field error is shown and no request is dispatched

#### Scenario: Character counter announcement is bounded

- **WHEN** the user types the 49 995th character of the content field
- **THEN** the remaining-characters counter is announced through an `aria-live` region
- **AND** typing the 100th character produces no announcement

---

### Requirement: Non-functional contract for the prompt editor

**Revised (see design.md D16):** the non-functional contract SHALL apply to the flattened prompt editor as described below. The folder-picker-specific bullets (folder empty state, folder tree RTL/a11y, folder-derived memoisation) described the editor's now-removed folder field; they still apply to `PromptFolderField` in isolation, not to the `/prompt-editor` screen.

- **State ownership**: form state SHALL be local to `PromptEditor` (`useState`). No new context is introduced.
- **Loading / empty / error states**: edit mode shows a loading state while `getPrompt` is pending, an error state with retry on failure, and a disabled submit with a pending indicator while a save is in flight. The loading state follows the `loading-skeletons` capability through `EntityEditor`'s `isLoading` (see `builder-form` "EntityEditor — loading skeleton"): one `EntityEditor` tree serves loading, error and form, so the skeleton keeps its timing as the load settles. Its form slot draws `MetadataFormSkeleton` for Name and Description and an `Editor`-sized `FormFieldSkeleton` for Instructions, the title, Back and Cancel stay usable, Save is disabled while loading and after a failed load, the load error appears only once the skeleton is gone, and `promptEditor.loadingAriaLabel` ("Loading prompt") is announced once the skeleton is drawn. The Instructions editor's chunk fallback is a `FormControlSkeletonFallback` announcing `promptEditor.contentLoadingAriaLabel`, not a spinner, and the lib starts fetching that chunk while the prompt loads.
- **i18n**: keys under `promptEditor.*` — page titles for create and edit, field labels and placeholders for name/description/content, the validation messages, the character-counter template, the load-error/retry/saving labels, and the `promptEditor.saveError` failure notification. Success notifications come from the shared operation-notification keys, not `promptEditor.*`. Save/Cancel/Delete/Edit labels reuse existing `ButtonsI18nKeys` members rather than adding duplicates. Every key is declared in `translation-keys.ts` and `en.json` in the same change. The `promptEditor.folder*`, `promptEditor.moveError`, and `promptEditor.folderError` keys the first pass added were removed once the folder field and move flow left the screen.
- **RTL / direction impact**: the form and character counters use logical properties (`ps-*`, `pe-*`, `text-start`, `border-s-*`); the back/breadcrumb chevron gets `rtl:scale-x-[-1]`.
- **Accessibility**: every field has a programmatically associated label; inline errors are associated via `aria-describedby` and announced; the pending save state is announced through a `role="status"` region.
- **Feature flag**: gated by `OverlayFeature.Prompts` at the route level.
- **Memoisation**: mutation handlers are `useCallback`'d.
- **Observability**: none beyond the shared API client's per-request logging. No new metrics.
- **Authorization**: the editor is reachable by any authenticated user. Personal prompts use the caller's bucket; a writable shared prompt uses the owner bucket carried by its qualified resource id and relies on DIAL Core to enforce `WRITE`. Organisation prompts are always read-only and their details panel offers no Edit action regardless of returned metadata.
- **Caching / submission**: no client cache. The form disables submit while a save is in flight to prevent duplicate submissions.

#### Scenario: Double-submit is impossible

- **WHEN** the user activates Save twice in quick succession
- **THEN** the second activation is ignored because the control is disabled while the first request is pending, and exactly one request is dispatched

#### Scenario: Inline errors are announced

- **WHEN** submission is blocked by a validation error
- **THEN** focus moves to the first invalid field and its error text is associated with the input via `aria-describedby`

### Requirement: Host-owned unsaved-changes handling for `PromptEditor`

`PromptEditor` from `@epam/ai-dial-prompt-editor` SHALL accept a new optional prop `onDirtyChange?: (isDirty: boolean) => void`. The lib SHALL call it with its existing `isDirty` value on mount and whenever that value changes.

When `onDirtyChange` is provided:

- the lib SHALL NOT render its built-in unsaved-changes `ConfirmationDialog`;
- the lib SHALL NOT register its own `beforeunload` listener;
- Back and Cancel SHALL call `onBack` / `onCancel` directly, so that the host owns the guard.

When `onDirtyChange` is omitted, the existing built-in guard and its `discard*` labels SHALL behave exactly as before, so other hosts keep their behaviour. The lib stays free of routing, i18n and app contexts.

The app page (`apps/chat/src/pages/PromptEditor/PromptEditor.tsx`) SHALL:

- pass `onDirtyChange` and feed the reported value to `useBuilderLeaveGuard`;
- stop passing the `discard*` labels;
- call `allowNextNavigation()` before its post-save `navigate(returnUrl)`.

#### Scenario: Host opt-in disables the built-in guard
- **WHEN** the host passes `onDirtyChange`, the user edits the name, and activates Cancel
- **THEN** `onCancel` is called immediately, the lib renders no confirmation, and `onDirtyChange` was last called with `true`

#### Scenario: Reverting reports clean
- **WHEN** the host passes `onDirtyChange` and the user edits the name and then restores it
- **THEN** `onDirtyChange` is called with `true` and then with `false`

#### Scenario: Default behaviour unchanged
- **WHEN** the host omits `onDirtyChange` and the user activates Cancel after editing
- **THEN** the lib's built-in "Discard unsaved changes?" confirmation opens as before

### Requirement: The editor moves a prompt through the Save panel
In edit mode, `PromptEditor` (`apps/chat/src/pages/PromptEditor/PromptEditor.tsx`) SHALL open the Save panel on Save. The panel has no Version section (prompts are unversioned). On confirm:

- it SHALL dispatch `updatePrompt` with the current form fields;
- when the chosen Personal folder differs from the saved prompt's folder, it SHALL then call the existing `movePrompt` (`POST /api/v1/prompts/move`) with the id returned by the update;
- when an Organization folder is chosen, it SHALL publish the updated prompt there instead of moving it.

The page body SHALL still render no inline folder picker, and no folder create, rename or delete control.

#### Scenario: Editing without changing the folder
- **WHEN** the user edits a prompt in `Work/AI` and confirms the Save panel with destination "Personal › Work › AI"
- **THEN** `updatePrompt` is dispatched and no `movePrompt` call is made

#### Scenario: Moving a prompt on save
- **WHEN** the user edits a prompt in `Work/AI` and confirms the panel with destination "Personal › Archive"
- **THEN** `updatePrompt` is dispatched, then `movePrompt` moves the prompt to `Archive`

#### Scenario: Page body has no folder affordance
- **WHEN** the user opens `/prompt-editor` in create or edit mode
- **THEN** no folder picker or folder create/rename/delete control is rendered on the page itself

### Requirement: Editing keeps a stored name that the rule for new names rejects

When the editor opens an existing prompt, a name still equal to the stored one (compared after trimming both) SHALL NOT be validated, flagged while typing, or sent in the update. This lets the user change a prompt's content or description when an older client, an import or DIAL Core stored it under a name the rule for new names rejects (for example `Q&A, v1`). A name the user changes SHALL be validated as a new name, shown with its inline error while typing, and sent. Typing back to the stored name SHALL clear the error. When creating a prompt there is no stored name, so the name is always validated and sent.

#### Scenario: A content change on a stored name with a forbidden character saves

- **WHEN** the user opens a prompt stored as `Q&A, v1`, changes only the content and saves
- **THEN** no name error is shown, the update request carries no `name`, and the stored name is kept

#### Scenario: A changed name is validated and sent

- **WHEN** the user opens the same prompt and types `&` after the name
- **THEN** the invalid-characters error is shown and saving is blocked
- **AND WHEN** the user replaces the name with `Q and A` and saves
- **THEN** the update request carries `name: "Q and A"`

#### Scenario: Typing back to the stored name clears the error

- **WHEN** the user types `x` after `Q&A, v1` and then deletes it
- **THEN** the invalid-characters error disappears

#### Scenario: The Save panel of an own prompt also omits the unchanged name

- **WHEN** the user saves their own prompt through the Save panel without changing the name
- **THEN** the in-place update the panel runs carries no `name`

### Requirement: Prompt editor accepts opt-in description generation

`PromptEditorProps` SHALL accept an optional `onGenerateDescription` (`DescriptionGenerationCallback` from `@epam/ai-dial-chat-shared`). When set, an empty Description SHALL show the generate wording from the editor's refinement labels, and activating it SHALL call `onGenerateDescription` with `{ name, topics: [] }` read from the editor's current form, not `onRefineDescription`; the generate action SHALL be disabled while the Name is blank, and Refine on a filled Description SHALL stay enabled. The prompt editor has no avatar and no tags, so it gains no avatar action. Without the prop the editor behaves exactly as before. The library SHALL contain no endpoint, model, i18n or feature-flag knowledge, and the host SHALL pass the prop only while Description generation is available. The Instructions refinement is unchanged.

#### Scenario: Empty Description with generation on

- **WHEN** the host passes `onGenerateDescription` and the Description is empty
- **THEN** the Description action is enabled, reads the generate label, and activating it calls `onGenerateDescription` with the current Name and no tags

#### Scenario: Blank Name

- **WHEN** generation is on, the Description is empty and the Name is blank
- **THEN** the generate action is disabled

#### Scenario: Without the prop

- **WHEN** `onGenerateDescription` is not passed and the Description is empty
- **THEN** the refine action stays disabled as before
