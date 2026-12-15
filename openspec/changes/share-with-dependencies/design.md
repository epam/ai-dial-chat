# Design

## Context

Motivation and requirements are in `proposal.md` and the delta specs (`share-dependencies`, `conversation-share`, `chat-hooks-sharing`, `share-service-decomposition`); this file is only the how.

What the design has to respect:

- **What a share invitation is.** DIAL Core's share create takes `resources[]` with a `url` and `permissions` per resource and creates one invitation for the whole list. Core refuses a list that mixes owning buckets, refuses a `public/` url and refuses a resource named twice (`Duplicated resource`, checked on the normalized url). It first expands **every application** in the list (`ShareService.initializeShare` → `addCustomApplicationRelatedFiles`, Core `development` at `d382921a`): it reads the application (not found is an error), lists its schema files (a listed file that does not exist is an error; a file that is public or in another bucket is an error), and adds those files with the permissions of **that** application. It groups the resources by type in a map, so the order of the list is lost. It counts accepted users per resource, takes the shortest invitation lifetime over the resource types, and applies an accept atomically: one resource over its limit fails the whole accept. Three facts were then checked on a running chat-api against a real Core, with temporary logs that have been removed: (1) the order of an invitation's resources is not kept: two identical requests came back in different orders, and an application shared with `Can edit` came back last; (2) Core adds an application's schema file with the application's own permissions (`READ` and `WRITE` under `Can edit`); (3) a share of an application whose schema names a file outside the sharer's bucket is answered `400` with the text `All files in the application <application url> should belong to a requester`, which names the application and not the file. The rest of this paragraph is read from Core's code.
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

The reader reads the application once with `getCustomApplication`. From the body it takes the `dial-prompt` skill urls and the icon (as today); the schema-driven list comes from `ApplicationDependencyResolver`, which gets a sibling method that resolves from an already-read body (`resolveFromBody(context, body)`; `resolve` stays and calls it) so the application is not read twice. The union is deduplicated **on the final url set**: every url is put through `encodeDialResourcePath` (and `toShareResourceUrl` for prompts) before `dedupeDependencies` and before the request, because schema values are stored raw while `dial-prompt` urls arrive encoded, and Core refuses a resource named twice. **Files are listed but never sent**: Core adds them with the application's permissions (D5), and sending them would make Core see a duplicate when the url text differs.

If the schema cannot be fetched (`resolveFromBody` throws), the reader keeps the prompts and the icon, which come from the body, logs a warning and returns `isComplete: false`. If the application cannot be read at all, it returns the application alone with `isComplete: false`.

### D3. The conversation set is the existing file walk plus `collectConversationDependencies`

Own-bucket attachment files keep coming from `collectConversationResourceUrls` (unchanged). `collectConversationDependencies(conversation, bucket)` adds the model, assistant-model and add-on applications and toolsets, the message skills and the foreign files. The hidden-model check that runs before sharing stays first and stays fail-closed. The model application is included on purpose: without it the recipient cannot continue the conversation. Its cost, the per-resource limit, is documented.

### D4. Partition by owner with the existing bucket helper

A dependency is `shared` when `isResourceInBucket(id, ownerBucket)`, otherwise `notShared` with reason `notOwned` (a string enum with one member now, so a later reason such as `missing` is additive). The owner bucket of a conversation is its own bucket, of an application its bucket. Public resources never get this far: `toResourceDependency` drops them.

### D5. Dependencies get the item's access level

Every resource the plan adds is sent with the permissions of the item (`READ`, or `READ` and `WRITE` for `Can edit`). Reasons: it is what Core does for an application's schema files and what chat does for the prompt and icon, so it is one rule; the popover shows the list, so the grant is visible before the link is copied; and a conversation link is view-only, so the edit case is only an application shared by its owner on purpose. The cost is real and stated to the sharer: `WRITE` in Core includes delete, and for a toolset it means `canEdit` for the recipient. The rule lives in one function of the plan builder, so a later change is one line and its spec text.

Alternatives (see the proposal): `READ` only; `WRITE` for the application's own prompt and icon and `READ` for independent resources. Both need a distinction a user cannot see in the dialog.

### D6. The contract

`ShareLinkResponseDto` gains an optional `dependencies` of a new `ShareDependenciesDto` (`isComplete`, `shared: ResourceDependencyDto[]`, `notShared: ShareNotSharedDependencyDto[]` with `dependency` and `reason`). `ResourceDependencyDto` is imported from `apps/chat-api/src/publish/dto/resource-dependency.dto.ts` as the conversation controller already does. The link's `url` gets `?item=<encoded itemId>`. Operation id `createShareLink` and the request DTO are unchanged. `acceptInvitation` gains the optional `itemId` query (a validated DTO like `GetInvitationDto`). Generated-client impact: `ShareApi.createShareLink` returns the extended model, `ShareApi.acceptInvitation` takes `itemId`; callers use the normal (non-`Raw`) methods; `npm run openapi` and `npm run openapi:check` regenerate and verify `libs/chat-api-client`.

### D7. Failure policy keeps today's two behaviors and adds one

Application: any failure reading the body gives the application alone and `isComplete: false`; a schema failure keeps the prompts and the icon (D2). Conversation: unchanged, fail-closed. New, **a refusal by Core caused by a dependency application** (D8).

### D8. A Core refusal because of a dependency is an error that names it

Core reads every application in the request, so a dependency application that is missing, whose schema file is missing, or whose schema file is public or foreign makes Core refuse the whole request (`404` for a missing application or file, `400` for a bad file; the `400` text was observed, see Context). The sharer should learn about a broken item, so there is no retry without the dependency: when the request held a dependency application and Core answered `400` or `404`, the service answers `422` with `{ code, resourceUrl? }` (`shareDependencyNotFound`, `shareDependencyRejected`), a typed error DTO modeled on `ConversationModelHiddenErrorDto`. `resourceUrl` is taken from Core's message only when a known pattern yields a resource url that is one of the request's resources: for `400` the pattern is the observed `All files in the application <url> should belong to a requester` (the url is the application, not the file), for `404` the pattern of Core's `Application is not found: <url>` (read in Core's code, not observed); the message itself is never forwarded (`mapDialHttpStatus` hides error bodies on purpose). A refusal with no dependency application and any other status keep the existing mapping; in particular the same `400` for the shared application itself keeps today's generic error (a follow-up can name it). The invitation is not created when Core refuses, so there is nothing to clean up.

Alternatives: *a retry without the dependency applications that reports them as not shared* (rejected: hides a broken item behind a soft notice and adds a second Core call path); *our own pre-check of each dependency application* (rejected: it reads a second level, which Core's list will replace); *dropping dependency applications in v1* (rejected: loses the most useful case).

### D9. The link names its item; accept takes the hint

`buildInvitationUrl` appends `?item=` with the encoded item id. `SharedInvitationPage` (and the chat-hooks accept hook it uses) reads `item` and sends it as the accept request's `itemId`. In `acceptInvitation` the hint is used when it equals (after decoding) a resource of the peeked invitation; otherwise the existing choice applies, which keeps every old link working. The item id in the link exposes the item's bucket id and name to whoever holds the link; they already receive access to it. `resolveSharedItemSummary` and the limit-error `itemName` follow the chosen item.

Alternatives: *infer the primary resource* (rejected: a dependency can also be an application, and Core keeps no order); *grant dependencies in a second invitation* (rejected: two links).

### D10. Wiring

`ShareController.createShareLink` passes `sub` as well as `at` and `bucket` (the resolver's schema cache is per user). `ShareModule` provides `ApplicationDependencyResolver` itself and imports `ApplicationSchemasModule` (its collaborators are `DialClientService`, global, and `ApplicationSchemasService`, exported by that module). Importing `PublishModule` instead would pull the publish graph into share for one stateless class; exporting the resolver from `PublishModule` is the alternative if the duplicate provider is judged worse.

### D11. Frontend: the lib places a slot, the hook maps, the app composes

- **Lib.** `SharePopover` gets an optional `dependenciesSlot?: ReactNode` rendered after the expiry note in a scrollable container (`max-h`, logical padding), documented in the README. `libs/share` imports nothing new. Its `nestedItemsNote` stays for other hosts.
- **Hook.** `useShareLink` returns `dependencies` (mapped with `mapResourceDependencyDto`) and `dependencyError` (parsed from the `422` body of the generated client's `ResponseError`), separately from `data`, so a new access level keeps the lists. The icon lookup is an optional fourth argument; the app wrapper passes `usePublishDependencyIconResolver()`.
- **App.** `apps/chat/src/components/ShareDependenciesSection/ShareDependenciesSection.tsx` composes `PublishDependenciesList` twice (Included in the `Published` layout, Not shared in the `Warning` layout) and the kit `Notification` for the incomplete case; `apps/chat/src/utils/share.ts` gets `getShareDependenciesLabels(t, entityKey, access)` (the Included description follows the selected access) and `getShareDependencyErrorText(t, entityKey, dependencyError)`. `SharePopoverContainer` (applications) and `ShareConversationPopoverContainer` (conversations) both render the section into the slot and pass the error text; labels and handlers are memoized.

Alternatives for the section's home: *a `libs/share` component importing `publish-panel`* (rejected after review: `publish-panel` requires the AG Grid file-manager peer, so every host that only wants a share popover would install it, against `.claude/rules/libs.md`, and the barrel import pulls `PublishPanel` into the bundle); *extract the dependency row into `libs/chat-shared`* (clean, but a refactor of `publish-panel`'s public API for no user-visible gain now; a follow-up if a second host needs the section).

### D12. Visuals are a first pass from existing parts

Under the link, after the expiry note: "Included in the link" (icon, upper-cased type, name), "Not shared" (warning layout), or the notice. The edit description is the only copy that depends on the access level. There is no mockup; the structure is the publish panel's so a designer can restyle it in one place.

### D13. Loading skeleton: the dependency block

Surface: the slot content for an application or conversation. Source: the `createShareLink` answer, so it shares the link's timing; the app passes `isLoading` to the section. While loading, one `PublishDependenciesList` with `isLoading` stands in for both sections (what the answer holds is unknown; one shimmer per container); its own `useSkeletonTiming` and always-mounted status region announce `labels.loadingLabel` (`t(ShareI18nKeys.DependenciesLoading)`), and the popover's own status region says nothing about it, so the text is announced once. What stays real: title, access control, notes, link pill and buttons. The empty state and the notice appear only after loading ends. A new link request keeps the previous lists. Verification uses `expectDrawnSkeletonLifecycle` and `expectFastLoadWithoutSkeleton` from `tools/testing/skeleton.mjs`.

### D14. i18n keys (`apps/chat/src/i18n/locales/en.json`, enum entries in `apps/chat/src/constants/i18n-keys/share.ts`)

`share.dependenciesIncludedTitle`, `share.dependenciesIncludedDescription`, `share.dependenciesIncludedDescriptionEdit`, `share.dependenciesIncludedAnnouncement_one` / `_other`, `share.dependenciesNotSharedTitle`, `share.dependenciesNotSharedDescription`, `share.dependenciesNotSharedAnnouncement_one` / `_other`, `share.dependenciesIncompleteNotice`, `share.dependenciesLoading`, `share.errorDependencyNotFound`, `share.errorDependencyNotFoundUnnamed`, `share.errorDependencyRejected`, `share.errorDependencyRejectedUnnamed`. `share.nestedItemsNote` and `ShareI18nKeys.NestedItemsNote` are removed with their only use. English texts are in the spec.

### D15. RTL, accessibility, memoization

The rows come from `PublishDependenciesList`, which already uses logical properties; the section adds only stack spacing and the notice, with logical classes. Each section is a titled region in reading order after the link controls; counts are announced through the list's announcement hook. The dependency props are objects handed to a memoized `SharePopover`, so `dependenciesSlot` is a memoized element and the label objects are `useMemo`'d; `ShareConversationPopoverContainer` builds its `labels` inline today, so the new code does not copy that.

### D16. Where DIAL Core's dependency list fits later

`ShareDependencyCollector` reads applications through a `DependencyResolver` (`apps/chat-api/src/publish/dependencies/dependency-resolver.ts`). When DIAL Core's list-dependencies operation is in a release the deployment runs against, a `CoreDependencyListResolver` is added behind the same interface, chosen by availability, with today's reader as the fallback and for conversations (Core takes applications only). It returns the transitive set, so `shared` grows to second level with no contract or UI change. Nothing in this change depends on that operation, whose answer shape is still being changed in an open DIAL Core pull request.

### D17. Telemetry and caching

No new metric. Debug log of the granted and not-shared counts per link. No new cache: the per-user application type schema cache of `ApplicationSchemasService` is reused as it is.

## Risks / Trade-offs

- **Core's expansion of dependency applications** (D8) can refuse a link that used to work. → It is now an error that names the resource, by decision; the docs list what Core checks. The file rule is confirmed (`400`, message in Context); the error text stays generic about the cause because Core does not say whether the file is public or foreign.
- **`Can edit` grants `WRITE` on dependencies** (D5). → Shown in the popover and documented; one function to change.
- **Per-resource accepted-user limits and the shortest lifetime** cap a conversation shared with an application, toolset or skill, and may shorten its link. → Documented; the expiry note is already read from the invitation; the existing limit error tells the recipient. The sharer cannot be warned in advance because the limits are not exposed.
- **The grant is a snapshot and revoke does not cascade.** → Documented; a cascade needs a stored link Core does not keep.
- **A larger invitation and a long list** (a conversation with many attachment files). → Bounded by first-level scope; the slot scrolls; a "+N files" collapse is left to a designer.
- **Dependencies appear in the recipient's lists.** → Accepted, as the attached prompt and icon already do.
- **Schema fetch latency on the first share of an application.** → The schema is cached per user and already needed by the publish panel; the popover shows its skeleton while the link is created anyway.
- **`item` in the link exposes the item's id.** → The holder gets access to it anyway; old links without it keep working.

## Migration Plan

No data migration. Deploy backend and frontend together or backend first (new fields are optional and ignored by an old frontend); a new frontend against an old backend shows no sections (`dependencies` is absent) and sends an `itemId` the old accept ignores. Run `npm run openapi`, `npm run openapi:check`, `npm run validate:docs` and `npm run validate:specs`. Rollback: revert the change; links already created keep their grants.

## Open Questions

- Resolved before implementation: the Quick App schema marks toolsets, skills, prompts, agents and files or folders as references (confirmed from the Publish panel of a real Quick App); the order of an invitation's resources is not kept; Core adds schema files with the application's permissions; the file rule is a `400` with the observed text.
- The exact `404` text for a missing dependency application was not captured; the parser falls back to an unnamed error when it does not match.
- The recipient-side "unavailable" indication and its UI (follow-up): the pattern exists in `scheduled-task-resource-availability`, the surface needs a mockup.
