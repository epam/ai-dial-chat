# catalog-unpublish-flow Specification

## Purpose
How the catalog details panel offers Unpublish for a published catalog entity, confirms the folder, and reports the result: a removal request awaiting an administrator, or a removal approved in the same call for an approver.

## Requirements

### Requirement: The catalog details Manage menu offers Unpublish

`libs/catalog`'s details header (`Details/Header/Header.tsx`) SHALL render an `Unpublish` entry in the Manage dropdown, occupying `Publish`'s position. It uses `IconWorldOff` (`@tabler/icons-react`) at `DIAL_ICON_SIZE.SM` with `aria-hidden`, and its label comes from `texts.unpublishLabel`, defaulting to the lib's English `'Unpublish'`.

`Publish` and `Unpublish` SHALL be mutually exclusive: the menu SHALL carry exactly one of the two, whichever matches the item's current state. `Publish` SHALL be suppressed whenever `Unpublish` is shown, regardless of what `isPublishVisible(item)` returns. An item with no published copy offers `Publish`; an item with at least one published folder offers `Unpublish` instead.

This deliberately removes the ability to publish an already-published item a second time (to another folder, or a re-publish of the same one) from the menu; republishing stays reachable by unpublishing first. Because the history lookup is lazy, the entry MAY start as `Publish` and become `Unpublish` when the response lands — which is why the lookup already fires on hover/focus of the Manage trigger (and again, guarded, on menu open), so it is normally settled before the menu is visible.

Neither entry renders when the panel is `isReadonly`. Where the host's `isPublishPrimary(item)` returns `true`, whichever of `Publish`/`Unpublish` applies renders as a button in the action row instead of inside the Manage menu, and hovering or focusing that button also starts the history lookup. While the lookup is still outstanding and the host's `isUnpublishVisible(item)` returns exactly `true`, the Manage trigger stays rendered even if the menu would otherwise be empty, so an item whose only entry would be `Unpublish` is never left without a trigger.

The entry SHALL NOT use the `danger` dropdown treatment. Unpublishing removes a published copy but destroys nothing the owner holds — the source entity is untouched and can be published again — so it sits with Edit/Download rather than with Delete.

Clicking it SHALL call `onOpenUnpublish`, a new prop the panel supplies; the header itself performs no request and knows nothing about how a resource is unpublished.

#### Scenario: Unpublish replaces Publish for a published item
- **GIVEN** publish history has resolved to at least one published folder for the item
- **WHEN** the Manage menu is opened
- **THEN** `Unpublish` renders in `Publish`'s position with a non-danger treatment, and `Publish` is not rendered

#### Scenario: Publish holds the slot for an unpublished item
- **GIVEN** the item has no published folder, or its publish history has not resolved yet
- **WHEN** the Manage menu is opened
- **THEN** `Publish` renders and `Unpublish` is not rendered

#### Scenario: Neither entry applies
- **GIVEN** `isPublishVisible(item)` returns `false` and the item has no published folder
- **WHEN** the Manage menu is opened
- **THEN** neither `Publish` nor `Unpublish` is rendered

#### Scenario: Host label overrides the default
- **GIVEN** `texts.unpublishLabel` is supplied
- **THEN** the entry uses it instead of `'Unpublish'`

### Requirement: Unpublish visibility is derived from publish history

The entry SHALL be shown only when the panel holds at least one published folder for the current item from resolved publish history, combined (AND) with an optional caller-supplied `isUnpublishVisible(item)` rule, the presence of an `onUnpublish` callback, and a non-`isReadonly` panel. Folders are deduplicated by their joined path (an item republished to the same folder yields it once), keeping history order.

The panel already fetches history through `getPublishHistory(item)` when the publish sub-view opens. That fetch SHALL be lifted so it also runs when the Manage trigger is hovered or focused and when the menu opens — the same lazy trigger `Header.tsx` uses for its recipient-count lookup — via the panel's `requestPublishHistory`, guarded by a ref holding the item id whose lookup has started so it runs once per item. It SHALL NOT run on panel open or on item render, with one exception: when the host affirmatively marks the item unpublishable (`isUnpublishVisible(item) === true`, with `onUnpublish` supplied and the panel not readonly), the panel prefetches history up front so the header's menu-or-button arrangement is settled before the pointer arrives. A successful publish through the publish sub-view releases the guard and re-fetches history, so the newly published folder can offer `Unpublish`.

Resolution states:

| History state | Entry |
|---|---|
| Not requested / in flight | withheld |
| Resolved with ≥ 1 entry | shown |
| Resolved with 0 entries | hidden |
| Failed | hidden |

Hiding on failure is deliberate and differs from `Revoke access`, which stays reachable when its lookup fails. Revoke needs the lookup only for a count in its label; Unpublish needs the folder itself to build the request, so an entry shown without history could not do anything if clicked. A failed lookup is retried the next time the menu is opened, and the 60-second server-side history cache keeps a transient failure short-lived.

Publish history fetched for the menu and publish history fetched for the publish sub-view SHALL be the same state, fetched once per item (until a failure or a successful publish releases the guard) — opening Publish after opening the menu SHALL NOT issue a second request.

#### Scenario: Entry appears once history resolves with entries
- **GIVEN** the item has been published to one folder
- **WHEN** the user opens the Manage menu
- **THEN** the history lookup runs and, once resolved, `Unpublish` is present

#### Scenario: Never-published item offers no Unpublish
- **GIVEN** history resolves to an empty array
- **THEN** `Unpublish` is absent from the menu

#### Scenario: A failed history lookup hides the entry
- **GIVEN** `getPublishHistory` rejects
- **THEN** `Unpublish` is absent, no error notification is raised, and the next menu open retries the lookup

#### Scenario: The lookup is not repeated for the same item
- **WHEN** the user hovers the Manage trigger, opens the menu, closes it, and opens the publish sub-view
- **THEN** `getPublishHistory` has been called exactly once for that item

#### Scenario: Switching items discards the previous item's history
- **WHEN** the panel's `item.id` changes
- **THEN** the cached history, its resolution state, and the started-lookup ref are reset, and no response from the previous item can make `Unpublish` appear for the new one

### Requirement: Unpublish opens a confirmation sub-view carrying the folder choice

Selecting `Unpublish` SHALL open the details panel's in-place confirmation sub-view with `DetailsConfirmationKind.Unpublish` (see `catalog-details-confirmation-subview`), never a modal popup and never a second slide-in panel.

The sub-view's body depends on how many folders the item is published to:

- **Exactly one folder** — static copy naming that folder (the public root, which has no path segments, is named with `publishLabels.rootFolderLabel ?? 'Organization'`), and the confirm button is enabled immediately.
- **More than one folder** — the published folders render as a single-select radio group under the message, in the order history returns them (most recently published first), with none preselected. The confirm button stays disabled until the user picks one.

Selecting a folder SHALL NOT trigger any request; the choice is local panel state, cleared when the confirmation is cancelled, when the sub-view closes, and when `item.id` changes.

Confirming SHALL call `onUnpublish(item, folderPath)`, where `folderPath` is the selected folder's path segments — the same `string[]` shape `onPublish` receives — and the lib performs no request itself.

Copy resolves from `ItemDetailsTexts` with English defaults:

| Slot | Text key | Default |
|---|---|---|
| Sub-view title | `unpublishConfirmTitle` → `unpublishLabel` | `'Unpublish'` |
| Message | `unpublishConfirmMessage(name, folder)` | `Unpublish <strong>{name}</strong> from "{folder}"? The request is submitted for admin approval.` |
| Message (multi-folder) | `unpublishSelectFolderMessage(name)` | `Choose which folder to unpublish <strong>{name}</strong> from. The request is submitted for admin approval.` |
| Folder group label | `unpublishFolderGroupAriaLabel` | `'Published folders'` |
| Consequences | `unpublishConfirmConsequences` | `'Everyone loses access to the published copy'`, `'Your own copy is not deleted'`, `'You can publish it again later'` |
| Confirm label | `unpublishLabel` | `'Unpublish'` |
| Loading status | `unpublishingStatusLabel` | `'Requesting unpublish'` |

Every one of these SHALL be reachable from `index.ts` through the exported `ItemDetailsTexts` type, and every one SHALL be forwarded from `DetailsPanel` to the place that renders it — a declared label that never reaches its element leaves the host's translation unused.

#### Scenario: Single published folder confirms directly
- **GIVEN** history holds one folder
- **WHEN** the user selects `Unpublish`
- **THEN** the sub-view names that folder in its message, renders no radio group, and the confirm button is enabled

#### Scenario: Multiple folders require a choice
- **GIVEN** history holds three folders
- **WHEN** the sub-view opens
- **THEN** all three render as radio options with none selected and the confirm button disabled
- **WHEN** the user selects one
- **THEN** the confirm button becomes enabled

#### Scenario: Confirming reports the chosen folder
- **WHEN** the user confirms with `Organization/Data Science` selected
- **THEN** `onUnpublish` is called with the item and `['Organization', 'Data Science']`

#### Scenario: Cancelling clears the selection
- **WHEN** the user selects a folder, backs out, and reopens the confirmation
- **THEN** no folder is preselected and the confirm button is disabled again

### Requirement: Unpublish result handling stays with the host

While `onUnpublish` is in flight the sub-view SHALL show the shared confirming state — confirm and back disabled, the loading status text announced through the existing `role="status"` region — reusing the panel's single `isConfirming` flag rather than adding per-action state.

`onUnpublish` MAY resolve with an `UnpublishOutcome` (`libs/catalog`, string enum with members `Requested = 'requested'` and `Removed = 'removed'`, exported from the package root). Its signature becomes `(item, folderPath: string[]) => Promise<UnpublishOutcome | void> | UnpublishOutcome | void`; a host that resolves with nothing keeps today's behaviour.

On resolve with nothing or `UnpublishOutcome.Requested`, the confirmation closes and the panel returns to the details content. The panel SHALL NOT close, SHALL NOT remove the item from view, and SHALL NOT mutate its cached publish history: the removal is pending approval, so the folder is still published (see `catalog-publish-api`). Its `run` entry in `CONFIRMATIONS` (`libs/catalog/src/components/Details/hooks/details-confirmation-table.tsx`) therefore resolves `false`; that return value is the only thing that decides whether the panel closes.

On resolve with `UnpublishOutcome.Removed`, the published copy no longer exists, so the confirmation closes and the panel closes as it does after `Delete` (`onClose`). The lib learns the outcome only from this return value; it never decides it.

On reject, the confirmation closes the same way and the item stays visible. Success and failure feedback are both the host's responsibility — the lib raises no notification and renders no error text, matching how `onDelete`/`onRevokeShare` already behave.

#### Scenario: In-flight state is announced
- **WHEN** the user confirms and `onUnpublish` has not settled
- **THEN** the confirm and back controls are disabled and the loading status text is exposed to assistive tech

#### Scenario: Success returns to details with the panel open
- **WHEN** `onUnpublish` resolves with `UnpublishOutcome.Requested` or with nothing
- **THEN** the confirmation closes, the details content is shown again, the panel stays open, and the folder still appears in publish history

#### Scenario: Failure is not reported by the lib
- **WHEN** `onUnpublish` rejects
- **THEN** the confirmation closes, the item remains visible, and the lib renders no error message

#### Scenario: A removal closes the panel
- **WHEN** `onUnpublish` resolves with `UnpublishOutcome.Removed`
- **THEN** the confirmation closes and `onClose` is called

#### Scenario: A host that returns nothing keeps the panel open
- **WHEN** `onUnpublish` resolves with `undefined`
- **THEN** the panel stays open on the details content, as for `UnpublishOutcome.Requested`

### Requirement: The app wires Unpublish to the BFF endpoint and its notification

`apps/chat/src/components/CatalogView/CatalogView.tsx` SHALL pass `onUnpublish` (and `isUnpublishVisible`) to `DetailsPanel`, using `handleUnpublish` from `useCatalogPublishing` (`apps/chat/src/hooks/useCatalogPublishing/useCatalogPublishing.ts`). `handleUnpublish` maps the item type with `toPublishEntityType` (throwing for a non-publishable type) and calls the `unpublishCatalogEntity` wrapper in `apps/chat/src/server-api/publish.api.ts` (bound from `createPublishApiClient` in `@epam/ai-dial-chat-hooks`) with the entity type, id, `{ folderPath: <selected folder joined with `/`>, version }` (version only when the item has one).

**Who is offered Unpublish.** `useCatalogPublishing` owns the decision; `libs/catalog` receives only its result through the existing callbacks and learns nothing about ownership, admin status, or the access endpoint.

- `isUnpublishVisible(item)` SHALL return `true` exactly when the item is a public copy (`isPublicCatalogEntityId(item.id)`) of a publishable type (`toPublishEntityType(item.type) != null`). It SHALL NOT consult `hasPublishWriteAccess`: folder write access says nothing about who published the copy, and every non-restricted folder passed it, which is what offered Unpublish to every user on every copy ([#9180](https://github.com/epam/ai-dial-chat/issues/9180)).
- Who may actually request it is resolved asynchronously through `getPublishHistory` (see `catalog-publish-flow`): for an administrator (`isAdmin`, from the session's `/auth/me` profile) the public copy's single folder entry is synthesised without a request; for anyone else it is synthesised only when `getCatalogUnpublishAccess(entityType, item.id)` answers `canUnpublish: true`, and history resolves to `[]` otherwise. An empty history hides the entry, so a non-owner never sees `Unpublish`. A failed access lookup rejects `getPublishHistory`, which the panel already treats as "hidden, retry next open".
- Because `isUnpublishVisible` answers `true` for every public copy, the panel's existing prefetch rule runs the lookup when the details panel opens. For a non-owner the Manage trigger can show for the duration of that lookup and then disappear if nothing else is in the menu; this is the existing "lookup outstanding" behaviour, not a new state.

The backend rejects a non-owner, non-admin request with 403 regardless (see `catalog-unpublish-api`); the UI gate only keeps an action the caller cannot complete off the menu.

On success with `outcome: "requested"`, or with no `outcome` in the response, it SHALL raise exactly one notification through `useOperationNotification`'s `notifyOperationSuccess` with `EntityOperation.UnpublishRequested`, the entity resolved by `resolveCatalogItemEntity(item.type, deployment, schemas)`, and `{ name, folder, type }` where `folder` is `getPublishFolderLabel(folderPath, t)` (the leaf segment, or the translated Organization label for the root) and `type` is the schema display name — the same interpolation shape the publish success notification uses — and resolve with `UnpublishOutcome.Requested`.

On success with `outcome: "removed"` it SHALL instead raise exactly one success notification with title `t(PublishI18nKeys.UnpublishedTitle)` ("Unpublished") and message `t(PublishI18nKeys.UnpublishedMessage, { name, folder })` ("\"{{name}}\" was unpublished from \"{{folder}}\"."), refetch the list of the item's type with the same `refetch*` function the Delete path uses, and resolve with `UnpublishOutcome.Removed` so the panel closes.

On failure it SHALL reuse `usePublishErrorNotification` (passed in as `showPublishError`, called with `EntityOperation.UnpublishRequested`), which already maps status, message, trace id, and the offline case, and SHALL rethrow so the panel's rejection path runs; no new error copy is introduced, including for the new ownership 403.

All strings SHALL come from `t()` with keys declared in `apps/chat/src/constants/translation-keys.ts`; no raw key literal and no English string may appear in the wiring. `libs/catalog` SHALL learn nothing about the endpoint, the entity-type enum, the generated client, or how ownership is decided — it receives only the callbacks and the labels.

`isUnpublishVisible` and `getPublishHistory` SHALL stay `useCallback`-memoised, so the panel's per-item guard is not defeated by a new function identity on every render. `getPublishHistory` lists `isAdmin` as its one dependency, so a change in admin status re-derives it; `isUnpublishVisible` reads no state and has none. `isUnpublishDirect` (see "Approvers see direct unpublish copy") is memoised the same way on the flag and the org-unit rights; it does not read `isAdmin`.

#### Scenario: Confirming issues the request
- **WHEN** the user confirms unpublish for a toolset published to `Organization/Data Science`
- **THEN** `unpublishCatalogEntity` is called with the toolset's entity type and id, `folderPath: 'Organization/Data Science'`, and the item's version

#### Scenario: Success raises the request-pending notification
- **WHEN** the request resolves with `outcome: "requested"`
- **THEN** one success notification is raised via `notifyOperationSuccess(..., EntityOperation.UnpublishRequested, { name, folder, type })`

#### Scenario: Failure reuses the shared publish error notification
- **WHEN** the request rejects with a 403
- **THEN** `usePublishErrorNotification` raises the error notification with the response's own message and trace id, and no success notification is raised

#### Scenario: Owner sees Unpublish on their public copy
- **GIVEN** a non-admin user and `getCatalogUnpublishAccess` answers `canUnpublish: true` for a public copy
- **WHEN** they open its details panel and the Manage menu
- **THEN** `Unpublish` is offered for the copy's folder

#### Scenario: Non-owner does not see Unpublish
- **GIVEN** a non-admin user and `getCatalogUnpublishAccess` answers `canUnpublish: false`
- **WHEN** they open the public copy's details panel and the Manage menu
- **THEN** `Unpublish` is not rendered

#### Scenario: Administrator sees Unpublish without a lookup
- **GIVEN** `isAdmin` is `true`
- **WHEN** they open any public copy's details panel
- **THEN** `Unpublish` is offered and `getCatalogUnpublishAccess` is not called

#### Scenario: Folder write access no longer grants Unpublish
- **GIVEN** a non-admin user, `hasPublishWriteAccess` would return `true` for the copy's folder, and `canUnpublish` is `false`
- **THEN** `Unpublish` is not rendered

#### Scenario: A personal item never offers Unpublish
- **WHEN** `isUnpublishVisible` is evaluated for an item whose id is in the caller's own bucket
- **THEN** it returns `false`

#### Scenario: A removal raises the unpublished notification and refetches
- **GIVEN** the BFF answers with `outcome: "removed"` for a toolset
- **WHEN** the request resolves
- **THEN** one "Unpublished" notification is raised, `UnpublishRequested` is not, the toolset list is refetched, and `handleUnpublish` resolves with `UnpublishOutcome.Removed`

#### Scenario: A response without outcome is a request
- **GIVEN** the BFF answers without `outcome`
- **WHEN** the request resolves
- **THEN** the "unpublish requested" notification is raised and nothing is refetched

### Requirement: Approvers see direct unpublish copy

`libs/catalog` SHALL accept an optional `isUnpublishDirect?: (item: CatalogItem, folderPath: string[]) => boolean` on the details panel props, next to `isUnpublishVisible`, and four labels with English defaults:

| Label | Default |
| --- | --- |
| `unpublishConfirmMessageDirect` | `(name, folder) => \`Unpublish ${name} from "${folder}"? It is removed for everyone right away.\`` (name emphasized) |
| `unpublishSelectFolderMessageDirect` | `(name) => \`Choose which folder to unpublish ${name} from.\`` (name emphasized) |
| `unpublishSelectFolderMessageMixed` | `(name) => \`Choose which folder to unpublish ${name} from. Removal from a folder you approve takes effect right away; other folders get an admin approval request.\`` (name emphasized) |
| `unpublishingDirectStatusLabel` | `'Unpublishing…'` |

With one published folder the sub-view SHALL use the direct message and status when `isUnpublishDirect(item, folder)` is `true`. With several folders it SHALL use the direct select-folder message when the callback is `true` for every folder, the mixed select-folder message when it is `true` for some but not all of them, and the direct status when it is `true` for the chosen folder. The mixed message exists because the BFF approves per chosen folder: promising a request for every folder would hide that picking an approved folder removes the copy for everyone at once. Without the callback, or when it answers `false` for every folder, the current copy is used. `Catalog` and `DetailsPanel` SHALL forward `isUnpublishDirect` and the four labels to the details confirmation, as they forward `isUnpublishVisible`. The lib learns nothing about admin status, org units, feature flags or endpoints.

The rule is the client half of the BFF's approver rule (`catalog-unpublish-api`, "An approver's unpublish is approved in the same call"). It SHALL live in one pure function, `canUnpublishDirectly`, in `libs/chat-hooks/src/org-units/`, which takes `{ isOrgUnitsEnabled, orgUnits, folderPaths }`. It answers `true` only when `isOrgUnitsEnabled`, the rights are `Ready`, and every folder lies inside an org unit (`isInsideOrgUnit`) and passes `canApprovePublicationsAt`, which already counts full admin access. A plain public folder is never direct, even for an administrator, and the administrator role alone no longer makes an unpublish direct. `useOrgUnits` (`libs/chat-hooks/src/org-units/useOrgUnits/useOrgUnits.ts`) SHALL expose `canApprovePublicationsAt(publicPath)`, built on the existing function of `libs/chat-shared/src/utils/org-unit.ts` and answering `false` until the rights are loaded.

`apps/chat` SHALL provide `useUnpublishDirectCheck({ isActive, shouldRefreshOnOpen })` (`apps/chat/src/hooks/publish/useUnpublishDirectCheck.ts`). It reads `useFeatureFlag('orgUnitsEnabled')` and `useOrgUnitsContext()`. While `isActive` is `true`, it loads the rights the way `useFolderGuards` does: `ensureUnits()` on activation, and, when `shouldRefreshOnOpen` is set, `refreshUnits()` on activation if the rights are already loaded. It returns a memoised `isDirect(folderPaths)`. `CatalogView` passes `isUnpublishDirect` built from it. `libs/catalog` reports no "details opened" event, so `CatalogView` turns the check on when the panel's publish history resolves with at least one folder for an item that `isUnpublishVisible` accepts. The panel asks as soon as it shows such an item; the history result is passed through unchanged. An empty history, a rejected item and selector mode leave the check off. From then on the check stays active for the view (outside selector mode). `shouldRefreshOnOpen` is off, so the rights load once and opening items does not re-read them. This only chooses the copy: the BFF decides independently, and a `requested` outcome is still reported as a request.

New `en.json` keys, with `CatalogI18nKeys` / `PublishI18nKeys` members:

| Key | English |
| --- | --- |
| `catalog.details.unpublish.confirmMessageDirect` | Unpublish <bold>{{name}}</bold> from "{{folder}}"? It is removed for everyone right away. |
| `catalog.details.unpublish.selectFolderMessageDirect` | Choose which folder to unpublish <bold>{{name}}</bold> from. |
| `catalog.details.unpublish.selectFolderMessageMixed` | Choose which folder to unpublish <bold>{{name}}</bold> from. Removal from a folder you approve takes effect right away; other folders get an admin approval request. |
| `publish.unpublishingStatus` | Unpublishing… |
| `publish.unpublishedTitle` | Unpublished |
| `publish.unpublishedMessage` | "{{name}}" was unpublished from "{{folder}}". |

Direction: the copy is plain text in the existing sub-view; no new layout or icon, so RTL needs nothing beyond what the sub-view already does. Accessibility: the status label is announced through the existing `role="status"` region. Not gated by a new feature flag.

#### Scenario: Administrator inside an org unit sees the direct copy
- **GIVEN** the caller approves publications (a DIAL administrator or a unit approver), `features.orgUnitsEnabled` is on, the rights are `Ready` and the item is published to one folder inside an org unit
- **WHEN** they open the unpublish confirmation
- **THEN** the message reads "It is removed for everyone right away." and does not mention admin approval

#### Scenario: Chat administrator without approver rights in Core sees the request copy
- **GIVEN** `isAdmin` is `true`, `features.orgUnitsEnabled` is on, the rights are `Ready`, the item is published to a folder inside an org unit, and the caller has neither Core admin access nor `publications` read and write there
- **WHEN** they open the unpublish confirmation
- **THEN** the message ends with "The request is submitted for admin approval.", the same answer the server gives

#### Scenario: Administrator outside every org unit sees the request copy
- **GIVEN** the caller is an administrator and the item is published to a plain public folder under no org unit
- **WHEN** they open the unpublish confirmation
- **THEN** the message ends with "The request is submitted for admin approval." and the in-flight status reads "Requesting unpublish"

#### Scenario: Unit approver sees the mixed copy when only some folders are theirs
- **GIVEN** a non-admin who approves publications in the unit owning `Delivery`, and an item published to `Delivery/Agents` and `Finance/Reports`
- **WHEN** they open the unpublish confirmation
- **THEN** the select-folder message says removal from a folder they approve takes effect right away and other folders get an admin approval request
- **AND** the in-flight status reads "Unpublishing…" after choosing `Delivery/Agents` and "Requesting unpublish" after choosing `Finance/Reports`

#### Scenario: Rights load when the panel opens
- **GIVEN** `features.orgUnitsEnabled` is on and the rights have not loaded
- **WHEN** the details panel opens on a public copy and its publish history resolves with a folder
- **THEN** `ensureUnits()` is called, the request copy is shown until the rights are `Ready`, and the direct copy is shown afterwards if the folder is inside an org unit and the caller approves there

#### Scenario: A non-owner opening a public copy loads no rights
- **GIVEN** `features.orgUnitsEnabled` is on and the caller is neither an administrator nor the publisher, so the history resolves empty
- **WHEN** the details panel opens on a public copy
- **THEN** no org-unit request is made

#### Scenario: The flag is off
- **GIVEN** `features.orgUnitsEnabled` is off and the caller is not an administrator, though their Core role approves publications in the folder's unit
- **WHEN** the confirmation opens
- **THEN** no rights are loaded and the request copy is shown
