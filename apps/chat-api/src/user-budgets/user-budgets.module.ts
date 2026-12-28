import { Module } from '@nestjs/common';
import { UserBudgetsController } from './user-budgets.controller';
import { UserBudgetsService } from './user-budgets.service';

@Module({
  controllers: [UserBudgetsController],
  providers: [UserBudgetsService],
  exports: [UserBudgetsService],
})
export class UserBudgetsModule {}
