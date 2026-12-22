# Tasks

Slicing strategy: **vertical**, in three steps:

1. Group 0 records the build baseline before any code changes.
2. Group 1 lands the version-2 cache end to end: types, builder, writer, head script and the parity table. After it, a reload paints custom mappings correctly.
3. Group 2 hands the painted theme to `ThemeContext` and covers reconciliation.

Group 3 holds integration checks only. Each group lands its own tests and the docs for its own behaviour. The delta spec is already in `specs/theme-selection/spec.md`.

Conventions:
- Frontend tests stay in their existing `tests/` folders, and relative imports are extensionless.
- Use the `lean-verification` skill for every verification command.
- `npm run format:check` also scans untracked local files that are not part of this change. Report its failures on those files and never reformat them.

## 0. Baseline

- [x] 0.1 On the branch base, before any edit, run `npm exec nx build chat`. Record the byte length of the inline `theme-init` script body in `apps/chat/dist/index.html` and the totals from `node scripts/measure-initial-bundle.mjs`. **Verification:** the note under this task lists the base commit, the script byte length and the measured totals.
  - Note: base `18a8287d8`. Inline `theme-init` body: 1,055 bytes (`sha256-wIGy5W7X098drmiyRnQkvVw3FP2XkbvF8UyX/MstsHA=`); `index.html` has 3 `modulepreload` links and 1 stylesheet. `measure-initial-bundle`: JS raw 3,057,524 / gzip 888,667; CSS raw 207,234 / gzip 36,993; total raw 3,264,758 / gzip 925,660.

## 1. Version-2 cache and pre-bundle algorithm (slice 1)

- [x] 1.1 In `apps/chat/src/models/theme.ts`, add `ThemePreloadCacheEntry` (`colorScheme: ColorScheme`, `colors: Record<string, string>`), `ThemePreloadCache` (`version`, `fallbackThemeId`, `systemThemeIds: SystemThemePair | null`, `themes`) and `PreloadedTheme` (`themeId`, optional `colorScheme`), each with a JSDoc line (design D1, D3). **Verification:** `npm exec nx typecheck chat`.
- [x] 1.2 In `apps/chat/src/utils/theme-preload.ts`:
  - add `THEME_PRELOAD_CACHE_VERSION = 2`, `THEME_PRELOAD_THEME_ATTRIBUTE` (`data-theme-preload-theme`) and `THEME_PRELOAD_SCHEME_ATTRIBUTE` (`data-theme-preload-scheme`);
  - add the pure `buildThemePreloadCache(catalog)`, built only from `getSystemThemePair`, `resolveSelectedThemeId(undefined, …)`, `resolveColorScheme` and `resolveThemePalette` (design D1);
  - replace `cacheThemeColors` with `cacheThemePreload(catalog)`, which keeps the swallowed storage error.

  Update the module JSDoc and the `StorageKey.ThemeColors` comment in `apps/chat/src/types/storage-key.ts`. **Verification:** task 1.5 passes.
- [x] 1.3 In `apps/chat/src/context/ThemeContext.tsx`, replace the `cacheThemeColors(data.themes.map(…))` call with `cacheThemePreload(data)` in the same place in the catalog handler, after `setConfig(data)` and only on success (design D4). Update the two cache-shape tests in `apps/chat/src/context/tests/ThemeContext.spec.tsx` ("caches every configured theme colours by id…" and "caches the composed palette of a sparse theme…") to the version-2 envelope, and add a case that a failed catalog request writes no `StorageKey.ThemeColors`. **Verification:** `npm run test:file -- apps/chat/src/context/tests/ThemeContext.spec.tsx`.
- [x] 1.4 Rewrite the body of `apps/chat/public/theme-init.js` to the D2 algorithm:
  - only `version === 2` is read;
  - `system` with a pair, then a cached ID (`hasOwnProperty`), then `fallbackThemeId`;
  - colours and `data-theme-preload` are written as today;
  - `color-scheme` and the two new markers are set.

  Keep it a classic IIFE in `try`/`catch` with no imports and no runtime-built parts. Update its leading comment: the names it spells out, the helpers whose order it mirrors, and the version rule. **Verification:** task 1.5 passes.
- [x] 1.5 Extend `apps/chat/src/utils/tests/theme-preload.spec.ts`. Use fixture catalogs only, because Themes `static/config.json` has no S5 metadata.
  - "reads the same storage keys" also checks the new marker literals and the version literal against the exported constants.
  - New-format cases: a stored custom theme; nothing stored with a custom default; a custom `system` pair with the OS flipped both ways; `system` without a pair; an unserved stored ID; a fallback with no entry; an inherited-key stored value (`constructor`).
  - Old-format cases: the unversioned map with `dark` stored, `version: 3`, malformed JSON, and storage that throws. Each paints nothing, writes no marker and throws nothing.
  - The D6 parity `it.each` table, comparing `buildThemePreloadCache` plus the script with the post-load helpers.
  - Unit cases for `buildThemePreloadCache`: the legacy catalog (`fallbackThemeId: 'light'`, built-in pair, ID-rule schemes); a catalog with no pair (`systemThemeIds: null`); palette values kept byte for byte (`color-mix(…)`).

  **Verification:** `npm run test:file -- apps/chat/src/utils/tests/theme-preload.spec.ts`.
- [x] 1.6 Docs for slice 1: in `docs/theme-customization.md` "First paint on reload", describe the version-2 cache (fields and how each is computed), the resolution order with custom default and system mappings, `color-scheme` at first paint, and the one reload in the built-in palette after upgrading (older formats are discarded). Do not edit `.claude/rules/bundle-performance.md`, because the head-script contract is unchanged (design D2). Never name local planning folders. **Verification:** `npm run validate:docs`.
- [x] 1.7 Slice check. **Verification:** `npm run verify:changed`.

## 2. Hand-off to `ThemeContext` and reconciliation (slice 2)

- [x] 2.1 In `apps/chat/src/utils/theme-preload.ts`, add `readPreloadedTheme(root)`, which accepts the scheme marker only when it is a `ColorScheme` value. Make `clearPreloadedThemeColors` also remove the two new markers. Add unit cases to `apps/chat/src/utils/tests/theme-preload.spec.ts`: marker present, marker absent, invalid scheme value, and `clearPreloadedThemeColors` removing the markers. **Verification:** `npm run test:file -- apps/chat/src/utils/tests/theme-preload.spec.ts`.
- [x] 2.2 In `apps/chat/src/context/ThemeContext.tsx` (design D3):
  - add the `preloaded` state read once at mount;
  - before the catalog, use its ID for `currentThemeId` and its scheme for `colorScheme`, with `if` blocks and no nested ternary;
  - clear it in `setTheme`;
  - keep the context value in `useMemo` and `setTheme` and `applyResolvedTheme` in `useCallback`, with no new context.

  Update the "Before the configuration loads" comment. **Verification:** task 2.3 passes.
- [x] 2.3 Add cases to `apps/chat/src/context/tests/ThemeContext.spec.tsx`. Set the markers on `document.documentElement` before render, as the existing preload test does:
  - before the catalog, a preloaded `acme-night`/`dark` under stored `system` reports `currentTheme: 'acme-night'`, `selectedTheme: 'system'`, `colorScheme: 'dark'`;
  - a failed catalog keeps the preloaded ID and scheme, writes no properties and leaves the cache alone;
  - a failed catalog with nothing preloaded keeps the ID rule;
  - a catalog that no longer serves the preloaded `acme-night` applies `light`, leaves no preloaded property or marker, rewrites the cache without `acme-night` and with `fallbackThemeId: 'light'`, and does not write `StorageKey.Theme`;
  - a catalog with a new `defaultThemeId` applies it and caches it as `fallbackThemeId`;
  - `setTheme('light')` before the catalog reports `light`.
  - Note: the case "a failed catalog with nothing preloaded keeps the ID rule" is the existing test "keeps the stored theme and its ID-rule scheme when the catalog request fails"; the new suite's `afterEach` clears the markers, so it runs with nothing preloaded.

  **Verification:** `npm run test:file -- apps/chat/src/context/tests/ThemeContext.spec.tsx`.
- [x] 2.4 Docs for slice 2: in `docs/theme-customization.md`, say that before `/api/v1/themes` answers, `ThemeContext` reports the theme and scheme first paint painted, else the ID rule. Correct the sentence in the embedded-surfaces paragraph ("before it answers, a stored custom theme's scheme is only guessed from its ID") to match, and keep the statement that those iframes and the pack request still wait for the catalog. **Verification:** `npm run validate:docs`.
- [x] 2.5 Slice check. **Verification:** `npm run verify:changed`.

## 3. Integration checks

- [x] 3.1 Build `chat` on the branch with `npm exec nx build chat` and compare with task 0.1. Record:
  - the new inline `theme-init` byte length;
  - that `apps/chat/dist/index.html` gained no new `<link rel="modulepreload">` or stylesheet;
  - the `node scripts/measure-initial-bundle.mjs` totals before and after.

  **Verification:** the note under this task gives both sets of numbers.
  - Note: inline `theme-init` body 1,055 → 1,805 bytes (+750; gzip 526 → 736, +210), above design D2's estimate of about 400 bytes because of the version, `hasOwnProperty`, marker and `color-scheme` guards. `index.html` still has 3 `modulepreload` links and 1 stylesheet. `measure-initial-bundle` before → after: JS raw 3,057,524 → 3,057,963 (+439), gzip 888,667 → 888,793 (+126), all in `app-shell` (865,049 → 865,488); `vendor` and CSS unchanged; total raw 3,264,758 → 3,265,197, gzip 925,660 → 925,786.
- [x] 3.2 Check the CSP hash. Compute the base64 SHA-256 of the inline `theme-init` body in the built `apps/chat/dist/index.html`. Start chat-api serving that build (the `launch-chat` skill), and confirm the `script-src` of the `Content-Security-Policy` it sends for `/` lists exactly that hash and no `'unsafe-inline'`. **Verification:** the note under this task records the computed hash and the matching header excerpt. Report that a real browser reload was not run, if it was not.
  - Note: the inline `theme-init` body of the built `apps/chat/dist/index.html` hashes to `sha256-HT/ynG51iPbRd8+ksU+CLVo/xTAF/HCm2u+inr00uo8=`. chat-api (`npm run start:api`, serving that build) sent for `/`: `script-src 'self' 'sha256-1cAwlVaq1gAUFR96sXny+z1Ekdp97ALsaAssUzBlVts=' 'sha256-HT/ynG51iPbRd8+ksU+CLVo/xTAF/HCm2u+inr00uo8=' 'wasm-unsafe-eval'`. The first hash is the inline `boot-prefetch.js`; there is no `'unsafe-inline'`. The `index.html` chat-api served holds the same 1,805-byte body. A real browser reload was not run.
- [x] 3.3 Run `npm run validate:specs` and `node scripts/spec-impact.mjs`. Confirm that every listed spec is either `theme-selection`, covered by this change's delta, or unaffected. **Verification:** `validate:specs` passes, and the note lists the spec-impact output.
  - Note: `validate:specs` passes (529 specs, 0 errors, 211 pre-existing warnings). `spec-impact` diffs commits against `origin/development` only, so on the uncommitted tree it reports 0 changed files and no impact. A manual grep of `openspec/specs` for the changed paths and names finds 10 specs: `theme-selection` (requirements "restored on load", "one colour scheme" and "base palette", all modified by this change's delta; "Applying a theme clears…" and "Scheme-dependent UI…" still hold), and nine that cite `ThemeContext.tsx` as the context pattern or `storage-key.ts` for their own keys (`app-config-context`, `catalog-sort-filter-persistence`, `catalog-tab-persistence`, `conversation-draft-persistence`, `default-agent-preference`, `deployments-context`, `generated-api-client-integration`, `navigation-sidebar`, `sidebar-pinned-project-chats`), which are unaffected.
- [x] 3.4 Run `npm run validate:docs` once more. Then run one `npm run verify:full` to close the change, and report any failure outside this change's files as pre-existing. **Verification:** both commands pass, or their failures are listed with the reason.
  - Note: `validate:docs` passes. `verify:full`: `typecheck:full` and `lint:check` pass. `format:check` fails only on 22 untracked local files outside this change (local planning and design notes at the repo root and under `docs/`); they were not reformatted, and every file of this change passes Prettier. `test:full` (rerun with `NX_DAEMON=false` after an Nx daemon project-graph error): 89 of 90 tasks pass; `@epam/chat-api:test` fails in `app-config.controller.spec.ts` (18) and `shadow-comparison.spec.ts` (1) with `TypeError: pairs.map is not a function` in `readManagedRuntimeSettings`. This is pre-existing: the change touches no `apps/chat-api` file, and chat-api imports nothing from `apps/chat`.

## Workflow follow-up

- Run the five-axis review (`code-review-and-quality`) before merge.
- Commit and open the PR only after an explicit go-ahead and an approved draft. Commits and the PR carry no Claude attribution.
- Archive the change after merge (`opsx:archive`).
