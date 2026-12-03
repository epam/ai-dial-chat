import {
  BadGatewayException,
  type CanActivate,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeatureFlagsService } from '../../app-config/feature-flags/feature-flags.service';
import { FeatureKey } from '../../app-config/feature-flags/feature-key.enum';
import { FeatureGuard } from '../../app-config/feature-flags/feature.guard';
import { UserRolesService } from '../../auth/user-roles.service';
import { PublishRulesController } from '../publish-rules.controller';
import { PublishRulesService } from '../publish-rules.service';

const TEST_USER = {
  sub: 'user-123',
  at: 'test-access-token',
  claims: { name: 'Test User' },
};

/** Stands in for the global session guard rejecting a call with no session. */
class RejectingSessionGuard implements CanActivate {
  canActivate(): boolean {
    throw new UnauthorizedException();
  }
}

async function buildApp(
  service: unknown,
  isEnabled: ReturnType<typeof vi.fn>,
  { hasSession = true } = {},
): Promise<INestApplication> {
  const module: TestingModule = await Test.createTestingModule({
    controllers: [PublishRulesController],
    providers: [
      { provide: PublishRulesService, useValue: service },
      FeatureGuard,
      { provide: FeatureFlagsService, useValue: { isEnabled } },
      { provide: UserRolesService, useValue: { getRoles: () => [] } },
      ...(hasSession
        ? []
        : [{ provide: APP_GUARD, useClass: RejectingSessionGuard }]),
    ],
  }).compile();

  const app = module.createNestApplication();
  app.use(
    (
      req: Express.Request & { user?: unknown },
      _res: unknown,
      next: () => void,
    ) => {
      req.user = TEST_USER;
      next();
    },
  );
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
  await app.listen(0, '127.0.0.1');
  return app;
}

describe('PublishRulesController (integration)', () => {
  let app: INestApplication;
  let service: { getRules: ReturnType<typeof vi.fn> };
  let isOrgUnitsEnabled: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    service = { getRules: vi.fn().mockResolvedValue([]) };
    isOrgUnitsEnabled = vi.fn().mockResolvedValue(false);
    app = await buildApp(service, isOrgUnitsEnabled);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  describe('GET /api/v1/publish/rules', () => {
    it('delegates to the service and returns 200 with the rules', async () => {
      const rules = [
        { source: 'role', function: 'CONTAIN', targets: ['engineering'] },
      ];
      service.getRules.mockResolvedValue(rules);

      const res = await request(app.getHttpServer())
        .get('/api/v1/publish/rules')
        .query({ folderPath: 'Organization/Data Science' })
        .expect(200);

      expect(res.body).toEqual({ rules });
      expect(service.getRules).toHaveBeenCalledWith(
        TEST_USER.at,
        'Organization/Data Science',
      );
    });

    it('answers 403 without calling the service while org units are enabled', async () => {
      isOrgUnitsEnabled.mockResolvedValue(true);

      await request(app.getHttpServer())
        .get('/api/v1/publish/rules')
        .query({ folderPath: 'Organization' })
        .expect(403);

      expect(isOrgUnitsEnabled).toHaveBeenCalledWith(
        FeatureKey.OrgUnitsEnabled,
        expect.objectContaining({ userId: TEST_USER.sub }),
      );
      expect(service.getRules).not.toHaveBeenCalled();
    });

    it('answers 401 without calling the service when there is no session', async () => {
      const anonymousApp = await buildApp(service, isOrgUnitsEnabled, {
        hasSession: false,
      });

      await request(anonymousApp.getHttpServer())
        .get('/api/v1/publish/rules')
        .query({ folderPath: 'Organization' })
        .expect(401);

      expect(service.getRules).not.toHaveBeenCalled();
      await anonymousApp.close();
    });

    it('returns 200 with an empty array when the folder has no rules', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/publish/rules')
        .query({ folderPath: 'Organization/Empty Folder' })
        .expect(200);

      expect(res.body).toEqual({ rules: [] });
    });

    it('returns 400 when folderPath is missing', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/publish/rules')
        .expect(400);

      expect(service.getRules).not.toHaveBeenCalled();
    });

    it('returns 400 when folderPath contains a path traversal attempt', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/publish/rules')
        .query({ folderPath: '../etc/passwd' })
        .expect(400);

      expect(service.getRules).not.toHaveBeenCalled();
    });

    it('returns 502 when the service throws BadGatewayException', async () => {
      service.getRules.mockRejectedValue(new BadGatewayException());
      await request(app.getHttpServer())
        .get('/api/v1/publish/rules')
        .query({ folderPath: 'Organization/Data Science' })
        .expect(502);
    });
  });
});
