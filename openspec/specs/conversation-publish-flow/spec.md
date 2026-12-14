# conversation-publish-flow Specification

## Purpose

Define the conversation publishing UI flow, including eligibility, destination selection, approval-request submission, feedback, internationalization, RTL behavior, and accessibility.
## Requirements
### Requirement: Publish action is offered only for owned, writable conversations

`ConversationPanelView.getActions` (`apps/chat/src/components/ConversationPanel/ConversationPanelView.tsx`) SHALL add a "Publish" item (label `ButtonsI18nKeys.Publish`) to the row action menu of owned, writable conversations, positioned after "Share" and before "Delete". The action SHALL be omitted entirely (not shown disabled) when any of these holds:

- `isReadonlyItem` is `true` (`rawItem.isReadonly || rawItem.sharedWithMe || rawItem.publishedWithMe`) — the read-only menu has no Publish entry;
- the `OverlayFeature.ConversationsPublishing` UI feature is disabled (`useUiFeature`), which also keeps the publish panel from mounting;
- the conversation's publish history, looked up when the row menu opens, has resolved to at least one published folder — "Publish" and "Unpublish" are mutually exclusive, and once `publishedFolders.length > 0` the slot shows "Unpublish" instead (see `conversation-unpublish-flow`). While that lookup is pending or has failed, "Publish" holds the slot.

Clicking it SHALL set `pendingPublishConversation` (`ConversationPanelView` state, `{ path, title } | null`) to the conversation's bucket-relative path — `getConversationPath(normalizeConversationId(contextId))`, with the `conversations/` prefix stripped, unlike Share's full resource path — and its title.

This is a client-side UI gate only; it does not replace server-side write-access enforcement performed by DIAL Core when the publish request is made (see `conversation-publish-api`).

#### Scenario: Owned conversation shows a Publish action
- **GIVEN** a conversation with `isReadonly: false`, `sharedWithMe: false`, `publishedWithMe: false`
- **WHEN** the panel row's action menu is opened
- **THEN** a "Publish" action is present, after "Share" and before "Delete"

#### Scenario: Shared-with-me or published-with-me conversation has no Publish action
- **GIVEN** a conversation with `sharedWithMe: true` or `publishedWithMe: true`
- **WHEN** the panel row's action menu is opened
- **THEN** no "Publish" action is present

#### Scenario: An already-published conversation offers Unpublish instead
- **GIVEN** an owned conversation whose publish history resolves to at least one published folder
- **WHEN** the panel row's action menu is opened
- **THEN** "Unpublish" is shown in place of "Publish"

#### Scenario: Publishing feature disabled hides the action
- **GIVEN** `OverlayFeature.ConversationsPublishing` is disabled
- **WHEN** the panel row's action menu is opened for an owned conversation
- **THEN** neither "Publish" nor "Unpublish" is present

#### Scenario: Clicking Publish opens the panel for that conversation
- **WHEN** the user clicks "Publish" on a conversation row
- **THEN** `pendingPublishConversation` is set to that conversation's bucket-relative path and title, and the publish panel opens

### Requirement: Standalone publish panel is a right-side slide-in, sized and animated like the catalog details panel

`PublishConversationPanelContainer` SHALL render `StandalonePublishPanel` (`libs/publish-panel/src/components/PublishPanel/StandalonePublishPanel.tsx`), which renders the ui-kit 2.0 `SideDrawer` rather than hand-rolled chrome. The kit drawer supplies the panel geometry — `fixed inset-y-0 end-0`, full width on mobile, `desktop:w-[540px] desktop:rounded-s-xl desktop:border-s` on desktop, `translate-x-0`/`translate-x-full rtl:-translate-x-full` keyed on `open` — plus a backdrop overlay that dismisses on outside press, `role="dialog"`, `aria-modal="true"`, and the `aria-label` the container supplies from i18n (`labels.ariaLabel` = `conversationPublish.panelAriaLabel`). `StandalonePublishPanel` only overrides colours through its `--spp-*` SCSS module classes.

Unlike the catalog publish sub-view (which is nested inside `DetailsPanel` and hides its Close button behind a Back-to-details affordance), this panel is standalone — there is no details view behind it, so no `onBack` is passed and the drawer renders no Back control. The header SHALL contain:
1. The title, passed to `SideDrawer`'s `header` as a node (a centered, truncating `span` showing `labels.title` = `t(ButtonsI18nKeys.Publish)`, "Publish"), so the dialog keeps its name from `labels.ariaLabel`
2. The drawer's built-in `CloseButton` (aria-label `labels.closeAriaLabel` = `ButtonsI18nKeys.Close`) that calls `onClose`

`onClose` SHALL clear `pendingPublishConversation` in `ConversationPanelView`. While a publish request is in flight (`isSubmitting`), the Close button SHALL be disabled via `SideDrawer`'s `closeDisabled={isSubmitting}`.

#### Scenario: Panel header has Close but no Back
- **WHEN** the conversation publish panel is open
- **THEN** the header shows the title and a Close (X) button, and does not render any Back/chevron control

#### Scenario: Close button is disabled while submitting
- **GIVEN** the panel is open and a publish request is in flight
- **WHEN** the user attempts to click the Close button
- **THEN** the button is disabled and does not dismiss the panel

#### Scenario: Backdrop click dismisses the panel
- **WHEN** the user clicks the backdrop behind the open panel
- **THEN** `onClose` fires and `pendingPublishConversation` becomes `null`

### Requirement: Cancel, Close, and Escape all dismiss the panel identically

The pinned footer's "Cancel" button SHALL call the same `onClose` handler as the header's Close button (not a separate "go back" handler, since there is no intermediate view). Pressing Escape while the panel is open SHALL also call `onClose`; Escape handling and the focus trap come from the kit `SideDrawer` (floating-ui `useDismiss`/`FloatingFocusManager`), not from a panel-owned `keydown` listener. All dismissal paths SHALL clear `pendingPublishConversation`; because `ConversationPanelView` renders the container only while `pendingPublishConversation !== null`, clearing it unmounts the container and discards the publish flow hook's folder-selection/rules/author state.

#### Scenario: Cancel button dismisses the panel
- **WHEN** the user clicks "Cancel" in the pinned footer
- **THEN** the panel closes and `pendingPublishConversation` becomes `null`

#### Scenario: Escape key dismisses the panel
- **GIVEN** the conversation publish panel is open
- **WHEN** the user presses Escape
- **THEN** the panel closes and `pendingPublishConversation` becomes `null`

### Requirement: Panel body renders a title-only resource summary instead of the catalog version pill

The scrollable body SHALL render the shared `PublishPanel` component (exported from `@epam/ai-dial-publish-panel`, not `@epam/ai-dial-catalog`) providing the destination folder picker with search, inline folder creation, no-access/submit-error callouts, and publish history list, configured with a `PublishResourceSummary` built from the conversation's title (no icon, no version) rather than a `CatalogItem`. The summary row SHALL show the conversation's title and SHALL NOT render a version pill or any `{name}__{version}`-style identifier, since conversations have no version.

Destination folder picker, search, and inline folder creation SHALL behave identically to the catalog publish flow (folder tree via the file manager's `FolderDestinationTree`, bucket root selectable as `[]`, lazy-loaded children, inline folder creation), reusing `usePublishFolders`. Inline creation is local only: `onCreatePublishFolder` adds the new folder to the tree without any backend call, so there is nothing to roll back; the folder becomes real when the publish request writes to that nested `folderPath`, and a cancelled publish leaves no empty folder behind.

#### Scenario: Summary row shows the conversation title with no version
- **WHEN** the publish panel opens for a conversation titled "Q3 planning notes"
- **THEN** the summary row displays "Q3 planning notes" and no version pill

#### Scenario: Folder selection and search behave as in catalog publish
- **WHEN** the user searches for a folder name and selects a matching folder
- **THEN** `selectedFolderPath` updates exactly as it would for a catalog entity publish flow

Inline folder creation SHALL also validate the new folder name identically to the catalog publish flow (see `catalog-publish-flow`'s "Inline folder creation validates the name client-side" requirement — empty name, `..`/forbidden characters, or a duplicate sibling name are all rejected client-side before `onCreatePublishFolder` is called). `PublishConversationPanelContainer` SHALL supply the validation error strings (`ConversationPublishI18nKeys.EmptyFolderNameError`, `InvalidFolderNameError`, `DuplicateFolderNameError`) via the `panelLabels` prop (`PublishPanelLabels`) as `createFolderEmptyNameError`/`createFolderInvalidNameError`/`createFolderDuplicateNameError`.

#### Scenario: User enters a path-traversal folder name in the conversation publish panel
- **WHEN** the user types `../EscapeFolder` into the inline create row and confirms
- **THEN** an inline validation error is shown and no publish request is sent with an invalid `folderPath`

### Requirement: Submit always creates a publish request and is not blocked by publication history

The pinned footer's submit button SHALL always show the fixed label "Publish" (i18n key `buttons.publish`) regardless of folder selection — never an "Update version" variant, since conversations have no version to update.

Publication history SHALL be fetched for real. `PublishConversationPanelContainer` previously hardcoded `history` to an empty array behind a comment citing a DIAL Core `503` ([GitHub issue #7897](https://github.com/epam/ai-dial-chat/issues/7897)); the backend endpoint exists and is specified by `conversation-publish-api`, and its result is now required by `conversation-unpublish-flow` to know which folders the conversation is published to. The container SHALL therefore receive real history — fetched once per conversation by the conversation panel and handed down, not fetched again here.

Because history is now real, the container's existing `allowReplace={false}` becomes observable, and it SHALL be honoured: when the selected folder already holds a publication of this conversation, `derivePublishState` yields `PublishCalloutKind.ReplaceWarning` and the submit button SHALL be **disabled**, with the callout text supplied by the host as `conversationPublish.alreadyPublishedWarning`. A conversation carries no version, so a second publish to the same folder cannot update or replace the first — it would create a duplicate public copy — which is exactly what `allowReplace: false` exists to prevent.

This reverses this requirement's previous statement that history is informational only and never blocks submission. That statement was written while history was hardcoded empty, so the branch was unreachable and the disagreement with `allowReplace={false}`, its own doc comment in `PublishDerivationInput`, and the already-translated `alreadyPublishedWarning` string was invisible. The code's intent wins; see the change's design.md D6.

Selecting a different, not-yet-used folder SHALL clear the callout and re-enable submit. When the selected folder is valid, writable, unused, and no submission is in flight, the user SHALL be allowed to submit.

While history is loading or has failed to load, submission SHALL NOT be blocked — an unknown history is not evidence of an existing publication, and the panel already surfaces the loading and error states of the history list itself.

#### Scenario: First publish to a folder is allowed
- **GIVEN** the conversation has never been published to the selected folder
- **WHEN** the user selects that folder
- **THEN** the submit button is enabled and reads "Publish"

#### Scenario: A folder already published to blocks re-submission
- **GIVEN** the conversation has a prior publication in the selected folder
- **WHEN** the user selects that folder
- **THEN** the already-published callout is shown with the host-supplied `conversationPublish.alreadyPublishedWarning` text
- **AND** the submit button is disabled

#### Scenario: Choosing another folder re-enables submit
- **GIVEN** the already-published callout is shown for the selected folder
- **WHEN** the user selects a folder the conversation has not been published to
- **THEN** the callout is replaced by the informational callout and the submit button is enabled

#### Scenario: Unknown history does not block submission
- **GIVEN** the publish-history request is still in flight or has failed
- **WHEN** the user selects a valid writable folder
- **THEN** the submit button is enabled and reads "Publish"

#### Scenario: Long folder names never appear in the button label
- **WHEN** any folder or the root is selected, regardless of name length
- **THEN** the submit button label remains the fixed "Publish" text, never interpolating the destination name

### Requirement: Successful publish closes the panel, shows a pending-approval notification, and does not refresh the conversation list

On a successful publish response (HTTP 201, meaning Core accepted a new, admin-pending publication request), `PublishConversationPanelContainer` SHALL: remember the destination (`rememberPublishFolder`), close the panel (same effect as Cancel/Close), and raise a success notification through `useOperationNotification`'s `notifyOperationSuccess(NotifiableEntity.Conversation, EntityOperation.PublishRequested, { name: conversationTitle, folder })` (see `entity-operation-notifications`), which resolves `entityNotifications.conversation.publishRequestedTitle` ("Conversation publish requested") and `entityNotifications.conversation.publishRequested`, whose copy communicates that the request was **submitted for admin approval**, not that the conversation is now published or visible.

`PublishConversationPanelContainer` SHALL NOT call `ConversationsContext.refreshConversations()` on publish success. A newly submitted publication request is pending admin approval; no resource exists yet under `conversations/public/...` for the Organization tab to show, so refreshing the conversation list at this point has no observable effect and previously reinforced an incorrect "it's published now" impression. The Organization tab reflects the published copy only once a separate, out-of-app admin approval step (not exposed by this application) is completed and the user later reloads or otherwise refreshes the list themselves.

On failure, the panel SHALL remain open, the submit-error callout (existing `derivePublishState` mechanism, `PublishCalloutKind.SubmitError`) SHALL be shown, and no list refresh SHALL occur. In addition, `PublishConversationPanelContainer` SHALL call `showNotification` with an error variant, so a failed publish is reported outside the panel as well ([GitHub issue #7898](https://github.com/epam/ai-dial-chat/issues/7898) — previously no notification was shown at all, leaving a connection-loss failure indistinguishable from a button that did nothing). The failure notification SHALL be wired through `usePublishFlow`'s `onPublishError` option (see `publish-panel-library`) rather than derived from `handleSubmit`'s `false` return value, so the rejection reason itself is available to the host.

The failure notification SHALL:

- use the shared `publish.failedTitle` title, and a body resolved from the failed response's `message` (via `getApiErrorDetails`) when the response carries one — surfacing the backend/DIAL Core reason (e.g. a validation message for a 400) instead of always showing generic copy — falling back to the shared `publish.failedMessage` body only when the response carries no message; it SHALL carry `requestId` set to the trace ID resolved from the same call when one is available (see `notification-request-id` and `api-error-trace-correlation`);
- use the connection-specific `publish.networkErrorMessage` body and omit `requestId` when the failure occurred while `navigator.onLine` is `false`, because the request never reached the backend and therefore has no trace ID or message;
- be additive to the inline callout, never a replacement for it — the callout remains the in-context explanation next to the destination picker.

The submit-error callout text SHALL be supplied by the host as `PublishPanelLabels.submitError` (`publish.submitErrorCallout`) rather than left to the library's hardcoded English default, since libraries carry no i18n.

The failure-notification strings SHALL live in one shared `publish.*` namespace (`PublishI18nKeys`) used by both this flow and the catalog publish flow, and the notification itself SHALL be produced by one shared hook (`apps/chat/src/hooks/publish/usePublishErrorNotification.ts`), rather than duplicated per host with identical copy.

#### Scenario: Publish succeeds
- **WHEN** the user submits a valid publish request and the backend returns success
- **THEN** the panel closes, a success notification appears with pending-approval wording, and `refreshConversations()` is NOT called

#### Scenario: Publish fails with a backend error
- **WHEN** the backend returns an error for the publish request
- **THEN** the panel stays open, the submit-error callout is shown, and no success notification or list refresh occurs
- **AND** an error notification appears with the `publish.failedTitle` title and a body showing the response's own `message` (e.g. the DIAL Core reason for a 400) when the response carries one, or the shared `publish.failedMessage` body otherwise
- **AND** the notification shows the request ID when the failed response carried a valid `traceparent`

#### Scenario: Publish fails because the connection was lost
- **GIVEN** the user has selected a destination folder and the internet connection is then lost
- **WHEN** the user clicks Publish
- **THEN** the panel stays open with the submit-error callout, and an error notification appears with the `publish.networkErrorMessage` body and no request ID

#### Scenario: The inline submit-error callout is translated
- **WHEN** the submit-error callout is shown
- **THEN** its text comes from the host-supplied `publish.submitErrorCallout` key, not from the publish-panel library's English fallback string

### Requirement: i18n — all new user-visible strings use translation keys

New keys SHALL be added to a `ConversationPublishI18nKeys` enum in `apps/chat/src/constants/translation-keys.ts`, with English defaults in `apps/chat/src/i18n/locales/en.json`. The row-menu label, panel title, and submit-button label all read the exact same English string ("Publish") and SHALL reuse the single generic `ButtonsI18nKeys.Publish` key (added to `ButtonsI18nKeys` since none existed) rather than three separate feature-scoped keys with duplicate values, per the project's existing duplicate-value convention — an initial duplicate `ConversationPanelI18nKeys.PublishLabel` key was removed during implementation for exactly this reason.

New keys (non-exhaustive — implementation SHALL add any additional strings needed, following this naming pattern):

| Key | English value |
|---|---|
| `buttons.publish` (`ButtonsI18nKeys.Publish`) | "Publish" — row menu label, panel title, and submit-button label |
| `conversationPublish.panelAriaLabel` | "Publish conversation" |
| `entityNotifications.conversation.publishRequestedTitle` | "Conversation publish requested" |
| `entityNotifications.conversation.publishRequested` | "Publish request for conversation \"{{name}}\" was submitted to folder \"{{folder}}\". It will appear there once an admin approves it." |

#### Scenario: Row menu label resolves via i18n
- **WHEN** `en.json` is loaded
- **THEN** `buttons.publish` resolves to "Publish"

#### Scenario: Success message communicates pending approval, not immediate publication
- **WHEN** `en.json` is loaded
- **THEN** `entityNotifications.conversation.publishRequested` resolves to wording that describes a submitted, pending-approval request and does not assert the conversation is already published or visible

### Requirement: RTL — logical properties and mirrored directional icons throughout

The panel SHALL use `end-0`/`inset-y-0` and `rtl:-translate-x-full` for its slide-in position (matching `DetailsPanel`'s existing pattern), and no new physical-direction (`left-*`/`right-*`/`ml-*`/`mr-*`) classes SHALL be introduced. The folder tree and search input inherit `DialFoldersTree`'s and the ui-kit 2.0 `Search` component's existing RTL-correct rendering (no additional mirroring needed at this layer, matching `catalog-publish-flow`'s existing folder-tree requirement). No directional icon requiring `rtl:scale-x-[-1]` mirroring is introduced by this panel (Close/X and the folder-tree's own chevrons are already covered by existing components).

#### Scenario: Panel slides in from the correct edge in RTL
- **WHEN** `dir="rtl"` is set on the document and the panel opens
- **THEN** the panel animates in from the visual end edge (screen-left in RTL), using `rtl:-translate-x-full` rather than a hardcoded LTR-only transform

### Requirement: Accessibility — panel is keyboard- and screen-reader-navigable

The panel root SHALL expose `role="dialog"`, `aria-modal="true"`, and `aria-label`. The Close button SHALL have an `aria-label` sourced from i18n. The submit-error callout SHALL use `role="alert"`. The publish history list SHALL expose list semantics (`role="list"`/`role="listitem"` or equivalent), matching `catalog-publish-api`'s existing history-list accessibility requirement. Focus SHALL move into the panel when it opens and return to the triggering row's action-menu button when it closes (standard modal focus-management pattern, matching `DetailsPanel`'s existing behavior).

#### Scenario: Focus returns to the triggering control on close
- **WHEN** the panel closes via Cancel, Close, or Escape
- **THEN** keyboard focus returns to the conversation row's "..." action-menu trigger

### Requirement: Publish UI is imported from the shared publish-panel library, not the catalog library
`PublishConversationPanelContainer` SHALL import `StandalonePublishPanel`, `usePublishFlow`, and all `Publish*` types from `@epam/ai-dial-publish-panel`. It SHALL NOT import any symbol from `@epam/ai-dial-catalog`, since conversation publish has no relationship to catalog browsing or catalog domain models.

#### Scenario: Container imports only from the publish-panel library
- **WHEN** `apps/chat/src/components/PublishConversationPanelContainer/PublishConversationPanelContainer.tsx` is inspected
- **THEN** all publish-UI imports come from `@epam/ai-dial-publish-panel` and none come from `@epam/ai-dial-catalog`

### Requirement: Conversation publish panel offers an editable author pre-filled with the publisher's name

The standalone conversation publish panel SHALL show the shared publish panel's author field, pre-filled with the signed-in user's display name, and SHALL send the submitted value with the publish request.

State ownership: `PublishConversationPanelContainer`'s existing `usePublishFlow` instance owns `author`/`setAuthor` (see `publish-panel-library`) and passes them into `StandalonePublishPanel`'s new required `author`/`onAuthorChange` props, exactly as it already passes the folder selection.

Prefill is host-resolved: `PublishConversationPanelContainer` SHALL call `useUserProfile()` and pass its `displayName` as `usePublishFlow`'s `defaultAuthor` option. `libs/publish-panel` SHALL NOT read `UserContext`, OIDC claims, or i18n for it, per AGENTS.md §Library isolation.

Submission: the container's `onPublish` callback SHALL accept the fourth `author` argument now supplied by `usePublishFlow.handleSubmit` and forward it to `publishConversation`, whose wrapper in `apps/chat/src/server-api/conversation-publish.api.ts` SHALL take the author as a fourth positional parameter and include it as the request body's `author` field for `POST /api/v1/conversations/publish` (see `conversation-publish-api`). When the value is empty after trimming, the wrapper SHALL omit `author` from the request body entirely so the backend's session-derived fallback applies.

Unpublish is unaffected: `unpublishConversation` SHALL NOT gain an author field.

i18n: the field reuses the shared `publish.authorLabel` / `publish.authorPlaceholder` / `publish.authorHint` keys introduced for the catalog flow (see `catalog-publish-flow`) rather than declaring conversation-specific copies, and passes them through `panelLabels` as `authorLabel`, `authorPlaceholder`, and `authorHint` — alongside the `submitError` and `rootFolderLabel` overrides the container already supplies from the same shared namespace.

RTL/direction impact: none beyond the surrounding panel — the field uses CSS logical properties and introduces no directional icon.

Accessibility: the field is part of the panel's existing focus order and dialog semantics; it introduces no new live region, and the panel's existing Escape/Cancel/Close dismissal behaviour is unchanged.

Feature gating: none.

#### Scenario: Author is pre-filled with the signed-in user's display name

- **GIVEN** the signed-in user's profile resolves `displayName` to `"Daniil Pavlov"`
- **WHEN** the user opens the publish panel for a conversation
- **THEN** the author field shows `"Daniil Pavlov"` without the user typing anything

#### Scenario: Edited author reaches the publish call

- **GIVEN** the user replaces the pre-filled author with `"DIAL Team"` and selects a destination folder
- **WHEN** the user clicks Publish
- **THEN** `publishConversation` is called with a request body whose `author` is `"DIAL Team"`

#### Scenario: Cleared author omits the field from the request

- **GIVEN** the user clears the author field
- **WHEN** the user clicks Publish
- **THEN** `publishConversation` is called with no `author` key in the request body, and the backend falls back to the session-derived display name

#### Scenario: Author resets when the panel closes

- **GIVEN** the user edited the author without submitting
- **WHEN** the panel closes, clearing `pendingPublishConversation` and unmounting `PublishConversationPanelContainer`
- **THEN** reopening the panel remounts it with fresh `usePublishFlow` state and shows the signed-in user's display name again

#### Scenario: Unpublish request carries no author

- **WHEN** the user submits an unpublish request for a published conversation
- **THEN** `unpublishConversation` is called with the same request body shape as before this change, with no `author` field

### Requirement: The conversation publish panel shows the conversation's private dependencies

`apps/chat/src/components/PublishConversationPanelContainer/PublishConversationPanelContainer.tsx` SHALL load the dependencies of the conversation being published each time the panel opens, through `usePublishDependencies` from `@epam/ai-dial-chat-hooks` and `getConversationPublishDependencies` from `apps/chat/src/server-api/conversation-publish.api.ts`, map them with the `libs/chat-hooks` mapper, and pass them to `StandalonePublishPanel` as `dependencies`, with the translated text inside the `panelLabels` it already passes (`PublishPanelLabels.dependenciesLabels`). A rejected read leaves the list empty and shows no error; publishing is never blocked or delayed by it.

The dependency list SHALL NOT include files that publishing the conversation already carries along (files in the author's own bucket); see `publish-dependencies-api` for exactly what is listed.

Strings reuse the keys defined for the catalog flow (`publish.dependencies*`), through one shared `getPublishDependenciesLabels(t, entityKey)` helper, so every flow reads the same; the conversation host passes `PublishI18nKeys.DependenciesEntityConversation`, so the warning names a conversation. The translated text is passed in the `panelLabels` of `StandalonePublishPanel` (`PublishPanelLabels.dependenciesLabels`).

#### Scenario: Conversation with a private application shows the section
- **GIVEN** the conversation's model is a private application
- **WHEN** the user opens Publish for the conversation
- **THEN** the panel lists that application in its dependencies section

#### Scenario: Conversation with only own-bucket files shows nothing
- **GIVEN** every attachment is a file in the author's own bucket
- **WHEN** the user opens Publish
- **THEN** no dependencies section is rendered

#### Scenario: Lookup is slow or fails
- **WHEN** the dependencies request has not resolved or rejects
- **THEN** the panel is fully usable and the user can submit

### Requirement: Conversation publish panel wires the shared access-rules editor while publication access rules are enabled

While `usePublishAccessRulesEnabled()` returns `true` (client config `Ready` and `features.orgUnitsEnabled` off for the user; see `client-config-endpoint`), `PublishConversationPanelContainer` (`apps/chat/src/components/PublishConversationPanelContainer/PublishConversationPanelContainer.tsx`) SHALL:

- pass `onFetchExistingRules` to its `usePublishFlow` instance as a thin call to `getPublishRules(folderPath)` from `apps/chat/src/server-api/publish-rules.api.ts` (`GET /api/v1/publish/rules`, see `publish-rules-lookup-api`);
- pass `rules`/`setRules` (as `onRulesChange`), `isRulesLoading`, `hasRulesLoadError`, `ruleSourceOptions` from `useAppConfig().config.publicationFilterSources`, and the memoised `getAccessRulesLabels(t)` result as `labels.accessRulesLabels` to `StandalonePublishPanel`;
- forward the `rules` argument of its `onPublish` callback to `publishConversation` (`apps/chat/src/server-api/conversation-publish.api.ts`), which includes it in the body of `POST /api/v1/conversations/publish` (see `conversation-publish-api`).

While it returns `false`, the container SHALL pass none of these. The panel then renders no rules section, makes no lookup, and the publish body carries no `rules`. State ownership stays in `usePublishFlow`; no new context is introduced.

**Feature gate:** the existing `features.orgUnitsEnabled` key (`ORG_UNITS_ENABLED`), inverted. **RTL impact:** none beyond `publish-access-rules-editor` (logical properties, no mirrored icons). **i18n impact:** the `publishAccessRules.*` keys listed in `publish-access-rules-editor`.

#### Scenario: Rules entered in the panel reach the publish call
- **GIVEN** rules are enabled, the user has added one rule (`source: 'role'`, `function: 'CONTAIN'`, `targets: ['engineering']`) and selected a destination folder
- **WHEN** the user clicks Publish
- **THEN** `publishConversation` is called with a request body whose `rules` array contains exactly that one rule

#### Scenario: Source options come from client config, not a hardcoded list
- **GIVEN** rules are enabled
- **WHEN** the access-rules section's source control renders
- **THEN** its options equal `useAppConfig().config.publicationFilterSources`, not a value hardcoded in `PublishConversationPanelContainer` or `libs/publish-panel`

#### Scenario: Org units enabled shows no rules
- **GIVEN** `features.orgUnitsEnabled` is on for the user
- **WHEN** the conversation publish panel opens and the user publishes
- **THEN** no rules section renders, `GET /api/v1/publish/rules` is never called, and the request body has no `rules` field

### Requirement: Selecting a destination folder pre-fills the conversation rules editor with that folder's existing rules

While rules are enabled, choosing a destination folder in the conversation publish panel SHALL replace the rules editor's contents with that folder's already-configured rules (or empty it if none), overwriting whatever the user had entered for a previously selected folder, as specified in `publish-access-rules-editor`.

#### Scenario: Selecting a folder with prior rules pre-fills the editor
- **GIVEN** rules are enabled, the user opens the publish panel for a conversation and selects a destination folder that already has a configured rule
- **WHEN** the lookup resolves
- **THEN** the rules editor shows that existing rule as a chip, without the user having entered it

#### Scenario: A rules-lookup failure does not block the conversation publish flow
- **GIVEN** rules are enabled, the user selects a destination folder and the rules lookup fails
- **THEN** folder selection, manual rule entry, and the Publish submit action all remain usable; only the pre-fill did not occur, and a publish without edits sends no `rules`
