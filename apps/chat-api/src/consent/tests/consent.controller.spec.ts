import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeatureFlagsService } from '../../app-config/feature-flags/feature-flags.service';
import { FeatureKey } from '../../app-config/feature-flags/feature-key.enum';
import { AuthSource } from '../../auth/auth-source.enum';
import { CsrfGuard } from '../../auth/csrf/csrf.guard';
import { SessionGuard } from '../../auth/session/session.guard';
import { UserRolesService } from '../../auth/user-roles.service';
import { EnvironmentVariables } from '../../config/environment.config';
import { DialClientService } from '../../dial/dial-client.service';
import { ConsentController } from '../consent.controller';
import { ConsentService } from '../consent.service';

const user = {
  at: 'caller-token',
  sub: 'user',
  providerId: 'oidc',
  bucket: 'bucket',
  claims: {},
  csrf: 'csrf-token',
};
const APP_ID = 'applications/public/pg/test/roman/scheduling-assistant__1.0.0';
const ENCODED_APP_ID = encodeURIComponent(APP_ID);

const okResponse = (data?: unknown) =>
  ({ data, response: { ok: true, status: 200 } as Response }) as never;
const errResponse = (status: number) =>
  ({ error: {}, response: { ok: false, status } as Response }) as never;

describe('ConsentController (integration)', () => {
  let app: INestApplication;
  const requestUserConsent = vi.fn();
  const acceptUserConsent = vi.fn();
  const isEnabled = vi.fn();

  beforeEach(async () => {
    requestUserConsent.mockReset();
    acceptUserConsent.mockReset().mockResolvedValue(okResponse());
    isEnabled.mockReset().mockResolvedValue(true);
    const config = new ConfigService<EnvironmentVariables, true>({
      CORS_ORIGIN: 'http://localhost:4207',
    });
    const module = await Test.createTestingModule({
      controllers: [ConsentController],
      providers: [
        ConsentService,
        {
          provide: DialClientService,
          useValue: { client: { requestUserConsent, acceptUserConsent } },
        },
        { provide: FeatureFlagsService, useValue: { isEnabled } },
        { provide: UserRolesService, useValue: { getRoles: () => [] } },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    const reflector = new Reflector();
    app.useGlobalGuards(
      new SessionGuard(
        [
          {
            source: AuthSource.Cookie,
            supports: (req) => req.headers.cookie === 'session=test',
            authenticate: async () => user,
          },
        ],
        reflector,
      ),
      new CsrfGuard(config, reflector),
    );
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
    vi.restoreAllMocks();
  });

  const get = (appId = ENCODED_APP_ID) =>
    request(app.getHttpServer())
      .get(`/api/v1/consent/${appId}`)
      .set('Cookie', 'session=test');

  const post = (appId = ENCODED_APP_ID) =>
    request(app.getHttpServer())
      .post(`/api/v1/consent/${appId}`)
      .set('Cookie', 'session=test')
      .set('Origin', 'http://localhost:4207')
      .set('x-csrf-token', 'csrf-token');

  describe('GET /api/v1/consent/:appId', () => {
    it('returns the slim consent document, not cached, for the decoded id', async () => {
      requestUserConsent.mockResolvedValue(
        okResponse({
          accepted: true,
          consent: { deployments: { [APP_ID]: { consentRequired: false } } },
          resourceConsentStatus: {
            adminConsented: false,
            entries: [
              {
                url: '*',
                access: ['READ', 'WRITE'],
                consented: [],
                covered: [],
              },
            ],
          },
        }),
      );

      const response = await get().expect(200);

      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(response.body).toEqual({
        accepted: true,
        resourceConsentStatus: {
          adminConsented: false,
          entries: [
            {
              url: '*',
              access: ['read', 'write'],
              consented: [],
              covered: [],
            },
          ],
        },
      });
      expect(requestUserConsent).toHaveBeenCalledWith(APP_ID, {
        headers: { Authorization: 'Bearer caller-token' },
      });
    });

    it.each([
      [
        'a traversal segment',
        encodeURIComponent('applications/public/../secret'),
      ],
      [
        'an encoded traversal segment',
        'applications%2Fpublic%2F%252e%252e%2Fsecret',
      ],
      ['a brace', encodeURIComponent('applications/public/{app}')],
      [
        'an oversized id',
        encodeURIComponent(`applications/b/${'a'.repeat(1100)}`),
      ],
    ])('returns 400 for %s without calling Core', async (_label, appId) => {
      await get(appId).expect(400);
      expect(requestUserConsent).not.toHaveBeenCalled();
    });

    it('returns 401 without a session', async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/consent/${ENCODED_APP_ID}`)
        .expect(401);
      expect(requestUserConsent).not.toHaveBeenCalled();
    });

    it('returns 403 when liveChatInteraction is disabled, without calling Core', async () => {
      isEnabled.mockResolvedValue(false);
      await get().expect(403);
      expect(isEnabled).toHaveBeenCalledWith(
        FeatureKey.LiveChatInteraction,
        expect.anything(),
      );
      expect(requestUserConsent).not.toHaveBeenCalled();
    });

    it.each([
      [403, 403],
      [404, 404],
      [500, 502],
    ])('maps a Core %i to %i', async (coreStatus, status) => {
      requestUserConsent.mockResolvedValue(errResponse(coreStatus));
      await get().expect(status);
    });

    it('returns 502 when Core answers without a document', async () => {
      requestUserConsent.mockResolvedValue(okResponse(undefined));
      await get().expect(502);
    });

    it('returns 503 when Core cannot be reached', async () => {
      requestUserConsent.mockRejectedValue(new TypeError('fetch failed'));
      await get().expect(503);
    });
  });

  describe('POST /api/v1/consent/:appId', () => {
    it('records the star consent and returns 204 with an empty body', async () => {
      const response = await post()
        .send({ access: ['read', 'write'] })
        .expect(204);

      expect(response.text).toBe('');
      expect(acceptUserConsent).toHaveBeenCalledWith(APP_ID, {
        headers: { Authorization: 'Bearer caller-token' },
        body: {
          resourceConsent: {
            entries: [{ url: '*', access: ['READ', 'WRITE'] }],
          },
        },
      });
    });

    it.each([
      ['an empty access list', { access: [] }],
      ['an unknown right', { access: ['admin'] }],
      ['a missing access list', {}],
      ['an extra deployment consent', { access: ['read'], consent: {} }],
      [
        'an extra entry list',
        { access: ['read'], entries: [{ url: 'files/x' }] },
      ],
    ])('returns 400 for %s without calling Core', async (_label, body) => {
      await post().send(body).expect(400);
      expect(acceptUserConsent).not.toHaveBeenCalled();
    });

    it('returns 400 for a traversal id without calling Core', async () => {
      await post(encodeURIComponent('applications/../x'))
        .send({ access: ['read'] })
        .expect(400);
      expect(acceptUserConsent).not.toHaveBeenCalled();
    });

    it.each(['x-csrf-token', 'Origin'])(
      'returns 403 without the %s protection',
      async (header) => {
        await post()
          .unset(header)
          .send({ access: ['read'] })
          .expect(403);
        expect(acceptUserConsent).not.toHaveBeenCalled();
      },
    );

    it('returns 403 when liveChatInteraction is disabled', async () => {
      isEnabled.mockResolvedValue(false);
      await post()
        .send({ access: ['read'] })
        .expect(403);
      expect(acceptUserConsent).not.toHaveBeenCalled();
    });

    it.each([
      [400, 400],
      [403, 403],
      [404, 404],
      [503, 502],
    ])('maps a Core %i to %i', async (coreStatus, status) => {
      acceptUserConsent.mockResolvedValue(errResponse(coreStatus));
      await post()
        .send({ access: ['read'] })
        .expect(status);
    });

    it('returns 503 when Core cannot be reached', async () => {
      acceptUserConsent.mockRejectedValue(new TypeError('fetch failed'));
      await post()
        .send({ access: ['read'] })
        .expect(503);
    });
  });
});
