import { Module } from '@nestjs/common';
import { DeploymentsModule } from '../deployments/deployments.module';
import { ResourceIdentityModule } from '../resource-identity/resource-identity.module';
import { ApplicationResourceService } from './application-resource.service';
import { ApplicationVersionService } from './application-version.service';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';

@Module({
  imports: [DeploymentsModule, ResourceIdentityModule],
  controllers: [ApplicationsController],
  providers: [
    ApplicationsService,
    ApplicationResourceService,
    ApplicationVersionService,
  ],
  exports: [ApplicationsService],
})
export class ApplicationsModule {}
