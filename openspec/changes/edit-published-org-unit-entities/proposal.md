# Proposal

## Why

Chat shows no Edit button for an entity published into a DIAL Core org unit, so the people who maintain a unit's applications, toolsets, prompts and skills must re-publish a new version for every fix. DIAL Core already allows it: a caller holding `write` on the type's namespace in the owning unit (built-in roles `editor` and `admin`) changes, creates and deletes unit content through the ordinary resource API (`ai-dial-core/docs/org-units.md`, "Editing a unit"; covered by `OrgUnitEditApiTest`). Chat is the only thing in the way.

## What Changes

- A new feature flag, `features.orgUnitEditPublishedEnabled`, off by default. It has an effect only while `features.orgUnitsEnabled` is on and the org-unit rights are `Ready`.
- For an application, toolset, prompt or skill stored in a public folder inside an org unit, Chat shows **Edit** when the user holds `write` on the type's namespace in the nearest unit above it (`canSaveDirectlyAt` and `hasAdminAccess` from `useOrgUnitsContext()`, the rule the save panel already uses for folders). Every entry to an editor, a direct link included, applies the same check. DIAL Core stays the authority: a 403 keeps its current handling.
- Save opens the **Save panel** in a locked mode: the destination is the entity's own folder (shown, not changeable), the version is read-only, and the panel's button runs the adapter's `saveInPlace`: a write to the entity's own URL. Name and version are read-only in the editor form. No publication request is created and no `publications` right is needed. **Concurrent edits:** DIAL Core supports `If-Match` on these writes, but Chat's BFF and client carry an ETag only for skills, so for applications, toolsets and prompts the last writer wins (follow-up: carry the ETag through the BFF). Skills keep their required `If-Match`.
- The panel's "target already exists" pre-check (`resourceSavePanel.targetTaken`) is skipped when the destination is the entity's own path, and only then.
- A DIAL admin gets no Edit on a published toolset in this slice, because the BFF's toolset update does not carry `forward_auth_token` and Core would reset it for an admin write (non-admin editors are unaffected).
- Chat does not show or change an application's `interceptors`, `forward_auth_token`, `app_identity`, `allow_user_external_services` or `analytics_secured`, nor a toolset's `forward_auth_token` and `analytics_secured`: its editors have no such fields and the BFF writes the stored values back. Core keeps them for a non-admin writer anyway. Code-app deploy, undeploy and logs are admin-only in Core and Chat has no such actions.
- Applications with an embedded editor (the application-type schema has an `editorUrl`: DIAL Loop and Quick Apps with an embedded editor) are not editable in this slice, from the catalog or by direct link.
- **Known limitations, follow-ups:** private dependencies and a newly uploaded icon of an application are not copied into the unit (they stay in the editor's own bucket); no stale-edit detection for applications, toolsets and prompts; an edit that changes more than display fields of an application with approved `resource_dependencies` drops that approval in Core, with no warning in Chat. All go into the PR description.
- **Not breaking.** With the flag off nothing changes.

Alternatives considered: (a) keep the "publish a new version" flow only (baseline: no work, but every fix needs a request and a new version); (b) route the edit through the Save panel's copy-to-unit path (rejected: `copy-to-org-unit` never overwrites and answers 409 for an existing target); (c) in-place `PUT` through a locked-destination Save panel (chosen: one call, Core enforces rights, the user sees where the change lands); (d) in-place `PUT` with no panel, as for a shared resource (rejected: the flow should match saving an own entity, show the unit folder being written to, and carry the applies-at-once text).

## Capabilities

### New Capabilities
- `org-unit-published-entity-editing`: who sees Edit on an entity published into an org unit, how it saves in place, and the Core-owned fields Chat deliberately leaves alone.

### Modified Capabilities
- `org-units-folder-permissions`: "A unit writer saves directly into a unit folder" does not apply to the locked in-place mode.
- `resource-save-panel`: a locked in-place mode (fixed destination, read-only version, no dependency list, no direct-write or publish step after the in-place write, `targetTaken` skipped for the entity's own path); five existing requirements get an exception for it. Behaviour for every other mode is unchanged.

## Impact

- `libs/chat-hooks/src/catalog/map-prompt-to-catalog-item.ts`, `map-skill-to-catalog-item.ts`, `map-deployment-to-catalog-item.ts`: `isEditable` is decided by an optional resolved value passed by the host (lib isolation: the lib never reads the flag or the org-unit rights itself); READMEs of `libs/chat-hooks` and `libs/publish-panel` list the new parameters.
- A new hook in `apps/chat/src/hooks/` over `useOrgUnitsContext()` (`ensureUnits()` on mount, `refreshUnits()` when an editor opens) resolves "may edit this public entity"; `apps/chat/src/components/CatalogView/CatalogView.tsx` and each editor use it.
- `libs/chat-hooks/src/catalog/useResourceSavePanel/useResourceSavePanel.ts` and `resource-save.ts` (`runResourceSave`, `ResourceSaveChoice`): a locked in-place option (initial destination, no target check, in-place choice) that runs `saveInPlace` and nothing after it; README of `libs/chat-hooks`.
- Editors: `apps/chat/src/pages/PromptEditor/PromptEditor.tsx`, `ApplicationEditor/`, `SkillEditor/` open the locked Save panel for a writable unit entity; `apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx` and `libs/publish-panel` (`StandaloneSaveToFolderPanel`) get the locked mode, driven by props.
- `apps/chat-api` config: registry entry with its `envVar`, `config/env/feature-flags.env.ts`, `config/tests/environment-composition.spec.ts`, `.env.template`, `apps/chat-api/README.md`; `docs/managed-config-schema.md`, `docs/architecture.md`.
- `apps/chat-api` update endpoints (`apps/chat-api/src/prompts/prompt.controller.ts` `updatePrompt` and the toolset, skill and application equivalents) must accept a public id; verify first, change only if one refuses it.
- DIAL Core: no change.
- i18n: one new string, `orgUnitEdit.appliesAtOnce`. RTL: logical classes only.
- Rollback: turn the flag off; no data migration.

## Non-goals

- Conversations and projects (separate stores and flows; a follow-up slice).
- Any change to DIAL Core, to unit roles, or to who may publish.
- Renaming, changing the version or moving the entity (use publish or copy).
- Copying or blocking new private dependencies or a new icon of an application edited in a unit (follow-up: reuse the dependency copy of `copy-to-org-unit`).
- Carrying `If-Match` through the BFF for applications, toolsets and prompts (follow-up PRs).
- Applications whose application-type schema has an `editorUrl` (embedded editors, DIAL Loop).
- Showing or editing platform fields, interceptors or deploy actions, and warning about the approval drop.

## Acceptance criteria

- Flag off, or `orgUnitsEnabled` off, or rights not `Ready`: no Edit on any published entity, as today.
- Flag on and `write` on the namespace in the owning unit: Edit shows for an application, toolset, prompt and skill there; a user with only `read`, or in another unit, sees none.
- Save opens the panel with the destination locked to the entity's own folder; confirming overwrites the stored entity with unchanged name, version and folder and answers success; for a skill a concurrent change gives the stale-edit message.
- No publication request is created and no `publications` right is checked.
- Core's 403 is shown, not swallowed; the known limitations are listed in the PR description.
