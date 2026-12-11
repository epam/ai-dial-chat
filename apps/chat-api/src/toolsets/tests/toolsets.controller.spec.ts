import {
  ConflictException,
  INestApplication,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ResourceIdentityKind,
  ResourceIdentityTab,
  buildResourceNameConflict,
} from '../../common/utils/resource-identity';
import type {
  DialToolsetDto,
  DialToolsetListResponseDto,
} from '../../openapi/openapi-response.dto';
import { ToolsetsController } from '../toolsets.controller';
import { ToolsetsService } from '../toolsets.service';

const mockToolset: DialToolsetDto = {
  id: 'my-toolset',
  toolset: 'my-toolset',
  object: 'toolset',
};
const mockList: DialToolsetListResponseDto = { data: [mockToolset] };

const TEST_USER = {
  sub: 'user-123',
  at: 'test-access-token',
  bucket: 'user-bucket',
};

async function buildApp(
  service: unknown,
  injectUser = true,
): Promise<INestApplication> {
  const module: TestingModule = await Test.createTestingModule({
    controllers: [ToolsetsController],
    providers: [{ provide: ToolsetsService, useValue: service }],
  }).compile();

  const app = module.createNestApplication();
  if (injectUser) {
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
  }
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

describe('ToolsetsController (integration)', () => {
  let app: INestApplication;
  let service: {
    listToolsets: ReturnType<typeof vi.fn>;
    getToolset: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      listToolsets: vi.fn().mockResolvedValue(mockList),
      getToolset: vi.fn().mockResolvedValue(mockToolset),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  describe('GET /api/v1/toolsets', () => {
    it('returns 200 with { data: [...] } for authenticated user', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/toolsets')
        .expect(200);

      expect(res.body).toEqual(mockList);
      expect(service.listToolsets).toHaveBeenCalledWith(
        TEST_USER.sub,
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 401 when service throws UnauthorizedException', async () => {
      service.listToolsets.mockRejectedValue(new UnauthorizedException());
      await request(app.getHttpServer()).get('/api/v1/toolsets').expect(401);
    });

    it('returns 503 when service throws ServiceUnavailableException', async () => {
      service.listToolsets.mockRejectedValue(new ServiceUnavailableException());
      await request(app.getHttpServer()).get('/api/v1/toolsets').expect(503);
    });
  });

  describe('GET /api/v1/toolsets/:toolsetName', () => {
    it('returns 200 with a DialToolset for a valid toolset name', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/toolsets/my-toolset')
        .expect(200);

      expect(res.body).toEqual(mockToolset);
      expect(service.getToolset).toHaveBeenCalledWith(
        TEST_USER.sub,
        TEST_USER.at,
        TEST_USER.bucket,
        'my-toolset',
      );
    });

    it.each([
      [
        'returns 400 for a toolset name with a forbidden character (%7B)',
        { url: '/api/v1/toolsets/bad%7Btoolset', status: 400 },
      ],
      [
        'returns 400 for a toolset name with a null byte (%00)',
        { url: '/api/v1/toolsets/bad%00toolset', status: 400 },
      ],
      [
        'accepts dotted toolset names',
        { url: '/api/v1/toolsets/folder.toolset-v1', status: 200 },
      ],
      [
        'accepts namespaced toolset names with @ and :',
        { url: '/api/v1/toolsets/@org%2Ftoolset:tag', status: 200 },
      ],
    ])('%s', async (_name, { url, status }) => {
      await request(app.getHttpServer()).get(url).expect(status);
    });

    it('returns 400 for a percent-encoded path-traversal payload, without calling the service', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/toolsets/..%2Fetc%2Fpasswd')
        .expect(400);
      expect(service.getToolset).not.toHaveBeenCalled();
    });

    it('returns 400 for a double-encoded path-traversal payload, without calling the service', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/toolsets/..%252Fetc%252Fpasswd')
        .expect(400);
      expect(service.getToolset).not.toHaveBeenCalled();
    });

    it('returns 404 when service throws NotFoundException', async () => {
      service.getToolset.mockRejectedValue(
        new NotFoundException('Toolset not found'),
      );
      await request(app.getHttpServer())
        .get('/api/v1/toolsets/unknown-toolset')
        .expect(404);
    });

    it('returns 401 when service throws UnauthorizedException', async () => {
      service.getToolset.mockRejectedValue(new UnauthorizedException());
      await request(app.getHttpServer())
        .get('/api/v1/toolsets/my-toolset')
        .expect(401);
    });

    it('accepts a percent-encoded custom-toolset path (bucket/path segments)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/toolsets/toolsets%2Fbucket%2Ffolder%2Ftoolset-name')
        .expect(200);

      expect(res.body).toEqual(mockToolset);
      expect(service.getToolset).toHaveBeenCalledWith(
        TEST_USER.sub,
        TEST_USER.at,
        TEST_USER.bucket,
        'toolsets/bucket/folder/toolset-name',
      );
    });
  });
});

const validBody = {
  name: 'My toolset',
  endpoint: 'https://my-toolset.example.com/mcp',
  transport: 'HTTP',
  authSettings: { authenticationType: 'NONE' },
};

describe('ToolsetsController — write operations (integration)', () => {
  let app: INestApplication;
  let service: {
    createToolset: ReturnType<typeof vi.fn>;
    updateToolset: ReturnType<typeof vi.fn>;
    deleteToolset: ReturnType<typeof vi.fn>;
    loginToolset: ReturnType<typeof vi.fn>;
    logoutToolset: ReturnType<typeof vi.fn>;
    repairToolset: ReturnType<typeof vi.fn>;
    listToolsetFolders: ReturnType<typeof vi.fn>;
    moveToolset: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      listToolsetFolders: vi
        .fn()
        .mockResolvedValue({ folders: [{ name: 'Search', path: 'Search' }] }),
      moveToolset: vi
        .fn()
        .mockResolvedValue({ id: 'toolsets/b/Search/my__0.0.1' }),
      createToolset: vi.fn().mockResolvedValue({ id: 'toolsets/b/my__0.0.1' }),
      updateToolset: vi.fn().mockResolvedValue({ id: 'my-toolset' }),
      deleteToolset: vi.fn().mockResolvedValue(undefined),
      loginToolset: vi.fn().mockResolvedValue(undefined),
      logoutToolset: vi.fn().mockResolvedValue(undefined),
      repairToolset: vi.fn().mockResolvedValue(undefined),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  describe('POST /api/v1/toolsets', () => {
    it('returns 201 with the created id for a valid body', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/toolsets')
        .send(validBody)
        .expect(201);
      expect(res.body).toEqual({ id: 'toolsets/b/my__0.0.1' });
      expect(service.createToolset).toHaveBeenCalledWith(
        TEST_USER.sub,
        TEST_USER.at,
        expect.objectContaining({ name: 'My toolset' }),
      );
    });

    it('returns 400 when a required field is missing', async () => {
      const { endpoint: _omitted, ...noEndpoint } = validBody;
      await request(app.getHttpServer())
        .post('/api/v1/toolsets')
        .send(noEndpoint)
        .expect(400);
      expect(service.createToolset).not.toHaveBeenCalled();
    });

    it('returns 400 for an invalid endpoint protocol', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/toolsets')
        .send({ ...validBody, endpoint: 'ftp://nope' })
        .expect(400);
    });

    it('returns 400 when authSettings is omitted, and does not call the service', async () => {
      const { authSettings: _omitted, ...noAuthSettings } = validBody;
      await request(app.getHttpServer())
        .post('/api/v1/toolsets')
        .send(noAuthSettings)
        .expect(400);
      expect(service.createToolset).not.toHaveBeenCalled();
    });

    it('returns 400 for an unknown extra property (forbidNonWhitelisted)', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/toolsets')
        .send({ ...validBody, hacker: 'x' })
        .expect(400);
    });
  });

  describe('POST /api/v1/toolsets — folder and create-only', () => {
    it('forwards folderPath and createOnly to the service', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/toolsets')
        .send({ ...validBody, folderPath: 'Search', createOnly: true })
        .expect(201);
      expect(service.createToolset).toHaveBeenCalledWith(
        TEST_USER.sub,
        TEST_USER.at,
        expect.objectContaining({ folderPath: 'Search', createOnly: true }),
      );
    });

    it('answers 409 with the name-taken code when the service rejects a duplicate identity', async () => {
      service.createToolset.mockRejectedValue(
        buildResourceNameConflict(
          {
            id: 'applications/b/search__1.0.0',
            kind: ResourceIdentityKind.Application,
          },
          [ResourceIdentityTab.Toolsets],
        ),
      );

      const response = await request(app.getHttpServer())
        .post('/api/v1/toolsets')
        .send({ ...validBody, createOnly: true })
        .expect(409);

      expect(response.body).toMatchObject({
        statusCode: 409,
        code: 'name-taken-toolset',
      });
    });

    it('answers 409 without a code when every candidate path is taken', async () => {
      service.createToolset.mockRejectedValue(
        new ConflictException('Toolset version already exists'),
      );

      const response = await request(app.getHttpServer())
        .post('/api/v1/toolsets')
        .send({ ...validBody, createOnly: true })
        .expect(409);

      expect(response.body).not.toHaveProperty('code');
    });

    it('returns 400 for a traversal folderPath', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/toolsets')
        .send({ ...validBody, folderPath: '../x' })
        .expect(400);
      expect(service.createToolset).not.toHaveBeenCalled();
    });

    it('rejects folderPath on update', async () => {
      await request(app.getHttpServer())
        .patch('/api/v1/toolsets/my-toolset')
        .send({ ...validBody, folderPath: 'Search' })
        .expect(400);
      expect(service.updateToolset).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/v1/toolsets/folders', () => {
    it('returns the folder listing, not a toolset lookup', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/toolsets/folders')
        .expect(200);
      expect(res.body).toEqual({
        folders: [{ name: 'Search', path: 'Search' }],
      });
      expect(service.listToolsetFolders).toHaveBeenCalledWith(TEST_USER.at, '');
    });

    it('returns 400 for a traversal path', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/toolsets/folders')
        .query({ path: 'a/../b' })
        .expect(400);
      expect(service.listToolsetFolders).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/v1/toolsets/:toolsetName/move', () => {
    it('returns 409 with the name-taken code when the folder holds the same identity', async () => {
      service.moveToolset.mockRejectedValue(
        buildResourceNameConflict(
          {
            id: 'toolsets/b/search__1.0.0',
            kind: ResourceIdentityKind.Toolset,
          },
          [ResourceIdentityTab.Toolsets],
        ),
      );
      const res = await request(app.getHttpServer())
        .post('/api/v1/toolsets/my-toolset/move')
        .send({ folderPath: 'Search' })
        .expect(409);
      expect(res.body).toMatchObject({ code: 'name-taken-toolset' });
    });

    it('returns 200 with the new id', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/toolsets/toolsets%2Fb%2Fmy__0.0.1/move')
        .send({ folderPath: 'Search' })
        .expect(200);
      expect(res.body).toEqual({ id: 'toolsets/b/Search/my__0.0.1' });
      expect(service.moveToolset).toHaveBeenCalledWith(
        TEST_USER.sub,
        TEST_USER.at,
        'toolsets/b/my__0.0.1',
        'Search',
      );
    });

    it('returns 400 for a trailing-slash folder path', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/toolsets/my-toolset/move')
        .send({ folderPath: 'Search/' })
        .expect(400);
      expect(service.moveToolset).not.toHaveBeenCalled();
    });

    it('returns 409 when the target exists', async () => {
      service.moveToolset.mockRejectedValue(new ConflictException());
      await request(app.getHttpServer())
        .post('/api/v1/toolsets/my-toolset/move')
        .send({ folderPath: 'Search' })
        .expect(409);
    });
  });

  describe('PATCH /api/v1/toolsets/:toolsetName', () => {
    it('returns 409 with the name-taken code when a rename takes another identity', async () => {
      service.updateToolset.mockRejectedValue(
        buildResourceNameConflict(
          {
            id: 'toolsets/b/search__1.0.0',
            kind: ResourceIdentityKind.Toolset,
          },
          [ResourceIdentityTab.Toolsets],
        ),
      );
      const res = await request(app.getHttpServer())
        .patch('/api/v1/toolsets/my-toolset')
        .send(validBody)
        .expect(409);
      expect(res.body).toMatchObject({ code: 'name-taken-toolset' });
    });

    it('returns 200 with the updated id for a valid body', async () => {
      const res = await request(app.getHttpServer())
        .patch('/api/v1/toolsets/my-toolset')
        .send(validBody)
        .expect(200);
      expect(res.body).toEqual({ id: 'my-toolset' });
      expect(service.updateToolset).toHaveBeenCalledWith(
        TEST_USER.sub,
        TEST_USER.at,
        'my-toolset',
        expect.objectContaining({ name: 'My toolset' }),
      );
    });

    it('accepts a full id in the public bucket and passes it on unchanged', async () => {
      await request(app.getHttpServer())
        .patch('/api/v1/toolsets/toolsets%2Fpublic%2Ffolder%2Fmy__0.0.1')
        .send(validBody)
        .expect(200);

      expect(service.updateToolset).toHaveBeenCalledWith(
        TEST_USER.sub,
        TEST_USER.at,
        'toolsets/public/folder/my__0.0.1',
        expect.objectContaining({ name: 'My toolset' }),
      );
    });

    it('returns 400 for a toolset name with invalid characters', async () => {
      await request(app.getHttpServer())
        .patch('/api/v1/toolsets/bad%7Bname')
        .send(validBody)
        .expect(400);
    });
  });

  describe('DELETE /api/v1/toolsets/:toolsetName', () => {
    it('returns 204 on success', async () => {
      await request(app.getHttpServer())
        .delete('/api/v1/toolsets/my-toolset')
        .expect(204);
      expect(service.deleteToolset).toHaveBeenCalledWith(
        TEST_USER.sub,
        TEST_USER.at,
        'my-toolset',
      );
    });

    it('returns 400 for a toolset name with invalid characters', async () => {
      await request(app.getHttpServer())
        .delete('/api/v1/toolsets/bad%7Bname')
        .expect(400);
    });
  });

  describe('POST /api/v1/toolsets/:toolsetName/login', () => {
    it('returns 200 with { success: true } for a valid API key body', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/toolsets/my-toolset/login')
        .send({
          url: 'my-toolset',
          credentialsLevel: 'USER',
          authenticationType: 'API_KEY',
          apiKey: 'secret',
        })
        .expect(200);
      expect(res.body).toEqual({ success: true });
    });

    it('returns 400 when credentialsLevel is invalid', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/toolsets/my-toolset/login')
        .send({
          url: 'my-toolset',
          credentialsLevel: 'NOPE',
          authenticationType: 'API_KEY',
        })
        .expect(400);
    });

    it('returns 400 when API key auth omits the API key', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/toolsets/my-toolset/login')
        .send({
          url: 'my-toolset',
          credentialsLevel: 'USER',
          authenticationType: 'API_KEY',
        })
        .expect(400);
      expect(service.loginToolset).not.toHaveBeenCalled();
    });

    it('returns 400 when API key auth sends an empty API key', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/toolsets/my-toolset/login')
        .send({
          url: 'my-toolset',
          credentialsLevel: 'USER',
          authenticationType: 'API_KEY',
          apiKey: '',
        })
        .expect(400);
      expect(service.loginToolset).not.toHaveBeenCalled();
    });

    it('returns 200 for a valid OAuth body', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/toolsets/my-toolset/login')
        .send({
          url: 'my-toolset',
          credentialsLevel: 'USER',
          authenticationType: 'OAUTH',
          code: 'auth-code',
          redirectUri: 'https://example.com/toolset-editor/callback',
        })
        .expect(200);
      expect(res.body).toEqual({ success: true });
    });

    it('returns 400 when OAuth auth omits the code', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/toolsets/my-toolset/login')
        .send({
          url: 'my-toolset',
          credentialsLevel: 'USER',
          authenticationType: 'OAUTH',
          redirectUri: 'https://example.com/toolset-editor/callback',
        })
        .expect(400);
      expect(service.loginToolset).not.toHaveBeenCalled();
    });

    it('returns 400 when OAuth auth omits the redirect URI', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/toolsets/my-toolset/login')
        .send({
          url: 'my-toolset',
          credentialsLevel: 'USER',
          authenticationType: 'OAUTH',
          code: 'auth-code',
        })
        .expect(400);
      expect(service.loginToolset).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/v1/toolsets/:toolsetName/logout', () => {
    it('returns 200 with { success: true }', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/toolsets/my-toolset/logout')
        .send({
          url: 'my-toolset',
          credentialsLevel: 'USER',
          authenticationType: 'OAUTH',
        })
        .expect(200);
      expect(res.body).toEqual({ success: true });
    });

    it('accepts a body without authenticationType', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/toolsets/my-toolset/logout')
        .send({
          url: 'my-toolset',
          credentialsLevel: 'USER',
        })
        .expect(200);
      expect(res.body).toEqual({ success: true });
    });
  });

  describe('POST /api/v1/toolsets/:toolsetName/repair', () => {
    it('returns 200 with { success: true } and passes the decoded toolset name', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/toolsets/toolsets%2Fbucket%2Fmy__0.0.1/repair')
        .expect(200);
      expect(res.body).toEqual({ success: true });
      expect(service.repairToolset).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        'toolsets/bucket/my__0.0.1',
      );
    });

    it('rejects a path-traversal toolset name with 400', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/toolsets/toolsets%2F..%2Fsecret/repair')
        .expect(400);
      expect(service.repairToolset).not.toHaveBeenCalled();
    });
  });

  describe('unauthenticated', () => {
    it('returns 500 when no session user is present on a write', async () => {
      const noUserApp = await buildApp(service, false);
      /*
       * No req.user → controller reads undefined; the global pipe accepts the
       * body but the handler throws when destructuring the session user.
       */
      await request(noUserApp.getHttpServer())
        .post('/api/v1/toolsets')
        .send(validBody)
        .expect(500);
      await noUserApp.close();
    });
  });
});
