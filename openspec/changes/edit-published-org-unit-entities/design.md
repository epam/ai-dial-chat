# Design

## Context

See proposal.md for motivation. Facts that shape the approach (verified in the code, not assumed):

- DIAL Core decides a unit write by roles alone. `ResourceController.putResource` routes a non-admin write to a public path through `applicationService.putApplicationByUnitRole` / `toolSetService.putToolSetByUnitRole`; other types go through `resourceService.putResource`. No `publications` right is involved. `If-Match` gives 412 on a stale ETag; a write without it overwrites.
- Core's metadata `permissions` (`?permissions=true`) runs the same rule chain, unit roles included (`AccessService.populatePermissions` → `lookupPermissions`). Chat does not use it for public entities today.
- Chat decides editability from owner flags: `isEditable` in `libs/chat-hooks/src/catalog/map-prompt-to-catalog-item.ts` and `map-skill-to-catalog-item.ts` is `false` for public sources; for applications and toolsets `canEdit` comes from `apps/chat-api/src/common/utils/resource-ownership.ts` (own bucket or a shared `WRITE` url), which a public unit entity never satisfies.
- The editors already split two paths: new or own resource → Save panel; resource shared with the user → in-place update (`apps/chat/src/pages/PromptEditor/PromptEditor.tsx`, "a shared one saves in place"; `docs/architecture.md`, Save panel section). `updatePrompt` in `apps/chat-api/src/prompts/prompt.controller.ts` is documented as "personal or writable shared prompt" and takes a full resource path.
- The unit rights Chat already has: `OrgUnitsContext` (`apps/chat/src/context/OrgUnitsContext.tsx`) and `useFolderGuards` / `buildFolderGuards` in `libs/chat-hooks/src/org-units/`, fed by `GET /api/v1/org-units` (caller's `permissions` per unit).

## Goals / Non-Goals

**Goals:**
- Reuse the shared-resource in-place path for an entity the user may write in its unit.
- One host-side resolver for "may edit this public entity", behind the new flag.
- Make Core's silent non-admin limits visible.

**Non-Goals:**
- Conversations and projects; any Core change; rename, version change or move of a published entity.

## Decisions

1. **Rights from the unit rights, not from per-entity metadata permissions.** A hook in `apps/chat/src/hooks/` (e.g. `useCanEditUnitEntity`) maps entity URL → owning unit → namespace `write` using `useOrgUnitsContext()`. Alternative: request `permissions=true` for every public listing (exact, but an extra Core field on every list, new chat-api plumbing for each type, and no help for entities opened by deep link). The hook costs nothing new and matches how folders are guarded today; Core still refuses a write it does not allow, so a stale client answer is harmless. Cached rights follow `OrgUnitsContext` (server cache 60 s); the existing `refreshUnits()` applies.
2. **The host passes the answer into libs.** `libs/chat-hooks` mappers and `libs/catalog` take an optional resolved `canEditPublished(item)` (or a precomputed `isEditable`); they do not read the flag, the units or any URL (AGENTS.md "Library isolation"). `CatalogView` builds it and supplies it.
3. **Save panel in a locked mode, writing in place.** The panel stays the confirmation step so the user sees where the change lands. For a writable unit entity it opens with the destination fixed to the entity's own folder, the Version field read-only and no Personal tab; its button runs the adapter's existing `saveInPlace` (`ResourceEditSaveAdapter` in `libs/chat-hooks/src/catalog/resource-save-adapter.ts`) and nothing else: no move, no new version, no publication. The mode is a prop of the panel (`libs/publish-panel`, `StandaloneSaveToFolderPanel`) set by `apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx`; the lib holds no URL, flag or unit knowledge. The `targetTaken` pre-check is skipped by comparing the destination with the entity's own path (not by the flag), so it still protects "Save as new version" and every other destination. Alternative: no panel, as for a shared resource (rejected: no view of destination and limits, inconsistent with editing an own resource).
4. **Flag in the config registry**, `features.orgUnitEditPublishedEnabled`, client-visible and local-only (reason `capability`, as `orgUnitsEnabled`), read with `useFeatureFlag` in `apps/chat/src/context/AppConfigContext.tsx`. Off by default; effective only with `orgUnitsEnabled` on.
5. **Dependencies are out of this change.** In-place `PUT` copies nothing, so an application edited in a unit that now points at a private resource of the editor's own bucket is unreachable for the unit's other members. Reusing the dependency copy of `copy-to-org-unit` (`apps/chat-api/src/publish/org-unit-copy.service.ts`; Core's copy request also supports `overwrite`) is feasible but widens scope and verification, so it is a recorded follow-up. The limitation is stated in the PR description and `docs/architecture.md`. No blocking or warning is added in this slice.
6. **Approval drop and platform fields** are Core behaviour (`dropApproval` in `ApplicationService.writeApplication`; `prepareAdminManagedFields`), so Chat only informs: read-only fields plus one confirmation. The editor must keep sending the stored values of those fields unchanged, as Core ignores them anyway.
7. **Authorization.** No new endpoint. Existing update endpoints in `apps/chat-api` forward the user's token to Core, which is the authority. Task 1 verifies each of them accepts a public id; if one rewrites to the caller's bucket it gets a narrow fix.

## Risks / Trade-offs

- Edits are live at once for everyone using the entity, with no review or draft → the panel says so (`orgUnitEdit.appliesAtOnce`); version history (`resource-version-history`) is the rollback.
- Client rights stale after a role change → Core 403 shown; `refreshUnits()` on the editor's open.
- Application dependency drift (decision 5) → accepted for this slice, documented, follow-up.
- An admin-approved application loses its approval on a real change → confirmation before save.
- Skills keep files in their own folder and are written through the Universal File API: the in-place path for skills must be verified, not assumed (task 1).

## Migration Plan

Ship with the flag off; enable per environment after QA. Rollback: turn the flag off. No data migration, no Core change.

## Open Questions

- Follow-up: copy new first-level private dependencies into the unit on an in-place save, reusing `org-unit-copy.service.ts`.
