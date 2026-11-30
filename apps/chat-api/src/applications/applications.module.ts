import { Module } from '@nestjs/common';
import { DeploymentsModule } from '../deployments/deployments.module';
import { ResourceIdentityModule } from '../resource-identity/resource-identity.module';
import { ApplicationResourceService } from './application-resource.service';
import { ApplicationsController } from './applications.controller';
import { ApplicationsService } from './applications.service';

@Module({
  imports: [DeploymentsModule, ResourceIdentityModule],
  controllers: [ApplicationsController],
  providers: [ApplicationsService, ApplicationResourceService],
  exports: [ApplicationsService],
})
export class ApplicationsModule {}
