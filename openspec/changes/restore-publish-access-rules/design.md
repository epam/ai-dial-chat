## Context

#9975 (`96430808b`, archived as `openspec/changes/archive/2026-11-26-remove-publish-access-rules/`) removed publication access rules end to end. Its own design (D1) recorded that "removal is a plain `git revert` away if the decision changes". The decision has changed: rules are needed again for deployments **without** DIAL Core org units.

Current state relevant to the restore:

- **The flag already exists.** `features.orgUnitsEnabled` (`apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`, env `ORG_UNITS_ENABLED`, local-only, default `false`) is evaluated per user. In the BFF, `FeatureGuard` + `@RequireFeature(FeatureKey.OrgUnitsEnabled)` gate `GET /api/v1/org-units` and `POST …/copy-to-org-unit`. In the SPA, `useFeatureFlag('orgUnitsEnabled')` (`apps/chat/src/context/AppConfigContext.tsx`) gates `OrgUnitsProvider`, `useOrgUnitFolderGuards`, `CatalogView`'s direct-publish availability and `ResourceSavePanelContainer`. With the flag off, every folder is a plain folder and no unit logic runs, so the "folders" half of the flag-off mode already works.
- **122 commits landed after the removal** on the same files: the drill-in and visible folder picker in `PublishPanel` (current branch `433320330`), `FolderDestinationPanel` side panels, direct writes into org units, `split-publish-service` (`publish-request.ts`), target-collision checks, application dependencies, and version-history Save/Publish. A mechanical revert conflicts almost everywhere.
- **`onPublish` lost an argument.** `usePublishFlow`'s `onPublish` changed from `(item, folderPath, rules, author, publishCredentials)` to `(item, folderPath, author, publishCredentials)`, and every caller was updated.
- **The removal's D2 is still right.** Omitting `rules` from `createPublication` leaves a folder's stored rules alone, and `rules: []` can wipe them. Today's flag-on deployments rely on that.

Stakeholders: deployments without org units (they get rules back), org-unit deployments (must see no change), and external hosts of `@epam/ai-dial-catalog` / `@epam/ai-dial-publish-panel` such as `pg-chat` (must stay source-compatible).

## Goals / Non-Goals

**Goals:**

- Flag off and config `Ready`: every publish surface offers the rules editor exactly as before #9975 (pre-fill, validation, limits, a11y, RTL), and the BFF forwards the rules.
- Flag on, or config not ready: byte-for-byte today's behaviour. No editor, no lookup, no `rules` key to Core.
- One place decides the mode in each tier: `usePublishAccessRulesEnabled()` in the SPA, the feature check in the BFF.
- Lib APIs stay additive. Today's four-argument `onPublish` callers compile unchanged.

**Non-Goals:**

- Org-unit behaviour, folder visibility, direct writes, approval flow, unpublish.
- Showing or migrating rules stored on Core folders for org-unit deployments.
- A second flag, or a per-host override of the mode.

## Decisions

### D1 — Port from the pre-#9975 sources rather than `git revert`

`git show 96430808b^:<path>` is the reference implementation for every deleted file (backend rules controller/service/DTOs, `PublishAccessRules`, `PublishAccessRuleEditor`, models, styles, tests, `publish-rules.api.ts`, i18n enum, env admission). Deleted files come back largely as they were. Files that changed afterwards (`PublishPanel.tsx`, `StandaloneSaveToFolderPanel.tsx`, `use-publish-flow.ts`, `useResourceSavePanel.ts`, `publish.controller.ts`/`publish.service.ts`, the containers) are re-edited by hand against today's code, with the old diff as a guide. Alternative: revert, then resolve conflicts. Rejected: the conflict surface is about 60 files, and a conflict resolution silently picks one side's behaviour.

### D2 — The same flag, inverted, with one derived switch per tier

- **SPA:** `usePublishAccessRulesEnabled()` in `AppConfigContext.tsx` returns `status === UserConfigStatus.Ready && features.orgUnitsEnabled !== true`. `useFeatureFlag` already returns `false` while loading, so `!useFeatureFlag(...)` would show rules to an org-units user for the duration of the config fetch, and after a failed fetch. This fails closed. Alternative: put the logic in each container. Rejected: four copies of a rule that must never diverge.
- **BFF:** a new `@ForbidFeature(key)` decorator next to `RequireFeature`. `FeatureGuard` gains the inverse branch (refuse with 403 when the key is enabled) and guards `GET /api/v1/publish/rules`. For the two publish endpoints the check is conditional on the body (`rules !== undefined`), which a guard cannot see cleanly, so the controllers call `FeatureFlagsService.isEnabled(FeatureKey.OrgUnitsEnabled, context)` with the context built the same way `FeatureGuard` builds it. That context builder is extracted into a small shared helper in `apps/chat-api/src/app-config/feature-flags/`, so the guard and the controllers cannot disagree. Alternative: silently drop `rules` while the flag is on. Rejected: it hides a client bug and makes the request's meaning depend on server state.

### D3 — Absent `rules` means "do not touch", `[]` means "clear"

The BFF forwards `rules` only when defined, unlike pre-#9975 `rules ?? []`. Consequences:

- Flag on: the SPA never sends `rules`, so the Core request is today's request.
- Flag off: the SPA sends the pre-filled, possibly edited list, which is the pre-#9975 behaviour, including `[]` for a folder without rules.
- **New:** `usePublishFlow` sends `undefined` when the folder lookup failed and the user did not touch the rules. Pre-#9975, a failed lookup in the catalog/conversation panels let a publish send `[]` over the folder's real rules. The Save panel blocked that with a Save gate, and the panels did not. This closes that hole without blocking publishing. The Save panel keeps its pre-#9975 gate, because its rules come from a separate pending-destination load.
- **New:** a publish cannot run ahead of the lookup. Selecting a different folder empties `rules` first, `derivePublishState` keeps Publish disabled while `isRulesLoading`, and `handleSubmit` sends `undefined` meanwhile. Otherwise a publish during the lookup sent the previous folder's rules, or `[]`, over the new folder's, and an edit after a failed lookup started from the previous folder's list. Only the lookup blocks publishing, and only for its duration; a failure still does not.

### D4 — Lib switches are props, never flags

| Lib | Switch | When the host omits it |
| --- | --- | --- |
| `publish-panel` `PublishPanel` / `StandalonePublishPanel` | `onRulesChange` | no section, editor chunk not requested |
| `publish-panel` `usePublishFlow` | `onFetchExistingRules` | no lookup, `onPublish(…, undefined)` |
| `publish-panel` `StandaloneSaveToFolderPanel` | `accessRules` + root `hasAccessRules` | no section |
| `catalog` `Catalog` | `onFetchExistingRules` (+ `ruleSourceOptions`) | no section, `onPublish(…, undefined)` |
| `chat-hooks` `useResourceSavePanel` | `areAccessRulesEnabled: boolean` | no lookup, no `accessRules`, no `rules` in the request |

`chat-hooks` gets a boolean instead of a callback because it already owns the lookup call through the injected generated client (`createPublishApi`, the allowed `chat-hooks` → client edge). All host knowledge stays in `apps/chat`: the REST path (in the generated client / `server-api/publish-rules.api.ts`), the source list (`AppConfigContext`), the flag, and the translations. `CatalogProps.hidePublishAccessRules` is not restored. Leaving out `onFetchExistingRules` is the same switch, and a host that wants the section hidden but rules still pre-filled and sent (the old `pg-chat` use) has no case once flag-on means "no rules at all".

### D5 — Append `rules` as `onPublish`'s fifth argument

`(item, folderPath, author, publishCredentials, rules?: PublicationRule[])`. TypeScript accepts a callback with fewer parameters, so `CatalogView`, the containers and any external host compile unchanged. Alternative: restore the old third position. Rejected: it breaks every caller a second time in two weeks. An options object is also rejected, as a bigger change than the restore needs.

### D6 — Lazy-load the editor

`PublishAccessRules` (which pulls `PublishAccessRuleEditor`, `Select`, the tag input and `Highlight`) is imported with an async `React.lazy` loader in `PublishPanel` and `StandaloneSaveToFolderPanel`, under `<Suspense fallback={null}>`, and only when the section renders. Org-unit deployments never download it. The section sits below the fold of an already-open side panel, so a fallback of nothing is acceptable. The loading state for the *rules data* is still the in-section `Spinner` + `loadingLabel`, and a lookup failure is the inline warning `Notification`; there is no empty state beyond "no chips" plus "Add rule". A loading skeleton is not used: the section is not server-loaded list content but a small form (`.claude/rules/loading-skeleton.md` covers lists).

### D7 — Config key returns as local-only

`publish.publicationFilterSources` is restored with `localOnlyKey(LocalOnlyReason.Capability)`. It was local-only before removal, so no managed-config schema version changes and nothing stored in Studio is affected. The value is served regardless of the flag. It is a short string array, and gating it would couple client config to the flag for no gain.

### Authorization

- `GET /api/v1/publish/rules`: authenticated session (existing guard), refused with 403 while `features.orgUnitsEnabled` is on for the caller. No role requirement; it is a read of what Core already applies. Core passes through as-is.
- Publish endpoints: unchanged (authenticated; Core enforces target-folder write), plus the 403 for `rules` while the flag is on.

### Caching

None added. The rules lookup stays uncached (live, per folder click; stale rules are worst exactly when a publisher decides). `GET /api/v1/client-config` keeps its existing per-user cache (`app-config:client:<appId>:user:<userId>:roles:<roles>`, TTL 60 s); the new field rides on it.

### Observability

No new metrics or analytics. The restored services log Core failures with `Logger` (message and stack only), never rule bodies or tokens, as before.

## Risks / Trade-offs

- [Flag evaluated differently by the SPA and BFF, for example a role change inside the 60 s client-config cache] → The SPA shows rules, and the BFF answers 403 on publish. The existing submit-error callout and `usePublishErrorNotification` show it, and the next config refresh corrects the UI. Acceptable for a rare admin-side change.
- [A stale tab from before the deploy (four-argument bundle) on a flag-off deployment] → It sends no `rules`, so Core keeps folder rules. Nothing is lost.
- [Re-port drift: a hand-ported file subtly differs from the pre-#9975 behaviour] → Restore the old test files (`PublishAccessRules.spec.tsx`, `PublishAccessRuleEditor.spec.tsx`, `publish-rules.*.spec.ts`, rules cases of `use-publish-flow.spec.ts`, `useResourceSavePanel.spec.ts`) first, and make them pass against today's code. They are the regression oracle.
- [`FeatureGuard` change affects every gated endpoint] → `@ForbidFeature` is a separate metadata key. The `@RequireFeature` path is untouched, and `feature.guard.spec.ts` gains cases for both and for their combination.
- [Bundle: the editor chunk and `publicationFilterSources` add bytes] → Lazy chunk (D6). Run `node scripts/measure-initial-bundle.mjs` before and after; the entry must not grow beyond the `PublishAccessRulesI18nKeys` module.
- [External hosts relied on `onPublish` arity 4] → Still assignable (D5). README notes the new optional argument.
- [Unverified Core contract] → #9975 confirmed `rules?` is optional in `@epam/ai-dial-typescript-sdk`, and an absent key leaves stored rules unchanged (inferred; the unpublish path relies on it). Unchanged by this design.

## Migration Plan

1. Branch from `development` (not the current `feat/publish-visible-folder-picker`), one PR, one commit per slice (see `tasks.md`).
2. Deploy SPA and BFF together (normal release). Flag-on deployments see no change. Flag-off deployments get the rules editor; operators may set `PUBLICATION_FILTER_SOURCES` (default `title,role,dial_roles`).
3. Rollback: revert the PR. No data migration. Rules written while it was live stay on Core folders and are honoured by Core as before.

## Open Questions

- Should an admin be able to see a folder's stored rules when org units are enabled (read-only)? Out of scope; Core stores no rules inside units, so it only matters for public folders outside units, which `org-units-folder-visibility` already hides.
- Is the 403 for `rules` on a flag-on deployment preferable to 400? 403 matches how `RequireFeature` refuses a disabled feature. Revisit only if a client needs to tell the two apart.
