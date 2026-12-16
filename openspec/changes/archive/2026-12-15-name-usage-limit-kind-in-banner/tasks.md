Slicing strategy: vertical. One path (source → sentence → dismissal → copy) works end to end in each slice, and every slice is verified before the next starts. The lib changes come first, because the app keys follow them.

Per-slice check:

- from a shell whose cwd uses an uppercase `C:` or `/c/...` drive letter, run the touched specs only, through `npm exec nx test chat-hooks -- <path>` or `npm exec nx test chat -- <path>` (use the `lean-verification` skill);
- run ESLint and Prettier on the touched files.

Architecture guard for every slice that touches `libs/chat-hooks`: the lib stays free of host-owned details. It adds no `/api` path, no generated-client import beyond the types it already uses, no `server-api` or app-context import, and no storage key, env, feature flag, route or analytics access. The host's `t` function, locale and threshold keep arriving through `UseUsageLimitBannerOptions`. `libs/conversation-input` and `libs/chat-api-client` are not touched.

Extensionless relative imports in all new code (`.claude/rules/all-ts.md`).

## 1. Baseline

- [x] 1.1 Run the specs that this change will touch and note their counts: `libs/chat-hooks/src/usage/tests/usage-banner-source.spec.ts`, `libs/chat-hooks/src/usage/useUsageLimitBanner/tests/useUsageLimitBanner.spec.ts`, `libs/chat-hooks/src/usage/useUsageLimitBannerDismissal/tests/useUsageLimitBannerDismissal.spec.ts`, `apps/chat/src/components/UsageLimitBanner/tests/UsageLimitBanner.spec.tsx` and `apps/chat/src/constants/i18n-keys/tests/usage-key-maps.spec.ts`. All pass before any edit.

## 2. Kind on the source row

- [x] 2.1 Add `libs/chat-hooks/src/usage/usage-limit-kind.ts` with `enum UsageLimitKind { Token = 'token', Cost = 'cost', Package = 'package' }`, JSDoc on the enum and each member (design D1).
- [x] 2.2 Re-export it beside `usage-period` in `libs/chat-hooks/src/index.ts` and `libs/chat-hooks/src/entry-points/usage-limits.ts`.
- [x] 2.3 In `libs/chat-hooks/src/usage/usage-banner-source.ts`, replace `isPackage` with a required `kind: UsageLimitKind` on `UsageBannerSource` and on the internal candidate and `worst` records (design D2). Keep the candidate order and the strict `>` comparison unchanged, and update the JSDoc of the field and of the function.
- [x] 2.4 Update `libs/chat-hooks/src/usage/tests/usage-banner-source.spec.ts`: replace the five `isPackage` assertions with `kind` assertions, and add cases for the delta-spec scenarios:
  - a token winner has `Token`, an account cost winner has `Cost` (including "Reached outranks warning"), a package winner has `Package`;
  - the tie order is unchanged: longer period, then token, then package, then account;
  - "Package row ties a token row" returns `Token`, and "Package row wins on a higher ratio" returns `Package`;
  - the result has no `isPackage` property.
- [x] 2.5 Run the slice's specs. The `useUsageLimitBanner` spec fails to compile at this point if it reads `isPackage`; fix that read in slice 3, not here.

## 3. Sentences and dismissal key

- [x] 3.1 In `libs/chat-hooks/src/usage/useUsageLimitBanner/useUsageLimitBanner.ts`, replace the six `warning*`/`reached*` entries of `USAGE_BANNER_I18N_KEYS` with the 18 keys of the delta spec (`warningTokenDay` … `reachedPackageMonth`), keeping `selectPackage` and `closeLabel`. Update the JSDoc of the constant and of each new key (design D3).
- [x] 3.2 Replace `PERIOD_SENTENCE_KEYS` with the `UsageLimitKind × UsageLimitBannerSeverity × UsagePeriod` record and look the sentence up with `source.kind`.
- [x] 3.3 Build the dismissal key as `${deploymentId}:${source.kind}:${source.period}:${source.severity}` and delete the `:package` suffix (design D4). Leave `SELECT_PACKAGE_DISMISSAL_KEY` as it is.
- [x] 3.4 Update `libs/chat-hooks/src/usage/useUsageLimitBanner/tests/useUsageLimitBanner.spec.ts`:
  - the sentence and key for each kind × severity (all six combinations, at least one period each, plus every period for one kind);
  - "Token and cost warnings are dismissed apart" and "Package and token warnings are dismissed apart", through `resetUsageLimitBannerDismissals()` for isolation;
  - the existing escalation, deployment-switch and select-a-package cases still pass with the new key and text;
  - the package scenarios of the delta spec: "Monthly package limit 90% used.", "Daily package limit reached.".
- [x] 3.5 Check `libs/chat-hooks/src/usage/useUsageLimitBannerDismissal/tests/useUsageLimitBannerDismissal.spec.ts` for hard-coded old-format keys and update only those.

## 4. App copy

- [x] 4.1 In `apps/chat/src/constants/i18n-keys/conversation-input-usage-banner.ts`, replace `WarningDay`…`ReachedMonth` with the 18 members (`WarningTokenDay = 'conversationInput.usageBanner.warningTokenDay'` and so on). Keep the other members.
- [x] 4.2 In `apps/chat/src/i18n/locales/en.json`, under `conversationInput.usageBanner`, replace the six old strings with the 18 sentences of the delta spec table.
- [x] 4.3 Search `apps/` and `libs/` for the six removed enum members and key paths and fix any remaining reader (expected: none outside the files above and tests).
- [x] 4.4 Update `apps/chat/src/components/UsageLimitBanner/tests/UsageLimitBanner.spec.tsx` for the new copy: a token row, an account cost row and a package row each render their own sentence, and closing the token banner leaves a later cost banner visible.
- [x] 4.5 Run `apps/chat/src/constants/i18n-keys/tests/usage-key-maps.spec.ts`: every enum member exists in `en.json`, and no `en.json` leaf under the banner namespace is without a member.
- [x] 4.6 Open the banner at phone and desktop width with the longest sentence ("Monthly package limit 100% used.") and confirm it wraps without clipping (design, Risks). Use the `run` skill; record the result in the PR rather than adding a test. Result: `UsageLimitBannerView` rendered with the real kit and Tailwind styles in a throwaway Vite page. "Monthly package limit 99% used." (a package row at 100% reads "reached", so 99% is the longest warning) plus "Resets on Dec 1." shows no clipping and no horizontal overflow at 375px, with the same height as the old "Monthly limit 99% used."; at 320px the package sentences wrap onto a second line without clipping; at 1280px every banner is one line.

## 5. Docs and specs

- [x] 5.1 Update the `useUsageLimitBanner` section of `libs/chat-hooks/README.md` (design, Documentation): what the hook picks, the 18 keys replacing the six, the dismissal key format, `selectUsageBannerSource`'s `kind`, and `UsageLimitKind` in the exported pieces.
- [x] 5.2 Update the two banner examples in `docs/technical-requirements.md`.
- [x] 5.3 Run `npm run validate:docs` and `npm run validate:specs`. Do not hand-edit `openspec/specs/conversation-input-usage-limit-banner/spec.md`: it changes when this change is synced or archived (`opsx:sync`, `opsx:archive`).

## 6. Wrap-up

- [x] 6.1 Run `npm exec nx test chat-hooks`, `npm exec nx test chat -- apps/chat/src/components/UsageLimitBanner apps/chat/src/constants`, and `npm exec nx lint chat-hooks chat`, then `npm exec nx build chat-hooks` to check the public types. Result: lint has 0 errors, the build passes, and `chat-hooks` has 4630 passing tests. The 3 failures are in `libs/chat-hooks/src/catalog/tests/deployment-endpoint-url.spec.ts`, which spawns `/bin/sh` and cannot run on this Windows machine; they do not touch the usage code.
- [x] 6.2 Run `git status` and confirm that no generated file, locale other than `en.json`, or file outside the lists above changed.
- [x] 6.3 In the PR description, state: the breaking change for hosts of `@epam/ai-dial-chat-hooks` (`isPackage` removed, `kind` added, 18 keys replace 6), the open product question on "package" wording, and that the reporter's case (role cost limit) now reads "Daily cost limit 88% used."

## Follow-ups (not in this change)

- [x] Decide with product whether the banner should yield or merge when the last response's error block already reports a limit (stacked messages in the #9797 screenshot). Decision: no change. The banner and the response's error block both stay visible near each other, by design.
- [x] Optionally make the examples in `libs/conversation-input/README.md` name a kind, so copy-pasting hosts show the new form.

## 7. Review follow-up

- [x] 7.1 Make `UsageBannerSource` a union on `kind` so a package source has a `Day` or `Month` period only, type the package branch of the sentence table on those two periods, and drop `warningPackageWeek` and `reachedPackageWeek` from `USAGE_BANNER_I18N_KEYS`, `ConversationInputUsageBannerI18nKeys` and `en.json`. The key table is now 16 keys, not the 18 named above, and `openspec/specs/conversation-input-usage-limit-banner/spec.md` carries the 16.
