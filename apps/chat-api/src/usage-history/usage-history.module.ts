import { Module } from '@nestjs/common';
import { UsageHistoryService } from './usage-history.service';
import { UsageTotalsService } from './usage-totals.service';
import { UserUsageHistoryController } from './user-usage-history.controller';
import { UserUsageTotalsController } from './user-usage-totals.controller';

@Module({
  controllers: [UserUsageHistoryController, UserUsageTotalsController],
  providers: [UsageHistoryService, UsageTotalsService],
})
export class UsageHistoryModule {}
