Slicing strategy: **vertical**. Each slice adds one lib export and switches `apps/chat` to it in the
same slice, so every slice is independently shippable and verifiable. Adoption by other hosts
happens in their own repositories after the packages are published and is not tracked here.

Architecture guard for every lib task: the touched lib contains no `/api` paths, no generated-client
or `server-api` import (except `chat-hooks`' allowed client types), no app context, no i18n, no
auth/session/env access, no feature flag, no route, no storage key or `localStorage` access, and no
telemetry. Relative imports are extensionless; Vite projects keep `moduleResolution: bundler`.

## 1. Extensions loading skeleton

- [x] 1.1 Add `isLoading?`, `skeletonRowCount?` to `ExtensionsSectionProps` and `loadingLabel?` to
      `ExtensionsLabels` in `libs/settings-panel/src/models/extensions-props.ts`, with JSDoc and the
      English default `'Loading extensions'`.
- [x] 1.2 Render the row skeleton in `libs/settings-panel/src/components/ExtensionsSection/ExtensionsSection.tsx`
      (header row stays real; one `SkeletonShimmer` in the row group on `showPlaceholder`; rows of
      circle + name bar + two description bars in `EXTENSIONS_GRID_COLUMNS`; real rows on
      `showContent` with `contentClassName`), using only kit `Skeleton*` exports and logical classes.
- [x] 1.3 Tests in `libs/settings-panel/src/components/ExtensionsSection/tests/ExtensionsSection.spec.tsx`:
      header stays during loading; one busy region after `SKELETON_DELAY_MS`; label announced through
      the same status node; fast load draws nothing; default English label. Fake timers, kit timing
      constants, role/name queries.
      Verification: `npm run test:file -- libs/settings-panel/src/components/ExtensionsSection/tests/ExtensionsSection.spec.tsx`
- [x] 1.4 Add `extensions.loading` ("Loading extensions") to `apps/chat/src/i18n/locales/en.json` and
      `Loading` to `ExtensionsI18nKeys` in `apps/chat/src/constants/i18n-keys/extensions.ts`.
- [x] 1.5 In `apps/chat/src/pages/SettingsPage/ExtensionsTab/ExtensionsTab.tsx`, drop the `Spinner`
      branch and pass `isLoading={status === OfflineCredentialsGateStatus.Checking}` and
      `loadingLabel: t(ExtensionsI18nKeys.Loading)`; update its tests that asserted the Spinner.
      Verification: `npm run test:file -- apps/chat/src/pages/SettingsPage/ExtensionsTab/tests/ExtensionsTab.spec.tsx`
- [x] 1.6 Update `libs/settings-panel/README.md` (`ExtensionsSection` props and example).
- [x] 1.7 Slice check: `npm run verify:changed`, `npm run validate:docs`.

## 2. Extensions row action and row state

- [x] 2.1 Add `ExtensionServiceActionKind` (string enum) and `ExtensionServiceActionLabels` to
      `libs/settings-panel/src/models/`, and `ExtensionServiceAction` in
      `libs/settings-panel/src/components/ExtensionServiceAction/ExtensionServiceAction.tsx`
      (kit 2.0 `Button`, Tabler icons with `DIAL_ICON_SIZE.SM`, `DIAL_KIT_ICON_STROKE`,
      `aria-hidden`); export both from `libs/settings-panel/src/index.ts`.
- [x] 2.2 Tests in `libs/settings-panel/src/components/ExtensionServiceAction/tests/ExtensionServiceAction.spec.tsx`:
      Log out calls `onLogOut` once; Log in disabled and relabelled while `isLoggingIn`; `None`
      renders nothing; English defaults.
      Verification: `npm run test:file -- libs/settings-panel/src/components/ExtensionServiceAction/tests/ExtensionServiceAction.spec.tsx`
- [x] 2.3 Allow `chat-hooks` to import `@epam/ai-dial-settings-panel` types and enums: update
      `eslint.config.mjs`, `tools/module-boundaries.spec.mjs`, `docs/architecture.md`
      "Module boundary rules" and the feature-lib list in `AGENTS.md`; declare the package in
      `libs/chat-hooks/package.json` per `.claude/rules/libs.md` and run `npm run docs:install-matrix`.
      Verification: `node --test tools/module-boundaries.spec.mjs`
- [x] 2.4 Add `resolveExtensionServiceRow` and move `isSchedulerConsentMissing` into
      `libs/chat-hooks/src/offline-credentials/` and export both from
      `libs/chat-hooks/src/entry-points/offline-credentials.ts`.
- [x] 2.5 Unit tests in `libs/chat-hooks/src/offline-credentials/tests/resolve-extension-service-row.spec.ts`
      for every gate status × connected × canConnect × consent case in the spec.
      Verification: `npm run test:file -- libs/chat-hooks/src/offline-credentials/tests/resolve-extension-service-row.spec.ts`
- [x] 2.6 Switch `apps/chat/src/pages/SettingsPage/ExtensionsTab/ExtensionsTab.tsx` to
      `resolveExtensionServiceRow` and `ExtensionServiceAction`; delete
      `apps/chat/src/utils/scheduler-consent.ts` with its test `apps/chat/src/utils/tests/scheduler-consent.spec.ts`
      (cases move into 2.5), and repoint `apps/chat/src/pages/ScheduledTasksPage/ScheduledTasksPage.tsx` and
      `apps/chat/src/pages/ScheduledTaskDetailPage/ScheduledTaskDetailPage.tsx` to the lib.
      Verification: `npm run test:file -- apps/chat/src/pages/SettingsPage/ExtensionsTab/tests/ExtensionsTab.spec.tsx`
- [x] 2.7 Update `libs/settings-panel/README.md` and `libs/chat-hooks/README.md` for the new exports.
- [x] 2.8 Slice check: `npm run verify:changed`, `npm run validate:docs`, `npm run validate:lib-duplicates`.

## 3. Settings dialog shell and field group

- [x] 3.1 Add `SettingsDialog` (`libs/settings-panel/src/components/SettingsDialog/SettingsDialog.tsx`),
      `SettingsFieldGroup` (`libs/settings-panel/src/components/SettingsFieldGroup/SettingsFieldGroup.tsx`),
      their props/labels interfaces in `libs/settings-panel/src/models/`, and
      `SETTINGS_SELECT_LIST_CLASS_NAME` in `libs/settings-panel/src/constants/`; export from
      `libs/settings-panel/src/index.ts`. Memoise derived object props passed to `SettingsPanel`.
- [x] 3.2 Tests in `libs/settings-panel/src/components/SettingsDialog/tests/SettingsDialog.spec.tsx`
      and `libs/settings-panel/src/components/SettingsFieldGroup/tests/SettingsFieldGroup.spec.tsx`:
      dialog name, selected tab, child content, host buttons; blocked dismissal (Escape, overlay,
      no close control); rail hidden on phone with one item; field-group heading level.
      Verification: `npm run test:file -- libs/settings-panel/src/components/SettingsDialog/tests/SettingsDialog.spec.tsx`
- [x] 3.3 RTL: confirm the dialog and field group use only logical classes (`border-e`, `ps-*`,
      `text-start`) and no directional icon; add an `dir="rtl"` render assertion to the dialog test.
- [x] 3.4 Render `apps/chat/src/components/SettingsModal/SettingsModal.tsx` through `SettingsDialog`
      and `SettingsFieldGroup`; use `SETTINGS_SELECT_LIST_CLASS_NAME` in
      `apps/chat/src/components/Settings/PreferencesFields/PreferencesFields.tsx`. Draft/Save stays in
      the app.
      Verification: `npm run test:file -- apps/chat/src/components/SettingsModal/tests/SettingsModal.spec.tsx`
- [x] 3.5 Update `libs/settings-panel/README.md` (new components, props, example, any public
      `dial-*` class) and `docs/architecture.md` if the lib's description changes.
- [ ] 3.6 Slice check: `npm run verify:changed`, `npm run validate:docs`, `npm run build:quiet`
      (the lazy `SettingsModal` chunk changes).

## 4. Send-shortcut preference

- [x] 4.1 Add `parseSendOnEnter` and `getSendModifierLabel` to `libs/conversation-input` (next to
      `SendOnEnter`), export them, with tests in `libs/conversation-input/src/utils/tests/send-on-enter.spec.ts`.
      Verification: `npm run test:file -- libs/conversation-input/src/utils/tests/send-on-enter.spec.ts`
- [x] 4.2 Add `useSendOnEnterPreference` and `SendOnEnterPreferenceStore` in
      `libs/chat-hooks/src/preferences/` behind a new `./preferences` entry point
      (`libs/chat-hooks/src/entry-points/preferences.ts`, `package.json` `exports`, `sideEffects`).
- [x] 4.3 Hook tests in `libs/chat-hooks/src/preferences/tests/useSendOnEnterPreference.spec.ts`:
      normalised initial read; one `write` per set; two consumers of one store stay in sync; two
      stores never cross-talk; `subscribe` notification re-reads; stable `setPreference`.
      Verification: `npm run test:file -- libs/chat-hooks/src/preferences/tests/useSendOnEnterPreference.spec.ts`
- [x] 4.4 Turn `apps/chat/src/hooks/keyboard-shortcut/useKeyboardShortcutPreference.ts` into an adapter
      (module-scope store over `StorageKey.KeyboardShortcut`, `getFromLocalStorage`, `setToLocalStorage`),
      re-export `metaKey` from `getSendModifierLabel()` for existing callers, and add the adapter's
      first test (raw-string format round-trip, `storage`-event relay) at the path below.
      Verification: `npm run test:file -- apps/chat/src/hooks/keyboard-shortcut/tests/useKeyboardShortcutPreference.spec.ts`
- [x] 4.5 Update `libs/chat-hooks/README.md` and `libs/conversation-input/README.md`.
- [ ] 4.6 Slice check: `npm run verify:changed`, `npm run validate:docs`, `npm run build:quiet`, and
      `node scripts/measure-initial-bundle.mjs` (the composer imports the new entry point).

## 5. Close the change in ai-dial-chat

- [ ] 5.1 `npm run validate:specs` and `npm run spec:impact`; fix spec references.
- [ ] 5.2 One `npm run verify:full`.
