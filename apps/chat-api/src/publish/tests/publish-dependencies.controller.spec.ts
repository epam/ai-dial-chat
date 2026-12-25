import {
  INestApplication,
  Logger,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApplicationValuesDependencyResolver } from '../dependencies/application-values-dependency.resolver';
import { CoreDependencyGraphResolver } from '../dependencies/core-dependency-graph.resolver';
import { PublishDependenciesService } from '../dependencies/publish-dependencies.service';
import { MAX_APPLICATION_VALUES_LENGTH } from '../dto/application-values-dependencies.dto';
import { ResourceDependencyType } from '../dto/resource-dependency.dto';
import { PublishDependenciesController } from '../publish-dependencies.controller';

const TEST_USER = { sub: 'user-123', at: 'test-access-token', bucket: 'b-1' };

const RESULT = {
  dependencies: [
    {
      id: 'prompts/b-1/Greeting',
      name: 'Greeting',
      type: ResourceDependencyType.Prompt,
      location: '',
    },
  ],
};

describe('PublishDependenciesController (integration)', () => {
  let app: INestApplication;
  let service: {
    getDependencies: ReturnType<typeof vi.fn>;
    getApplicationValueDependencies: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      getDependencies: vi.fn().mockResolvedValue(RESULT),
      getApplicationValueDependencies: vi.fn().mockResolvedValue(RESULT),
    };
    const module = await Test.createTestingModule({
      controllers: [PublishDependenciesController],
      providers: [{ provide: PublishDependenciesService, useValue: service }],
    }).compile();
    app = module.createNestApplication();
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
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 200 with the dependencies and passes the caller and entity to the service', async () => {
    const res = await request(app.getHttpServer())
      .get(
        '/api/v1/catalog/application/applications%2Fb-1%2FApp__1.0.0/publish-dependencies',
      )
      .expect(200);

    expect(res.body).toEqual(RESULT);
    expect(service.getDependencies).toHaveBeenCalledWith(
      TEST_USER.at,
      TEST_USER.sub,
      'application',
      'applications/b-1/App__1.0.0',
    );
  });

  it('returns 200 with an empty list when nothing is private', async () => {
    service.getDependencies.mockResolvedValue({ dependencies: [] });

    const res = await request(app.getHttpServer())
      .get('/api/v1/catalog/prompt/prompts%2Fb-1%2FHi/publish-dependencies')
      .expect(200);

    expect(res.body).toEqual({ dependencies: [] });
  });

  it('rejects an entity id containing a parent-directory segment with 400', async () => {
    await request(app.getHttpServer())
      .get(
        '/api/v1/catalog/application/applications%2Fb-1%2F..%2Fother/publish-dependencies',
      )
      .expect(400);

    expect(service.getDependencies).not.toHaveBeenCalled();
  });

  it('rejects an unknown entity type with 400', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/catalog/conversation/x/publish-dependencies')
      .expect(400);
  });

  describe('POST application-values/publish-dependencies', () => {
    const URL = '/api/v1/catalog/application-values/publish-dependencies';
    const BODY = {
      schemaId: 'https://schema/form',
      properties: { skills: [{ url: 'prompts/b-1/Hi' }] },
    };

    it('returns 200 with the dependencies and passes the caller and values to the service', async () => {
      const res = await request(app.getHttpServer())
        .post(URL)
        .send(BODY)
        .expect(200);

      expect(res.body).toEqual(RESULT);
      expect(service.getApplicationValueDependencies).toHaveBeenCalledWith(
        TEST_USER.at,
        TEST_USER.sub,
        TEST_USER.bucket,
        BODY.schemaId,
        BODY.properties,
      );
      expect(service.getDependencies).not.toHaveBeenCalled();
    });

    it.each([
      ['a missing schemaId', { properties: { a: 1 } }],
      ['missing properties', { schemaId: 'https://schema/form' }],
      ['empty properties', { schemaId: 'https://schema/form', properties: {} }],
      [
        'array properties',
        { schemaId: 'https://schema/form', properties: [1] },
      ],
      [
        'oversized properties',
        {
          schemaId: 'https://schema/form',
          properties: { blob: 'x'.repeat(MAX_APPLICATION_VALUES_LENGTH) },
        },
      ],
      ['an unknown field', { ...BODY, extra: true }],
      [
        'a schemaId with a line break',
        { ...BODY, schemaId: 'https://schema/form\nforged log line' },
      ],
      ['a schemaId with a space', { ...BODY, schemaId: 'https://schema/a b' }],
    ])('rejects %s with 400', async (_name, body) => {
      await request(app.getHttpServer()).post(URL).send(body).expect(400);

      expect(service.getApplicationValueDependencies).not.toHaveBeenCalled();
    });
  });
});

/*
 * The same endpoint over the real service and the Core listing resolver, with
 * the SDK client faked: what the Publish panel gets for a Core answer.
 */
describe('PublishDependenciesController over the Core listing (integration)', () => {
  const ENTITY = 'applications/b-1/App__1.0.0';
  const PROP = '/application_properties/items/0';
  const node = (id: number, type: string, url: string) => ({
    id,
    type,
    url,
    name: url,
    origin: 'private',
  });
  let app: INestApplication;
  let listDependencies: ReturnType<typeof vi.fn>;
  let warn: ReturnType<typeof vi.spyOn>;

  const get = () =>
    request(app.getHttpServer()).get(
      `/api/v1/catalog/application/${encodeURIComponent(ENTITY)}/publish-dependencies`,
    );

  beforeEach(async () => {
    listDependencies = vi.fn();
    warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
    const dialClient = { client: { listDependencies } } as never;
    const module = await Test.createTestingModule({
      controllers: [PublishDependenciesController],
      providers: [
        {
          provide: PublishDependenciesService,
          useValue: new PublishDependenciesService(
            {} as never,
            new CoreDependencyGraphResolver(dialClient),
          ),
        },
      ],
    }).compile();
    app = module.createNestApplication();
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
    await app.init();
    await app.listen(0, '127.0.0.1');
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await app.close();
  });

  it('lists a folder of files, a dial:file file and a prompt the application names', async () => {
    listDependencies.mockResolvedValue({
      data: {
        roots: [0],
        nodes: [
          node(0, 'application', ENTITY),
          node(1, 'file', 'files/b-1/docs/'),
          node(2, 'file', 'files/b-1/docs/legacy.pdf'),
          node(3, 'prompt', 'prompts/b-1/Greeting'),
        ],
        edges: [
          { from: 0, to: 1, pointers: [PROP] },
          { from: 0, to: 2, pointers: ['/application_properties/legacy'] },
          { from: 0, to: 3, pointers: ['/application_properties/prompt'] },
        ],
      },
      response: { status: 200 },
    });

    const res = await get().expect(200);

    expect(res.body.dependencies.map((d: { id: string }) => d.id)).toEqual([
      'files/b-1/docs/',
      'files/b-1/docs/legacy.pdf',
      'prompts/b-1/Greeting',
    ]);
    expect(res.body.dependencies[0]).toMatchObject({
      type: ResourceDependencyType.File,
      name: 'docs',
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('leaves out a reference Core did not list, such as an unreadable one', async () => {
    listDependencies.mockResolvedValue({
      data: {
        roots: [0],
        nodes: [node(0, 'application', ENTITY)],
        edges: [],
      },
      response: { status: 200 },
    });

    const res = await get().expect(200);

    expect(res.body).toEqual({ dependencies: [] });
  });

  it('answers 200 with an empty list when the listing fails, logging no token, url or body', async () => {
    listDependencies.mockResolvedValue({
      error: { message: 'secret body' },
      response: { status: 500 },
    });

    const res = await get().expect(200);

    expect(res.body).toEqual({ dependencies: [] });
    expect(warn).toHaveBeenCalledOnce();
    const message = String(warn.mock.calls[0][0]);
    expect(message).toContain('500');
    expect(message).not.toContain(TEST_USER.at);
    expect(message).not.toContain('secret body');
  });

  it('answers 200 with an empty list when the answer is not a graph', async () => {
    listDependencies.mockResolvedValue({
      data: { roots: [0] },
      response: { status: 200 },
    });

    const res = await get().expect(200);

    expect(res.body).toEqual({ dependencies: [] });
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe('PublishDependenciesController over the schema reading of unsaved values (integration)', () => {
  it('lists a dial:file folder of unsaved values as a file whose id ends with a slash', async () => {
    const values = new ApplicationValuesDependencyResolver({
      getApplicationSchema: vi.fn().mockResolvedValue({
        properties: {
          contexts: {
            items: {
              properties: { url: { 'dial:file': true, type: 'string' } },
            },
          },
        },
      }),
    } as never);
    const module = await Test.createTestingModule({
      controllers: [PublishDependenciesController],
      providers: [
        {
          provide: PublishDependenciesService,
          useValue: new PublishDependenciesService(values, {} as never),
        },
      ],
    }).compile();
    const valuesApp = module.createNestApplication();
    valuesApp.use(
      (
        req: Express.Request & { user?: unknown },
        _res: unknown,
        next: () => void,
      ) => {
        req.user = TEST_USER;
        next();
      },
    );
    valuesApp.setGlobalPrefix('api');
    valuesApp.enableVersioning({ type: VersioningType.URI });
    valuesApp.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await valuesApp.init();
    await valuesApp.listen(0, '127.0.0.1');
    try {
      const res = await request(valuesApp.getHttpServer())
        .post('/api/v1/catalog/application-values/publish-dependencies')
        .send({
          schemaId: 'https://schema/quick',
          properties: { contexts: [{ url: 'files/b-1/knowledge/' }] },
        })
        .expect(200);

      expect(res.body.dependencies).toEqual([
        {
          id: 'files/b-1/knowledge/',
          name: 'knowledge',
          type: ResourceDependencyType.File,
          location: '',
        },
      ]);
    } finally {
      await valuesApp.close();
    }
  });
});
