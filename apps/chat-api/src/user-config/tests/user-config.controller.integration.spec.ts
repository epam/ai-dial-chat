import {
  BadGatewayException,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type {
  NextFunction,
  Request as ExpressRequest,
  Response as ExpressResponse,
} from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../dial/dial-client.service';
import { UserBudgetsService } from '../../user-budgets/user-budgets.service';
import type { UserConfig } from '../dto/user-config.dto';
import { UserConfigController } from '../user-config.controller';
import { UserConfigService } from '../user-config.service';

const makeDialClient = () =>
  ({
    client: {
      downloadFile: vi.fn(),
      uploadFile: vi.fn(),
      deleteFile: vi.fn(),
    },
    baseUrl: 'http://localhost:3000',
    dialApiVersion: '2024-10-21',
  }) as unknown as DialClientService;

const makeSingleDownloadSpy = (
  service: UserConfigService,
  options: { ok: boolean; body?: string },
) =>
  vi
    .spyOn((service['dialClient'] as DialClientService).client, 'downloadFile')
    .mockResolvedValue({
      response: {
        ok: options.ok,
        text: async () => options.body ?? '',
      },
    } as never);

const makeUploadSpy = (service: UserConfigService) =>
  vi
    .spyOn((service['dialClient'] as DialClientService).client, 'uploadFile')
    .mockResolvedValue({
      response: { status: 200, text: async () => '' },
    } as never);

const getUploadedConfigAt = async (
  uploadSpy: ReturnType<typeof vi.spyOn>,
  callIndex: number,
) => {
  const formData = (uploadSpy.mock.calls[callIndex] as unknown[])[2] as {
    body: FormData;
  };
  const file = formData.body.get('file') as Blob;
  return JSON.parse(await file.text()) as UserConfig;
};

const v3Config = (overrides?: Partial<UserConfig>): UserConfig => ({
  version: 3,
  projects: { pinnedIds: [] },
  prompts: { installed: [] },
  skills: { installed: [] },
  conversations: { pinnedIds: [] },
  toolsets: { installed: [] },
  deployments: { installed: [], selectedId: null },
  legacyMigrationDone: true,
  ...overrides,
});

const TEST_USER = {
  sid: 'test-sid',
  sub: 'test-sub',
  providerId: 'keycloak',
  at: 'test-access-token',
  bucket: 'test-bucket',
  claims: {},
  csrf: 'test-csrf',
};

describe('UserConfigController (integration)', () => {
  let app: INestApplication;
  let service: {
    readConfig: ReturnType<typeof vi.fn>;
    updatePin: ReturnType<typeof vi.fn>;
    updateInstalledToolset: ReturnType<typeof vi.fn>;
    updateInstalledDeployment: ReturnType<typeof vi.fn>;
    updateInstalledPrompt: ReturnType<typeof vi.fn>;
    updateInstalledSkill: ReturnType<typeof vi.fn>;
    updateSelectedDeployment: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      readConfig: vi.fn(),
      updatePin: vi.fn(),
      updateInstalledToolset: vi.fn(),
      updateInstalledDeployment: vi.fn(),
      updateInstalledPrompt: vi.fn(),
      updateInstalledSkill: vi.fn(),
      updateSelectedDeployment: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserConfigController],
      providers: [
        { provide: UserConfigService, useValue: service },
        { provide: UserBudgetsService, useValue: {} },
      ],
    }).compile();

    app = module.createNestApplication();
    app.use(
      (req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
        req.user = TEST_USER;
        next();
      },
    );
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

  describe('GET /user-config', () => {
    it('returns 200 with the v2 user config', async () => {
      const config = {
        version: 2,
        conversations: { pinnedIds: ['conv-1'] },
        toolsets: { installed: ['toolset-abc'] },
        deployments: { installed: [] },
      };
      service.readConfig.mockResolvedValue(config);

      const result = await request(app.getHttpServer())
        .get('/user-config')
        .expect(200);

      expect(result.body).toEqual(config);
      expect(service.readConfig).toHaveBeenCalledWith(
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });
  });

  describe('PATCH /user-config/pins', () => {
    it('returns 204 for a valid pin request', async () => {
      service.updatePin.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/user-config/pins')
        .send({
          path: 'conversations/test-bucket/gpt-4o__Hello__uuid',
          isPinned: true,
        })
        .expect(204);

      expect(service.updatePin).toHaveBeenCalledWith(
        'conversations/test-bucket/gpt-4o__Hello__uuid',
        true,
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 204 for a valid unpin request', async () => {
      service.updatePin.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/user-config/pins')
        .send({
          path: 'conversations/test-bucket/gpt-4o__Hello__uuid',
          isPinned: false,
        })
        .expect(204);

      expect(service.updatePin).toHaveBeenCalledWith(
        'conversations/test-bucket/gpt-4o__Hello__uuid',
        false,
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 400 when path is missing', async () => {
      await request(app.getHttpServer())
        .patch('/user-config/pins')
        .send({ isPinned: true })
        .expect(400);
    });

    it('returns 400 when isPinned is missing', async () => {
      await request(app.getHttpServer())
        .patch('/user-config/pins')
        .send({ path: 'conversations/test-bucket/some-id' })
        .expect(400);
    });

    it('returns 400 when isPinned is not a boolean', async () => {
      await request(app.getHttpServer())
        .patch('/user-config/pins')
        .send({ path: 'conversations/test-bucket/some-id', isPinned: 'yes' })
        .expect(400);
    });

    it('returns 400 when body is empty', async () => {
      await request(app.getHttpServer())
        .patch('/user-config/pins')
        .send({})
        .expect(400);
    });
  });

  describe('PATCH /user-config/toolsets', () => {
    it('returns 204 for a valid install request', async () => {
      service.updateInstalledToolset.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/user-config/toolsets')
        .send({ id: 'toolset-abc', isInstalled: true })
        .expect(204);

      expect(service.updateInstalledToolset).toHaveBeenCalledWith(
        'toolset-abc',
        true,
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 204 for a valid uninstall request', async () => {
      service.updateInstalledToolset.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/user-config/toolsets')
        .send({ id: 'toolset-abc', isInstalled: false })
        .expect(204);

      expect(service.updateInstalledToolset).toHaveBeenCalledWith(
        'toolset-abc',
        false,
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 400 when id is missing', async () => {
      await request(app.getHttpServer())
        .patch('/user-config/toolsets')
        .send({ isInstalled: true })
        .expect(400);
    });

    it('returns 400 when isInstalled is not a boolean', async () => {
      await request(app.getHttpServer())
        .patch('/user-config/toolsets')
        .send({ id: 'toolset-abc', isInstalled: 'yes' })
        .expect(400);
    });

    it('returns 400 when body is empty', async () => {
      await request(app.getHttpServer())
        .patch('/user-config/toolsets')
        .send({})
        .expect(400);
    });
  });

  describe('PATCH /user-config/deployments', () => {
    it('returns 204 for a valid install request', async () => {
      service.updateInstalledDeployment.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/user-config/deployments')
        .send({ id: 'deployment-xyz', isInstalled: true })
        .expect(204);

      expect(service.updateInstalledDeployment).toHaveBeenCalledWith(
        'deployment-xyz',
        true,
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 204 for a valid uninstall request', async () => {
      service.updateInstalledDeployment.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/user-config/deployments')
        .send({ id: 'deployment-xyz', isInstalled: false })
        .expect(204);

      expect(service.updateInstalledDeployment).toHaveBeenCalledWith(
        'deployment-xyz',
        false,
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 400 when id is missing', async () => {
      await request(app.getHttpServer())
        .patch('/user-config/deployments')
        .send({ isInstalled: true })
        .expect(400);
    });

    it('returns 400 when isInstalled is not a boolean', async () => {
      await request(app.getHttpServer())
        .patch('/user-config/deployments')
        .send({ id: 'deployment-xyz', isInstalled: 'yes' })
        .expect(400);
    });

    it('returns 400 when body is empty', async () => {
      await request(app.getHttpServer())
        .patch('/user-config/deployments')
        .send({})
        .expect(400);
    });
  });

  describe('PATCH /user-config/prompts', () => {
    it('returns 204 and forwards a full prompt resource id containing spaces', async () => {
      service.updateInstalledPrompt.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/user-config/prompts')
        .send({
          id: 'prompts/test-bucket/Work/AI/tone of voice',
          isInstalled: true,
        })
        .expect(204);

      expect(service.updateInstalledPrompt).toHaveBeenCalledWith(
        'prompts/test-bucket/Work/AI/tone of voice',
        true,
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 204 and forwards a prompt id whose name is not Latin', async () => {
      service.updateInstalledPrompt.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/user-config/prompts')
        .send({ id: 'prompts/test-bucket/мой промт', isInstalled: true })
        .expect(204);

      expect(service.updateInstalledPrompt).toHaveBeenCalledWith(
        'prompts/test-bucket/мой промт',
        true,
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 204 for an unfavorite request', async () => {
      service.updateInstalledPrompt.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/user-config/prompts')
        .send({ id: 'prompts/test-bucket/summarize', isInstalled: false })
        .expect(204);

      expect(service.updateInstalledPrompt).toHaveBeenCalledWith(
        'prompts/test-bucket/summarize',
        false,
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it.each([
      [
        'returns 400 for a traversal path',
        { id: 'prompts/test-bucket/../secret' },
      ],
      [
        'returns 400 for a traversal segment used as the bucket itself',
        { id: 'prompts/../secret' },
      ],
      [
        'returns 400 for a bucket-relative prompt path with no prefix',
        { id: 'summarize' },
      ],
      [
        'returns 400 for a non-prompt resource id',
        { id: 'skills/test-bucket/summarize' },
      ],
    ])('%s', async (_name, { id }) => {
      await request(app.getHttpServer())
        .patch('/user-config/prompts')
        .send({ id, isInstalled: true })
        .expect(400);

      expect(service.updateInstalledPrompt).not.toHaveBeenCalled();
    });

    it('returns 400 when id is missing', async () => {
      await request(app.getHttpServer())
        .patch('/user-config/prompts')
        .send({ isInstalled: true })
        .expect(400);
    });

    it('returns 400 when isInstalled is not a boolean', async () => {
      await request(app.getHttpServer())
        .patch('/user-config/prompts')
        .send({ id: 'prompts/test-bucket/summarize', isInstalled: 'yes' })
        .expect(400);
    });
  });

  describe('PATCH /user-config/skills', () => {
    const SKILL_URL = 'skills/my-bucket/analysis/revenue skill';

    it('returns 204 and forwards a nested skill resource URL containing spaces', async () => {
      service.updateInstalledSkill.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/user-config/skills')
        .send({ id: SKILL_URL, isInstalled: true })
        .expect(204);

      expect(service.updateInstalledSkill).toHaveBeenCalledWith(
        SKILL_URL,
        true,
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 204 for an unfavorite request', async () => {
      service.updateInstalledSkill.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/user-config/skills')
        .send({ id: 'skills/my-bucket/revenue-skill', isInstalled: false })
        .expect(204);

      expect(service.updateInstalledSkill).toHaveBeenCalledWith(
        'skills/my-bucket/revenue-skill',
        false,
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it.each([
      [
        'returns 400 for a traversal segment',
        { id: 'skills/my-bucket/../secret' },
      ],
      [
        'returns 400 for a non-skill resource URL',
        { id: 'files/my-bucket/report.pdf' },
      ],
      [
        'returns 400 for a bucket-relative path with no bucket segment',
        { id: 'skills/my-bucket' },
      ],
    ])('%s', async (_name, { id }) => {
      await request(app.getHttpServer())
        .patch('/user-config/skills')
        .send({ id, isInstalled: true })
        .expect(400);

      expect(service.updateInstalledSkill).not.toHaveBeenCalled();
    });

    it('returns 400 when id is missing', async () => {
      await request(app.getHttpServer())
        .patch('/user-config/skills')
        .send({ isInstalled: true })
        .expect(400);
    });

    it('returns 400 when isInstalled is not a boolean', async () => {
      await request(app.getHttpServer())
        .patch('/user-config/skills')
        .send({ id: 'skills/my-bucket/revenue-skill', isInstalled: 'yes' })
        .expect(400);
    });
  });

  describe('PATCH /user-config/deployments/selected', () => {
    it('returns 204 for a valid id', async () => {
      service.updateSelectedDeployment.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/user-config/deployments/selected')
        .send({ id: 'gpt-4o' })
        .expect(204);

      expect(service.updateSelectedDeployment).toHaveBeenCalledWith(
        'gpt-4o',
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 204 for null id (clear selection)', async () => {
      service.updateSelectedDeployment.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/user-config/deployments/selected')
        .send({ id: null })
        .expect(204);

      expect(service.updateSelectedDeployment).toHaveBeenCalledWith(
        null,
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });

    it('returns 204 for empty body (id defaults to null)', async () => {
      service.updateSelectedDeployment.mockResolvedValue(undefined);

      await request(app.getHttpServer())
        .patch('/user-config/deployments/selected')
        .send({})
        .expect(204);

      expect(service.updateSelectedDeployment).toHaveBeenCalledWith(
        null,
        TEST_USER.at,
        TEST_USER.bucket,
      );
    });
  });
});

describe('PATCH /api/v1/user-config/toolsets — real service', () => {
  let app: INestApplication;
  let realService: UserConfigService;

  beforeEach(async () => {
    realService = new UserConfigService(makeDialClient());

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserConfigController],
      providers: [
        { provide: UserConfigService, useValue: realService },
        { provide: UserBudgetsService, useValue: {} },
      ],
    }).compile();

    app = module.createNestApplication();
    app.use(
      (req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
        req.user = TEST_USER;
        next();
      },
    );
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

  it('is idempotent when installing an already-installed toolset id', async () => {
    /*
     * `legacyMigrationDone: true` (v3Config) short-circuits the legacy
     * installation-file consolidation in readConfig, so each request writes
     * back exactly once — matching the pattern in
     * user-config.service.spec.ts's "does not duplicate" unit test.
     */
    makeSingleDownloadSpy(realService, {
      ok: true,
      body: JSON.stringify(
        v3Config({ toolsets: { installed: ['toolset-abc'] } }),
      ),
    });
    const uploadSpy = makeUploadSpy(realService);

    await request(app.getHttpServer())
      .patch('/user-config/toolsets')
      .send({ id: 'toolset-abc', isInstalled: true })
      .expect(204);
    await request(app.getHttpServer())
      .patch('/user-config/toolsets')
      .send({ id: 'toolset-abc', isInstalled: true })
      .expect(204);

    expect(uploadSpy).toHaveBeenCalledTimes(2);
    const firstUpload = await getUploadedConfigAt(uploadSpy, 0);
    const secondUpload = await getUploadedConfigAt(uploadSpy, 1);
    for (const uploaded of [firstUpload, secondUpload]) {
      expect(
        uploaded.toolsets.installed.filter((id) => id === 'toolset-abc'),
      ).toHaveLength(1);
    }
  });

  it('is a no-op when uninstalling a toolset id that is not installed', async () => {
    makeSingleDownloadSpy(realService, {
      ok: true,
      body: JSON.stringify(v3Config()),
    });
    const uploadSpy = makeUploadSpy(realService);

    await request(app.getHttpServer())
      .patch('/user-config/toolsets')
      .send({ id: 'toolset-missing', isInstalled: false })
      .expect(204);

    const uploaded = await getUploadedConfigAt(uploadSpy, 0);
    expect(uploaded.toolsets.installed).toHaveLength(0);
  });
});

describe('PATCH /api/v1/user-config/budgets — real services', () => {
  let app: INestApplication;
  let configService: UserConfigService;
  let budgetsService: UserBudgetsService;
  let getUserBudgets: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    configService = new UserConfigService(makeDialClient());
    budgetsService = new UserBudgetsService({} as DialClientService);
    getUserBudgets = vi.fn().mockResolvedValue({
      budgets: [{ budget: 'ORG/personal' }, { budget: 'PRJ/team-a' }],
    });
    budgetsService.getUserBudgets = getUserBudgets as never;

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserConfigController],
      providers: [
        { provide: UserConfigService, useValue: configService },
        { provide: UserBudgetsService, useValue: budgetsService },
      ],
    }).compile();

    app = module.createNestApplication();
    app.use(
      (req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
        req.user = TEST_USER;
        next();
      },
    );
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

  const arrange = (stored: UserConfig) => {
    makeSingleDownloadSpy(configService, {
      ok: true,
      body: JSON.stringify(stored),
    });
    return makeUploadSpy(configService);
  };

  it('sets both values, answers both and leaves the rest of the file alone', async () => {
    const stored = v3Config({ conversations: { pinnedIds: ['conv-1'] } });
    const uploadSpy = arrange(stored);

    const res = await request(app.getHttpServer())
      .patch('/user-config/budgets')
      .send({ chat: 'ORG/personal', scheduler: 'PRJ/team-a' })
      .expect(200);

    expect(res.body).toEqual({ chat: 'ORG/personal', scheduler: 'PRJ/team-a' });
    expect(getUserBudgets).toHaveBeenCalledTimes(1);
    expect(await getUploadedConfigAt(uploadSpy, 0)).toMatchObject({
      ...stored,
      version: 7,
      chat: { budget: 'ORG/personal' },
      scheduler: { budget: 'PRJ/team-a' },
    });
  });

  it('sets one value and keeps the other and the other sub-keys', async () => {
    const uploadSpy = arrange(
      v3Config({ scheduler: { budget: 'PRJ/team-a', retries: 2 } }),
    );

    const res = await request(app.getHttpServer())
      .patch('/user-config/budgets')
      .send({ chat: 'ORG/personal' })
      .expect(200);

    expect(res.body).toEqual({ chat: 'ORG/personal', scheduler: 'PRJ/team-a' });
    expect((await getUploadedConfigAt(uploadSpy, 0)).scheduler).toEqual({
      budget: 'PRJ/team-a',
      retries: 2,
    });
  });

  it('clears a value with null without reading DIAL Core budgets', async () => {
    const uploadSpy = arrange(
      v3Config({ scheduler: { budget: 'PRJ/team-a', retries: 2 } }),
    );

    const res = await request(app.getHttpServer())
      .patch('/user-config/budgets')
      .send({ scheduler: null })
      .expect(200);

    expect(res.body).toEqual({ chat: null, scheduler: null });
    expect(getUserBudgets).not.toHaveBeenCalled();
    expect((await getUploadedConfigAt(uploadSpy, 0)).scheduler).toEqual({
      retries: 2,
    });
  });

  it.each([
    ['a malformed budget', { chat: 'a/b/c' }],
    ['a number', { scheduler: 7 }],
    ['an empty string', { chat: '' }],
    ['a percent sign', { chat: '%/x' }],
    ['an over-long budget', { chat: `a/${'b'.repeat(256)}` }],
    ['an unknown property', { chat: 'ORG/personal', extra: 1 }],
  ])('answers 400 for %s before any DIAL Core call', async (_name, body) => {
    const uploadSpy = arrange(v3Config());

    await request(app.getHttpServer())
      .patch('/user-config/budgets')
      .send(body)
      .expect(400);

    expect(getUserBudgets).not.toHaveBeenCalled();
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it('answers 400 naming the field for a budget the caller does not hold, and writes nothing', async () => {
    const uploadSpy = arrange(v3Config());

    const res = await request(app.getHttpServer())
      .patch('/user-config/budgets')
      .send({ chat: 'ORG/personal', scheduler: 'PRJ/other' })
      .expect(400);

    expect(res.body).toMatchObject({
      code: 'scheduledTaskBudgetNotHeld',
      field: 'scheduler',
    });
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it('writes nothing when the DIAL Core budgets read fails', async () => {
    const uploadSpy = arrange(v3Config());
    getUserBudgets.mockRejectedValue(new BadGatewayException('core down'));

    await request(app.getHttpServer())
      .patch('/user-config/budgets')
      .send({ chat: 'ORG/personal' })
      .expect(502);

    expect(uploadSpy).not.toHaveBeenCalled();
  });
});
