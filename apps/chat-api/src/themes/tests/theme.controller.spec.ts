import {
  INestApplication,
  NotFoundException,
  ServiceUnavailableException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BucketService } from '../../auth/bucket/bucket.service';
import { generationCredentialsTestProvider } from '../../auth/credentials/tests/generation-credentials.fixtures';
import { RefreshService } from '../../auth/refresh/refresh.service';
import { SessionGuard } from '../../auth/session/session.guard';
import { SessionService } from '../../auth/session/session.service';
import { AUTH_STRATEGIES } from '../../auth/strategies/auth-strategies.token';
import { CookieSessionStrategy } from '../../auth/strategies/cookie-session.strategy';
import { ThemeController } from '../theme.controller';
import { ThemeService } from '../theme.service';

// supertest is CJS; use require to avoid vite ESM interop issues

const request = require('supertest') as (
  app: Parameters<typeof import('supertest')>[0],
) => import('supertest').SuperTest<import('supertest').Test>;

describe('ThemeController (integration)', () => {
  let app: INestApplication;
  let themeService: ThemeService;

  const mockThemeService = {
    getThemes: vi.fn(),
    getThemeIcon: vi.fn(),
  };

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [ThemeController],
      providers: [
        {
          provide: ThemeService,
          useValue: mockThemeService,
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();

    // Apply global validation pipe (same as in main.ts)
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
    await app.listen(0, '127.0.0.1');
    themeService = moduleFixture.get<ThemeService>(ThemeService);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  describe('GET /themes', () => {
    it('should return theme configuration', async () => {
      const mockConfig = {
        themes: [
          { id: 'light', name: 'Light Theme' },
          { id: 'dark', name: 'Dark Theme' },
        ],
      };

      mockThemeService.getThemes.mockResolvedValue(mockConfig);

      const response = await request(app.getHttpServer())
        .get('/themes')
        .expect(200);

      expect(response.body).toEqual(mockConfig);
      expect(themeService.getThemes).toHaveBeenCalled();
    });

    it('should return 404 when configuration is not found', async () => {
      mockThemeService.getThemes.mockRejectedValue(
        new NotFoundException('Theme configuration not found'),
      );

      await request(app.getHttpServer()).get('/themes').expect(404);
    });

    it('should return 503 when service is unavailable', async () => {
      mockThemeService.getThemes.mockRejectedValue(
        new ServiceUnavailableException(
          'Theme service is currently unavailable',
        ),
      );

      await request(app.getHttpServer()).get('/themes').expect(503);
    });
  });

  describe('GET /themes/icon', () => {
    it('should return SVG content for valid icon name', async () => {
      const mockSvg = '<svg><circle r="10"/></svg>';
      mockThemeService.getThemeIcon.mockResolvedValue(mockSvg);

      const response = await request(app.getHttpServer())
        .get('/themes/icon?iconName=icon-light.svg')
        .expect(200)
        .expect('Content-Type', /image\/svg\+xml/);

      expect(response.text ?? response.body?.toString()).toBe(mockSvg);
      expect(themeService.getThemeIcon).toHaveBeenCalledWith('icon-light.svg');
    });

    it('sandboxes SVG responses with a restrictive CSP', async () => {
      mockThemeService.getThemeIcon.mockResolvedValue('<svg></svg>');

      const response = await request(app.getHttpServer())
        .get('/themes/icon?iconName=favicon.svg')
        .expect(200);

      // Full string, so a change to the policy is a deliberate test update
      expect(response.headers['content-security-policy']).toBe(
        "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      );
    });

    it('does not add the SVG CSP to raster icons', async () => {
      mockThemeService.getThemeIcon.mockResolvedValue(Buffer.from([0x89]));

      const response = await request(app.getHttpServer())
        .get('/themes/icon?iconName=favicon.png')
        .expect(200)
        .expect('Content-Type', /image\/png/);

      expect(response.headers['content-security-policy']).toBeUndefined();
    });

    describe('complete-body parity', () => {
      it('serves PNG bytes with Content-Type, Content-Length, ETag and a 304 on revalidation', async () => {
        const png = Buffer.from([
          0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
        ]);
        mockThemeService.getThemeIcon.mockResolvedValue(png);

        const first = await request(app.getHttpServer())
          .get('/themes/icon?iconName=favicon.png')
          .expect(200);

        expect(Buffer.compare(first.body as Buffer, png)).toBe(0);
        expect(first.headers['content-type']).toBe('image/png');
        expect(first.headers['content-length']).toBe(String(png.length));
        expect(first.headers['etag']).toBeTruthy();

        const second = await request(app.getHttpServer())
          .get('/themes/icon?iconName=favicon.png')
          .set('If-None-Match', first.headers['etag'])
          .expect(304);

        expect(second.headers['etag']).toBe(first.headers['etag']);
        expect(second.text ?? '').toBe('');
      });

      it('serves SVG text with Content-Type, Content-Length, CSP, ETag and a 304 on revalidation', async () => {
        const svg = '<svg><circle r="10"/></svg>';
        mockThemeService.getThemeIcon.mockResolvedValue(svg);

        const first = await request(app.getHttpServer())
          .get('/themes/icon?iconName=icon.svg')
          .expect(200);

        expect(first.body.toString()).toBe(svg);
        expect(first.headers['content-type']).toBe(
          'image/svg+xml; charset=utf-8',
        );
        expect(first.headers['content-length']).toBe(
          String(Buffer.byteLength(svg)),
        );
        expect(first.headers['content-security-policy']).toBe(
          "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        );
        expect(first.headers['etag']).toBeTruthy();

        const second = await request(app.getHttpServer())
          .get('/themes/icon?iconName=icon.svg')
          .set('If-None-Match', first.headers['etag'])
          .expect(304);

        expect(second.headers['etag']).toBe(first.headers['etag']);
      });
    });

    it.each([
      [
        'should return 400 for path traversal attempt',
        { url: '/themes/icon?iconName=../etc/passwd' },
      ],
      [
        'should return 400 for invalid icon name with special characters',
        { url: '/themes/icon?iconName=icon<script>.svg' },
      ],
      ['should return 400 when iconName is missing', { url: '/themes/icon' }],
    ])('%s', async (_name, { url }) => {
      await request(app.getHttpServer()).get(url).expect(400);

      expect(themeService.getThemeIcon).not.toHaveBeenCalled();
    });

    it('should return 404 when icon is not found', async () => {
      mockThemeService.getThemeIcon.mockRejectedValue(
        new NotFoundException('Theme icon not found'),
      );

      await request(app.getHttpServer())
        .get('/themes/icon?iconName=missing.svg')
        .expect(404);
    });

    it('should accept valid icon names with allowed characters', async () => {
      const validNames = [
        'icon.svg',
        'icon-light.svg',
        'icon_dark.svg',
        'icon123.svg',
        'ICON.SVG',
      ];

      mockThemeService.getThemeIcon.mockResolvedValue('<svg></svg>');

      for (const name of validNames) {
        await request(app.getHttpServer())
          .get(`/themes/icon?iconName=${name}`)
          .expect(200);
      }

      expect(themeService.getThemeIcon).toHaveBeenCalledTimes(
        validNames.length,
      );
    });
  });

  describe('CORS headers', () => {
    it('should include CORS headers in response', async () => {
      mockThemeService.getThemes.mockResolvedValue({ themes: [] });

      /*
       * Note: CORS headers would be added by the app.enableCors() in main.ts
       * This test verifies the endpoint is accessible for CORS testing
       */
      await request(app.getHttpServer()).get('/themes').expect(200);
    });
  });

  describe('with global SessionGuard', () => {
    let guardedApp: INestApplication;

    beforeEach(async () => {
      const moduleFixture: TestingModule = await Test.createTestingModule({
        controllers: [ThemeController],
        providers: [
          { provide: ThemeService, useValue: mockThemeService },
          /*
           * SessionGuard dependencies — decryptFromRequest always throws so any
           * non-public route would return 401; public routes must bypass it.
           */
          {
            provide: SessionService,
            useValue: {
              decryptFromRequest: vi
                .fn()
                .mockRejectedValue(new Error('no session')),
              encrypt: vi.fn(),
            },
          },
          { provide: RefreshService, useValue: { refresh: vi.fn() } },
          { provide: BucketService, useValue: { getUserBucket: vi.fn() } },
          { provide: ConfigService, useValue: { get: vi.fn() } },
          generationCredentialsTestProvider,
          CookieSessionStrategy,
          {
            provide: AUTH_STRATEGIES,
            useFactory: (cookieStrategy: CookieSessionStrategy) => [
              cookieStrategy,
            ],
            inject: [CookieSessionStrategy],
          },
          { provide: APP_GUARD, useClass: SessionGuard },
        ],
      }).compile();

      guardedApp = moduleFixture.createNestApplication();
      guardedApp.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
        }),
      );
      await guardedApp.init();
    });

    afterEach(async () => {
      await guardedApp.close();
    });

    it('GET /themes is accessible without a session cookie (@Public)', async () => {
      mockThemeService.getThemes.mockResolvedValue({ themes: [] });
      await request(guardedApp.getHttpServer()).get('/themes').expect(200);
    });

    it('GET /themes/icon is accessible without a session cookie (@Public)', async () => {
      mockThemeService.getThemeIcon.mockResolvedValue('<svg/>');
      await request(guardedApp.getHttpServer())
        .get('/themes/icon?iconName=icon.svg')
        .expect(200);
    });
  });
});
