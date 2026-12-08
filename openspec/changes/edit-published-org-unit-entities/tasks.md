# Tasks

Slicing strategy: risk-first, then vertical. Group 1 proves the highest-risk assumption (in-place writes work for each type), group 2 adds the flag, then one type at a time end to end (prompts first, then skills, toolsets, applications). Read `apps/chat-api/AGENTS.md` and `.claude/rules/libs.md` before touching those projects. Relative TypeScript imports have no extension. Verification per task: `npm run test:file -- <path>`; run `npm run verify:changed` after each completed group and exactly one `npm run verify:full` at the end.

## 1. Prove in-place writes per type

- [ ] 1.1 Read `updatePrompt` (`apps/chat-api/src/prompts/prompt.controller.ts`, `prompt.service.ts`, `prompts/resource/prompts-resource.service.ts`) and the toolset, skill and application update paths (`apps/chat-api/src/toolsets/toolsets.controller.ts`, `skills/skills.controller.ts`, `applications/applications.controller.ts`); for each, add a spec case in its existing `tests/` folder that updates an id in the public bucket and expects the request to reach Core at that same URL with `If-Match`. Verification: those spec files. Fix only an endpoint that rewrites the id to the caller's bucket.
- [ ] 1.2 Record in the skill case how a skill's files are written (Universal File API) and whether an in-place edit of a unit skill needs a separate call; note the answer at the end of `design.md` Risks. Verification: the spec added in 1.1 for skills.

## 2. Feature flag and rights resolver

- [ ] 2.1 Register `features.orgUnitEditPublishedEnabled` in `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts` (boolean, default false, client-visible, local-only reason `capability`) and update `docs/managed-config-schema.md`. Verification: the config-registry spec in `apps/chat-api/src/app-config/config-registry/` and `npm run validate:docs`.
- [ ] 2.2 Add `useCanEditUnitEntity` in `apps/chat/src/hooks/` (JSDoc explaining why): flag on, `orgUnitsEnabled` on, rights `Ready`, entity URL in the public bucket, owning unit found, `write` on the type's namespace, DIAL admin allowed. Co-located unit tests cover: flag off, rights not ready, role in another unit, viewer, editor, outside units, admin. Verification: `apps/chat/src/hooks/tests/useCanEditUnitEntity.spec.ts`.

## 3. Prompts end to end

- [ ] 3.1 Add an optional resolved edit answer to `libs/chat-hooks/src/catalog/map-prompt-to-catalog-item.ts` so a public prompt can be editable; keep the default unchanged. Architecture guard: the lib has no flag, `/api`, context or client import. Verification: the mapper spec in `libs/chat-hooks/src/catalog/tests/`.
- [ ] 3.2 Add the locked mode to the Save panel: a prop on `libs/publish-panel` `StandaloneSaveToFolderPanel` (destination fixed and shown, Version read-only, no Personal tab, labels through `*Labels`), set from `apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx`, running only `saveInPlace`. Architecture guard: no flag, URL, unit or client knowledge in the lib. Verification: the panel spec in `libs/publish-panel/src/components/` and `apps/chat/src/components/ResourceSavePanelContainer/tests/ResourceSavePanelContainer.spec.tsx` (locked destination, read-only version, no other row, `saveInPlace` called once).
- [ ] 3.3 Wire the answer from `apps/chat/src/components/CatalogView/CatalogView.tsx` (`handleEdit` path) and open the locked panel from `apps/chat/src/pages/PromptEditor/PromptEditor.tsx` for a writable unit prompt, with `If-Match` and the stale-edit message. Verification: `apps/chat/src/pages/PromptEditor/tests/PromptEditor.spec.tsx` covers overwrite with the same name, version and folder, stale edit, and Core 403.
- [ ] 3.4 Add the `orgUnitEdit.*` base strings (`appliesAtOnce` first) to `apps/chat/src/i18n/locales/en.json` and the key enum in `apps/chat/src/constants/translation-keys.ts`. Verification: the i18n key test run by `npm run verify:changed`.

## 4. Skills and toolsets

- [ ] 4.1 Same as 3.1 and 3.2 for skills: `libs/chat-hooks/src/catalog/map-skill-to-catalog-item.ts` and `apps/chat/src/pages/SkillEditor/SkillEditor.tsx`, following 1.2's finding. Verification: the mapper spec and `apps/chat/src/pages/SkillEditor/tests/SkillEditor.spec.tsx`.
- [ ] 4.2 Same for toolsets: the toolset branch of `libs/chat-hooks/src/catalog/map-deployment-to-catalog-item.ts` and `apps/chat/src/pages/ApplicationEditor/toolset/ToolsetApplicationEditor.tsx`; platform fields kept (`forward_auth_token`) are shown read-only with the notice. Verification: the mapper spec and the editor spec.

## 5. Applications

- [ ] 5.1 Same for applications (`libs/chat-hooks/src/catalog/map-deployment-to-catalog-item.ts` application branch, `apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx`), keeping the existing editable-schema rule. Verification: the mapper spec and the form editor spec.
- [ ] 5.2 Show the five platform fields read-only with `orgUnitEdit.platformFieldsKept` and hide deploy, undeploy and logs for a non-admin. Verification: the form editor spec asserts the fields are read-only and the actions absent.
- [ ] 5.3 Confirm before saving when the application declares `resource_dependencies` and the change touches bound fields (`orgUnitEdit.confirmDropApproval`). Verification: a spec for the confirmation (cancel keeps the editor, confirm saves).
- [ ] 5.4 Disable the icon control without `write` on `files` in the unit (`orgUnitEdit.iconNeedsFilesWrite`). Verification: the form editor spec. New private dependencies are deliberately not handled (design decision 5).

## 6. Self-path pre-check

- [ ] 6.1 In `apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx`, skip the `checkPublishTarget` pre-check only when the destination equals the edited entity's own path. Verification: `apps/chat/src/components/ResourceSavePanelContainer/tests/ResourceSavePanelContainer.spec.tsx` has own-path (Save enabled) and other-entity (Save disabled with `resourceSavePanel.targetTaken`) cases.

## 7. Accessibility, RTL and docs

- [ ] 7.1 Announce the notices through a `LiveRegion` mounted before its text; check keyboard order and that no state relies on colour alone (`.claude/rules/a11y.md`); logical Tailwind classes only (`.claude/rules/rtl.md`), no new directional icon. Verification: the editor specs query by role and label; `npm run lint:check` for the touched projects.
- [ ] 7.2 Update `docs/architecture.md` (Save panel section, `OrgUnitsContext` row, flag) `openspec/specs/org-units-client-state` if its text names Edit, and the known dependency limitation; same commit as the code. Verification: `npm run validate:docs` and `npm run validate:specs`.

## 8. Final integration

- [ ] 8.1 Run `npm run verify:full` once; confirm flag-off behaviour is unchanged by running the catalog and editor specs with the flag off. Add `npm run build:quiet` because `apps/chat` bundling is affected.
- [ ] 8.2 Carry the Core limits (platform fields kept, approval dropped, code-app deploy admin-only, new private dependencies not copied) into the PR description. Verification: the PR text contains each limit.
