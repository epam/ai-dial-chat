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
- Keep Chat's writes from changing the fields Core owns.

**Non-Goals:**
- Conversations and projects; any Core change; rename, version change or move of a published entity.

## Decisions

1. **Rights from the existing unit rights.** `useOrgUnits` already answers `canSaveDirectlyAt(publicPath, namespace)` (true only inside a unit, false until `Ready`) and `hasAdminAccess`. A thin hook in `apps/chat/src/hooks/` adds the flag, `orgUnitsEnabled` and the "inside a unit" rule on top of them, so there is no second URL-to-unit mapping. The provider loads nothing by itself: the hook calls `ensureUnits()` on mount and `refreshUnits()` when an editor opens. A DIAL admin gets Edit only for entities inside a unit, and not for toolsets (decision 6); outside units today's rule stays. Whether the admin's `units` list is complete is checked in task 2.2. Core still refuses a write it does not allow, so a stale client answer is harmless. Alternative: `permissions=true` on every public listing (extra plumbing per type, no help for deep links).
2. **The host passes the answer into libs.** `libs/chat-hooks` mappers and `libs/catalog` take an optional resolved `canEditPublished(item)` (or a precomputed `isEditable`); they do not read the flag, the units or any URL (AGENTS.md "Library isolation"). `CatalogView` builds it and supplies it.
3. **Save in place, no panel.** The editors already split two paths: a resource the user owns saves through the Save panel, a resource shared with them saves in place (`PromptEditor`: "a shared one saves in place"). A unit entity takes the second path, so Save writes directly and the existing success notification (`EntityOperation.Edited`) reports it. A locked in-place panel was built and then dropped: it could show only the entity's own folder and offered nothing to choose, yet needed a mode in `useResourceSavePanel`, an early exit in `runResourceSave` (which otherwise follows `saveInPlace` with `saveIntoOrgUnit` or a publication for an Organization destination), a separate drawer in `libs/publish-panel` and exceptions in two existing specs. `targetTaken` is never reached, because the panel is not opened. Alternative kept in reserve: a panel that confirms the destination, if users ask for a visible step.
4. **Flag in the config registry**, `features.orgUnitEditPublishedEnabled`, client-visible and local-only (reason `capability`, as `orgUnitsEnabled`), read with `useFeatureFlag` in `apps/chat/src/context/AppConfigContext.tsx`. Off by default; effective only with `orgUnitsEnabled` on.
5. **Dependencies are out of this change.** In-place `PUT` copies nothing, so an application edited in a unit that now points at a private resource of the editor's own bucket is unreachable for the unit's other members. Reusing the dependency copy of `copy-to-org-unit` (`apps/chat-api/src/publish/org-unit-copy.service.ts`; Core's copy request also supports `overwrite`) is feasible but widens scope and verification, so it is a recorded follow-up. The limitation is stated in the PR description and `docs/architecture.md`. No blocking or warning is added in this slice.
6. **Core-owned fields stay out of Chat.** Chat's editors have no field for `interceptors`, `forward_auth_token`, `app_identity`, `allow_user_external_services` or `analytics_secured`, and `mergeUpdatedApplicationBody` writes the stored values back, so Core's rules (`requireSameInterceptors` answers 403 on a change, `prepareAdminManagedFields` and `inheritForwardAuthToken` keep the others, `writeToolSet` keeps a toolset's two for a non-admin) are never exercised. Chat has no deploy or logs action. Showing these fields would be new UI for a designer to decide, so it is out of scope. A real change to an application that declares `resource_dependencies` drops its approval in Core (`dropApproval`); Chat's application DTO does not expose `resource_dependencies`, so a warning needs a BFF change and is a follow-up. It is stated in the PR description. A toolset update is built from the editor's fields only (`toDialToolsetBody` in `apps/chat-api/src/toolsets/utils/toolset-mapper.util.ts`) and carries no `forward_auth_token`: Core inherits it and `analytics_secured` for a non-admin (`putToolSetByUnitRole`), but resets `forward_auth_token` for a DIAL admin's public write (`putToolSet` with `adminPublicWrite`). A DIAL admin therefore gets no Edit on a published toolset in this slice; carrying the stored value in the BFF is the follow-up.
7. **Concurrency is last-writer-wins for applications, toolsets and prompts.** Carrying an ETag needs DTO and controller changes, an OpenAPI regeneration and tests per type, so it is a follow-up. Skills already require `If-Match` (`useSkillEditorSubmit` → `updateSkill`) and keep it.
8. **Name and version are read-only** in every editor form for a unit entity: `updatePrompt` renames by writing a new prompt and deleting the old one, and toolset and application writes assert identity (`assertIdentityChangeAllowed`), so a rename would delete or fork a published entity.
9. **Embedded-editor applications are out.** `createEmbeddedApplicationSaveAdapter.saveInPlace` only runs the embedded editor's own save, and Chat controls neither its ETag nor its fields there. The criterion is that the application-type schema (`applicationTypeSchemaId`) has an `editorUrl`, the fact `isSetupEmbedded` in `quickAppDefinition.tsx` reads; its context needs URL params and translations the catalog lacks, so `CatalogView` computes it from the deployments and schemas it holds and passes it to the mapper as a resolved value, and `ApplicationFormEditor` uses the definition's `isSetupEmbedded` for a direct link.
10. **Skills.** `SkillEditor` returns no skill for the public bucket (`skillResource`) and enters the panel flow (`isSavePanelFlow`) only for the personal bucket. The resolver lifts the public-bucket refusal only; a unit skill stays out of `isSavePanelFlow` and saves in place through `useSkillEditorSubmit` with `If-Match`. Skills are complex resources in Core (`ComplexResourceController`), written with their aggregate ETag, and the unit role covers `SKILL` (`OrgUnitService.CONTENT_TYPES`).
11. **Authorization and the public id.** No new endpoint. The update endpoints parse a full id (`parsePromptId`, `parseDialToolsetResource`, `resolveApplicationResource`) and do not rewrite it to the caller's bucket; task 1 pins that with tests, including that the bucket pattern accepts `public`.

12. **The rights decision lives in `libs/chat-hooks`, hosts bring their own wiring.** The pure function (URL, type, status, `canSaveDirectlyAt`, `hasAdminAccess`) is exported from the lib; each host resolves the flag, calls `ensureUnits` and passes the answer into its catalog mapper and editors. Another host built on these libraries may override `isEditable` after the lib mapper (one does, with its own wizard for Quick Apps that saves through the same BFF `updateApplication`), so the lib predicate alone does not turn Edit on there: such a host adds the right to its own formula and keeps its name and version read-only. A server-computed `canEdit` for unit entities would give every host the button without client wiring; it is recorded as a possible consolidation, not done here (it needs unit rights in the listing endpoints, and the flag and the toolset-admin rule on the server).

## Risks / Trade-offs

- Edit routing: `useCatalogEditNavigation` finds the application by id in `deployments` and otherwise falls back to the Quick App editor; a test must show a unit application is found and opens the right editor (task 7.1).
- Edits are live at once for everyone using the entity, with no review, draft or confirmation step → the success notification says the entity was edited; version history (`resource-version-history`) is the rollback.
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

- Follow-up: an editable Save panel for a unit entity (move and new version inside the same unit). A read-only panel was dropped because it showed a destination the user could not choose, which would only confuse them.
- Follow-ups (not blocking): copy new first-level private dependencies and a new icon into the unit, reusing `org-unit-copy.service.ts`; carry `If-Match` for applications, toolsets and prompts; embedded-editor applications.
