import {
  BadGatewayException,
  ForbiddenException,
  HttpException,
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
import { toResourceDependency } from '../../publish/dependencies/publish-dependency.util';
import { AcceptInvitationResponseDto } from '../dto/accept-invitation-response.dto';
import { ShareAccess } from '../dto/create-share-link.dto';
import type { DiscardSharedCatalogItemResponseDto } from '../dto/discard-shared-catalog-item.dto';
import type { RevokeSharedAccessResponseDto } from '../dto/revoke-shared-access.dto';
import { ShareLinkResponseDto } from '../dto/share-link-response.dto';
import type { ShareRecipientsResponseDto } from '../dto/share-recipients.dto';
import {
  makeService,
  okResponse,
} from '../invitation/tests/share-invitation.fixtures';
import type { ShareManagementService } from '../management/share-management.service';
import { ShareController } from '../share.controller';
import { ShareService } from '../share.service';

const TEST_USER = {
  sub: 'user-123',
  at: 'test-access-token',
  bucket: 'bucket-hash-123',
};

const createdLink: ShareLinkResponseDto = {
  url: 'https://example.com/marketplace/share/gpt-4o',
  expiresInDays: 3,
  expiresInHours: 72,
  access: [ShareAccess.View],
};

async function buildApp(
  service: unknown,
  injectUser = true,
): Promise<INestApplication> {
  const module: TestingModule = await Test.createTestingModule({
    controllers: [ShareController],
    providers: [{ provide: ShareService, useValue: service }],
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

const acceptedInvitation: AcceptInvitationResponseDto = { itemId: 'gpt-4o' };
const discardedSuccess: DiscardSharedCatalogItemResponseDto = {
  success: true,
};
const revokedSuccess: RevokeSharedAccessResponseDto = {
  success: true,
};
const recipientsCount: ShareRecipientsResponseDto = {
  itemId: 'applications/owner-bucket/my-app',
  recipientsCount: 2,
};

describe('ShareController (integration)', () => {
  let app: INestApplication;
  let service: {
    createShareLink: ReturnType<typeof vi.fn>;
    acceptInvitation: ReturnType<typeof vi.fn>;
    discardShared: ReturnType<typeof vi.fn>;
    revokeShared: ReturnType<typeof vi.fn>;
    getRecipientsCount: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      createShareLink: vi.fn().mockResolvedValue(createdLink),
      acceptInvitation: vi.fn().mockResolvedValue(acceptedInvitation),
      discardShared: vi.fn().mockResolvedValue(discardedSuccess),
      revokeShared: vi.fn().mockResolvedValue(revokedSuccess),
      getRecipientsCount: vi.fn().mockResolvedValue(recipientsCount),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  describe('POST /api/v1/share', () => {
    const validBody = { itemId: 'gpt-4o', access: ['view'] };

    it('delegates to the service and returns 201 with the created share link', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/share')
        .send(validBody)
        .expect(201);

      expect(res.body).toEqual(createdLink);
      expect(service.createShareLink).toHaveBeenCalledWith(
        TEST_USER.at,
        TEST_USER.bucket,
        validBody,
        TEST_USER.sub,
      );
    });

    it('returns 201 without the expiry when the service could not determine the expiry', async () => {
      const {
        expiresInDays: _omittedDays,
        expiresInHours: _omittedHours,
        ...linkWithoutExpiry
      } = createdLink;
      service.createShareLink.mockResolvedValueOnce(linkWithoutExpiry);

      const res = await request(app.getHttpServer())
        .post('/api/v1/share')
        .send(validBody)
        .expect(201);

      expect(res.body).toEqual(linkWithoutExpiry);
      expect(res.body).not.toHaveProperty('expiresInDays');
      expect(res.body).not.toHaveProperty('expiresInHours');
    });

    it('accepts a full prompts/{bucket}/{path} itemId', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/share')
        .send({
          itemId: 'prompts/owner-bucket/Work/AI/summarize',
          access: [ShareAccess.View],
        })
        .expect(201);

      expect(service.createShareLink).toHaveBeenCalledWith(
        TEST_USER.at,
        TEST_USER.bucket,
        {
          itemId: 'prompts/owner-bucket/Work/AI/summarize',
          access: [ShareAccess.View],
        },
        TEST_USER.sub,
      );
    });

    it('accepts a conversation itemId whose model id contains a colon', async () => {
      const itemId =
        'conversations/owner-bucket/anthropic.claude-haiku-4-5-20251001-v1:0__hi__ace3d220-6bf9-4774-afe7-9d641a3de401';

      await request(app.getHttpServer())
        .post('/api/v1/share')
        .send({ itemId, access: [ShareAccess.View] })
        .expect(201);

      expect(service.createShareLink).toHaveBeenCalledWith(
        TEST_USER.at,
        TEST_USER.bucket,
        { itemId, access: [ShareAccess.View] },
        TEST_USER.sub,
      );
    });

    it('returns 400 for an unknown resourceKind field', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/share')
        .send({
          itemId: 'prompts/owner-bucket/Work/AI/summarize',
          access: [ShareAccess.View],
          resourceKind: 'prompt',
        })
        .expect(400);
    });

    it('returns 400 when access is invalid', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/share')
        .send({ itemId: 'gpt-4o', access: ['admin'] })
        .expect(400);

      expect(service.createShareLink).not.toHaveBeenCalled();
    });

    it('returns 400 when access is empty', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/share')
        .send({ itemId: 'gpt-4o', access: [] })
        .expect(400);

      expect(service.createShareLink).not.toHaveBeenCalled();
    });

    it('returns 400 when itemId contains a path traversal attempt', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/share')
        .send({ itemId: '../etc/passwd', access: ['view'] })
        .expect(400);

      expect(service.createShareLink).not.toHaveBeenCalled();
    });

    it('returns 400 when itemId is missing', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/share')
        .send({ access: ['view'] })
        .expect(400);

      expect(service.createShareLink).not.toHaveBeenCalled();
    });

    it('returns 401 when the service throws UnauthorizedException', async () => {
      service.createShareLink.mockRejectedValue(new UnauthorizedException());
      await request(app.getHttpServer())
        .post('/api/v1/share')
        .send(validBody)
        .expect(401);
    });

    it('returns 502 when the service throws BadGatewayException', async () => {
      service.createShareLink.mockRejectedValue(new BadGatewayException());
      await request(app.getHttpServer())
        .post('/api/v1/share')
        .send(validBody)
        .expect(502);
    });

    it('returns 503 when the service throws ServiceUnavailableException', async () => {
      service.createShareLink.mockRejectedValue(
        new ServiceUnavailableException(),
      );
      await request(app.getHttpServer())
        .post('/api/v1/share')
        .send(validBody)
        .expect(503);
    });
  });

  describe('GET /api/v1/share/invitations/:invitationId', () => {
    it('delegates to the service and returns 200 with the shared itemId', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/share/invitations/abc123')
        .expect(200);

      expect(res.body).toEqual(acceptedInvitation);
      expect(service.acceptInvitation).toHaveBeenCalledWith(
        TEST_USER.at,
        'abc123',
        TEST_USER.sub,
        TEST_USER.bucket,
        undefined,
      );
    });

    it('passes the itemId hint of the link to the service', async () => {
      const itemId = 'applications/owner-bucket/My%20App__1.0.0';

      await request(app.getHttpServer())
        .get('/api/v1/share/invitations/abc123')
        .query({ itemId })
        .expect(200);

      expect(service.acceptInvitation).toHaveBeenCalledWith(
        TEST_USER.at,
        'abc123',
        TEST_USER.sub,
        TEST_USER.bucket,
        itemId,
      );
    });

    it('passes an itemId longer than 2048 characters on, for the service to ignore, and does not fail', async () => {
      const itemId = `applications/owner-bucket/${'a'.repeat(2048)}`;

      await request(app.getHttpServer())
        .get('/api/v1/share/invitations/abc123')
        .query({ itemId })
        .expect(200);

      expect(service.acceptInvitation).toHaveBeenCalledWith(
        expect.anything(),
        'abc123',
        expect.anything(),
        expect.anything(),
        itemId,
      );
    });

    it('accepts an itemId of exactly 2048 characters', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/share/invitations/abc123')
        .query({
          itemId: `applications/owner-bucket/${'a'.repeat(2048 - 'applications/owner-bucket/'.length)}`,
        })
        .expect(200);
    });

    it.each([
      'applications/owner-bucket/../other/app',
      'applications/owner-bucket/a%zzb',
      'not a resource id at all',
    ])(
      'lets the malformed hint %j through for the service to ignore instead of failing the accept',
      async (itemId) => {
        await request(app.getHttpServer())
          .get('/api/v1/share/invitations/abc123')
          .query({ itemId })
          .expect(200);

        expect(service.acceptInvitation).toHaveBeenCalledWith(
          TEST_USER.at,
          'abc123',
          TEST_USER.sub,
          TEST_USER.bucket,
          itemId,
        );
      },
    );

    it('still rejects an unknown query parameter', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/share/invitations/abc123')
        .query({ item: 'applications/owner-bucket/app' })
        .expect(400);
      expect(service.acceptInvitation).not.toHaveBeenCalled();
    });

    it('returns 400 when invitationId contains unsupported characters', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/share/invitations/abc%2F123')
        .expect(400);

      expect(service.acceptInvitation).not.toHaveBeenCalled();
    });

    it('returns 401 when the service throws UnauthorizedException', async () => {
      service.acceptInvitation.mockRejectedValue(new UnauthorizedException());
      await request(app.getHttpServer())
        .get('/api/v1/share/invitations/abc123')
        .expect(401);
    });

    it('returns 404 when the service throws NotFoundException', async () => {
      service.acceptInvitation.mockRejectedValue(new NotFoundException());
      await request(app.getHttpServer())
        .get('/api/v1/share/invitations/abc123')
        .expect(404);
    });

    it('returns 502 when the service throws BadGatewayException', async () => {
      service.acceptInvitation.mockRejectedValue(new BadGatewayException());
      await request(app.getHttpServer())
        .get('/api/v1/share/invitations/abc123')
        .expect(502);
    });

    it('returns 503 when the service throws ServiceUnavailableException', async () => {
      service.acceptInvitation.mockRejectedValue(
        new ServiceUnavailableException(),
      );
      await request(app.getHttpServer())
        .get('/api/v1/share/invitations/abc123')
        .expect(503);
    });
  });

  describe('POST /api/v1/share/discard', () => {
    const validBody = { itemId: 'applications/owner-bucket/my-app' };

    it('delegates to the service and returns 200 on success', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/share/discard')
        .send(validBody)
        .expect(200);

      expect(res.body).toEqual(discardedSuccess);
      expect(service.discardShared).toHaveBeenCalledWith(
        validBody.itemId,
        TEST_USER.at,
        TEST_USER.sub,
      );
    });

    it('accepts a full prompts/{bucket}/{path} itemId', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/share/discard')
        .send({ itemId: 'prompts/owner-bucket/Work/AI/summarize' })
        .expect(200);

      expect(res.body).toEqual(discardedSuccess);
      expect(service.discardShared).toHaveBeenCalledWith(
        'prompts/owner-bucket/Work/AI/summarize',
        TEST_USER.at,
        TEST_USER.sub,
      );
    });

    it.each([
      [
        'returns 400 for a bucket-relative prompt path with no prefix',
        { itemId: 'Work/AI/summarize' },
      ],
      [
        'returns 400 when a conversation itemId contains a path traversal attempt',
        { itemId: 'conversations/owner-bucket/../../etc/passwd' },
      ],
      [
        'returns 400 when itemId contains a path traversal attempt',
        { itemId: '../etc/passwd' },
      ],
    ])('%s', async (_name, { itemId }) => {
      await request(app.getHttpServer())
        .post('/api/v1/share/discard')
        .send({ itemId })
        .expect(400);

      expect(service.discardShared).not.toHaveBeenCalled();
    });

    it('returns 400 for an unknown resourceKind field', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/share/discard')
        .send({
          itemId: 'prompts/owner-bucket/Work/AI/summarize',
          resourceKind: 'prompt',
        })
        .expect(400);

      expect(service.discardShared).not.toHaveBeenCalled();
    });

    it('returns 400 when itemId is missing', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/share/discard')
        .send({})
        .expect(400);

      expect(service.discardShared).not.toHaveBeenCalled();
    });

    it.each([
      'files/owner-bucket/report.pdf',
      'gpt-4o',
      'applications/owner-bucket',
      'conversations/owner-bucket',
    ])(
      'returns 400 when itemId is not a catalog or conversation resource: %s',
      async (itemId) => {
        await request(app.getHttpServer())
          .post('/api/v1/share/discard')
          .send({ itemId })
          .expect(400);

        expect(service.discardShared).not.toHaveBeenCalled();
      },
    );

    it('accepts a nested toolset resource path', async () => {
      const itemId = 'toolsets/owner-bucket/folder/my-toolset';

      await request(app.getHttpServer())
        .post('/api/v1/share/discard')
        .send({ itemId })
        .expect(200);

      expect(service.discardShared).toHaveBeenCalledWith(
        itemId,
        TEST_USER.at,
        TEST_USER.sub,
      );
    });

    it('accepts a conversation resource path', async () => {
      const itemId = 'conversations/owner-bucket/my-chat';

      await request(app.getHttpServer())
        .post('/api/v1/share/discard')
        .send({ itemId })
        .expect(200);

      expect(service.discardShared).toHaveBeenCalledWith(
        itemId,
        TEST_USER.at,
        TEST_USER.sub,
      );
    });

    it('returns 401 when the service throws UnauthorizedException', async () => {
      service.discardShared.mockRejectedValue(new UnauthorizedException());
      await request(app.getHttpServer())
        .post('/api/v1/share/discard')
        .send(validBody)
        .expect(401);
    });

    it('returns 403 when the service throws ForbiddenException', async () => {
      service.discardShared.mockRejectedValue(new ForbiddenException());
      await request(app.getHttpServer())
        .post('/api/v1/share/discard')
        .send(validBody)
        .expect(403);
    });

    it('returns 404 when the service throws NotFoundException', async () => {
      service.discardShared.mockRejectedValue(new NotFoundException());
      await request(app.getHttpServer())
        .post('/api/v1/share/discard')
        .send(validBody)
        .expect(404);
    });

    it('returns 429 when the service throws a 429 HttpException', async () => {
      service.discardShared.mockRejectedValue(
        new HttpException('Too Many Requests', 429),
      );
      await request(app.getHttpServer())
        .post('/api/v1/share/discard')
        .send(validBody)
        .expect(429);
    });

    it('returns 502 when the service throws BadGatewayException', async () => {
      service.discardShared.mockRejectedValue(new BadGatewayException());
      await request(app.getHttpServer())
        .post('/api/v1/share/discard')
        .send(validBody)
        .expect(502);
    });

    it('returns 503 when the service throws ServiceUnavailableException', async () => {
      service.discardShared.mockRejectedValue(
        new ServiceUnavailableException(),
      );
      await request(app.getHttpServer())
        .post('/api/v1/share/discard')
        .send(validBody)
        .expect(503);
    });
  });

  describe('POST /api/v1/share/revoke', () => {
    const validBody = { itemId: 'applications/owner-bucket/my-app' };

    it('delegates to the service and returns 200 on success', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/share/revoke')
        .send(validBody)
        .expect(200);

      expect(res.body).toEqual(revokedSuccess);
      expect(service.revokeShared).toHaveBeenCalledWith(
        validBody.itemId,
        TEST_USER.at,
        TEST_USER.sub,
        TEST_USER.bucket,
      );
    });

    it('accepts a full prompts/{bucket}/{path} itemId', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/share/revoke')
        .send({ itemId: 'prompts/owner-bucket/Work/AI/summarize' })
        .expect(200);

      expect(res.body).toEqual(revokedSuccess);
      expect(service.revokeShared).toHaveBeenCalledWith(
        'prompts/owner-bucket/Work/AI/summarize',
        TEST_USER.at,
        TEST_USER.sub,
        TEST_USER.bucket,
      );
    });

    it('returns 400 when itemId is missing', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/share/revoke')
        .send({})
        .expect(400);

      expect(service.revokeShared).not.toHaveBeenCalled();
    });

    it('returns 400 when itemId is empty', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/share/revoke')
        .send({ itemId: '' })
        .expect(400);

      expect(service.revokeShared).not.toHaveBeenCalled();
    });

    it('returns 400 when itemId exceeds the maximum length', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/share/revoke')
        .send({ itemId: `applications/owner-bucket/${'a'.repeat(2048)}` })
        .expect(400);

      expect(service.revokeShared).not.toHaveBeenCalled();
    });

    it.each([
      'files/owner-bucket/report.pdf',
      'gpt-4o',
      'applications/owner-bucket',
    ])(
      'returns 400 when itemId is not a catalog or conversation resource: %s',
      async (itemId) => {
        await request(app.getHttpServer())
          .post('/api/v1/share/revoke')
          .send({ itemId })
          .expect(400);

        expect(service.revokeShared).not.toHaveBeenCalled();
      },
    );

    it.each([
      '../etc/passwd',
      'conversations/owner-bucket/../../etc/passwd',
      'applications/owner-bucket/../../etc/passwd',
    ])(
      'returns 400 when itemId contains a path traversal attempt: %s',
      async (itemId) => {
        await request(app.getHttpServer())
          .post('/api/v1/share/revoke')
          .send({ itemId })
          .expect(400);

        expect(service.revokeShared).not.toHaveBeenCalled();
      },
    );

    it.each([
      [
        'accepts a nested toolset resource path',
        { itemId: 'toolsets/owner-bucket/folder/my-toolset' },
      ],
      [
        'accepts a conversation resource path',
        { itemId: 'conversations/owner-bucket/my-chat' },
      ],
      [
        'accepts a skills/{bucket}/{path} resource path',
        { itemId: 'skills/owner-bucket/team-a/docs-helper' },
      ],
    ])('%s', async (_name, { itemId }) => {
      await request(app.getHttpServer())
        .post('/api/v1/share/revoke')
        .send({ itemId })
        .expect(200);

      expect(service.revokeShared).toHaveBeenCalledWith(
        itemId,
        TEST_USER.at,
        TEST_USER.sub,
        TEST_USER.bucket,
      );
    });

    it('returns 400 when a skills itemId is missing the item path segment', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/share/revoke')
        .send({ itemId: 'skills/owner-bucket' })
        .expect(400);

      expect(service.revokeShared).not.toHaveBeenCalled();
    });

    it('returns 401 when the service throws UnauthorizedException', async () => {
      service.revokeShared.mockRejectedValue(new UnauthorizedException());
      await request(app.getHttpServer())
        .post('/api/v1/share/revoke')
        .send(validBody)
        .expect(401);
    });

    it('returns 403 when the caller does not own the resource', async () => {
      service.revokeShared.mockRejectedValue(new ForbiddenException());
      await request(app.getHttpServer())
        .post('/api/v1/share/revoke')
        .send(validBody)
        .expect(403);
    });

    it('returns 404 when the service throws NotFoundException', async () => {
      service.revokeShared.mockRejectedValue(new NotFoundException());
      await request(app.getHttpServer())
        .post('/api/v1/share/revoke')
        .send(validBody)
        .expect(404);
    });

    it('returns 429 when the service throws a 429 HttpException', async () => {
      service.revokeShared.mockRejectedValue(
        new HttpException('Too Many Requests', 429),
      );
      await request(app.getHttpServer())
        .post('/api/v1/share/revoke')
        .send(validBody)
        .expect(429);
    });

    it('returns 502 when the service throws BadGatewayException', async () => {
      service.revokeShared.mockRejectedValue(new BadGatewayException());
      await request(app.getHttpServer())
        .post('/api/v1/share/revoke')
        .send(validBody)
        .expect(502);
    });

    it('returns 503 when the service throws ServiceUnavailableException', async () => {
      service.revokeShared.mockRejectedValue(new ServiceUnavailableException());
      await request(app.getHttpServer())
        .post('/api/v1/share/revoke')
        .send(validBody)
        .expect(503);
    });
  });

  describe('GET /api/v1/share/recipients', () => {
    const validItemId = 'applications/owner-bucket/my-app';

    it('delegates to the service and returns 200 with the count', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/share/recipients')
        .query({ itemId: validItemId })
        .expect(200);

      expect(res.body).toEqual(recipientsCount);
      expect(service.getRecipientsCount).toHaveBeenCalledWith(
        validItemId,
        TEST_USER.at,
      );
    });

    it('accepts a full prompts/{bucket}/{path} itemId', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/share/recipients')
        .query({ itemId: 'prompts/owner-bucket/Work/AI/summarize' })
        .expect(200);

      expect(service.getRecipientsCount).toHaveBeenCalledWith(
        'prompts/owner-bucket/Work/AI/summarize',
        TEST_USER.at,
      );
    });

    it('returns 400 when itemId is missing', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/share/recipients')
        .expect(400);

      expect(service.getRecipientsCount).not.toHaveBeenCalled();
    });

    it.each([
      'files/owner-bucket/report.pdf',
      'gpt-4o',
      'applications/owner-bucket',
      '../etc/passwd',
      'applications/owner-bucket/../../etc/passwd',
    ])(
      'returns 400 when itemId is not a revocable catalog or conversation resource: %s',
      async (itemId) => {
        await request(app.getHttpServer())
          .get('/api/v1/share/recipients')
          .query({ itemId })
          .expect(400);

        expect(service.getRecipientsCount).not.toHaveBeenCalled();
      },
    );

    it('accepts a conversation resource path', async () => {
      const itemId = 'conversations/owner-bucket/my-chat';

      await request(app.getHttpServer())
        .get('/api/v1/share/recipients')
        .query({ itemId })
        .expect(200);

      expect(service.getRecipientsCount).toHaveBeenCalledWith(
        itemId,
        TEST_USER.at,
      );
    });

    it('accepts a skills/{bucket}/{path} resource path', async () => {
      const itemId = 'skills/owner-bucket/team-a/docs-helper';

      await request(app.getHttpServer())
        .get('/api/v1/share/recipients')
        .query({ itemId })
        .expect(200);

      expect(service.getRecipientsCount).toHaveBeenCalledWith(
        itemId,
        TEST_USER.at,
      );
    });

    it('returns 401 when the service throws UnauthorizedException', async () => {
      service.getRecipientsCount.mockRejectedValue(new UnauthorizedException());
      await request(app.getHttpServer())
        .get('/api/v1/share/recipients')
        .query({ itemId: validItemId })
        .expect(401);
    });

    it('returns 502 when the service throws BadGatewayException', async () => {
      service.getRecipientsCount.mockRejectedValue(new BadGatewayException());
      await request(app.getHttpServer())
        .get('/api/v1/share/recipients')
        .query({ itemId: validItemId })
        .expect(502);
    });

    it('returns 503 when the service throws ServiceUnavailableException', async () => {
      service.getRecipientsCount.mockRejectedValue(
        new ServiceUnavailableException(),
      );
      await request(app.getHttpServer())
        .get('/api/v1/share/recipients')
        .query({ itemId: validItemId })
        .expect(503);
    });
  });
});

describe('POST /api/v1/share with the real share services', () => {
  const APP_ID = 'applications/owner-bucket/Helper__1.0.0';
  const TOOLSET = 'toolsets/owner-bucket/Search__1.0.0';
  const AGENT = 'applications/owner-bucket/Agent__1.0.0';
  const FOREIGN_SKILL = 'skills/other-bucket/Docs';

  let app: INestApplication;

  const setup = async (
    applications: Record<string, unknown>,
    dependencyUrls: string[] = [],
  ) => {
    const harness = makeService();
    harness.dialClient.client.getCustomApplication = vi.fn(
      async (_bucket: string, path: string) => {
        const body = applications[path];
        if (body === undefined) {
          return { error: {}, response: { status: 404 } } as never;
        }
        return okResponse(body);
      },
    ) as never;
    vi.mocked(harness.dependencyResolver.resolveFromValues).mockResolvedValue(
      dependencyUrls.flatMap((url) => toResourceDependency(url) ?? []),
    );
    vi.mocked(harness.dialClient.client.shareResource).mockResolvedValue(
      okResponse({ invitationLink: '/v1/invitations/inv-1' }),
    );
    app = await buildApp(
      new ShareService(harness.service, {} as ShareManagementService),
    );
    return harness;
  };

  const quickApp = {
    application_type_schema_id: 'https://schema/quick',
    application_properties: {},
  };

  afterEach(async () => {
    await app.close();
  });

  it('answers 201 with the shared and not shared dependencies and an ?item= link', async () => {
    const { dialClient } = await setup({ 'Helper__1.0.0': quickApp }, [
      TOOLSET,
      FOREIGN_SKILL,
    ]);

    const res = await request(app.getHttpServer())
      .post('/api/v1/share')
      .send({ itemId: APP_ID, access: ['view'] })
      .expect(201);

    expect(res.body).toMatchObject({
      url: `https://example.com/catalog/shared/inv-1?item=${encodeURIComponent(APP_ID)}`,
      access: ['view'],
      dependencies: {
        isComplete: true,
        shared: [{ id: TOOLSET, name: 'Search', type: 'toolset' }],
        notShared: [
          {
            dependency: { id: FOREIGN_SKILL, name: 'Docs', type: 'skill' },
            reason: 'notOwned',
          },
        ],
      },
    });
    expect(dialClient.client.shareResource).toHaveBeenCalledWith(
      expect.objectContaining({
        body: {
          invitationType: 'LINK',
          resources: [
            { url: APP_ID, permissions: ['READ'] },
            { url: TOOLSET, permissions: ['READ'] },
          ],
        },
      }),
    );
  });

  it('accepts includeDependencies and ignores it for an application', async () => {
    const { dialClient } = await setup({ 'Helper__1.0.0': quickApp }, [
      TOOLSET,
    ]);

    await request(app.getHttpServer())
      .post('/api/v1/share')
      .send({ itemId: APP_ID, access: ['view'], includeDependencies: false })
      .expect(201);

    const [{ body }] = vi.mocked(dialClient.client.shareResource).mock
      .calls[0] as [{ body: { resources: { url: string }[] } }];
    expect(body.resources.map(({ url }) => url)).toEqual([APP_ID, TOOLSET]);
  });

  it('rejects a non-boolean includeDependencies with 400', async () => {
    const { dialClient } = await setup({ 'Helper__1.0.0': quickApp });

    await request(app.getHttpServer())
      .post('/api/v1/share')
      .send({ itemId: APP_ID, access: ['view'], includeDependencies: 'false' })
      .expect(400);

    expect(dialClient.client.shareResource).not.toHaveBeenCalled();
  });

  it('gives the item READ and WRITE and every dependency READ only for edit access', async () => {
    const { dialClient } = await setup(
      { 'Helper__1.0.0': quickApp, 'Agent__1.0.0': {} },
      [TOOLSET, AGENT],
    );

    await request(app.getHttpServer())
      .post('/api/v1/share')
      .send({ itemId: APP_ID, access: ['view', 'edit'] })
      .expect(201);

    const [{ body }] = vi.mocked(dialClient.client.shareResource).mock
      .calls[0] as [{ body: { resources: { permissions: string[] }[] } }];
    expect(body.resources.map(({ permissions }) => permissions)).toEqual([
      ['READ', 'WRITE'],
      ['READ'],
      ['READ'],
    ]);
  });

  it('gives the item and every dependency READ only for view access', async () => {
    const { dialClient } = await setup({ 'Helper__1.0.0': quickApp }, [
      TOOLSET,
    ]);

    await request(app.getHttpServer())
      .post('/api/v1/share')
      .send({ itemId: APP_ID, access: ['view'] })
      .expect(201);

    const [{ body }] = vi.mocked(dialClient.client.shareResource).mock
      .calls[0] as [{ body: { resources: { permissions: string[] }[] } }];
    expect(body.resources.map(({ permissions }) => permissions)).toEqual([
      ['READ'],
      ['READ'],
    ]);
  });

  it('answers isComplete false with empty lists when the application cannot be read', async () => {
    await setup({});

    const res = await request(app.getHttpServer())
      .post('/api/v1/share')
      .send({ itemId: APP_ID, access: ['view'] })
      .expect(201);

    expect(res.body.dependencies).toEqual({
      isComplete: false,
      shared: [],
      notShared: [],
      hasUnexpandedApplications: false,
    });
  });

  it('answers 201 with dependencies and a link without ?item= for a conversation', async () => {
    const conversationId = 'conversations/owner-bucket/My%20chat';
    const { dialClient } = await setup({ 'Agent__1.0.0': {} });
    vi.mocked(dialClient.client.getConversation).mockResolvedValue(
      okResponse({
        model: { id: AGENT },
        selectedAddons: [TOOLSET, 'toolsets/other-bucket/Theirs__1.0.0'],
      }),
    );

    const res = await request(app.getHttpServer())
      .post('/api/v1/share')
      .send({ itemId: conversationId, access: ['view'] })
      .expect(201);

    expect(res.body.url).toBe('https://example.com/conversations/shared/inv-1');
    expect(res.body.dependencies).toMatchObject({
      isComplete: true,
      shared: [{ id: AGENT }, { id: TOOLSET }],
      notShared: [
        {
          dependency: { id: 'toolsets/other-bucket/Theirs__1.0.0' },
          reason: 'notOwned',
        },
      ],
    });
  });

  it('answers no dependencies field for a toolset and reads no application', async () => {
    const { dialClient } = await setup({});

    const res = await request(app.getHttpServer())
      .post('/api/v1/share')
      .send({ itemId: TOOLSET, access: ['view'] })
      .expect(201);

    expect(res.body).not.toHaveProperty('dependencies');
    expect(res.body.url).toBe('https://example.com/catalog/shared/inv-1');
    expect(dialClient.client.getCustomApplication).not.toHaveBeenCalled();
  });

  it('answers 422 shareApplicationFileRejected when DIAL Core refuses the shared application over a file', async () => {
    const { dialClient } = await setup({ 'Helper__1.0.0': quickApp });
    vi.mocked(dialClient.client.shareResource).mockResolvedValue({
      error: `All files in the application ${APP_ID} should belong to a requester`,
      response: { status: 400 },
    } as never);

    const res = await request(app.getHttpServer())
      .post('/api/v1/share')
      .send({ itemId: APP_ID, access: ['view'] })
      .expect(422);

    expect(res.body).toMatchObject({
      statusCode: 422,
      code: 'shareApplicationFileRejected',
      resourceUrl: APP_ID,
    });
    expect(JSON.stringify(res.body)).not.toContain(
      'should belong to a requester',
    );
  });

  it('answers 422 shareDependencyNotFound for a missing dependency application, before DIAL Core is asked', async () => {
    const { dialClient } = await setup({ 'Helper__1.0.0': quickApp }, [AGENT]);

    const res = await request(app.getHttpServer())
      .post('/api/v1/share')
      .send({ itemId: APP_ID, access: ['view'] })
      .expect(422);

    expect(res.body).toMatchObject({
      statusCode: 422,
      code: 'shareDependencyNotFound',
      resourceUrl: AGENT,
    });
    expect(dialClient.client.shareResource).not.toHaveBeenCalled();
  });
});
