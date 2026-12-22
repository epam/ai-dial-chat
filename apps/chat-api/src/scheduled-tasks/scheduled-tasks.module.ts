import { Module } from '@nestjs/common';
import { AppConfigModule } from '../app-config/app-config.module';
import { DeploymentsModule } from '../deployments/deployments.module';
import { ExternalServicesModule } from '../external-services/external-services.module';
import { UserBudgetsModule } from '../user-budgets/user-budgets.module';
import { ScheduledTaskBudgetsGate } from './scheduled-task-budgets.gate';
import { ScheduledTaskBudgetsService } from './scheduled-task-budgets.service';
import { ScheduledTaskCompletionService } from './scheduled-task-completion.service';
import { ScheduledTaskPreconditionsService } from './scheduled-task-preconditions.service';
import { ScheduledTaskRunsService } from './scheduled-task-runs.service';
import { ScheduledTasksListCacheService } from './scheduled-tasks-list-cache.service';
import { ScheduledTasksController } from './scheduled-tasks.controller';
import { ScheduledTasksService } from './scheduled-tasks.service';
import { SchedulerUpstreamClient } from './scheduler-upstream.client';

@Module({
  imports: [
    AppConfigModule,
    DeploymentsModule,
    ExternalServicesModule,
    UserBudgetsModule,
  ],
  controllers: [ScheduledTasksController],
  providers: [
    ScheduledTasksService,
    SchedulerUpstreamClient,
    ScheduledTasksListCacheService,
    ScheduledTaskCompletionService,
    ScheduledTaskRunsService,
    ScheduledTaskPreconditionsService,
    ScheduledTaskBudgetsService,
    ScheduledTaskBudgetsGate,
  ],
  exports: [ScheduledTasksService],
})
export class ScheduledTasksModule {}
