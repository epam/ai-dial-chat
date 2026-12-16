import { CacheModule } from '@nestjs/cache-manager';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AppConfigModule } from '../app-config/app-config.module';
import { ApplicationSchemasModule } from '../application-schemas/application-schemas.module';
import { ApplicationsModule } from '../applications/applications.module';
import { AuthModule } from '../auth/auth.module';
import { CelebrationsModule } from '../celebrations/celebrations.module';
import { ChatModule } from '../chat/chat.module';
import { ClientChannelModule } from '../client-channel/client-channel.module';
import { MetricsInterceptor } from '../common/interceptors/metrics.interceptor';
import { validate } from '../config/validation';
import { ConsentModule } from '../consent/consent.module';
import { ContentSourcesModule } from '../content-sources/content-sources.module';
import { ConversationModule } from '../conversations/conversation.module';
import { CustomApiModule } from '../custom-api/custom-api.module';
import { DeploymentRouteModule } from '../deployment-route/deployment-route.module';
import { DeploymentsModule } from '../deployments/deployments.module';
import { DialAnalyticsModule } from '../dial/dial-analytics.module';
import { DialCoreModule } from '../dial/dial-core.module';
import { ExternalServicesModule } from '../external-services/external-services.module';
import { FilesModule } from '../files/files.module';
import { HealthController } from '../health/health.controller';
import { MetadataGenerationModule } from '../metadata-generation/metadata-generation.module';
import { ModelsModule } from '../models/models.module';
import { OfflineCredentialsModule } from '../offline-credentials/offline-credentials.module';
import { OrgUnitsModule } from '../org-units/org-units.module';
import { ProjectsModule } from '../projects/projects.module';
import { PromptModule } from '../prompts/prompt.module';
import { PublishModule } from '../publish/publish.module';
import { RateModule } from '../rate/rate.module';
import { ScheduledTasksModule } from '../scheduled-tasks/scheduled-tasks.module';
import { ShareModule } from '../share/share.module';
import { SkillsModule } from '../skills/skills.module';
import { TelemetryShutdownService } from '../telemetry/telemetry-shutdown.service';
import { TextRefinementModule } from '../text-refinement/text-refinement.module';
import { ThemesModule } from '../themes/themes.module';
import { ToolsetsModule } from '../toolsets/toolsets.module';
import { TranscriptionModule } from '../transcription/transcription.module';
import { UsageHistoryModule } from '../usage-history/usage-history.module';
import { UserBudgetsModule } from '../user-budgets/user-budgets.module';
import { UserConfigModule } from '../user-config/user-config.module';
import { AppController } from './app.controller';
import { createAppCacheOptions } from './cache.config';

@Module({
  imports: [
    AuthModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
      validate,
    }),
    CacheModule.registerAsync({
      isGlobal: true,
      useFactory: createAppCacheOptions,
    }),
    DialCoreModule,
    DialAnalyticsModule,
    AppConfigModule,
    ApplicationSchemasModule,
    OrgUnitsModule,
    ApplicationsModule,
    DeploymentsModule,
    UsageHistoryModule,
    UserBudgetsModule,
    ModelsModule,
    ToolsetsModule,
    ChatModule,
    ClientChannelModule,
    ConsentModule,
    ExternalServicesModule,
    ConversationModule,
    PromptModule,
    UserConfigModule,
    FilesModule,
    RateModule,
    TranscriptionModule,
    ThemesModule,
    CelebrationsModule,
    ShareModule,
    PublishModule,
    ScheduledTasksModule,
    ProjectsModule,
    OfflineCredentialsModule,
    SkillsModule,
    TextRefinementModule,
    MetadataGenerationModule,
    CustomApiModule,
    ContentSourcesModule,
    DeploymentRouteModule,
  ],
  controllers: [AppController, HealthController],
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: MetricsInterceptor,
    },
    TelemetryShutdownService,
  ],
})
export class AppModule {}
