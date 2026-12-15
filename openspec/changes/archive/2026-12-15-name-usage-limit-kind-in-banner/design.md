## Context

The composer banner ranks three kinds of capped stat together and shows the worst one (capability `conversation-input-usage-limit-banner`):

- the selected deployment's token stats (`sources.deployment`);
- the account's cost stats (`sources.account`);
- the picked package's day and month windows (only in an effective `enforce` mode).

`selectUsageBannerSource` (`libs/chat-hooks/src/usage/usage-banner-source.ts`) returns the winner as a `UsageBannerSource`. Today the winner keeps its period, severity, percent, `resetsAt` and an optional `isPackage`. Its token-or-cost origin is dropped, so `useUsageLimitBanner` (`libs/chat-hooks/src/usage/useUsageLimitBanner/useUsageLimitBanner.ts`) chooses its sentence from a `severity × period` table and the three kinds read the same. Issue #9797 shows the result: "Daily limit 88% used." (a cost limit) under "…exceeded your daily and minute token limits."

The hook already holds the pieces this change needs: the key table `PERIOD_SENTENCE_KEYS`, the dismissal key built in the `display` memo, and the `t` function injected by the host. The app wrapper `apps/chat/src/hooks/usage/useUsageLimitBanner.ts` and the component `apps/chat/src/components/UsageLimitBanner/UsageLimitBanner.tsx` pass `t` and the locale and need no change.

The library-isolation rule is not at stake. `libs/chat-hooks` gains a data enum and key paths, and keeps receiving the translate function from the host. It reads no storage key, route, config or client, and `libs/conversation-input` is untouched: `UsageLimitBannerView` renders the `limitText` it is given.

## Goals / Non-Goals

**Goals:**

- Name the kind (token, cost, package) of the limit that raised the banner, in every period and severity.
- Keep one dismissal per distinct situation, so closing one kind's banner never hides another's.
- Keep every sentence a full sentence that translators can inflect.

**Non-Goals:**

- No change to ranking, threshold, severity, reset sentences, the select-a-package state or the live region.
- No change to DIAL Core's error text, to minute stats, or to how the banner and the response's error block coexist.
- No change to `UsageLimitBannerView`, `UsageLimitsControl` or the Usage page.

## Decisions

### D1: `UsageLimitKind` is a string enum in its own file, next to `UsagePeriod`

`libs/chat-hooks/src/usage/usage-limit-kind.ts` holds `enum UsageLimitKind { Token = 'token', Cost = 'cost', Package = 'package' }` with JSDoc on the enum and every member. It is exported from `libs/chat-hooks/src/index.ts` and `libs/chat-hooks/src/entry-points/usage-limits.ts` beside `usage-period`.

The enum is small and lives in a file of its own, like `usage-period.ts`, because `usage-banner-source.ts` and `useUsageLimitBanner.ts` both import it and neither should import the other for a constant.

_Alternative:_ add it to `usage-period.ts`. Rejected: the file is about calendar periods, and a kind is a different axis.

_Alternative:_ a string literal union. Rejected: `.claude/rules/all-ts.md` requires enums for named finite sets used across modules.

### D2: `kind` replaces `isPackage`

`UsageBannerSource.kind: UsageLimitKind` is required. In `selectUsageBannerSource`, each candidate carries its kind instead of an `isPackage` boolean: `{ stat, kind }`, with `Token` for `sources.deployment?.[tokenKey]`, `Package` for the package rows and `Cost` for `sources.account?.[costKey]`. The `worst` record keeps `kind`, and the return value spreads nothing conditional.

The candidate order, the strict `>` comparison and therefore the tie rule (longer period, then token, then package, then account) stay exactly as they are. The change only labels the candidates.

`isPackage` has two readers in this repo: `useUsageLimitBanner.ts` (the dismissal-key suffix) and `usage-banner-source.spec.ts`. Removing it is a breaking change of the published `@epam/ai-dial-chat-hooks` types, recorded in the proposal and in the README. Keeping both fields was rejected because they would restate one fact in two places.

### D3: Sentence keys are a kind × severity × period table

`PERIOD_SENTENCE_KEYS` becomes `Record<UsageLimitKind, Record<UsageLimitBannerSeverity, Record<UsagePeriod, string>>>`, built from 18 entries of `USAGE_BANNER_I18N_KEYS`. The lookup in the `display` memo is `SENTENCE_KEYS[source.kind][source.severity][source.period]`.

Key names put the kind before the period: `warningTokenDay`, `reachedCostMonth`, `warningPackageWeek` (full table in the delta spec). The six unqualified keys are deleted, not kept as aliases: they would be dead, and a translator would see an unchanged key name whose text must change.

The `Record` types make a missing combination a compile error, so a future fourth kind cannot ship without its sentences.

_Alternative:_ a flat 18-entry map keyed by a template string (`` `${severity}.${kind}.${period}` ``). Rejected: it loses the compile-time completeness check.

### D4: The dismissal key includes the kind

The key is `${deploymentId}:${source.kind}:${source.period}:${source.severity}`. It replaces both the old format and its `:package` suffix, which gave only packages a separate key.

This also fixes a latent problem that the sentence change would otherwise make visible: a token row and an account cost row of the same period and severity shared one key, so closing "Daily token limit 90% used." would have hidden a later "Daily cost limit 90% used." The select-a-package key (`select-package`) is untouched.

The store is in memory for the tab's lifetime, so no migration of old keys is needed.

### D5: Wording

- The kind word sits between the period and "limit": "Daily token limit 88% used." This is the form the issue proposes ("Daily cost limit 88% used").
- Package windows are named "package", the term of the Settings Package tab (`settings.package` in `apps/chat/src/i18n/locales/en.json`). The user-visible term is the one assumption to confirm with product. It is a text-only change of three values per period if it changes.
- The account cost row is "cost", not "budget" or "spending": that is the word of the issue, and the Usage page's cost group is "Cost limits" (`conversationInput.usageLimits` group labels in `en.json`).

### D6: Where the account cost kind can appear

In an effective `enforce` mode, `useUsageLimitBanner` removes the account's cost stats with `omitAccountCostStats` and the package rows stand in for them. So `Cost` appears in `shadow` and `off` modes, and `Package` only in `enforce`. The three kinds are therefore still mutually unambiguous for a given host mode, and the wording needs no mode-dependent branch.

## Risks / Trade-offs

- **Hosts of `@epam/ai-dial-chat-hooks` must update.** `isPackage` disappears, `kind` appears, and 12 keys are added net of the six removed. A host rendering through `useUsageLimitBanner` without the new keys would show raw key paths. Mitigation: the README section lists the keys, and `USAGE_BANNER_I18N_KEYS` is the single exported list.
- **Longer sentence.** "Monthly package limit 100% used" is about 10 characters longer than before. The view already wraps (`UsageLimitBannerView`, one line where width allows), so no layout change is expected. Check the phone width once in the task for the longest sentence.
- **Translations.** `en.json` is the only locale in this repo, so no other bundle goes stale here.

## Interfaces

Public surface of `@epam/ai-dial-chat-hooks` after the change (JSDoc on each, per `.claude/rules/libs.md`):

```ts
export enum UsageLimitKind {
  Token = 'token',
  Cost = 'cost',
  Package = 'package',
}

export interface UsageBannerSource {
  period: UsagePeriod;
  severity: UsageLimitBannerSeverity;
  usedPercent: number;
  resetsAt: string | undefined;
  kind: UsageLimitKind; // replaces isPackage?: boolean
}
```

## i18n, accessibility, RTL

- **i18n:** 18 keys added and 6 removed under `conversationInput.usageBanner.*`; each is a full sentence with `{{percent}}` only. Enum members are added to `ConversationInputUsageBannerI18nKeys` in the same change as the `en.json` values (`.claude/rules/all-ts.md`).
- **Accessibility:** unchanged structure. The banner stays inside the always-mounted `LiveRegion` of `UsageLimitBanner`, so the longer text is announced once, politely. Naming the kind also improves the announcement for screen-reader users, who could not tell the limits apart either.
- **RTL:** none. The change is text only, and the surrounding layout already uses logical properties.
- **Feature gating, endpoints, cache, telemetry:** none.

## Documentation

- `libs/chat-hooks/README.md`, `useUsageLimitBanner` section: the banner picks "the day/week/month token limit, cost budget or package window", the 18 keys replace the six in the key sentence, the dismissal key format, and `selectUsageBannerSource`'s `kind`. Add `UsageLimitKind` to the list of exported pieces.
- `docs/technical-requirements.md`: the two banner examples ("Daily limit 80% used…", "Monthly limit reached…") name a kind.
- `libs/conversation-input/README.md` and `openspec/specs/conversation-input-usage-banner-view/spec.md` use "Daily limit 80% used." only as arbitrary `limitText` input to the presentational view. They are left alone: the view is kind-agnostic.
- `openspec/specs/conversation-input-usage-limit-banner/spec.md` is updated by this change's delta spec on sync or archive.
