/**
 * The order of `GET /api/v1/user/usage/sessions` over the whole window: by the
 * latest request, the spend or the model calls of each session, descending or
 * ascending. Sessions with equal keys are ordered by id, ascending, in every
 * sort. There is no duration sort: ADAS cannot subtract two timestamps
 * (openspec/changes/archive/2026-12-22-add-usage-sessions-paging/design.md, D1).
 */
export enum UsageSessionsSort {
  /** Latest `lastRequestAt` first: the default and the order before `sort` existed. */
  LatestDesc = 'latest_desc',
  /** Earliest `lastRequestAt` first. */
  LatestAsc = 'latest_asc',
  /** Highest `spend` first. */
  SpendDesc = 'spend_desc',
  /** Lowest `spend` first; a session without a priced call ranks `0`. */
  SpendAsc = 'spend_asc',
  /** Most model calls (`requests`) first. */
  RequestsDesc = 'requests_desc',
  /** Fewest model calls (`requests`) first. */
  RequestsAsc = 'requests_asc',
}
