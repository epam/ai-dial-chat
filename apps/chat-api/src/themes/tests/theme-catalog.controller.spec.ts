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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppCacheOptions } from '../../app/cache.config';
import { BucketService } from '../../auth/bucket/bucket.service';
import { generationCredentialsTestProvider } from '../../auth/credentials/tests/generation-credentials.fixtures';
import { RefreshService } from '../../auth/refresh/refresh.service';
import { SessionGuard } from '../../auth/session/session.guard';
import { SessionService } from '../../auth/session/session.service';
import { AUTH_STRATEGIES } from '../../auth/strategies/auth-strategies.token';
import { CookieSessionStrategy } from '../../auth/strategies/cookie-session.strategy';
import { ThemesModule } from '../themes.module';
import {
  EXPECTED_LEGACY_CATALOG,
  readLegacyThemeConfig,
} from './theme-catalog.fixtures';

// supertest is CJS; use require to avoid vite ESM interop issues

const request = require('supertest') as (
  app: Parameters<typeof import('supertest')>[0],
) => import('supertest').SuperTest<import('supertest').Test>;

const THEMES_URL = 'https://themes.example.com';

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

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('ThemeCatalogController (integration)', () => {
  let app: INestApplication;
  let fetchMock: ReturnType<typeof vi.fn>;

  /* The real ThemesModule over the production cache store, as main.ts wires it. */
  beforeEach(async () => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const moduleFixture = await Test.createTestingModule({
      imports: [
        TestConfigModule,
        CacheModule.register({ ...createAppCacheOptions(), isGlobal: true }),
        ThemesModule,
      ],
      providers: sessionGuardProviders,
    }).compile();

    app = moduleFixture.createNestApplication();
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
  });

  afterEach(async () => {
    await app.close();
    vi.unstubAllGlobals();
  });

  describe('GET /api/v1/themes', () => {
    it('returns the canonical catalog with a 5-minute public cache header', async () => {
      fetchMock.mockResolvedValue(jsonResponse(readLegacyThemeConfig()));

      const response = await request(app.getHttpServer())
        .get('/api/v1/themes')
        .expect(200);

      expect(response.body).toEqual(EXPECTED_LEGACY_CATALOG);
      expect(response.headers['cache-control']).toBe('public, max-age=300');
      expect(fetchMock).toHaveBeenCalledWith(
        `${THEMES_URL}/config.json`,
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });

    it('is reachable without a session cookie under the global SessionGuard', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ themes: [] }));

      await request(app.getHttpServer()).get('/api/v1/themes').expect(200);
    });

    it('ignores an unknown query parameter', async () => {
      fetchMock.mockResolvedValue(jsonResponse(readLegacyThemeConfig()));

      const response = await request(app.getHttpServer())
        .get('/api/v1/themes?foo=bar')
        .expect(200);

      expect(response.body).toEqual(EXPECTED_LEGACY_CATALOG);
    });

    it('returns 404 when the themes host has no config.json', async () => {
      fetchMock.mockResolvedValue(jsonResponse({}, 404));

      const response = await request(app.getHttpServer())
        .get('/api/v1/themes')
        .expect(404);

      expect(response.body).toEqual({
        statusCode: 404,
        message: 'Theme configuration not found',
        error: 'Not Found',
      });
    });

    it('returns 502 when the themes host answers with an error status', async () => {
      fetchMock.mockResolvedValue(jsonResponse({}, 500));

      await request(app.getHttpServer()).get('/api/v1/themes').expect(502);
    });

    it('returns 502 for a catalog whose themes is not an array, while the legacy endpoint still serves it', async () => {
      const document = { themes: {}, images: {} };
      fetchMock.mockResolvedValue(jsonResponse(document));

      const response = await request(app.getHttpServer())
        .get('/api/v1/themes')
        .expect(502);
      expect(response.body.message).toBe(
        'Theme configuration has an invalid structure',
      );

      const legacy = await request(app.getHttpServer())
        .get('/api/themes')
        .expect(200);
      expect(legacy.body).toEqual(document);
    });

    it('returns 503 when the themes host times out', async () => {
      fetchMock.mockRejectedValue(
        Object.assign(new Error('Aborted'), { name: 'AbortError' }),
      );

      const response = await request(app.getHttpServer())
        .get('/api/v1/themes')
        .expect(503);

      expect(response.body).toEqual({
        statusCode: 503,
        message: 'Theme service request timed out',
        error: 'Service Unavailable',
      });
    });

    it('returns 503 without the upstream URL when the themes host refuses the connection', async () => {
      fetchMock.mockRejectedValue(new TypeError('fetch failed'));

      const response = await request(app.getHttpServer())
        .get('/api/v1/themes')
        .expect(503);

      expect(response.body.message).toBe(
        'Theme service is currently unavailable',
      );
      expect(JSON.stringify(response.body)).not.toContain(THEMES_URL);
    });
  });

  it('serves no versioned icon route', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/themes/icon?iconName=icon.svg')
      .expect(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe('legacy parity', () => {
    it('serves the legacy document unchanged before and after a catalog request, from one upstream fetch', async () => {
      fetchMock.mockResolvedValue(jsonResponse(readLegacyThemeConfig()));
      const server = app.getHttpServer();

      const before = await request(server).get('/api/themes').expect(200);
      await request(server).get('/api/v1/themes').expect(200);
      const after = await request(server).get('/api/themes').expect(200);

      expect(before.body).toEqual(readLegacyThemeConfig());
      expect(after.text).toBe(before.text);
      expect(after.headers['cache-control']).toBe('public, max-age=300');
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    it('keeps the dropped keys in the legacy response', async () => {
      fetchMock.mockResolvedValue(jsonResponse(readLegacyThemeConfig()));
      const server = app.getHttpServer();

      const catalog = await request(server).get('/api/v1/themes').expect(200);
      const legacy = await request(server).get('/api/themes').expect(200);

      expect(catalog.body.images).not.toHaveProperty('modelGardenLogoDark');
      expect(catalog.body.images).not.toHaveProperty('model-garden-logo-dark');
      expect(legacy.body.images).toMatchObject({
        'model-garden-logo-light': 'model-garden-logo-light.svg',
        'model-garden-logo-dark': 'model-garden-logo-dark.svg',
        'model-garden-favicon': 'model-garden-favicon.png',
        'admin-logo': 'admin-logo.svg',
      });
      expect(legacy.body.themes[0]).toHaveProperty('topicColors');
    });
  });
});
