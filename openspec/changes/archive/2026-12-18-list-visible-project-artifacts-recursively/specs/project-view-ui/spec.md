## MODIFIED Requirements

### Requirement: ProjectViewPage owns the project's outputs through useProjectArtifacts

`ProjectViewPage` (`apps/chat/src/pages/ProjectViewPage/ProjectViewPage.tsx`) SHALL own the outputs state through `useProjectArtifacts(projectId)`. The page calls the shared hook `useProjectArtifacts(client, projectId)` in `libs/chat-hooks/src/project/use-project-artifacts.ts` with `projectsClient`. The page owns the state, not the section, so that the project watch can refresh it (see the `project-view-live-updates` capability). No new React context is added: the page is the only consumer.

The shared hook SHALL:

- take `client: Pick<ProjectsApiClient, 'listProjectArtifacts'>`, which must be referentially stable, and `projectId: string | null`;
- return `{ items, isLoading, hasError, retry, refresh }`, where `items` are `ProjectArtifactItemDto[]` in the BFF's newest-first order;
- read once per project id and on `retry`, starting with `isLoading: true`;
  - a `null` id is `{ items: [], isLoading: false, hasError: false }` with no request;
  - a failed read is `hasError: true` with no items;
  - a `retry` keeps `hasError` until its read settles, while a project change resets the state;
- treat `refresh()` as a silent re-read:
  - it never sets `isLoading` or `hasError`;
  - it replaces `items` on success and keeps them on failure;
  - while a read is in flight it marks that read pending, and the read lists once more before it settles, so a write during the first read is not lost;
  - it is a no-op in the error state;
- abort a request in flight on a newer `refresh`, a `retry`, a project change or unmount. It follows the `useFavicon` pattern: async/await, and an `AbortController` per request.

`ProjectsApiClient` (`libs/chat-hooks/src/project/projects-api-client.ts`) SHALL gain `listProjectArtifacts(projectId, signal?)`, which forwards to the generated `listProjectArtifacts({ id: projectId })`. `ProjectsConfiguredClient` gains the generated method's signature. The hook never constructs or configures a client.

`mapProjectArtifactsToOutputs(items)` in `libs/chat-hooks/src/project/project-mapping.ts` SHALL map each item to `ProjectOutputItem { id, name, contentType }`: `id` is `path ?? name`, and display `name` is the final segment of the API's `name`, supporting legacy full-path names. The `contentType` is `inferMimeTypeFromPath(path ?? name)`, or `''` when that returns nothing. The page memoises the mapped items with `useMemo`. Output callbacks and selection use identity, not the display basename.

The page always renders `ProjectOutputs` once the project is loaded, and passes it to `ProjectConversationsSection` as `outputs` (see the `project-conversations-ui` capability). The component itself shows no section while the first read is in flight or when there are no outputs.

**Feature flag:** none beyond the page's own `features.projectsEnabled` (`PROJECTS_ENABLED` / `PROJECTS_ENABLED_ROLES`). **Observability:** no new metric or analytics event; the BFF route is covered by `MetricsInterceptor`.

#### Scenario: A project with outputs

- **WHEN** the view page loads a project whose `listProjectArtifacts` answers `summary.md` and `report.pdf`
- **THEN** `ProjectOutputs` renders between the chat input and the Chats list with the cards `summary.md` and `report.pdf`, in that order

#### Scenario: A project without outputs

- **WHEN** `listProjectArtifacts` answers `{ items: [] }`
- **THEN** no Outputs heading or region renders, and the Chats list follows the chat input directly

#### Scenario: Outputs fail to load

- **WHEN** `listProjectArtifacts` rejects on the first read
- **THEN** the Outputs heading renders with `projects.outputs.error` and a Retry button, and activating Retry reads again

#### Scenario: A failed silent refresh keeps the cards

- **WHEN** two outputs are shown and a `refresh()` rejects
- **THEN** both cards stay, and no error renders

#### Scenario: Read-only project shows outputs

- **WHEN** a shared project (`canEdit: false`) with one output is opened
- **THEN** the Outputs section renders its card, with no chat input above it


### Requirement: ProjectOutputs is a host-agnostic presentational component in libs/projects

`libs/projects` SHALL export `ProjectOutputs` (`libs/projects/src/components/ProjectOutputs/ProjectOutputs.tsx`) and its types from `libs/projects/src/models/project-outputs-props.ts`: `ProjectOutputsProps`, `ProjectOutputItem`, `ProjectOutputsLabels`, `ProjectOutputsColors`, `ProjectOutputsTypography` and `ProjectOutputsStyles`.

| Prop | Contract |
| --- | --- |
| `items` | `ProjectOutputItem[]` (`{ id?: string; name: string; contentType: string }`; `id` is opaque identity, falling back to `name`), in display order. The lib does not sort. |
| `onOpenOutput` | `(id: string) => void`, called with `item.id ?? item.name` when a card is activated. The host decides what opens. |
| `selectedOutputId` | optional `string`: the card identity that renders selected; takes precedence over `selectedOutputName`. |
| `selectedOutputName` | optional `string`: legacy display-name selection, used only when `selectedOutputId` is unset. |
| `hasError` | optional `boolean`, default `false`: renders the error text and the retry action instead of cards. |
| `onRetry` | optional `() => void`: the retry action, hidden when omitted. |
| `previewLimit` | optional `number`, default `6`: the cards shown before "See all". |
| `labels` | optional `ProjectOutputsLabels`: `title`, `seeAllLabel(count)`, `showLessLabel`, `openOutputLabel(name, id?)`, `errorLabel`, `retryLabel`, each optional with an English default. |
| `styles` | optional `ProjectOutputsStyles` (`colors`, `typography`). |

Rendering:

- **Empty.** With no `items` and no `hasError`, it SHALL render no section, only an empty visually hidden `LiveRegion`. That region is the same node that later carries the error text, so the error is announced.
- **Section.** Otherwise it renders a `<section aria-labelledby>` whose `<h2>` is `labels.title`, styled with `typography.titleClassName`, default `'dial-body-semi-text'`. This is the same level as the Chats heading.
- **Cards.** The first `previewLimit` items render as a `<ul>` of `AttachmentCard`s from `@epam/ai-dial-attachment-input`, the same 100×100 cards as the Details panel's context files, with 8 px gaps (`gap-2`).
  - Each card is a `DisplayAttachment` with `id: item.id ?? item.name`, `status: RequestStatus.Idle` and `type: getAttachmentTypeFromMime(contentType)`.
  - It takes `onClick` → `onOpenOutput`, `isSelected` when its identity matches `selectedOutputId` (otherwise legacy `name === selectedOutputName`), and `labels.clickLabel = openOutputLabel(name, id)`. The visible filename remains `name` and keys use identity.
  - A card offers no rename, delete or upload action, and the section has no add control.
- **Collapsed row.** The row is `flex-nowrap` with `overflow-x-auto` at every width, inside a `min-w-0` container, so only the row scrolls.
- **See all.** When `items.length > previewLimit`, a kit `LinkButton` after the heading reads `seeAllLabel(items.length)`. Activating it renders every item in a wrapping (`flex-wrap`) list, and the button then reads `showLessLabel` and collapses again.
  - The button carries `aria-expanded` and `aria-controls` (the list's id).
  - The expanded state is the component's own state, so a new `items` array does not reset it.
- **Error.** `hasError` renders `errorLabel` in the section, in `typography.helperClassName` (default `'dial-tiny-text'`), with that visible copy `aria-hidden`. The always-mounted polite `LiveRegion` announces the same text.
  - When `onRetry` is set, the section also renders a kit `GhostButton` labelled `retryLabel`.
  - When `hasError` turns `false` after that button was activated, focus moves to the section's `<h2>` (`tabIndex={-1}`) instead of falling to the page body.

**Colors** (`ProjectOutputsColors`, set with `buildCssVars` and read in `ProjectOutputs.module.scss`): `headingText` → `--po-heading-text`, fallback `--text-primary`, and `secondaryText` → `--po-secondary-text`, fallback `--text-secondary`.

**Isolation.** The lib gets plain data and callbacks only. It SHALL NOT know the `/api` routes, the `{projectId}/files/artifacts/{name}` locator, the generated client, the canvas or i18n. `npm run lint:check` enforces `@nx/enforce-module-boundaries` (`type:ui`).

`ProjectOutputs` is memoised with `memo`. `ProjectOutputs` and its types are documented in `libs/projects/README.md` with a compiling example.

#### Scenario: Cards beyond the preview limit are behind See all

- **WHEN** `ProjectOutputs` renders 9 items with the default `previewLimit`
- **THEN** 6 cards render, and a button named `See all (9)` has `aria-expanded="false"`

#### Scenario: See all expands and collapses in place

- **WHEN** the user activates `See all (9)`
- **THEN** 9 cards render in a wrapping list, and the button reads `Show less` with `aria-expanded="true"`
- **AND** activating it again shows 6 cards

#### Scenario: No See all when everything fits

- **WHEN** 4 items render
- **THEN** 4 cards render, and there is no See all button

#### Scenario: Activating a card

- **WHEN** the user activates the card named `Preview report.pdf`
- **THEN** `onOpenOutput` is called with `report.pdf`

#### Scenario: Selected card

- **WHEN** `selectedOutputName` is `report.pdf`
- **THEN** that card renders selected, and no other does

#### Scenario: Duplicate display names retain separate identities

- **WHEN** two cards named `report.pdf` have ids `run-1/report.pdf` and `run-2/report.pdf`, and `selectedOutputId` is the second id
- **THEN** only the second card is selected, and activating it calls `onOpenOutput('run-2/report.pdf')`
- **AND** both display only `report.pdf`, and the host may distinguish their accessible names through the optional label id argument

#### Scenario: Id selection takes precedence over legacy name selection

- **WHEN** both selection props are supplied
- **THEN** only the card matching `selectedOutputId` renders selected

#### Scenario: Nothing to show

- **WHEN** `items` is empty and `hasError` is `false`
- **THEN** `ProjectOutputs` renders no section or heading, only an empty live region

#### Scenario: A failure is announced through the region mounted before it

- **WHEN** `ProjectOutputs` renders empty and then with `hasError`
- **THEN** the `status` region is the same node in both renders, and it then reads `Could not load outputs`

#### Scenario: Focus follows a successful retry

- **WHEN** the user activates Retry and the next render has items and no error
- **THEN** focus is on the Outputs heading

### Requirement: An output opens in the attachment canvas, as a context file does

`ProjectViewPage` SHALL open an output the way it opens a context file (see the `project-context-file-preview` capability). Its `onOpenOutput(id)` calls `openAttachmentCanvas(attachment, key, startCanvasRequest())` with:

- `attachment = toProjectOutputAttachment({ id, name, contentType }, projectId)`, whose `url` is the output locator `{projectId}/files/artifacts/{id}` with every segment percent-encoded, from `toProjectArtifactUrl` in `apps/chat/src/utils/dial-file.ts`; `id` is the full artifact-relative path and `name` the basename shown in the header and used for download filenames;
- `key = toProjectPreviewKey(projectId, 'artifacts/' + id)`. A context file name cannot contain `/`, so an output and a context file with the same name are never the same preview and never both render selected.

The shared `toStoredProjectFileAttachment` (`libs/chat-hooks/src/project/project-file-preview.ts`, exported from `@epam/ai-dial-chat-hooks/project`) SHALL take the locator builder for the folder as a required parameter, so that context and output cards share it; `apps/chat/src/utils/project-file-preview.ts` binds it to the app's locator builders.

`resolveDialUrl` SHALL map an output locator to `GET /api/v1/projects/{encodeURIComponent(projectId)}/artifacts/{encodeURIComponent(relativePath)}` (see the `project-detail-api` capability), through `resolveProjectFileDownloadUrl`:

- The id is parsed by `parseDialProjectFileId` (`libs/chat-hooks/src/files/dial-file.ts`), the one parser of the shape; the app maps its result to a route. The id SHALL start with `projects/`. The project id is everything before the **first** `/files/` after `projects/{bucket}/`, and the in-project path is everything after it. `files` is a name DIAL Core reserves, so no project path contains a `files` segment. A raw `#…` is a fragment and is ignored.
- Every segment of the project id and of the in-project path SHALL be decoded with `decodeURIComponent` before it is encoded for the route. Both inputs are percent-encoded per segment:
  - the app's own locators, which `toProjectContextFileUrl` and `toProjectArtifactUrl` encode, so a `#` in a name is `%23`;
  - DIAL Core's ids, as they arrive in message attachments (see the `project-conversations-ui` capability).
- A segment that fails to decode, or is empty after decoding, makes the locator resolve to nothing.
- An in-project path of `artifacts/` followed by one or more segments maps to the artifact route, with those segments joined by `/` as `relativePath`. A path of `context/` followed by exactly one segment maps to the context-file route. Every other path resolves to nothing.
- The shared canvas content resolvers, the canvas Download action and `resolveAbsoluteDialUrl` therefore reach outputs with no project-specific fetch.
- **Generated-client impact:** none for the canvas; it requests the route by URL.

The Outputs section SHALL render the flat visible-output list returned by the artifact API. `mapProjectArtifactsToOutputs` in `libs/chat-hooks/src/project/project-mapping.ts` SHALL map `path ?? name` to opaque card `id` and the final segment of `name` to its display name, keeping legacy name-only responses usable. The callback value, preview identity and selected-output identity SHALL preserve the full artifact-relative path; equal basenames in different folders SHALL remain distinct. A nested path SHALL work from an output card as well as from a message attachment. No new folder-tree UI or second hidden-path policy is added to the page or presentation library.

The page derives `selectedOutputId` from the preview hook's existing `selectedOutputName`: the card id after the `artifacts/` prefix in the project scope, or `undefined`. It passes this to `ProjectOutputs.selectedOutputId`, and `isDetailsStacked` to `ProjectView` while either a context file or an output is open. The host's translated `openOutputLabel(name, id)` retains full-path accessible context; visible card and canvas names remain basenames.

Handlers are memoised with `useCallback`. The existing page-owned `useProjectArtifacts` state, translated labels, loading/empty/error behavior, keyboard access, logical layout, and RTL treatment SHALL remain unchanged. Presentation libraries SHALL continue to receive plain output data and callbacks; the host retains locator and download-route knowledge. The existing `PROJECTS_ENABLED` / `PROJECTS_ENABLED_ROLES` gate is unchanged, and no new analytics event is introduced.

#### Scenario: Opening an output

- **WHEN** the user activates the `report.pdf` output card of `projects/bucket-1/support`
- **THEN** one `GET /api/v1/projects/projects%2Fbucket-1%2Fsupport/artifacts/report.pdf` request is made, and the canvas shows the PDF
- **AND** the `report.pdf` output card renders selected, and the Details panel stacks below the main column

#### Scenario: Locator mapping

- **WHEN** the locator `projects/bucket-1/support/files/artifacts/Q4 deck.pptx` is resolved
- **THEN** it maps to `/api/v1/projects/projects%2Fbucket-1%2Fsupport/artifacts/Q4%20deck.pptx`
- **AND** an output locator with no file name, or with an empty segment, resolves to nothing

#### Scenario: A Core-encoded output id is not encoded twice

- **WHEN** the id `projects/bucket-1/Q4%20launch/files/artifacts/report%20v2.md` is resolved
- **THEN** it maps to `/api/v1/projects/projects%2Fbucket-1%2FQ4%20launch/artifacts/report%20v2.md`
- **AND** the same project and file written unencoded, `projects/bucket-1/Q4 launch/files/artifacts/report v2.md`, maps to the same URL

#### Scenario: A nested output maps to the artifact route

- **WHEN** the id `projects/bucket-1/support/files/artifacts/run-1/data.csv` is resolved
- **THEN** it maps to `/api/v1/projects/projects%2Fbucket-1%2Fsupport/artifacts/run-1%2Fdata.csv`

#### Scenario: A nested output card opens its own file

- **WHEN** the artifact API returns `{ name: 'data.csv', path: 'run-1/data.csv' }` for `projects/bucket-1/support`, and the user activates that output card
- **THEN** the existing canvas flow requests `/api/v1/projects/projects%2Fbucket-1%2Fsupport/artifacts/run-1%2Fdata.csv`
- **AND** the full `run-1/data.csv` card identity is selected

#### Scenario: Equal basenames in different folders have separate previews

- **WHEN** the Outputs section contains two `report.pdf` cards with ids `run-1/report.pdf` and `run-2/report.pdf`, and the user opens the second card
- **THEN** the preview targets `run-2/report.pdf` and only that card renders selected
- **AND** the card and canvas display `report.pdf`, without the folder path

#### Scenario: The project id ends at the first files segment

- **WHEN** the id `projects/b/p/files/artifacts/files/artifacts/x.csv` is resolved
- **THEN** the project id is `projects/b/p` and the relative path is `files/artifacts/x.csv`

#### Scenario: Unresolvable ids

- **WHEN** the id is `projects/b/p/files/tmp/x.csv`, `projects/b/p/files/artifacts/%E0%A4%A.csv` (a malformed escape) or `projects//files/artifacts/a.csv`
- **THEN** it resolves to nothing, and no request is made

#### Scenario: Same name in context and outputs

- **WHEN** the project has a context file `notes.md` and an output `notes.md`, and the output is open in the canvas
- **THEN** only the output card renders selected

### Requirement: Outputs strings, layout, RTL and accessibility

**i18n.** `apps/chat/src/hooks/projects/useProjectOutputsLabels.ts` SHALL fill every `ProjectOutputsLabels` field with `t()`, memoised on `t`, through `ProjectsI18nKeys` members in `apps/chat/src/constants/translation-keys.ts`. New keys in `apps/chat/src/i18n/locales/en.json`:

| Key (enum member) | English |
| --- | --- |
| `projects.outputs.title` (`OutputsTitle`) | `Outputs` |
| `projects.outputs.seeAll` (`OutputsSeeAll`) | `See all ({{count}})` |
| `projects.outputs.error` (`OutputsError`) | `Could not load outputs` |

It reuses the following keys rather than adding new ones:

- `buttons.showLess` (`ButtonsI18nKeys.ShowLess`) for `showLessLabel`;
- `buttons.retry` for `retryLabel`;
- `projects.view.openFile` (`Preview {{name}}`) for `openOutputLabel`.

**Mobile.** On `mobile` the section stays in the main column above the Chats list. The card row scrolls horizontally inside the column; at 320 px wide the page itself has no horizontal scroll. It uses the named breakpoints only (`mobile`, `desktop`), with no JS width check.

**RTL.** Only logical utilities are used (`gap-*`, `ms-*`/`me-*`, `ps-*`/`pe-*`, `text-start`). In RTL the row starts at the inline start (right) and scrolls towards the inline end. No directional icon is used, so nothing is mirrored. The lib never reads the language.

**Accessibility (WCAG 2.1 AAA).**

- The section is a `<section>` named by its `<h2>`.
- Every card is the `AttachmentCard`'s `role="button"` element, with `aria-pressed` for the selected one. The app's translated accessible name is `Preview {identity}`, where `identity` is the supplied artifact-relative `id`, falling back to `name` when no id is supplied. The existing `projects.view.openFile` key interpolates `id ?? name`; the visible card filename remains the basename. Path-qualified labels SHALL distinguish equal basenames in separate folders and retain the visible filename in the accessible name. Each card is reachable in DOM order with Tab and activated with Enter or Space.
- See all is a native button with `aria-expanded` and `aria-controls`.
- After a collapse, focus stays on the See all button.
- The error text is announced through a `LiveRegion` mounted before it, and focus moves to the heading after a successful retry.
- Focus rings are the kit's own, and the text and icon contrast comes from the kit tokens.

#### Scenario: Labels are translated

- **WHEN** the app language changes
- **THEN** the Outputs heading, See all, Show less, the card names and the error text re-render in that language

#### Scenario: No page scroll at 320 px

- **WHEN** the view page renders 6 outputs at a 320 px viewport
- **THEN** `document.documentElement.scrollWidth` equals its `clientWidth`, and the card row's own `scrollWidth` exceeds its `clientWidth`

#### Scenario: Keyboard access

- **WHEN** a keyboard user tabs from the chat input
- **THEN** focus reaches the See all button and each output card, before the Chats list

#### Scenario: Equal display filenames have distinct accessible names

- **WHEN** two output cards display `report.pdf` with identities `run-1/report.pdf` and `run-2/report.pdf`
- **THEN** their English accessible names are `Preview run-1/report.pdf` and `Preview run-2/report.pdf`, while both visible filenames remain `report.pdf`
- **AND** a name-only `report.pdf` card is named `Preview report.pdf`
