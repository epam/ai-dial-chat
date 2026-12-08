# Tasks

Slicing strategy: risk-first, then vertical. Group 1 proves the highest-risk assumptions (public ids reach Core unchanged), groups 2 and 3 add the flag, the rights hook and the locked panel, then one type at a time end to end (prompts, skills, toolsets, applications). Read `apps/chat-api/AGENTS.md`, `.claude/rules/libs.md`, `a11y.md`, `rtl.md` and `bundle-performance.md` before touching those areas. Relative TypeScript imports have no extension. Verification per task: `npm run test:file -- <path>`; run `npm run verify:changed` after each completed group and exactly one `npm run verify:full` at the end. Out of scope here (follow-ups): carrying `If-Match` for applications, toolsets and prompts; copying new private dependencies and a new icon; embedded-editor applications; conversations and projects.

## 1. Prove public ids reach Core unchanged

- [ ] 1.1 For `updatePrompt` (`apps/chat-api/src/prompts/prompt.controller.ts`, `prompts/personal/prompts-personal.service.ts`), `updateToolset` (`apps/chat-api/src/toolsets/`), `updateApplication` (`apps/chat-api/src/applications/applications-write.service.ts`) and `updateSkill` (`apps/chat-api/src/skills/skills.controller.ts`), add a spec in each existing `tests/` folder that an id in bucket `public` is accepted by the bucket pattern and the write reaches Core at that same URL. Verification: those spec files. Change an endpoint only if its spec fails, and record what was changed.
- [ ] 1.2 For skills, assert the multipart write to a public skill carries the required `If-Match` and the aggregate ETag and does not rewrite the bucket. Verification: the skills mutation spec.

## 2. Flag and rights hook

- [ ] 2.1 Register `features.orgUnitEditPublishedEnabled` in `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts` with its `envVar` (boolean, default false, client-visible, local-only reason `capability`, like `orgUnitsEnabled`), add it to `apps/chat-api/src/config/env/feature-flags.env.ts`, the snapshot in `apps/chat-api/src/config/tests/environment-composition.spec.ts`, `apps/chat-api/.env.template` and `apps/chat-api/README.md`, and document it in `docs/managed-config-schema.md`. Verification: the config-registry and `environment-composition.spec.ts` specs and `npm run validate:docs`.
- [ ] 2.2 Add `useCanEditUnitEntity` in `apps/chat/src/hooks/` (JSDoc explaining why) on top of `useOrgUnitsContext()`: flag and `orgUnitsEnabled` on, entity in the public bucket inside a unit, `canSaveDirectlyAt(path, namespace)` or admin inside a unit, calls `ensureUnits()` on mount and exposes a refresh for editors. Verification: `apps/chat/src/hooks/tests/useCanEditUnitEntity.spec.ts` covering flag off, rights not ready, role in another unit, viewer, editor, outside units (admin included), admin inside a unit.

## 3. Locked Save panel

- [ ] 3.1 Add the locked in-place mode prop to `StandaloneSaveToFolderPanel` in `libs/publish-panel` (fixed shown destination, read-only version, no Personal tab, no Dependencies, icon notice or folder-reference note, labels through `*Labels`), and update the lib README. Architecture guard: no flag, URL, unit, context or client knowledge in the lib. Verification: the panel spec in `libs/publish-panel/src/components/`.
- [ ] 3.2 Wire the mode in `apps/chat/src/components/ResourceSavePanelContainer/ResourceSavePanelContainer.tsx`: only `saveInPlace` runs, no switch to publish rows, and the `checkPublishTarget` pre-check is skipped only when the destination equals the entity's own path. Verification: `apps/chat/src/components/ResourceSavePanelContainer/tests/ResourceSavePanelContainer.spec.tsx` with own path (Save enabled), other entity at another destination (Save disabled with `resourceSavePanel.targetTaken`), and a non-admin application with a folder reference (no request, no note).
- [ ] 3.3 Add the `orgUnitEdit.*` strings (`appliesAtOnce` first) to `apps/chat/src/i18n/locales/en.json` and a new module under `apps/chat/src/constants/i18n-keys/` re-exported as `translation-keys.ts` does for the others (not an enum inside `translation-keys.ts`). Verification: the i18n key test run by `npm run verify:changed`.

## 4. Prompts end to end

- [ ] 4.1 Add an optional resolved edit answer to `libs/chat-hooks/src/catalog/map-prompt-to-catalog-item.ts` (default unchanged) and document it in the `libs/chat-hooks` README. Architecture guard: no flag, `/api`, context or client import. Verification: the mapper spec in `libs/chat-hooks/src/catalog/tests/`.
- [ ] 4.2 Pass the answer from `apps/chat/src/components/CatalogView/CatalogView.tsx` and gate `apps/chat/src/pages/PromptEditor/PromptEditor.tsx` itself with `useCanEditUnitEntity` (direct link, flag off, no right: no Save); open the locked panel for a writable unit prompt; make the name read-only. Verification: `apps/chat/src/pages/PromptEditor/tests/PromptEditor.spec.tsx` covers overwrite with the same name, version and folder, read-only name, deep link with flag off, and Core 403 keeping the panel open.

## 5. Skills

- [ ] 5.1 Same as 4.1 for `libs/chat-hooks/src/catalog/map-skill-to-catalog-item.ts`. Verification: its mapper spec.
- [ ] 5.2 In `apps/chat/src/pages/SkillEditor/SkillEditor.tsx` lift the public-bucket refusal in `skillResource` and let `isSavePanelFlow` include a writable unit skill under `useCanEditUnitEntity`; open the locked panel, keep the required `If-Match` and the stale-edit message; name read-only. Verification: `apps/chat/src/pages/SkillEditor/tests/SkillEditor.spec.tsx` covers the same cases plus a stale edit.

## 6. Toolsets

- [ ] 6.1 Same as 4.1 and 4.2 for toolsets (`libs/chat-hooks/src/catalog/map-deployment-to-catalog-item.ts` toolset branch, `apps/chat/src/pages/ApplicationEditor/toolset/ToolsetApplicationEditor.tsx`); `forward_auth_token` and `analytics_secured` read-only with `orgUnitEdit.platformFieldsKept`; name and version read-only. Verification: the mapper spec and the editor spec.

## 7. Applications (form editors only)

- [ ] 7.1 Same as 4.1 and 4.2 for applications (`map-deployment-to-catalog-item.ts` application branch, `apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx`), keeping the existing editable-schema rule and leaving applications with an embedded editor (Quick App, DIAL Loop) without Edit. Verification: the mapper spec and the form editor spec, including the embedded-editor case.
- [ ] 7.2 Show `interceptors` read-only and the four inherited platform fields read-only with `orgUnitEdit.platformFieldsKept`, and hide deploy, undeploy and logs for a non-admin. Verification: the form editor spec asserts read-only fields and absent actions.
- [ ] 7.3 Confirm before saving when the application declares `resource_dependencies` and the change touches bound fields (`orgUnitEdit.confirmDropApproval`, focus moved in and restored); add a chat-api test that an edit of one unbound field sends a body that leaves the bound fields byte-equal to the stored ones. Verification: a confirmation spec (cancel keeps the editor, confirm saves) and the chat-api spec for the write body.
- [ ] 7.4 Disable the icon control without `write` on `files` in the unit (`orgUnitEdit.iconNeedsFilesWrite`). Verification: the form editor spec. New private dependencies and a new icon are deliberately not handled (design decision 5).

## 8. Accessibility, RTL and docs

- [ ] 8.1 Make `platformFieldsKept` and `appliesAtOnce` plain text referenced by `aria-describedby` on Save and keep `LiveRegion` for save outcomes only; keyboard order and focus return for the confirmation; logical Tailwind classes only. Verification: editor and panel specs query by role and label; `npm run lint:check` for the touched projects.
- [ ] 8.2 Update `docs/architecture.md` (Save panel section, `OrgUnitsContext` row, flag, known limitations), `openspec/specs/org-units-client-state` if it names Edit, and the READMEs touched above, in the same commit as the code. Verification: `npm run validate:docs` and `npm run validate:specs`.

## 9. Final integration

- [ ] 9.1 Run `npm run verify:full` once and `npm run build:quiet`; confirm flag-off behaviour is unchanged by running the catalog and editor specs with the flag off. 
- [ ] 9.2 Put the known limitations in the PR description: last-writer-wins for applications, toolsets and prompts; new private dependencies and icon not copied; Core's platform-field, interceptor and approval rules; embedded-editor applications excluded; other unit members see changes after the BFF cache TTL.
