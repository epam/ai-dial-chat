import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminRoleService } from './admin-role.service';
import { AuthController } from './auth.controller';
import { BucketService } from './bucket/bucket.service';
import { AuthCallbackService } from './callback/auth-callback.service';
import { GenerationCredentialsService } from './credentials/generation-credentials.service';
import { CsrfGuard } from './csrf/csrf.guard';
import { KeysService } from './keys/keys.service';
import { AuthLoginService } from './login/auth-login.service';
import { AuthLogoutService } from './logout/auth-logout.service';
import { ProviderRegistryService } from './providers/provider-registry.service';
import { RefreshService } from './refresh/refresh.service';
import { OptionalSessionGuard } from './session/optional-session.guard';
import { SessionGuard } from './session/session.guard';
import { SessionService } from './session/session.service';
import { AnonymousStrategy } from './strategies/anonymous.strategy';
import { AUTH_STRATEGIES } from './strategies/auth-strategies.token';
import { CookieSessionStrategy } from './strategies/cookie-session.strategy';
import { HeaderTokenStrategy } from './strategies/header-token.strategy';
import { UserRolesService } from './user-roles.service';

@Module({
  controllers: [AuthController],
  providers: [
    GenerationCredentialsService,
    KeysService,
    OptionalSessionGuard,
    SessionService,
    RefreshService,
    ProviderRegistryService,
    UserRolesService,
    AdminRoleService,
    BucketService,
    AuthLoginService,
    AuthCallbackService,
    AuthLogoutService,
    HeaderTokenStrategy,
    CookieSessionStrategy,
    AnonymousStrategy,
    {
      provide: AUTH_STRATEGIES,
      /* Anonymous goes last: it claims only what no credential claimed. */
      useFactory: (
        headerStrategy: HeaderTokenStrategy,
        cookieStrategy: CookieSessionStrategy,
        anonymousStrategy: AnonymousStrategy,
      ) => [headerStrategy, cookieStrategy, anonymousStrategy],
      inject: [HeaderTokenStrategy, CookieSessionStrategy, AnonymousStrategy],
    },
    {
      provide: APP_GUARD,
      useClass: SessionGuard,
    },
    {
      provide: APP_GUARD,
      useClass: CsrfGuard,
    },
  ],
  exports: [
    BucketService,
    GenerationCredentialsService,
    OptionalSessionGuard,
    SessionService,
    KeysService,
    AUTH_STRATEGIES,
    UserRolesService,
    AdminRoleService,
  ],
})
export class AuthModule {}
