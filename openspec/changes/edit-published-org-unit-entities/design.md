# Design

## Context

See proposal.md for motivation. Facts that shape the approach (verified in the code, not assumed):

- DIAL Core decides a unit write by roles alone. `ResourceController.putResource` routes a non-admin write to a public path through `applicationService.putApplicationByUnitRole` / `toolSetService.putToolSetByUnitRole`; other types go through `resourceService.putResource`. No `publications` right is involved. `If-Match` gives 412 on a stale ETag; a write without it overwrites. Chat's BFF sends `If-Match` only for skills: `updatePrompt`, `updateToolset` and `updateApplication` (apps/chat-api `prompts/personal/prompts-personal.service.ts`, `toolsets/mutation`, `applications/applications-write.service.ts`) read and write without it, and `UpdatePromptDto` has no ETag field.
- Core's metadata `permissions` (`?permissions=true`) runs the same rule chain, unit roles included (`AccessService.populatePermissions` → `lookupPermissions`). Chat does not use it for public entities today.
- Chat decides editability from owner flags: `isEditable` in `libs/chat-hooks/src/catalog/map-prompt-to-catalog-item.ts` and `map-skill-to-catalog-item.ts` is `false` for public sources; for applications and toolsets `canEdit` comes from `apps/chat-api/src/common/utils/resource-ownership.ts` (own bucket or a shared `WRITE` url), which a public unit entity never satisfies.
- The editors already split two paths: new or own resource → Save panel; resource shared with the user → in-place update (`apps/chat/src/pages/PromptEditor/PromptEditor.tsx`, "a shared one saves in place"; `docs/architecture.md`, Save panel section). `updatePrompt` in `apps/chat-api/src/prompts/prompt.controller.ts` is documented as "personal or writable shared prompt" and takes a full resource path.
- The unit rights Chat already has: `OrgUnitsContext` (`apps/chat/src/context/OrgUnitsContext.tsx`) and `useFolderGuards` / `buildFolderGuards` in `libs/chat-hooks/src/org-units/`, fed by `GET /api/v1/org-units` (caller's `permissions` per unit).

## Goals / Non-Goals

**Goals:**
- Reuse the shared-resource in-place path for an entity the user may write in its unit.
- One host-side resolver for "may edit this public entity", behind the new flag.
- Make Core's non-admin limits visible.

**Non-Goals:**
- Conversations and projects; any Core change; rename, version change or move of a published entity.

## Decisions

1. **Rights from the existing unit rights.** `useOrgUnits` already answers `canSaveDirectlyAt(publicPath, namespace)` (true only inside a unit, false until `Ready`) and `hasAdminAccess`. A thin hook in `apps/chat/src/hooks/` adds the flag, `orgUnitsEnabled` and the "inside a unit" rule on top of them, so there is no second URL-to-unit mapping. The provider loads nothing by itself: the hook calls `ensureUnits()` on mount and `refreshUnits()` when an editor opens. A DIAL admin gets Edit only for entities inside a unit; outside units today's rule stays. Core still refuses a write it does not allow, so a stale client answer is harmless. Alternative: `permissions=true` on every public listing (extra plumbing per type, no help for deep links).
2. **The host passes the answer into libs.** `libs/chat-hooks` mappers and `libs/catalog` take an optional resolved `canEditPublished(item)` (or a precomputed `isEditable`); they do not read the flag, the units or any URL (AGENTS.md "Library isolation"). `CatalogView` builds it and supplies it.
3. **Save panel in a locked mode, writing in place.** The panel stays the confirmation step so the user sees where the change lands. For a writable unit entity it opens with the destination fixed to the entity's own folder, the Version field read-only and no Personal tab; its button runs the adapter's existing `saveInPlace` (`ResourceEditSaveAdapter` in `libs/chat-hooks/src/catalog/resource-save-adapter.ts`) and nothing else: no move, no new version, no publication. `runResourceSave` (`libs/chat-hooks/src/catalog/resource-save.ts`) cannot do this today: for an Organization destination it always follows `saveInPlace` with the adapter's `saveIntoOrgUnit` (a direct write, which would copy the entity onto itself) or with the publish step. So `ResourceSaveChoice` gets an in-place field that ends the run after `saveInPlace` and reports `EntityOperation.Edited`; this is a change in the lib orchestrator, tested as "neither `saveIntoOrgUnit` nor publish is called". In this mode the panel shows no Dependencies section, no folder-reference note and never switches to the publish rows (spec delta for `resource-save-panel`), and it skips the pre-check for the entity's own path. The mode is a prop of the panel (`libs/publish-panel`, `StandaloneSaveToFolderPanel`) set by `apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx`; the lib holds no URL, flag or unit knowledge. The `targetTaken` pre-check is skipped by comparing the destination with the entity's own path (not by the flag), so it still protects "Save as new version" and every other destination. Alternative: no panel, as for a shared resource (rejected: no view of destination and limits, inconsistent with editing an own resource).
4. **Flag in the config registry**, `features.orgUnitEditPublishedEnabled`, client-visible and local-only (reason `capability`, as `orgUnitsEnabled`), read with `useFeatureFlag` in `apps/chat/src/context/AppConfigContext.tsx`. Off by default; effective only with `orgUnitsEnabled` on.
5. **Dependencies are out of this change.** In-place `PUT` copies nothing, so an application edited in a unit that now points at a private resource of the editor's own bucket is unreachable for the unit's other members. Reusing the dependency copy of `copy-to-org-unit` (`apps/chat-api/src/publish/org-unit-copy.service.ts`; Core's copy request also supports `overwrite`) is feasible but widens scope and verification, so it is a recorded follow-up. The limitation is stated in the PR description and `docs/architecture.md`. No blocking or warning is added in this slice.
6. **Core-owned fields stay out of Chat.** Chat's editors have no field for `interceptors`, `forward_auth_token`, `app_identity`, `allow_user_external_services` or `analytics_secured`, and `mergeUpdatedApplicationBody` writes the stored values back, so Core's rules (`requireSameInterceptors` answers 403 on a change, `prepareAdminManagedFields` and `inheritForwardAuthToken` keep the others, `writeToolSet` keeps a toolset's two) are never exercised. Chat has no deploy or logs action. Showing these fields would be new UI for a designer to decide, so it is out of scope. A real change to an application that declares `resource_dependencies` drops its approval in Core (`dropApproval`); Chat's application DTO does not expose `resource_dependencies`, so a warning needs a BFF change and is a follow-up. It is stated in the PR description.
7. **Concurrency is last-writer-wins for applications, toolsets and prompts.** Carrying an ETag needs DTO and controller changes, an OpenAPI regeneration and tests per type, so it is a follow-up. Skills already require `If-Match` (`useSkillEditorSubmit` → `updateSkill`) and keep it.
8. **Name and version are read-only** in every editor form for a unit entity: `updatePrompt` renames by writing a new prompt and deleting the old one, and toolset and application writes assert identity (`assertIdentityChangeAllowed`), so a rename would delete or fork a published entity.
9. **Embedded-editor applications are out.** `createEmbeddedApplicationSaveAdapter.saveInPlace` only runs the embedded editor's own save, and Chat controls neither its ETag nor its fields there. The criterion is the editor kind's `isSetupEmbedded` (`apps/chat/src/models/application-editor.ts`), computed in the host and passed to the mapper as a resolved value (a mapper cannot call it); `ApplicationFormEditor` applies the same check for a direct link.
10. **Skills.** `SkillEditor` returns no skill for the public bucket and enters the panel flow only for the personal bucket (`skillResource`, `isSavePanelFlow`); the resolver lifts both. Skills are complex resources in Core (`ComplexResourceController`), written with their aggregate ETag, and the unit role covers `SKILL` (`OrgUnitService.CONTENT_TYPES`).
11. **Authorization and the public id.** No new endpoint. The update endpoints parse a full id (`parsePromptId`, `parseDialToolsetResource`, `resolveApplicationResource`) and do not rewrite it to the caller's bucket; task 1 pins that with tests, including that the bucket pattern accepts `public`.

## Risks / Trade-offs

- Edits are live at once for everyone using the entity, with no review or draft → the panel says so (`orgUnitEdit.appliesAtOnce`); version history (`resource-version-history`) is the rollback.
- Client rights stale after a role change → Core 403 shown; `refreshUnits()` on the editor's open.
- Two editors overwrite each other for applications, toolsets and prompts (decision 7) → documented, follow-up.
- BFF caches are invalidated for the saving user only (`invalidateCaches`, `invalidateAfterWrite`); other unit members see the old state until the TTL.
- A new icon uploaded during the edit lands in the editor's own bucket (`useApplicationAvatarPicker` uploads to the user's bucket) and is unreachable for others (same cause as dependencies) → follow-up.
- An application with approved `resource_dependencies` loses the approval on a real change, with no warning → PR description, follow-up.
- Application dependency drift (decision 5) → accepted for this slice, documented, follow-up.
- Skills are written as multipart with the aggregate ETag; the public-bucket path is verified by test (task 1.2), not assumed.

## Migration Plan

Ship with the flag off; enable per environment after QA. Rollback: turn the flag off. No data migration, no Core change.

## Open Questions

- Follow-ups (not blocking): copy new first-level private dependencies and a new icon into the unit, reusing `org-unit-copy.service.ts`; carry `If-Match` for applications, toolsets and prompts; embedded-editor applications.
