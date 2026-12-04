import { Module } from '@nestjs/common';
import { UsageHistoryService } from './usage-history.service';
import { UsageSessionsService } from './usage-sessions.service';
import { UsageTotalsService } from './usage-totals.service';
import { UserUsageHistoryController } from './user-usage-history.controller';
import { UserUsageSessionsController } from './user-usage-sessions.controller';
import { UserUsageTotalsController } from './user-usage-totals.controller';

@Module({
  controllers: [
    UserUsageHistoryController,
    UserUsageTotalsController,
    UserUsageSessionsController,
  ],
  providers: [UsageHistoryService, UsageTotalsService, UsageSessionsService],
})
export class UsageHistoryModule {}
