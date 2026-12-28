import { Module } from '@nestjs/common';
import { UserBudgetsModule } from '../user-budgets/user-budgets.module';
import { UserConfigController } from './user-config.controller';
import { UserConfigService } from './user-config.service';

@Module({
  imports: [UserBudgetsModule],
  controllers: [UserConfigController],
  providers: [UserConfigService],
  exports: [UserConfigService],
})
export class UserConfigModule {}
