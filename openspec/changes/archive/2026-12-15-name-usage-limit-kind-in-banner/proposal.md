## Why

GitHub issue #9797: the composer usage-limit banner says "Daily limit 88% used." without saying which limit it means. In the reporter's screenshot, the error block of the failed response reads "You've exceeded your daily and minute **token** limits" (DIAL Core's text) while the banner right under it reads "Daily limit 88% used." The 88% is the role's **cost** limit. Two messages about "daily limits" sit next to each other and look contradictory. The reporter asks to name the type, for example "Daily cost limit 88% used."

Root cause: the banner sentence is chosen from severity and period only. `selectUsageBannerSource` (`libs/chat-hooks/src/usage/usage-banner-source.ts`) ranks three kinds of stat together:

- the selected deployment's token stats;
- the account's cost stats;
- the picked package's day and month windows.

It returns the winner as `{ period, severity, usedPercent, resetsAt, isPackage? }`. The winner's kind is lost, except for the `isPackage` flag, so `useUsageLimitBanner` (`libs/chat-hooks/src/usage/useUsageLimitBanner/useUsageLimitBanner.ts`) can only pick `warningDay`, `reachedWeek` and so on. All three kinds read the same.

## What Changes

The banner names the kind of the limit that raised it.

- Add the string enum `UsageLimitKind` (`Token`, `Cost`, `Package`) in `libs/chat-hooks/src/usage/usage-limit-kind.ts`, next to `usage-period.ts`, and re-export it from the same barrels as `UsagePeriod` (`libs/chat-hooks/src/index.ts`, `libs/chat-hooks/src/entry-points/usage-limits.ts`).
- `UsageBannerSource` gains a required `kind: UsageLimitKind`. `selectUsageBannerSource` carries it from the candidate it picks. The `isPackage` field is removed, because `kind === UsageLimitKind.Package` says the same thing.
- `useUsageLimitBanner` selects the sentence by kind × severity × period. `USAGE_BANNER_I18N_KEYS` replaces its six `warning*`/`reached*` keys with 18 kind-specific ones.
- The dismissal key becomes `${deploymentId}:${kind}:${period}:${severity}`. It replaces the `:package` suffix, and it also separates a token warning from an account cost warning of the same period, which share one key today.
- `ConversationInputUsageBannerI18nKeys` (`apps/chat/src/constants/i18n-keys/conversation-input-usage-banner.ts`) and `apps/chat/src/i18n/locales/en.json` follow the same 18 keys.
- New copy, in full sentences so translators can inflect them:

  | Kind | Warning | Reached |
  | --- | --- | --- |
  | Token | "Daily token limit {{percent}}% used." | "Daily token limit reached." |
  | Cost | "Daily cost limit {{percent}}% used." | "Daily cost limit reached." |
  | Package | "Daily package limit {{percent}}% used." | "Daily package limit reached." |

  Weekly and monthly follow the same pattern.
- Docs and specs in the same change: `openspec/specs/conversation-input-usage-limit-banner/spec.md` (through this change's delta spec), the `useUsageLimitBanner` section of `libs/chat-hooks/README.md`, and the banner examples in `docs/technical-requirements.md`.
- Unit specs for `selectUsageBannerSource`, `useUsageLimitBanner` and `UsageLimitBanner` are updated for `kind` and the new copy.

No endpoint, backend, generated-client, or environment change. No loading surface is added or changed: the banner has no skeleton by design (existing requirement "Data freshness, loading, and error states").

## Non-goals

- DIAL Core's error text ("daily and minute token limits") is not ours and is not touched.
- Minute stats stay out of the banner (existing requirement: a rolling counter the user cannot act on).
- No change to which row wins, to the threshold, to severity, to the reset sentences, or to the select-a-package state.
- Hiding the banner when the error block already reports a limit, or merging the two messages, is a different behavior change and stays a follow-up.
- No new locale file: `en.json` is the only locale in `apps/chat/src/i18n/locales`.

## Alternatives considered

- **One parameterised sentence** (`"{{period}} {{kind}} limit {{percent}}% used."`). Rejected: it composes fragments, so translators cannot inflect them, and the existing spec requires full sentences.
- **Name only the cost limit.** Rejected: the ambiguity is symmetric. A bare "Daily limit" next to a cost error is as confusing as it is next to a token error, and the package kind would still be unnamed.
- **Keep `isPackage` and add `kind` beside it.** Rejected: two fields would say the same thing for packages and could disagree. The field is read only by `useUsageLimitBanner` and the source's own spec in this repo.
- **Keep the old six keys as the token sentences.** Rejected: the key names would no longer say what they hold, and a key whose text changed must not look unchanged to a translator.

## Investigation

- Closest model for the shape of the change: the earlier package-row work in `libs/chat-hooks/src/usage/usage-banner-source.ts` and `useUsageLimitBanner.ts`, which added a candidate kind (`isPackage`) and a dismissal-key suffix (`:package`) the same way. This change generalises that pattern to all three kinds.
- Library isolation: `libs/chat-hooks` already holds the sentence-key table (`USAGE_BANNER_I18N_KEYS`) and receives `t` from the host. The lib gets only key paths and a `kind` value, and passes the translated string on. The host (`apps/chat/src/components/UsageLimitBanner/UsageLimitBanner.tsx`) still supplies `t`, locale, threshold and mode. Nothing host-owned moves into a lib.
- The kit's visible output is unchanged: `UsageLimitBannerView` (`libs/conversation-input`) renders the `limitText` it receives.
- The account cost kind appears only when the effective spending limits mode is not `enforce` (`omitAccountCostStats` in `useUsageLimitBanner.ts` drops it in `enforce`, where the package rows replace it). In the reporter's setup, a role cost limit, the kind is therefore `Cost`.

## Assumptions and open questions

- **Wording of the package kind.** "Package limit" matches the Settings Package tab (`settings.package` in `en.json`). Product should confirm it before release; it is a text-only change to three keys' values if they prefer another word.
- **Dismissal reset on upgrade.** The dismissal store is in memory for the tab's lifetime, so the new key format cannot leave stale entries across a release.
- **Breaking change for hosts of `@epam/ai-dial-chat-hooks`.** `UsageBannerSource.isPackage` is removed and `UsageBannerSource.kind` is added. A host that renders its own banner from `selectUsageBannerSource` must read `kind`. A host using `useUsageLimitBanner` must add the 18 new keys to its translation bundle and drop the six old ones. This repo's only host is `apps/chat`, which is updated in this change.

## i18n impact

18 new keys and 6 removed ones under `conversationInput.usageBanner.*`. No other user-visible string changes. The select-a-package sentence and the reset sentences are unchanged.

## Rollback

Revert the commit. Nothing is persisted: no storage key, config value, endpoint or generated file changes, and dismissals live in memory only.

## Acceptance criteria

- With a cost row at 88% on the day period, the banner reads "Daily cost limit 88% used."; with a token row it reads "Daily token limit 88% used."; with a package row it reads "Daily package limit 88% used.", each with the existing reset sentence.
- Reached severity reads "<Period> <kind> limit reached." for each kind and period.
- Dismissing a token warning does not hide an account cost warning, or a package warning, of the same period and severity.
- `selectUsageBannerSource` returns `kind` for every winning row and no longer returns `isPackage`; the tie order (longer period, then token, then package, then account) is unchanged.
- The six old keys no longer exist in `USAGE_BANNER_I18N_KEYS`, `ConversationInputUsageBannerI18nKeys` or `en.json`, and `apps/chat/src/constants/i18n-keys/tests/usage-key-maps.spec.ts` passes.
- `npm run validate:docs`, `npm run validate:specs` and the Nx tests and lint of `chat-hooks` and `chat` pass.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `conversation-input-usage-limit-banner`: the source row carries a kind; the period sentences name it; the dismissal key includes it; the package-row requirement no longer says it adds no keys.

## Impact

- `libs/chat-hooks`: `src/usage/usage-limit-kind.ts` (new), `usage-banner-source.ts`, `useUsageLimitBanner/useUsageLimitBanner.ts`, the barrels, `README.md`, and their specs.
- `apps/chat`: `constants/i18n-keys/conversation-input-usage-banner.ts`, `i18n/locales/en.json`, `components/UsageLimitBanner/tests/UsageLimitBanner.spec.tsx`.
- `docs/technical-requirements.md`, and `openspec/specs/conversation-input-usage-limit-banner/spec.md` on archive.
- Scope-creep note: this touches a shared lib (`libs/chat-hooks`) and its public types, so the `kind` addition and `isPackage` removal are called out above for hosts.
