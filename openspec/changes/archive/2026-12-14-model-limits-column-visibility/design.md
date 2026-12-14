## Context

`ModelLimitsSection` builds a fixed `columnDefs` array in a `useMemo` (`item`, `day`, `week`, `month`, `status`) and renders it with the kit `Grid`. The client chat embeds this lib and `chat-hooks`, and fetches `GET /api/v1/user/usage`. `UsageTab` in `apps/chat/src/pages/SettingsPage/UsageTab/UsageTab.tsx` is the only dial chat consumer. Closest existing pattern for host-driven lib toggles: optional props with a default that preserves today's output (`isLoading = false`).

## Goals / Non-Goals

**Goals:**
- A host can hide any subset of the five columns; default unchanged.
- A host can tell, from data it already has, whether any cost limit is configured.
- dial chat output is byte-for-byte the same.

**Non-Goals:**
- Adding new columns, reordering, or custom renderers (a client-owned Limit column is the client's code).
- Backend, OpenAPI, env or `AppConfig` changes; a runtime operator setting for hiding columns.
- Changing `UsageTab` or any i18n/RTL surface.

## Decisions

1. **`hiddenColumns: ModelLimitsColumn[]` over `visibleColumns`.** Omission by default keeps new columns visible and existing hosts untouched. String enum per `all-ts.md`; values equal the grid `colId`s so filtering is `columnDefs.filter((c) => !hidden.has(c.colId))`.
2. **Filter inside the existing `useMemo`.** Add `hiddenColumns` to its deps; callers should memoize the array (documented in the prop JSDoc, per `bundle-performance.md`). No new component, no remount of the grid.
3. **`hasConfiguredCostLimits` lives in `libs/chat-hooks/src/usage/`, exported from `src/entry-points/usage.ts`.** It qualifies for the response-adapter exception in `.claude/rules/libs.md`: driven purely by the response's sentinel shape, used identically by every DIAL-Core host. It reuses `UNLIMITED_TOTAL_THRESHOLD` and `isCappedStat`-style finiteness checks rather than a new constant; if the existing `isUsableStats` helper in `map-user-usage-to-model-limits.ts` fits, share it instead of duplicating.
4. **Lib isolation.** `usage-dashboard` receives only an array of column ids; it knows nothing about cost limits, usage DTOs or the client. The decision lives in the client host.

## Risks / Trade-offs

- [Host passes a new array every render and re-creates column defs] → document memoization; the `Set` is built inside the memo from the array, so identity churn only recomputes defs, not remounts.
- [Hiding all columns yields an empty grid] → allowed and non-throwing; hosts are responsible.
- [Top-level stats unlimited but per-deployment tokens limited] → `hasConfiguredCostLimits` is deliberately cost-only; token limits do not count, matching the stated rule.
- [Pre-load `usage` is `undefined` → helper returns `false` → column hidden then appears] → host should gate on its own loading flag; documented in the README example.

## Migration Plan

Additive; no migration. Rollback: remove the prop and helper; no stored data or contract depends on them.

## Open Questions

- Which exact client column should be hidden (Today/Week/Month cells vs. a client-added Limit column)? The API supports either; the client picks the ids.
