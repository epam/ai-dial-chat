import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SkillArchiveUploadInterceptor } from '../import/skill-archive-upload.interceptor';
import { SkillsController } from '../skills.controller';
import { SkillsModule } from '../skills.module';
import { SkillsService } from '../skills.service';

/*
 * Parity baseline for the skill multipart ingress. Uses the real
 * MulterModule.registerAsync from SkillsModule (read back from the module
 * metadata, so the real factory runs against the stubbed ConfigService) and the
 * real SkillsController with a stubbed SkillsService. Observed statuses and
 * messages must stay identical when AnyFilesInterceptor()/FileInterceptor('file')
 * are swapped for wrappers.
 */

const MAX_BYTES = 64;
const MAX_FILES = 3;
const PARTS_LIMIT = 1000;

const TEST_USER = {
  providerId: 'keycloak',
  claims: {},
  sub: 'user-123',
  at: 'test-access-token',
  bucket: 'test-bucket',
};

const CONFIG_VALUES: Record<string, number> = {
  SKILL_FILE_UPLOAD_MAX_BYTES: MAX_BYTES,
  SKILL_UPLOAD_MAX_FILES: MAX_FILES,
};

const getMulterModule = (): unknown => {
  const imports = Reflect.getMetadata('imports', SkillsModule) as unknown[];
  return imports[0];
};

interface ErrorBody {
  statusCode?: number;
  message?: string | string[];
  error?: string;
}

describe('SkillsController multipart ingress (parity baseline)', () => {
  let app: INestApplication;
  let uploadRequest: Express.Request;
  let service: {
    createSkill: ReturnType<typeof vi.fn>;
    updateSkill: ReturnType<typeof vi.fn>;
    uploadSkillFile: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      createSkill: vi.fn().mockResolvedValue({ etag: '"e"' }),
      updateSkill: vi.fn().mockResolvedValue({ etag: '"e"' }),
      uploadSkillFile: vi.fn().mockResolvedValue({ etag: '"e"' }),
    };
    const module = await Test.createTestingModule({
      imports: [getMulterModule() as never],
      controllers: [SkillsController],
      providers: [
        { provide: SkillsService, useValue: service },
        SkillArchiveUploadInterceptor,
        {
          provide: ConfigService,
          useValue: { get: (key: string) => CONFIG_VALUES[key] },
        },
      ],
    })
      .overrideProvider(ConfigService)
      .useValue({ get: (key: string) => CONFIG_VALUES[key] })
      .compile();

    app = module.createNestApplication();
    app.use(
      (
        req: Express.Request & { user?: unknown },
        _res: unknown,
        next: () => void,
      ) => {
        req.user = TEST_USER;
        uploadRequest = req;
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
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  const createReq = () =>
    request(app.getHttpServer())
      .post('/api/v1/skills')
      .field('bucket', 'my-bucket')
      .field('path', 'team-a/docs-helper')
      .field('filePaths', '[]');

  const body = (res: { body: unknown }): ErrorBody => res.body as ErrorBody;

  describe('file size limit', () => {
    it('accepts a file of exactly SKILL_FILE_UPLOAD_MAX_BYTES', async () => {
      await createReq()
        .field('skillManifest', 'm')
        .attach('files', Buffer.alloc(MAX_BYTES, 'a'), 'a.txt')
        .expect(201);
      expect(service.createSkill).toHaveBeenCalledOnce();
    });

    it('rejects a file one byte over the limit with 413', async () => {
      const res = await createReq()
        .field('skillManifest', 'm')
        .attach('files', Buffer.alloc(MAX_BYTES + 1, 'a'), 'a.txt')
        .expect(413);
      expect(body(res)).toEqual({
        statusCode: 413,
        message: 'File too large',
        error: 'Payload Too Large',
      });
      expect(service.createSkill).not.toHaveBeenCalled();
    });

    it('rejects an oversized file on PUT /skills/files with 413', async () => {
      const res = await request(app.getHttpServer())
        .put('/api/v1/skills/files')
        .field('bucket', 'my-bucket')
        .field('path', 'team-a/docs-helper')
        .field('filePath', 'a.txt')
        .attach('file', Buffer.alloc(MAX_BYTES + 1, 'a'), 'a.txt')
        .expect(413);
      expect(body(res).message).toBe('File too large');
      expect(service.uploadSkillFile).not.toHaveBeenCalled();
    });
  });

  describe('text field size limit', () => {
    it('accepts a text field of exactly the field-size limit', async () => {
      await createReq()
        .field('skillManifest', 'a'.repeat(MAX_BYTES))
        .expect(201);
      expect(service.createSkill).toHaveBeenCalledOnce();
    });

    it('rejects a text field one byte over the limit', async () => {
      const res = await createReq().field(
        'skillManifest',
        'a'.repeat(MAX_BYTES + 1),
      );
      expect(res.status).toBe(400);
      expect(body(res).message).toBe('Field value too long - skillManifest');
      expect(service.createSkill).not.toHaveBeenCalled();
    });
  });

  describe('file count limit', () => {
    it('accepts SKILL_UPLOAD_MAX_FILES files', async () => {
      let req = createReq().field('skillManifest', 'm');
      for (let i = 0; i < MAX_FILES; i++) {
        req = req.attach('files', Buffer.from('x'), `f${i}.txt`);
      }
      await req.expect(201);
      expect(service.createSkill).toHaveBeenCalledOnce();
    });

    it('rejects one file more than the limit', async () => {
      let req = createReq().field('skillManifest', 'm');
      for (let i = 0; i <= MAX_FILES; i++) {
        req = req.attach('files', Buffer.from('x'), `f${i}.txt`);
      }
      const res = await req.expect(400);
      expect(body(res).message).toBe('Too many files');
      expect(service.createSkill).not.toHaveBeenCalled();
    });
  });

  describe('part, nesting and index limits', () => {
    it('rejects 1001 parts', async () => {
      let req = createReq().field('skillManifest', 'm');
      /* bucket, path, filePaths and skillManifest are already 4 parts. */
      for (let i = 0; i < PARTS_LIMIT - 3; i++) {
        req = req.field(`f${i}`, 'x');
      }
      const res = await req;
      expect({ status: res.status, message: body(res).message }).toEqual({
        status: 400,
        message: 'Too many parts',
      });
      expect(service.createSkill).not.toHaveBeenCalled();
    });

    it('rejects a field name nested 33 levels deep', async () => {
      const name = `a${'[b]'.repeat(33)}`;
      const res = await createReq()
        .field('skillManifest', 'm')
        .field(name, 'x');
      expect({ status: res.status, message: body(res).message }).toEqual({
        status: 400,
        message: `Field name nesting too deep - a${'[b]'.repeat(33)}`,
      });
      expect(service.createSkill).not.toHaveBeenCalled();
    });

    it('rejects an array index of 1001', async () => {
      const res = await createReq()
        .field('skillManifest', 'm')
        .field('a[1001]', 'x');
      expect({ status: res.status, message: body(res).message }).toEqual({
        status: 400,
        message: 'Field name array index too large - a[1001]',
      });
      expect(service.createSkill).not.toHaveBeenCalled();
    });
  });

  describe('prototype-pollution field names', () => {
    it.each(['__proto__[x]', 'constructor[prototype][x]'])(
      'rejects the field name %s',
      async (name) => {
        const res = await createReq()
          .field('skillManifest', 'm')
          .field(name, 'x');
        expect({ status: res.status, message: body(res).message }).toEqual({
          status: 400,
          message: 'Invalid field name',
        });
        expect(service.createSkill).not.toHaveBeenCalled();
        expect(({} as Record<string, unknown>)['x']).toBeUndefined();
      },
    );
  });

  describe('unexpected file field on the single-file route', () => {
    it('rejects a file under a field other than "file" on PUT /skills/files', async () => {
      const res = await request(app.getHttpServer())
        .put('/api/v1/skills/files')
        .field('bucket', 'my-bucket')
        .field('path', 'team-a/docs-helper')
        .field('filePath', 'a.txt')
        .attach('other', Buffer.from('x'), 'a.txt');
      expect({ status: res.status, message: body(res).message }).toEqual({
        status: 400,
        message: 'Unexpected file field - other',
      });
      expect(service.uploadSkillFile).not.toHaveBeenCalled();
    });
  });

  describe('rejection by a pipe after parsing', () => {
    it('returns 400 and removes the parsed file buffer without calling the service', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/skills')
        .field('path', 'team-a/docs-helper')
        .field('skillManifest', 'm')
        .field('filePaths', '[]')
        .attach('files', Buffer.from('x'), 'a.txt');
      expect(res.status).toBe(400);
      expect(body(res).message).toEqual(
        expect.arrayContaining([expect.stringContaining('bucket')]),
      );
      expect(service.createSkill).not.toHaveBeenCalled();
      /* Multer memoryStorage removes the buffer from the original part on close. */
      const files = uploadRequest.files;
      if (!Array.isArray(files)) throw new Error('Expected parsed file parts');
      expect(files).toMatchObject([{ originalname: 'a.txt', size: 1 }]);
      expect(files[0]).not.toHaveProperty('buffer');
    });
  });
});
