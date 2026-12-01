import { Module } from '@nestjs/common';
import { DeploymentsModule } from '../deployments/deployments.module';
import { ResourceIdentityModule } from '../resource-identity/resource-identity.module';
import { ApplicationResourceService } from './application-resource.service';
import { ApplicationVersionService } from './application-version.service';
import { ApplicationsWriteService } from './applications-write.service';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';

@Module({
  imports: [DeploymentsModule, ResourceIdentityModule],
  controllers: [ApplicationsController],
  providers: [
    ApplicationsService,
    ApplicationResourceService,
    ApplicationVersionService,
    ApplicationsWriteService,
  ],
  exports: [ApplicationsService, ApplicationResourceService],
})
export class ApplicationsModule {}
