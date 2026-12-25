import { Module } from '@nestjs/common';
import { ApplicationSchemasModule } from '../application-schemas/application-schemas.module';
import { DeploymentsModule } from '../deployments/deployments.module';
import { ApplicationDependencyResolver } from '../publish/dependencies/application-dependency.resolver';
import { CoreDependencyGraphResolver } from '../publish/dependencies/core-dependency-graph.resolver';
import { SkillsModule } from '../skills/skills.module';
import { ToolsetsModule } from '../toolsets/toolsets.module';
import { ApplicationShareDependenciesReader } from './dependencies/application-share-dependencies.reader';
import { ConversationShareDependenciesReader } from './dependencies/conversation-share-dependencies.reader';
import { DependencyApplicationExistenceCheck } from './dependencies/dependency-application-existence.check';
import { ShareDependencyCollector } from './dependencies/share-dependency-collector.service';
import { ShareInvitationService } from './invitation/share-invitation.service';
import { ShareManagementService } from './management/share-management.service';
import { ShareController } from './share.controller';
import { ShareService } from './share.service';

@Module({
  imports: [
    ApplicationSchemasModule,
    DeploymentsModule,
    ToolsetsModule,
    SkillsModule,
  ],
  controllers: [ShareController],
  providers: [
    ShareService,
    ShareInvitationService,
    ShareManagementService,
    ShareDependencyCollector,
    ApplicationShareDependenciesReader,
    ConversationShareDependenciesReader,
    DependencyApplicationExistenceCheck,
    ApplicationDependencyResolver,
    CoreDependencyGraphResolver,
  ],
})
export class ShareModule {}
