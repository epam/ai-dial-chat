import {
  INestApplication,
  ServiceUnavailableException,
  UnauthorizedException,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolsetFoldersController } from '../toolset-folders.controller';
import { ToolsetsService } from '../toolsets.service';

const TEST_USER = {
  sub: 'user-123',
  at: 'test-access-token',
  bucket: 'user-bucket',
};

const buildApp = async (service: unknown): Promise<INestApplication> => {
  const module: TestingModule = await Test.createTestingModule({
    controllers: [ToolsetFoldersController],
    providers: [{ provide: ToolsetsService, useValue: service }],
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
  return app;
};

describe('ToolsetFoldersController (integration)', () => {
  let app: INestApplication;
  let service: { listToolsetFolders: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = {
      listToolsetFolders: vi
        .fn()
        .mockResolvedValue({ folders: [{ name: 'Search', path: 'Search' }] }),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  describe('GET /api/v1/toolset-folders', () => {
    it('returns the root folder listing when no path is given', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/toolset-folders')
        .expect(200);

      expect(res.body).toEqual({
        folders: [{ name: 'Search', path: 'Search' }],
      });
      expect(service.listToolsetFolders).toHaveBeenCalledWith(TEST_USER.at, '');
    });

    it('lists the folders under a nested path', async () => {
      service.listToolsetFolders.mockResolvedValue({
        folders: [{ name: 'Web', path: 'Search/Web' }],
      });

      const res = await request(app.getHttpServer())
        .get('/api/v1/toolset-folders')
        .query({ path: 'Search' })
        .expect(200);

      expect(res.body).toEqual({
        folders: [{ name: 'Web', path: 'Search/Web' }],
      });
      expect(service.listToolsetFolders).toHaveBeenCalledWith(
        TEST_USER.at,
        'Search',
      );
    });

    it('returns 400 for a traversal path without calling the service', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/toolset-folders')
        .query({ path: '../other' })
        .expect(400);

      expect(service.listToolsetFolders).not.toHaveBeenCalled();
    });

    it('no longer serves the folder listing at /api/v1/toolsets/folders', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/toolsets/folders')
        .expect(404);

      expect(service.listToolsetFolders).not.toHaveBeenCalled();
    });

    it('returns 401 when the service rejects the session', async () => {
      service.listToolsetFolders.mockRejectedValue(new UnauthorizedException());

      await request(app.getHttpServer())
        .get('/api/v1/toolset-folders')
        .expect(401);
    });

    it('returns 503 when DIAL Core is unavailable', async () => {
      service.listToolsetFolders.mockRejectedValue(
        new ServiceUnavailableException(),
      );

      await request(app.getHttpServer())
        .get('/api/v1/toolset-folders')
        .expect(503);
    });
  });
});
