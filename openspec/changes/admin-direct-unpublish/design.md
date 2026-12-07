# Design

## Context

See proposal.md - Why / Problem. Facts the design rests on:

- Catalog and project unpublish go through `PublishService.unpublish` → `submitUnpublication` → `createPublicationOrThrow` (`apps/chat-api/src/publish/publish.service.ts`). Conversation unpublish calls `createPublication` directly in `ConversationPublishService.unpublish(accessToken, bucket, path, folderPath, author)` (`apps/chat-api/src/conversations/conversation-publish.service.ts`); that service receives no `SessionUser`. `ConversationModule` does not import `PublishModule`.
- `@epam/ai-dial-typescript-sdk` already exposes `approvePublication` (`POST /v1/ops/publication/approve`, body `ResourceLink { url }`, response `Publication` with `status`). No SDK gap.
- `OrgUnitsService.listOrgUnits` (`apps/chat-api/src/org-units/org-units.service.ts`) caches the caller's units, their `permissions` and `hasAdminAccess` (`adminAccess === 'FULL'`) under `org-units:list:{userSub}` (60 s). It answers `enabled: false` while Core has org units off. `org-unit-rights.util.ts` mirrors `findOwningOrgUnit` and `canWriteAt` from `libs/chat-shared`, but has no read check yet.
- The `features.orgUnitsEnabled` flag is evaluated per caller on the server with `FeatureFlagsService.isEnabled(FeatureKey.OrgUnitsEnabled, buildFeatureEvalContext(user, userRoles))` (`apps/chat-api/src/publish/publish-rules.gate.ts`). On the client it is `useFeatureFlag('orgUnitsEnabled')`.
- The client reads rights through `useOrgUnitsContext()` (`apps/chat/src/context/OrgUnitsContext.tsx`). It fetches nothing on mount: a consumer calls `ensureUnits()`, and the call does nothing while the flag is off. The Save and Publish panels do this through `useFolderGuards` (`libs/chat-hooks/src/org-units/useFolderGuards/useFolderGuards.ts`): `ensureUnits()` when the panel becomes active, and `refreshUnits()` on open when the rights are already loaded.
- Listing caches in chat-api are per caller: `deployments:list:{userSub}` (plus `:interface:*`) and the applications list key, cleared by `ApplicationResourceService.invalidateAfterWrite`; `toolsets:list:{userSub}`, cleared by `ToolsetsService.invalidateListCache`; `models:list:{userSub}` in `ModelsService`, which has no invalidation method. Prompts and skills keep no list cache. Share management clears the deployments and toolsets lists after a visibility change (`apps/chat-api/src/share/management/share-management.service.ts`), which is the closest model for "the caller's view changed without a write to their own resource".
- `existsQuietly` (`apps/chat-api/src/common/utils/dial-resource-transfer.ts`) treats a failed read as "not found". `dialResourceExists` throws on a failed read. `DialResourceType` covers applications, toolsets, prompts, skills, projects and files, but not models or conversations.
- `libs/catalog` closes the details panel only for the kinds in `CONFIRMATIONS_REMOVING_ITEM_FROM_VIEW` (`libs/catalog/src/utils/details-panel.ts`, used in `useDetailsConfirmation`). `Catalog.tsx` and `DetailsPanel.tsx` forward details props one by one.
- Conversations and projects render `UnpublishConfirmationDialog` (`libs/publish-panel`). Its labels come from `useUnpublishConfirmationLabels` (`apps/chat/src/hooks/publish/useUnpublishConfirmationLabels.ts`), called in `apps/chat/src/components/ConversationPanel/ConversationPanelOverlays.tsx` and `apps/chat/src/pages/ProjectViewPage/ProjectViewPage.tsx` with one fixed key set.

## Goals / Non-Goals

**Goals:**
- One server-side approval step shared by the catalog, project and conversation endpoints.
- One approver rule, the same on the server and on the client, so the copy before submit and the result after it agree.
- Core remains the authority; any failure degrades to today's request.

**Non-Goals:**
- No new endpoint, no new cache, no client-side approval call.
- `isUnpublishVisible` and the client rule are unchanged. `canUnpublish` gains one check (D8) so an approver sees Unpublish on a copy in their unit folder.

## Decisions

### D1. One `UnpublishApprovalService` in its own small module

A new `apps/chat-api/src/publish/unpublish-approval.service.ts`, provided and exported by `UnpublishApprovalModule` (`apps/chat-api/src/publish/unpublish-approval.module.ts`). The module imports `AppConfigModule` (it exports `FeatureFlagsService` and re-exports `AuthModule`, which provides `AdminRoleService` and `UserRolesService`) and `OrgUnitsModule`. `PublishModule` and `ConversationModule` both import it. No cycle: none of those import publish or conversations.

```ts
completeUnpublication(input: {
  user: SessionUser;
  folderPath: string;
  publicationUrl: string | undefined;
  publicationStatus: string | undefined;
  publishedCopy: PublishedCopy | undefined; // { type: DialResourceType; location: DialResourceLocation }
  context: string;
}): Promise<UnpublishOutcome>
```

It decides who may approve (D2), calls `approvePublication` or checks whether the copy still exists (D3), and returns the outcome. It never throws for an approval or existence failure. `ConversationPublishService.unpublish` and its controller start passing the whole `SessionUser`, which the approval step needs for the roles, `sub` and flag context.

*Alternatives:* importing `PublishModule` into `ConversationModule` would pull the whole publish domain into conversations for one call. Copying the logic into both services is what D1 exists to prevent.

### D2. Approver rule, gated by `orgUnitsEnabled` as the org-unit precedents are

```
canApprove =
  adminRoleService.isAdmin(user)
  || (isOrgUnitsEnabled(user) && canApprovePublicationsAt(rights, folderPath))  // true for Core admin access too
```

- `isAdmin` is the chat rule `/auth/me` reports, and the rule under which the chat already offers an administrator Unpublish (`canUnpublish`). The issue is about this user.
- The org-unit half applies only while `features.orgUnitsEnabled` is on for the caller, evaluated the way `PublishRulesGate` does it. This follows #9952. Its direct publish is offered to "a DIAL admin or a unit `publications` approver", and only while the flag is on (`copy-to-org-unit` is `@RequireFeature(FeatureKey.OrgUnitsEnabled)`). With the flag off the client never loads rights (`ensureUnits` is a no-op), so the server must not use them either; otherwise the user would see request copy and then an "Unpublished" toast.
- `canApprovePublicationsAt` is new in `org-unit-rights.util.ts`: the owning unit's `permissions.publications` holds both `read` and `write`. It is pinned by test cases mirroring `libs/chat-shared/src/utils/org-unit.ts`. `OrgUnitsService` gets `canApprovePublications(userSub, accessToken, folderPath): Promise<boolean>`, which answers `canApprovePublicationsAt` (it already counts `hasAdminAccess`) on top of `readRights` and answers `false` when org units are off in Core or the rights cannot be read.

The chat admin check runs first and needs no Core call. The flag and the cached listing come next, the same data the Save panel and direct publish already read.

### D3. Outcome from Core, never assumed

- **Already approved:** the publication `createPublication` returned has `status === 'APPROVED'` → `Removed`, with no `approvePublication` call and no read, whoever the caller is. Core did the approval itself, so there is nothing left to do.
- **Not an approver:** `Requested`, with no extra Core call and no read of the published copy: a 404 on a non-approver's own token may mean "cannot see" rather than "gone".
- **Approver, with a publication url:** call `approvePublication({ url })`. `status === 'APPROVED'` → `Removed`. Anything else → `Requested` plus a `warn` carrying the entity context and the HTTP status only: an error status (403 when Core and the chat disagree about the caller), another status, or a thrown error.
- **Approver, no url** (Core answered 200 with no parseable body, which `toPublishResult` already handles for publish): read the published copy with `dialResourceExists`. Not found → `Removed`. Found → `Requested`. A thrown read → `Requested`. A missing body is the only case where Core may have approved on its own. A model or a conversation has no `DialResourceType`, so it answers `Requested` without a read. `existsQuietly` is not used: it turns a failed read into "not found", which would report a removal nobody saw.

### D4. `outcome` as an additive response field

`UnpublishOutcome` is a string enum declared once in `apps/chat-api/src/publish/dto/unpublish-outcome.enum.ts`. `UnpublishResultDto` and `UnpublishConversationResultDto` use it through `@ApiProperty({ enum: UnpublishOutcome, enumName: 'UnpublishOutcome' })`, so the generated client carries one enum. The frontend compares it through the generated enum, never through a literal (`.claude/rules/apps.md`).

`libs/catalog` declares its own `UnpublishOutcome` (same members) for the `onUnpublish` return value, because a `type:ui` lib may not import the generated client. `useCatalogPublishing` maps one to the other. `npm run validate:lib-duplicates` does not scan `apps/chat-api` or `libs/chat-api-client`, so the two enums raise no finding.

### D5. On `removed`, clear the caller's list caches, as share management does

`PublishService.unpublish` clears, for the caller's `sub`, the list cache of the unpublished type, using services `PublishModule` already reaches or can import without a cycle:
- applications: the applications and deployments lists, through `ApplicationResourceService.invalidateAfterWrite(userSub, [entityId], …)`;
- toolsets: `ToolsetsListingService.invalidateListCache` (`ToolsetsListingModule` is already imported);
- models: `DeploymentsService.invalidateListCache` (the catalog lists models through deployments; `DeploymentsModule` is already imported), plus `models:list:{userSub}` through a new `ModelsService.invalidateListCache`. `ModelsModule` imports nothing, so importing it into `PublishModule` adds no cycle. It also clears `unpublish-access:{bucket}:{entityType}:{entityId}`. Prompts, skills and projects keep no list cache. Conversations are read from Core on refresh. Other users' list caches are not reachable and expire with their TTL. This is the same limit the share-revoke path accepts.

### D6. One client rule and one loader, after the Save/Publish panels

- `libs/chat-hooks` exports a pure `canUnpublishDirectly({ isAdmin, isOrgUnitsEnabled, orgUnits, folderPaths })` in `libs/chat-hooks/src/org-units/`: `true` when `isAdmin`, or when the flag is on, the rights are `Ready`, and every folder passes `canApprovePublicationsAt`, which already counts DIAL admin access. `useOrgUnits` exposes `canApprovePublicationsAt(publicPath)` for it. This is the client half of D2, and it is pure so tests pin it next to the server mirror.
- `apps/chat/src/hooks/publish/useUnpublishDirectCheck.ts` (new) reads `useFeatureFlag('orgUnitsEnabled')`, `useOrgUnitsContext()` and the session's `isAdmin`. Like `useFolderGuards`, it takes `isActive` and `shouldRefreshOnOpen`. It calls `ensureUnits()` when active, and `refreshUnits()` on activation when `shouldRefreshOnOpen` is set and the rights are already loaded. It returns `isDirect(folderPaths)`. Until the rights load, a non-admin gets the request copy. The conversation and project dialogs set `shouldRefreshOnOpen`, because they open only for an unpublish. The catalog does not: it is active whenever a details panel shows a public copy, and refreshing on every panel open would add a request per item opened.
- `useUnpublishConfirmationLabels` takes an optional `directKeys` set and an `isDirect` flag, and picks the set. `useUnpublishDialogLabels` (`apps/chat/src/hooks/publish/useUnpublishDialogLabels.ts`) wraps it for both call sites (`ConversationPanelOverlays.tsx`, `ProjectViewPage.tsx`): it activates `useUnpublishDirectCheck` while the dialog is open, passes the dialog's current folders, and supplies the shared `publish.unpublish*Direct` keys, so the wiring exists once. The "Unpublished" notification the three surfaces raise is built by `getUnpublishedNotification` (`apps/chat/src/utils/publish.ts`). `libs/publish-panel` does not change.
- `libs/catalog` gets `isUnpublishDirect(item, folderPath)` plus three labels, threaded through `Catalog.tsx` and `DetailsPanel.tsx`. `onUnpublish` may resolve with `UnpublishOutcome`, and `Removed` closes the panel. `CatalogView` passes `isUnpublishDirect` from `useUnpublishDirectCheck`. Because the lib has no "details opened" event, the check turns on the first time the panel's publish history resolves with at least one folder for an item `isUnpublishVisible` accepts, and it stays on. An empty history, an item the rule rejects, and selector mode never turn it on, so a non-owner opening items costs no org-unit request. Adding a lib event only for this was rejected as API the change does not otherwise need.

No lib learns an endpoint, the admin source, the flag or a Core detail; each receives a resolved boolean or callback.

### D7. Effects of `removed` per surface

| Surface | Notification | Refresh / navigation |
| --- | --- | --- |
| Catalog | `PublishI18nKeys.UnpublishedTitle` / `UnpublishedMessage` | the `refetch*` of the item's type (fresh because of D5); the panel closes |
| Conversation | same | `refreshConversations()` once |
| Project | same | `navigate(ROUTES.Projects, { replace: true })`, as `useProjectActions.handleDeleted` does |

There is one generic notification instead of ten per-entity ones, following #9952's single `SavedToFolder` message for its direct path.

### D8. Approvers may unpublish any copy in their unit

`PublishService.canUnpublish` adds a check between "own bucket" and the cached publisher lookup. For a public id (`{type}/public/{folder…}/{name}`) it takes the copy's decoded folder path and answers `true` when `UnpublishApprovalService.canApprove(user, folder)` does. `canApprove` (made public, was private) is the D2 rule and now the single source of who may approve and who may unpublish. The answer is not written to `unpublish-access:*`: it rests on the org-unit listing, which `OrgUnitsService` caches for 60 s, and it is evaluated before the cache read, so an earlier cached refusal never hides a new right. A rights listing that cannot be read answers `false` there and the check falls through. The client is unchanged: `resolveUnpublishableFolders` and `useCatalogPublishing` already synthesise the copy's folder when `unpublish-access` answers `true`.

- *Why "any copy", not "own":* a direct write (#9952) creates no publication and records no author, so ownership of such a copy cannot be proven. It is also the right DIAL Core already grants: creating a `DELETE` needs read on the target (`AccessService.hasPublicAccess`), and approving it needs the unit's approval right (`OrgUnitApprovals.mayDecide`). Narrowing it later is one more condition in `canUnpublish`.
- *Rejected: only copies they published.* Cannot be verified for direct writes, so the approver who wrote the copy would still have no Unpublish, which is the bug this decision fixes.
- *Rejected: a name heuristic* (copy name, `displayAuthor`, folder owner name). Names are free text and not an identity (see `catalog-publish-api`).

### D9. A public copy is unpublished from its own folder

`canUnpublish` grants access from the folder in `entityId` (D8), but the `DELETE` is built from the request's `folderPath`. `PublishService.unpublish` therefore first checks that, for a public copy, `folderPath` equals the copy's decoded folder (`getResourceIdentityFolder`) and throws `BadRequestException` otherwise, before any Core call, for every caller. Without it an approver of unit X could name a copy in X and a folder in Y and file a `DELETE` into Y's queue. Our clients always send the copy's own folder, so nothing changes for them. Ids that are not public copies have no folder in the id and are not checked.

## Risks / Trade-offs

- [The chat `adminRoles` and Core admin disagree] → approval returns 403, a warning is logged, and the user gets "Unpublish requested". The confirmation said "removed right away", but the notification tells the truth.
- [Rights cached for 60 s] → the client refreshes them when the confirmation opens; the server checks again; Core decides. Same limit as #9952.
- [Approval succeeds but the response cannot be parsed] → `Requested` is reported although the copy is gone; the next history read shows the real state. Accepted: we never claim a removal we did not see.
- [Other users' list caches] → they still list the removed copy until their TTL expires, the same as after a share is revoked.
- [Approving also approves the application's file `DELETE` resources] → intended; they are part of the same publication (#9905).
- [A Core admin without a chat admin role] → sees Unpublish on any public copy while `features.orgUnitsEnabled` is on (D8), and not otherwise.
- [Dependencies in `.{name__version}.deps/` stay published] → unchanged from today; recorded as a follow-up in proposal.md Non-goals.

## Migration Plan

Deploy chat-api and chat together, as usual. With an old chat and a new chat-api, `outcome` is ignored, and an approver's unpublish completes but is reported as "requested". With a new chat and an old chat-api, there is no `outcome`, which is treated as `requested`. Rollback = revert; nothing is stored.

## Open Questions

- Whether Core ever answers `createPublication` for a `DELETE` with an empty body. D3 covers it either way. We will see it in temporary logs during verification and will not probe Core for it.
