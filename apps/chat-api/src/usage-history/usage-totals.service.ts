import { Injectable, Logger } from '@nestjs/common';
import { DialAnalyticsClientService } from '../dial/dial-analytics-client.service';
import type { UserUsageTotalsResponseDto } from './dto/user-usage-totals-response.dto';
import { buildPaidSpendTotalsQuery } from './queries/usage-history.queries';
import type { UsageHistoryPeriod } from './types/usage-history-period';
import { UsageHistoryUnavailableReason } from './types/usage-history-unavailable-reason';
import {
  discoverUsageSchema,
  readUsageSchema,
  reportQueryFailure,
  reportSchemaFailure,
  runUsageQuery,
} from './usage-analytics';
import { resolveUsageComparison } from './usage-period';
import { buildAvailableTotals } from './usage-totals.mapper';

const unavailable = (
  reason: UsageHistoryUnavailableReason,
): UserUsageTotalsResponseDto => ({ available: false, reason });

/**
 * The signed-in user's budget-paid spend for the current UTC day, ISO week or
 * month and for the same elapsed time of the previous one, from DIAL
 * Analytics (ADAS) with the caller's own token. It shares the usage history's
 * ADAS calls, own-rows predicate and failure mapping: every failure becomes an
 * `available: false` body with a reason, and the two windows are returned
 * together or not at all. See openspec/changes/archive/2026-12-01-add-usage-spend-totals/design.md (D6).
 */
@Injectable()
export class UsageTotalsService {
  private readonly logger = new Logger(UsageTotalsService.name);

  constructor(private readonly analytics: DialAnalyticsClientService) {}

  async getUsageTotals(
    accessToken: string,
    period: UsageHistoryPeriod,
  ): Promise<UserUsageTotalsResponseDto> {
    const subject = `Usage totals (${period})`;
    if (!this.analytics.isConfigured) {
      this.logger.debug(`${subject} not configured: ANALYTICS_URL is unset`);
      return unavailable(UsageHistoryUnavailableReason.NotConfigured);
    }
    const { current, previous } = resolveUsageComparison(period, new Date());

    /*
     * Step 1: the budget columns must be visible before any query names
     * `budget_outcome`, or ADAS would answer 400, which the own-rows rule
     * reads as `forbidden`. There is no permissions pre-check: both queries
     * carry OWN_ROWS_PREDICATE.
     */
    let budgetColumns: boolean;
    try {
      ({ budgetColumns } = discoverUsageSchema(
        await readUsageSchema(this.analytics, accessToken),
      ));
    } catch (error) {
      return unavailable(reportSchemaFailure(this.logger, subject, error));
    }
    if (!budgetColumns) {
      this.logger.warn(
        `${subject} unsupported: the caller's DIAL Analytics schema of dial_usage_log has no ` +
          'budget columns (ai-dial-analytics V18, ai-dial-core#2308)',
      );
      return unavailable(UsageHistoryUnavailableReason.BudgetUnsupported);
    }

    /*
     * Step 2: both windows at once. Both are first queries, so a 400 to either
     * means ADAS cannot run the own-rows filter; either failure, or an
     * unexpected row, makes the whole answer unavailable.
     */
    try {
      const [currentBody, previousBody] = await Promise.all([
        runUsageQuery(
          this.analytics,
          accessToken,
          buildPaidSpendTotalsQuery(current),
        ),
        runUsageQuery(
          this.analytics,
          accessToken,
          buildPaidSpendTotalsQuery(previous),
        ),
      ]);
      return buildAvailableTotals({
        period,
        current,
        previous,
        currentBody,
        previousBody,
      });
    } catch (error) {
      return unavailable(
        reportQueryFailure(this.logger, subject, error, false),
      );
    }
  }
}
