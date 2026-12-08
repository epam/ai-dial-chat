# Proposal

## Why

Chat shows no Edit button for an entity published into a DIAL Core org unit, so the people who maintain a unit's applications, toolsets, prompts and skills must re-publish a new version for every fix. DIAL Core already allows it: a caller holding `write` on the type's namespace in the owning unit (built-in roles `editor` and `admin`) changes, creates and deletes unit content through the ordinary resource API (`ai-dial-core/docs/org-units.md`, "Editing a unit"; covered by `OrgUnitEditApiTest`). Chat is the only thing in the way.

## What Changes

- A new feature flag, `features.orgUnitEditPublishedEnabled`, off by default. It has an effect only while `features.orgUnitsEnabled` is on and the org-unit rights are `Ready`.
- For an application, toolset, prompt or skill stored in a public folder inside an org unit, Chat shows **Edit** when the user holds `write` on the type's namespace in the nearest unit above it (rights from `useOrgUnitsContext()`, as the save panel already does for folders). DIAL Core stays the authority: a 403 keeps its current handling.
- Save opens the **Save panel** in a locked mode: the destination is the entity's own folder (shown, not changeable), the version is read-only, and the panel's button runs the adapter's existing `saveInPlace`: a `PUT` to the entity's own URL with the `If-Match` ETag read when the editor opened. No publication request is created and no `publications` right is needed.
- The panel's "target already exists" pre-check (`resourceSavePanel.targetTaken`) is skipped when the destination is the entity's own path, and only then.
- Limits DIAL Core applies to a non-admin write are shown to the editor instead of failing silently (see design): platform fields stay as stored, the admin approval of declared `resource_dependencies` is dropped on a real change, and code-app deploy stays admin-only.
- **Known limitation, follow-up:** private dependencies added to an application during the edit are not copied into the unit (see Non-goals).
- **Not breaking.** With the flag off nothing changes.

Alternatives considered: (a) keep the "publish a new version" flow only (baseline: no work, but every fix needs a request and a new version); (b) route the edit through the Save panel's copy-to-unit path (rejected: `copy-to-org-unit` never overwrites and answers 409 for an existing target); (c) in-place `PUT` through a locked-destination Save panel (chosen: one call, Core enforces rights, the user sees where the change lands); (d) in-place `PUT` with no panel, as for a shared resource (rejected: the user gets no view of the destination and of the limits below).

## Capabilities

### New Capabilities
- `org-unit-published-entity-editing`: who sees Edit on an entity published into an org unit, how it saves in place, and which Core limits the editor is told about.

### Modified Capabilities

None. Existing specs (`resource-save-panel`, `org-units-folder-permissions`) are not changed in behaviour while the flag is off; the self-target exception is stated in the new capability.

## Impact

- `libs/chat-hooks/src/catalog/map-prompt-to-catalog-item.ts`, `map-skill-to-catalog-item.ts`, `map-deployment-to-catalog-item.ts`: `isEditable` is decided by an optional resolved value passed by the host (lib isolation: the lib never reads the flag or the org-unit rights itself).
- `apps/chat/src/context/OrgUnitsContext.tsx` and a new hook in `apps/chat/src/hooks/`: resolve "may edit this public entity" from the owning unit; `apps/chat/src/components/CatalogView/CatalogView.tsx` passes it down.
- Editors: `apps/chat/src/pages/PromptEditor/PromptEditor.tsx`, `ApplicationEditor/`, `SkillEditor/` open the locked Save panel for a writable unit entity; `apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx` and `libs/publish-panel` (`StandaloneSaveToFolderPanel`) get the locked mode, driven by props.
- `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts` (new flag, client-visible, local-only), `docs/managed-config-schema.md`, `docs/architecture.md`.
- `apps/chat-api` update endpoints (`apps/chat-api/src/prompts/prompt.controller.ts` `updatePrompt` and the toolset, skill and application equivalents) must accept a public id; verify first, change only if one refuses it.
- DIAL Core: no change.
- i18n: new strings (`orgUnitEdit.*`, listed in the spec). RTL: logical classes only.
- Rollback: turn the flag off; no data migration.

## Non-goals

- Conversations and projects (separate stores and flows; a follow-up slice).
- Any change to DIAL Core, to unit roles, or to who may publish.
- Renaming, changing the version or moving the entity (use publish or copy).
- Copying or blocking new private dependencies of an application edited in a unit (follow-up: reuse the dependency copy of `copy-to-org-unit`; it widens scope and checks). The limitation goes into the PR description.

## Acceptance criteria

- Flag off, or `orgUnitsEnabled` off, or rights not `Ready`: no Edit on any published entity, as today.
- Flag on and `write` on the namespace in the owning unit: Edit shows for an application, toolset, prompt and skill there; a user with only `read`, or in another unit, sees none.
- Save opens the panel with the destination locked to the entity's own folder; confirming overwrites the stored entity with unchanged name, version and folder and answers success; a concurrent change gives the stale-edit message.
- No publication request is created and no `publications` right is checked.
- The limits in design are visible to the editor; Core's 403 is shown, not swallowed.
