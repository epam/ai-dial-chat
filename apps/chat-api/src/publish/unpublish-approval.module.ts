import { Module } from '@nestjs/common';
import { AppConfigModule } from '../app-config/app-config.module';
import { OrgUnitsModule } from '../org-units/org-units.module';
import { UnpublishApprovalService } from './unpublish-approval.service';

/** Provides the approval step that `PublishModule` and `ConversationModule` share. */
@Module({
  imports: [AppConfigModule, OrgUnitsModule],
  providers: [UnpublishApprovalService],
  exports: [UnpublishApprovalService],
})
export class UnpublishApprovalModule {}
