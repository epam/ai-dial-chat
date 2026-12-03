import {
  BadGatewayException,
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeatureFlagsService } from '../../app-config/feature-flags/feature-flags.service';
import { FeatureKey } from '../../app-config/feature-flags/feature-key.enum';
import { UserRolesService } from '../../auth/user-roles.service';
import { PublishRulesGate } from '../../publish/publish-rules.gate';
import { ConversationPublishController } from '../conversation-publish.controller';
import { ConversationPublishService } from '../conversation-publish.service';

/** Whether `features.orgUnitsEnabled` resolves on for the caller. */
const isOrgUnitsEnabled = vi.fn(async () => false);

const TEST_USER = {
  sid: 'session-123',
  sub: 'user-123',
  providerId: 'keycloak',
  at: 'test-access-token',
  bucket: 'bucket-123',
  csrf: 'csrf-123',
  claims: { name: 'Test User' },
};

const publishResult = {
  path: 'conversations/bucket-123/Planning/My%20conversation',
  folderPath: 'Organization/Data Science',
  publishedAt: '2026-07-15T10:00:00.000Z',
  publishedBy: 'Test User',
};

describe('ConversationPublishController (integration)', () => {
  let app: INestApplication;
  let service: {
    publish: ReturnType<typeof vi.fn>;
    getPublishHistory: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      publish: vi.fn().mockResolvedValue(publishResult),
      getPublishHistory: vi.fn().mockResolvedValue([publishResult]),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ConversationPublishController],
      providers: [
        { provide: ConversationPublishService, useValue: service },
        PublishRulesGate,
        {
          provide: FeatureFlagsService,
          useValue: { isEnabled: isOrgUnitsEnabled },
        },
        { provide: UserRolesService, useValue: { getRoles: () => [] } },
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

  it('publishes a conversation through the versioned endpoint', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/conversations/publish')
      .query({ path: 'Planning/My conversation' })
      .send({ folderPath: 'Organization/Data Science' })
      .expect(201);

    expect(response.body).toEqual(publishResult);
    expect(service.publish).toHaveBeenCalledWith(
      TEST_USER.at,
      TEST_USER.bucket,
      'Planning/My conversation',
      'Organization/Data Science',
      'Test User',
      undefined,
    );
  });

  it('forwards rules to the service while org units are disabled', async () => {
    isOrgUnitsEnabled.mockResolvedValue(false);
    const rules = [
      { source: 'role', function: 'CONTAIN', targets: ['engineering'] },
    ];

    await request(app.getHttpServer())
      .post('/api/v1/conversations/publish')
      .query({ path: 'Planning/My conversation' })
      .send({ folderPath: 'Organization/Data Science', rules })
      .expect(201);

    expect(service.publish).toHaveBeenCalledWith(
      TEST_USER.at,
      TEST_USER.bucket,
      'Planning/My conversation',
      'Organization/Data Science',
      'Test User',
      rules,
    );
  });

  it('answers 403 for rules while org units are enabled', async () => {
    isOrgUnitsEnabled.mockResolvedValue(true);

    await request(app.getHttpServer())
      .post('/api/v1/conversations/publish')
      .query({ path: 'Planning/My conversation' })
      .send({ folderPath: 'Organization/Data Science', rules: [] })
      .expect(403);

    expect(isOrgUnitsEnabled).toHaveBeenCalledWith(
      FeatureKey.OrgUnitsEnabled,
      expect.objectContaining({ userId: TEST_USER.sub }),
    );
    expect(service.publish).not.toHaveBeenCalled();
  });

  it('rejects an invalid rule with 400', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/conversations/publish')
      .query({ path: 'Planning/My conversation' })
      .send({
        folderPath: 'Organization/Data Science',
        rules: [{ source: '', function: 'CONTAIN', targets: ['x'] }],
      })
      .expect(400);

    expect(service.publish).not.toHaveBeenCalled();
  });

  it('forwards a submitted author to the service in place of the session name', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/conversations/publish')
      .query({ path: 'Planning/My conversation' })
      .send({ folderPath: 'Organization/Data Science', author: 'DIAL Team' })
      .expect(201);

    expect(service.publish).toHaveBeenCalledWith(
      TEST_USER.at,
      TEST_USER.bucket,
      'Planning/My conversation',
      'Organization/Data Science',
      'DIAL Team',
      undefined,
    );
  });

  it('trims a submitted author before forwarding it', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/conversations/publish')
      .query({ path: 'Planning/My conversation' })
      .send({ folderPath: 'Organization/Data Science', author: '  DIAL Team ' })
      .expect(201);

    expect(service.publish).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'Planning/My conversation',
      'Organization/Data Science',
      'DIAL Team',
      undefined,
    );
  });

  it('falls back to the session display name when author is blank', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/conversations/publish')
      .query({ path: 'Planning/My conversation' })
      .send({ folderPath: 'Organization/Data Science', author: '   ' })
      .expect(201);

    expect(service.publish).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'Planning/My conversation',
      'Organization/Data Science',
      'Test User',
      undefined,
    );
  });

  it('rejects a request whose author exceeds the 200-character limit', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/conversations/publish')
      .query({ path: 'Planning/My conversation' })
      .send({
        folderPath: 'Organization/Data Science',
        author: 'a'.repeat(201),
      })
      .expect(400);

    expect(service.publish).not.toHaveBeenCalled();
  });

  it('rejects a request whose author contains a control character', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/conversations/publish')
      .query({ path: 'Planning/My conversation' })
      .send({
        folderPath: 'Organization/Data Science',
        author: 'DIAL Team\nInjected log line',
      })
      .expect(400);

    expect(service.publish).not.toHaveBeenCalled();
  });

  it('rejects a publish request without a conversation path', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/conversations/publish')
      .send({ folderPath: 'Organization' })
      .expect(400);

    expect(service.publish).not.toHaveBeenCalled();
  });

  it('rejects a publish request with a traversing folder path', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/conversations/publish')
      .query({ path: 'my-conversation' })
      .send({ folderPath: '../private' })
      .expect(400);

    expect(service.publish).not.toHaveBeenCalled();
  });

  it('maps service failures to their HTTP status', async () => {
    service.publish.mockRejectedValue(new BadGatewayException());

    await request(app.getHttpServer())
      .post('/api/v1/conversations/publish')
      .query({ path: 'my-conversation' })
      .send({ folderPath: 'Organization' })
      .expect(502);
  });

  it('returns publish history through the versioned endpoint', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/conversations/publish-history')
      .query({ path: 'Planning/My conversation' })
      .expect(200);

    expect(response.body).toEqual([publishResult]);
    expect(service.getPublishHistory).toHaveBeenCalledWith(
      TEST_USER.at,
      TEST_USER.bucket,
      'Planning/My conversation',
    );
  });

  it('rejects a history request without a conversation path', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/conversations/publish-history')
      .expect(400);

    expect(service.getPublishHistory).not.toHaveBeenCalled();
  });
});
