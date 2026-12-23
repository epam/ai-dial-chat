import { CacheModule } from '@nestjs/cache-manager';
import {
  Global,
  INestApplication,
  Module,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { createAppCacheOptions } from '../../app/cache.config';
import { BucketService } from '../../auth/bucket/bucket.service';
import { generationCredentialsTestProvider } from '../../auth/credentials/tests/generation-credentials.fixtures';
import { RefreshService } from '../../auth/refresh/refresh.service';
import { SessionGuard } from '../../auth/session/session.guard';
import { SessionService } from '../../auth/session/session.service';
import { AUTH_STRATEGIES } from '../../auth/strategies/auth-strategies.token';
import { CookieSessionStrategy } from '../../auth/strategies/cookie-session.strategy';
import { ThemesModule } from '../themes.module';

// supertest is CJS; use require to avoid vite ESM interop issues

export const request = require('supertest') as (
  app: Parameters<typeof import('supertest')>[0],
) => import('supertest').SuperTest<import('supertest').Test>;

export const THEMES_URL = 'https://themes.example.com';

const configValues: Record<string, unknown> = {
  THEMES_CONFIG_URL: THEMES_URL,
  THEMES_SERVICE_TIMEOUT_MS: 5000,
};

/* Stands in for the global ConfigModule that AppModule registers. */
@Global()
@Module({
  providers: [
    {
      provide: ConfigService,
      useValue: { get: (key: string) => configValues[key] },
    },
  ],
  exports: [ConfigService],
})
class TestConfigModule {}

/*
 * SessionGuard dependencies: decryptFromRequest always throws, so any
 * non-public route would return 401; public routes must bypass it.
 */
const sessionGuardProviders = [
  {
    provide: SessionService,
    useValue: {
      decryptFromRequest: vi.fn().mockRejectedValue(new Error('no session')),
      encrypt: vi.fn(),
    },
  },
  { provide: RefreshService, useValue: { refresh: vi.fn() } },
  { provide: BucketService, useValue: { getUserBucket: vi.fn() } },
  generationCredentialsTestProvider,
  CookieSessionStrategy,
  {
    provide: AUTH_STRATEGIES,
    useFactory: (cookieStrategy: CookieSessionStrategy) => [cookieStrategy],
    inject: [CookieSessionStrategy],
  },
  { provide: APP_GUARD, useClass: SessionGuard },
];

export const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/**
 * Boots the real `ThemesModule` over the production cache store, with URI
 * versioning, the global validation pipe and the global `SessionGuard`, as
 * `bootstrap.ts` wires them. `fetch` must already be stubbed.
 */
export const createThemesTestApp = async (): Promise<INestApplication> => {
  const moduleFixture = await Test.createTestingModule({
    imports: [
      TestConfigModule,
      CacheModule.register({ ...createAppCacheOptions(), isGlobal: true }),
      ThemesModule,
    ],
    providers: sessionGuardProviders,
  }).compile();

  const app = moduleFixture.createNestApplication();
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();
  return app;
};
