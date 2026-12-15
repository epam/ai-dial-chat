# Design

## Context

Motivation and requirements are in `proposal.md` and the delta specs (`share-dependencies`, `conversation-share`, `chat-hooks-sharing`, `share-service-decomposition`); this file is only the how.

What the design has to respect:

- **What a share invitation is.** DIAL Core's share create takes `resources[]` with a `url` and `permissions` per resource and creates one invitation for the whole list. Core refuses a list that mixes owning buckets, refuses a `public/` url and refuses a resource named twice (`Duplicated resource`, checked on the normalized url). It first expands **every application** in the list (`ShareService.initializeShare` → `addCustomApplicationRelatedFiles`, Core `development` at `d382921a`): it reads the application (not found is an error), lists its schema files (a listed file that does not exist is an error; a file that is public or in another bucket is an error), and adds those files with the permissions of **that** application. It groups the resources by type in a map, so the order of the list is lost. `ShareController` maps only `IllegalArgumentException` to `400` and its own `HttpException`s to their status; a missing application (`ResourceNotFoundException`) or a missing schema file (`ApplicationTypeResourceException`) is a `RuntimeException` and is answered `500`, which chat-api maps to a generic `502`. It counts accepted users per resource url across all invitations (not per link), takes the shortest invitation lifetime over the resource types, and applies an accept atomically: one resource over its limit fails the whole accept. Three facts were then checked on a running chat-api against a real Core, with temporary logs that have been removed: (1) the order of an invitation's resources is not kept: two identical requests came back in different orders, and an application shared with `Can edit` came back last; (2) Core adds an application's schema file with the application's own permissions (`READ` and `WRITE` under `Can edit`); (3) a share of an application whose schema names a file outside the sharer's bucket is answered `400` with the text `All files in the application <application url> should belong to a requester`, which names the application and not the file. A fourth fact came from a live run of a Quick App 2.0: its schema marks the knowledge-base files `contexts[].url` with the deprecated `dial:file`, and Core adds those files to the invitation like `dial:resource` ones (D2). The rest of this paragraph is read from Core's code.
- **What chat-api does today.** `ShareInvitationService.createShareLink` (`apps/chat-api/src/share/invitation/share-invitation.service.ts`) resolves related resources by kind in `getRelatedResourceUrls`: an application's `dial-prompt` skills and icon (best-effort read), a conversation's own-bucket attachment files (fail-closed read, hidden-model check first). It sends one request with the same permissions on every resource and peeks the invitation for its expiry. The link is `{origin}{route}/{invitationId}` with the route chosen by kind (`getInvitationRoutePath`); the accept call takes only the invitation id and takes the item as the first non-file resource of the invitation.
- **What publish already reads.** `ApplicationDependencyResolver.resolve` (schema-driven, `dial:resource`), `collectConversationDependencies` (model, assistant model, add-ons, message skills and foreign attachment files), `toResourceDependency`, `isResourceInBucket` and `ResourceDependencyDto` give a typed, bucket-aware, public-excluded list. `PublishDependenciesService` and its `DependencyResolver` interface are the seam a Core-backed reader will later plug into. The resolver throws when the schema cannot be fetched.
- **What the UI already has.** `PublishDependenciesList` in `libs/publish-panel` (two layouts, a built-in skeleton and status region, announcements), `mapResourceDependencyDto` in `libs/chat-hooks/src/catalog/publish.ts`, `getPublishDependenciesLabels` and `getApplicationPublishDependenciesLabels` in `apps/chat/src/utils/publish.ts`, `usePublishDependencyIconResolver` in `apps/chat/src/hooks/publish/`. `publish-panel` has `@epam/ai-dial-react-file-manager` (AG Grid) as a required peer.
- **Authorization.** Unchanged: any authenticated session; every Core call uses the caller's bearer token, so Core stays the authority on who may share what.

## Goals / Non-Goals

**Goals:**
- One function decides what is granted and what is shown.
- No new dependency-reading code: the readers publish uses are reused.
- An item without dependencies looks and behaves as before.
- A later move to DIAL Core's dependency list changes one reader, not the contract or the UI.

**Non-Goals:**
- Anything the proposal lists as a non-goal. At design level also: no new endpoint, no change to the `*publish-dependencies*` endpoints, no move of the dependency code out of `apps/chat-api/src/publish/`.

## Decisions

### D1. A collector in the share domain that returns one plan

A `ShareDependencyCollector` (injectable, `apps/chat-api/src/share/dependencies/share-dependency-collector.service.ts`) takes the caller's credentials (`accessToken`, `userSub`, session `bucket`) and the resolved item url, dispatches by kind to an application reader and a conversation reader, and returns a **plan**: the extra resource urls for the DIAL Core request, the `shared` list, the `notShared` list and `isComplete`. A pure builder (`share-dependency-plan.util.ts`) turns a deduplicated dependency list, the owner bucket and the extras (icon, own-bucket attachment files) into that plan. `createShareLink` builds its request from the plan's urls and its answer from the plan's lists, so the two cannot drift. The existing private methods move out of `ShareInvitationService` into the readers with their behavior kept where the specs keep it (`share-service-decomposition` is updated for the move).

Alternatives: *a second, advisory call before the link* (rejected: can disagree with what is granted); *extending `getRelatedResourceUrls` in place* (rejected: it returns urls only, and the lists need the dependency model).

### D2. The application set is the schema-driven list plus the two existing special cases

The reader reads the application once with `getCustomApplication`. From the body it takes the `dial-prompt` skill urls and the icon (as today); the schema-driven list comes from the existing `ApplicationDependencyResolver.resolveFromValues(context, schemaId, properties, { includeDialFile: true })` called with the body's `application_type_schema_id` and `application_properties`, so no new resolver method is needed and the application is not read twice. The option exists because the Quick App 2.0 schema marks its knowledge-base files and folders (`contexts[].url`, `type: file` / `folder`) with the deprecated `dial:file` and not `dial:resource`; DIAL Core treats the two keywords alike and adds those files to an invitation, so the list the sharer sees must name them. The option travels as `collectSchemaResources(schema, value, { includeDialFile })` and is off by default: publishing leaves `dial:file` to DIAL Core, which copies those files itself (`publish-dependencies-api`), and keeps its behavior. Such values are files and folders like any other `dial:resource` file: listed in `shared` when in the owner's bucket, in `notShared` when foreign, in neither list when public, never sent. The union is deduplicated **on the final url set**: every url is put through `encodeDialResourcePath` (and `toShareResourceUrl` for prompts) before `dedupeDependencies` and before the request, because schema values are stored raw while `dial-prompt` urls arrive encoded, and Core refuses a resource named twice. **Files are listed but never sent**, and neither is the icon when it is also one of the schema's files (compared decoded): Core adds the schema's files with the application's permissions (D5), and sending one of them makes Core see a duplicate when the url text differs.

If the schema cannot be fetched (`resolveFromValues` throws), the reader keeps the prompts and the icon, which come from the body, logs a warning and returns `isComplete: false`. If the application cannot be read at all, it returns the application alone with `isComplete: false`.

### D3. The conversation set is the existing file walk plus `collectConversationDependencies`

Own-bucket attachment files keep coming from `collectConversationResourceUrls`, now filtered with `isResourceInBucket` (decoded) like the foreign files, so a file whose bucket differs only in encoding is never lost from both lists. `collectConversationDependencies(conversation, bucket)` adds the model, assistant-model and add-on applications and toolsets, the message skills and the foreign files. The hidden-model check that runs before sharing stays first and stays fail-closed. The model application is included on purpose: without it the recipient cannot continue the conversation. Its cost, the per-resource limit, is documented. The hidden-entity check covers the conversation's model only; a hidden add-on or toolset would now be granted, which is recorded as a limitation and a follow-up, not widened here.

### D4. Partition by owner with the existing bucket helper

A dependency is `shared` when `isResourceInBucket(id, ownerBucket)`, otherwise `notShared` with reason `notOwned` (a string enum with one member now, so a later reason such as `missing` is additive). The owner bucket of a conversation is its own bucket, of an application its bucket. Public resources never get this far: `toResourceDependency` drops them.

### D5. Dependencies get the item's access level

Every resource the plan adds is sent with the permissions of the item (`READ`, or `READ` and `WRITE` for `Can edit`). Reasons: it is what Core does for an application's schema files and what chat does for the prompt and icon, so it is one rule; the popover shows the list, so the grant is visible before the link is copied; and a conversation link is view-only, so the edit case is only an application shared by its owner on purpose. The cost is real and stated to the sharer: `WRITE` in Core includes delete, and for a toolset it means `canEdit` for the recipient. The rule lives in one function of the plan builder, so a later change is one line and its spec text. One exception, enforced there: the dependencies of a **conversation** are always `READ`, because a conversation link is view-only in the product but `CreateShareLinkDto` accepts `edit` for any item, and a direct call must not hand out `WRITE` on toolsets and applications through a conversation. The conversation itself keeps the permissions the request names, as before.

Alternatives (see the proposal): `READ` only; `WRITE` for the application's own prompt and icon and `READ` for independent resources. Both need a distinction a user cannot see in the dialog.

### D6. The contract

`ShareLinkResponseDto` gains an optional `dependencies` of a new `ShareDependenciesDto` (`isComplete`, `shared: ResourceDependencyDto[]`, `notShared: ShareNotSharedDependencyDto[]` with `dependency` and `reason`). `ResourceDependencyDto` is imported from `apps/chat-api/src/publish/dto/resource-dependency.dto.ts` as the conversation controller already does. The link's `url` gets `?item=<encoded itemId>`. Operation id `createShareLink` and the request DTO are unchanged. `acceptInvitation` gains the optional `itemId` query (a validated DTO like `GetInvitationDto`). Generated-client impact: `ShareApi.createShareLink` returns the extended model, `ShareApi.acceptInvitation` takes `itemId`; callers use the normal (non-`Raw`) methods; `npm run openapi` and `npm run openapi:check` regenerate and verify `libs/chat-api-client`.

### D7. Failure policy keeps today's two behaviors and adds one

Application: any failure reading the body gives the application alone and `isComplete: false`; a schema failure keeps the prompts and the icon (D2). Conversation: unchanged, fail-closed. New, **a refusal by Core caused by an application of the request**, a dependency or the shared one (D8).

### D8. A missing or refused application is an error that names it

Core reads every application in the request, so a dependency application that is missing, whose schema file is missing, or whose schema file is public or foreign makes Core refuse the whole request. Core's answers differ by cause: a refused file is a `400` with the observed text `All files in the application <url> should belong to a requester` (the url is the application, not the file); a missing application or file is a `500`, because Core's controller maps only `IllegalArgumentException` and `HttpException` (see Context). The sharer should learn about a broken item, so there is no retry without the dependency, and the two causes are handled differently:

- **Before the share call**, `ShareDependencyCollector` checks that each own-bucket dependency application exists, with one `getCustomApplication` read per application under the sharer's token (usually 0–2; it reads no second level). A `404` gives `422` `shareDependencyNotFound` with that application's url and no share call; any other failure of the read is a warning and does not block.
- **After a `400`** whose text matches the pattern above and whose url, compared decoded, is one of the request's dependency applications, the service answers `422` `shareDependencyRejected` with it. When the url is the shared application itself, the service answers `422` `shareApplicationFileRejected` with the application as `resourceUrl`: the popover then tells the sharer that a file the item uses is public or belongs to someone else (no file is named, because Core's text does not name it). Any other refusal (the same text for an application that is neither, `Duplicated resource`, different owners, re-share rules, `500`) keeps the existing mapping, so a message that is not about one of these never reads as one.

The `422` is a typed error DTO modeled on `ConversationModelHiddenErrorDto`; its body is built by the service and Core's message is never forwarded (`mapDialHttpStatus` hides error bodies on purpose). A missing schema file of a dependency application stays a generic error: the pre-check does not read schemas. The invitation is not created when Core refuses, so there is nothing to clean up.

Alternatives: *matching Core's `500` text `Application is not found: <url>`* (rejected: brittle, a `500` carries no contract); *a retry without the dependency applications that reports them as not shared* (rejected: hides a broken item behind a soft notice and adds a second Core call path); *a full pre-check including schema files* (rejected: reads a second level, which Core's list will replace); *dropping dependency applications in v1* (rejected: loses the most useful case).

### D9. The link names its item; accept takes the hint

`buildInvitationUrl` appends `?item=` with the encoded item id. `SharedInvitationPage` (and the chat-hooks accept hook it uses) reads `item` and sends it as the accept request's `itemId`. In `acceptInvitation` the hint is used when it equals (after decoding) a resource of the peeked invitation; otherwise the item is the first resource of the highest-priority kind present (conversation, project, application, skill, toolset, prompt, file), which is stable for every invitation shape that existed before the hint (a conversation with files, an application with prompts and an icon) and keeps every old link working. The item id in the link exposes the item's bucket id and name to whoever holds the link; they already receive access to it. `resolveSharedItemSummary` and the limit-error `itemName` follow the chosen item.

Alternatives: *infer the primary resource* (rejected: a dependency can also be an application, and Core keeps no order); *grant dependencies in a second invitation* (rejected: two links).

### D10. Wiring

`ShareController.createShareLink` passes `sub` as well as `at` and `bucket` (the resolver's schema cache is per user). `ShareModule` provides `ApplicationDependencyResolver` itself and imports `ApplicationSchemasModule` (its collaborators are `DialClientService`, global, and `ApplicationSchemasService`, exported by that module). Importing `PublishModule` instead would pull the publish graph into share for one stateless class; exporting the resolver from `PublishModule` is the alternative if the duplicate provider is judged worse.

### D11. Frontend: the lib places a slot, the hook maps, the app composes

- **Lib.** `SharePopover` gets an optional `dependenciesSlot?: ReactNode` rendered after the expiry note in a scrollable container (`max-h`, logical padding, no horizontal overflow on a phone), documented in the README. `libs/share` imports nothing new. Its `nestedItemsNote` stays for other hosts.
- **Hook.** `useShareLink` keeps the raw `dependencies` of the response in state and derives the mapped lists with `useMemo` at render (mapping with `mapResourceDependencyDto`), and reads the host's icon lookup through a ref, so a new lookup function (the app's resolver changes identity whenever its lists refresh) changes only the mapping and never re-runs the request effect or creates another invitation. It returns `dependencies` and `dependencyError` (parsed from the `422` body of the generated client's `ResponseError`) separately from `data`, so a new access level keeps the lists. The icon lookup is an optional fourth argument; the app wrapper passes `usePublishDependencyIconResolver()`. `mapResourceDependencyDto` moves into its own light module (`libs/chat-hooks/src/catalog/resource-dependency-mapper.ts`, re-exported by the catalog entry as before), because `catalog/publish.ts` imports `@epam/ai-dial-chat-shared` at runtime and the `./sharing` entry point must not gain that peer.
- **App.** `apps/chat/src/components/ShareDependenciesSection/ShareDependenciesSection.tsx` composes `PublishDependenciesList` twice (Included in the `Published` layout, Not shared in the `Warning` layout) and the kit `Notification` for the incomplete case; `apps/chat/src/utils/share.ts` gets `getShareDependenciesLabels(t, entityKey, access, hasApplication)` (the Included description follows the selected access; the nested note appears when `shared` holds an application) and `getShareDependencyErrorText(t, entityKey, dependencyError)`. `SharePopoverContainer` is generic (the catalog uses it for every kind and `ProjectShareOverlay` for projects), so it renders the section only when the item id starts with `applications/`, and `ShareConversationPopoverContainer` always; `CatalogView` stops passing `isQuickApp`. Labels and handlers are memoized.

Alternatives for the section's home: *a `libs/share` component importing `publish-panel`* (rejected after review: `publish-panel` requires the AG Grid file-manager peer, so every host that only wants a share popover would install it, against `.claude/rules/libs.md`, and the barrel import pulls `PublishPanel` into the bundle); *extract the dependency row into `libs/chat-shared`* (clean, but a refactor of `publish-panel`'s public API for no user-visible gain now; a follow-up if a second host needs the section).

### D12. Visuals are a first pass from existing parts

Under the link, after the expiry note: "Included in the link" (icon, upper-cased type, name), "Not shared" (warning layout), or the notice. The edit description is the only copy that depends on the access level. There is no mockup; the structure is the publish panel's so a designer can restyle it in one place.

### D13. Loading skeleton: the dependency block

Surface: the slot content for an application or conversation. Source: the `createShareLink` answer, so it shares the link's timing; the app passes it as `isLoading` only until the first answer has arrived (no previous lists). While loading, one `PublishDependenciesList` with `isLoading` stands in for both sections (what the answer holds is unknown; one shimmer per container); its own `useSkeletonTiming` and always-mounted status region announce `labels.loadingLabel` (`t(ShareI18nKeys.DependenciesLoading)`), and the popover's own status region says nothing about it, so the text is announced once. What stays real: title, access control, notes, link pill and buttons. The empty state and the notice appear only after loading ends. A later request after an access change keeps the previous lists and draws no skeleton. Verification uses `expectDrawnSkeletonLifecycle` and `expectFastLoadWithoutSkeleton` from `tools/testing/skeleton.mjs`.

### D14. i18n keys (`apps/chat/src/i18n/locales/en.json`, enum entries in `apps/chat/src/constants/i18n-keys/share.ts`)

`share.dependenciesIncludedTitle`, `share.dependenciesIncludedDescription`, `share.dependenciesIncludedDescriptionEdit`, `share.dependenciesIncludedNestedNote`, `share.dependenciesIncludedAnnouncement_one` / `_other`, `share.dependenciesNotSharedTitle`, `share.dependenciesNotSharedDescription`, `share.dependenciesNotSharedAnnouncement_one` / `_other`, `share.dependenciesIncompleteNotice`, `share.dependenciesLoading`, `share.errorDependencyNotFound`, `share.errorDependencyNotFoundUnnamed`, `share.errorDependencyRejected`, `share.errorDependencyRejectedUnnamed`. `share.nestedItemsNote` and `ShareI18nKeys.NestedItemsNote` are removed with their only use. English texts are in the spec.

### D15. RTL, accessibility, memoization

The rows come from `PublishDependenciesList`, which already uses logical properties; the section adds only stack spacing and the notice, with logical classes. Each section is a titled region in reading order after the link controls; counts are announced through the list's announcement hook. The popover is `w-96` today: the slot container is `max-w-full`, scrolls vertically and never forces horizontal overflow on a phone (mobile-first rule in `AGENTS.md`, `responsive-design` skill). The dependency props are objects handed to a memoized `SharePopover`, so `dependenciesSlot` is a memoized element and the label objects are `useMemo`'d; `ShareConversationPopoverContainer` builds its `labels` inline today, so the new code does not copy that.

### D16. Where DIAL Core's dependency list fits later

`ShareDependencyCollector` reads applications through a `DependencyResolver` (`apps/chat-api/src/publish/dependencies/dependency-resolver.ts`). When DIAL Core's list-dependencies operation is in a release the deployment runs against, a `CoreDependencyListResolver` is added behind the same interface, chosen by availability, with today's reader as the fallback and for conversations (Core takes applications only). It returns the transitive set, so `shared` grows to second level with no contract or UI change. Nothing in this change depends on that operation, whose answer shape is still being changed in an open DIAL Core pull request.

### D17. Telemetry and caching

No new metric. Debug log of the granted and not-shared counts per link. No new cache: the per-user application type schema cache of `ApplicationSchemasService` is reused as it is.

## Risks / Trade-offs

- **Core's expansion of dependency applications** (D8) can refuse a link that used to work. → It is now an error that names the resource, by decision; the docs list what Core checks. The file rule is confirmed (`400`, message in Context); the error text stays generic about the cause because Core does not say whether the file is public or foreign.
- **`Can edit` grants `WRITE` on dependencies** (D5). → Shown in the popover and documented; one function to change.
- **Per-resource accepted-user limits and the shortest lifetime.** Core counts accepted users per resource url across all of the sharer's links, so every conversation that uses the same application, toolset or skill shares one cap (10 by default), and the link can expire sooner. The existing limit error names the conversation even when a dependency reached the limit. → Documented; the expiry note is read from the invitation; the error copy is a follow-up. The sharer cannot be warned in advance because the limits are not exposed.
- **The grant is a snapshot and revoke does not cascade.** → Documented; a cascade needs a stored link Core does not keep.
- **A larger invitation and a long list** (a conversation with many attachment files). → Bounded by first-level scope; the slot scrolls; a "+N files" collapse is left to a designer.
- **Dependencies appear in the recipient's lists.** → Accepted, as the attached prompt and icon already do.
- **Schema fetch latency on the first share of an application.** → The schema is cached per user and already needed by the publish panel; the popover shows its skeleton while the link is created anyway.
- **Second-level dependencies fail silently one level down** (Quick App → agent → toolset). → The popover and the docs say that an included application's own dependencies are not included; the transitive list comes with DIAL Core's operation (D16).
- **Hidden entities.** The hidden-entity check covers the conversation's model only, so a hidden add-on or toolset would now be granted. → Recorded as a limitation and a follow-up.
- **`item` in the link exposes the item's id.** → The holder gets access to it anyway; old links without it keep working.

## Migration Plan

No data migration. Deploy backend and frontend together or backend first (new fields are optional and ignored by an old frontend); a new frontend against an old backend shows no sections (`dependencies` is absent) and sends an `itemId` the old accept ignores. Run `npm run openapi`, `npm run openapi:check`, `npm run validate:docs` and `npm run validate:specs`. Rollback: revert the change; links already created keep their grants.

## Open Questions

- Resolved before implementation: the Quick App schema marks toolsets, skills, prompts, agents and files or folders as references (confirmed from the Publish panel of a real Quick App); the order of an invitation's resources is not kept; Core adds schema files with the application's permissions; the file rule is a `400` with the observed text.
- Core's text for a missing schema file of a dependency application (a `500`) was not captured; it stays a generic error.
- The recipient-side "unavailable" indication and its UI (follow-up): the pattern exists in `scheduled-task-resource-availability`, the surface needs a mockup.
