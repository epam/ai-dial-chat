import { Module } from '@nestjs/common';
import { AppConfigModule } from '../app-config/app-config.module';
import { ApplicationSchemasModule } from '../application-schemas/application-schemas.module';
import { ApplicationsModule } from '../applications/applications.module';
import { AuthModule } from '../auth/auth.module';
import { DeploymentsModule } from '../deployments/deployments.module';
import { FilesListingModule } from '../files/listing/files-listing.module';
import { ModelsModule } from '../models/models.module';
import { OrgUnitsModule } from '../org-units/org-units.module';
import { ToolsetsListingModule } from '../toolsets/listing/toolsets-listing.module';
import { ApplicationPublishCopyService } from './application-publish-copy.service';
import { ApplicationPublishPreparationService } from './application-publish-preparation.service';
import { ApplicationValuesDependencyResolver } from './dependencies/application-values-dependency.resolver';
import { CoreDependencyGraphResolver } from './dependencies/core-dependency-graph.resolver';
import { PublishDependenciesService } from './dependencies/publish-dependencies.service';
import { OrgUnitCopyService } from './org-unit-copy.service';
import { PublicationReaderService } from './publication-reader.service';
import { PublishDependenciesController } from './publish-dependencies.controller';
import { PublishRulesController } from './publish-rules.controller';
import { PublishRulesGate } from './publish-rules.gate';
import { PublishRulesService } from './publish-rules.service';
import { PublishController } from './publish.controller';
import { PublishService } from './publish.service';
import { UnpublishApprovalModule } from './unpublish-approval.module';
import { VersionStatusesService } from './version-statuses.service';

@Module({
  imports: [
    AppConfigModule,
    ApplicationsModule,
    AuthModule,
    ApplicationSchemasModule,
    DeploymentsModule,
    FilesListingModule,
    ModelsModule,
    OrgUnitsModule,
    ToolsetsListingModule,
    UnpublishApprovalModule,
  ],
  controllers: [
    PublishController,
    PublishDependenciesController,
    PublishRulesController,
  ],
  providers: [
    PublishService,
    PublicationReaderService,
    ApplicationPublishCopyService,
    ApplicationPublishPreparationService,
    OrgUnitCopyService,
    VersionStatusesService,
    PublishRulesService,
    PublishRulesGate,
    PublishDependenciesService,
    ApplicationValuesDependencyResolver,
    CoreDependencyGraphResolver,
  ],
})
export class PublishModule {}
