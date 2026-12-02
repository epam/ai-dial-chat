import type {
  UsageTotalsWindowDto,
  UserUsageTotalsResponseDto,
} from './dto/user-usage-totals-response.dto';
import type { UsageHistoryPeriod } from './types/usage-history-period';
import type { StructuredQueryResultDto } from './usage-analytics';
import {
  parseUsage,
  readRows,
  toRoundedSpend,
  type Usage,
  USAGE_CURRENCY,
  UsageHistoryMappingError,
} from './usage-history.mapper';
import type { UsageInterval } from './usage-period';

/*
 * Maps the two single-row totals queries to the response. Money stays an
 * exact picodollar bigint until each window's spend is rounded once. See
 * openspec/changes/archive/2026-12-01-add-usage-spend-totals/design.md (D5).
 */

const ZERO: Usage = { spend: 0n, requests: 0 };

/**
 * A totals query's one row: a null sum reads as zero. No row also reads as
 * zero, since a global aggregate over no row has nothing else to say; more
 * than one row, or a malformed cell, is an unexpected response.
 */
export const readPaidTotals = (body: StructuredQueryResultDto): Usage => {
  const rows = readRows(body);
  if (rows.length > 1) {
    throw new UsageHistoryMappingError(
      'A totals query returned more than one row',
    );
  }
  return rows.length === 0 ? ZERO : parseUsage(rows[0]);
};

export interface UsageTotalsSources {
  period: UsageHistoryPeriod;
  current: UsageInterval;
  previous: UsageInterval;
  /** The totals query response of `current`. */
  currentBody: StructuredQueryResultDto;
  /** The totals query response of `previous`. */
  previousBody: StructuredQueryResultDto;
}

const toWindow = (
  window: UsageInterval,
  body: StructuredQueryResultDto,
): UsageTotalsWindowDto => {
  const { spend, requests } = readPaidTotals(body);
  return {
    from: window.from.toISOString(),
    to: window.to.toISOString(),
    spend: toRoundedSpend(spend),
    requests,
  };
};

/** Builds the `available: true` totals response; throws on an unexpected response. */
export const buildAvailableTotals = (
  sources: UsageTotalsSources,
): UserUsageTotalsResponseDto => ({
  available: true,
  period: sources.period,
  currency: USAGE_CURRENCY,
  current: toWindow(sources.current, sources.currentBody),
  previous: toWindow(sources.previous, sources.previousBody),
});
