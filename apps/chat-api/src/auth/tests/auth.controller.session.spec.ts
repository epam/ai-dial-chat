import { randomUUID } from 'crypto';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type JWTVerifyGetKey,
} from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { ConversationGenerationController } from '../../conversations/conversation-generation.controller';
import { ConversationService } from '../../conversations/conversation.service';
import { ConversationGenerationService } from '../../conversations/generation/conversation-generation.service';
import { ConversationCompletionsResponder } from '../../conversations/streaming/conversation-completions.responder';
import { ProviderRegistryService } from '../providers/provider-registry.service';
import { RefreshService } from '../refresh/refresh.service';
import { SessionService } from '../session/session.service';
import type { SessionPayload } from '../session/session.types';
import {
  request,
  COOKIE_NAME,
  PROVIDER_ISSUER,
  JWKS_URI,
  MOCK_CLIENT,
  MOCK_REFRESH_SERVICE,
  MOCK_BUCKET_SERVICE,
  buildAuthApp,
  makeSessionCookie,
  sampleSession,
} from './auth-controller.fixtures';

const headerJwksRegistry = new Map<string, JWTVerifyGetKey>();

vi.mock('jose', async (importOriginal) => {
  const actual = await importOriginal<typeof import('jose')>();
  return {
    ...actual,
    createRemoteJWKSet: vi.fn((url: URL) => {
      const getKey = headerJwksRegistry.get(url.toString());
      if (!getKey) {
        throw new Error(`No JWKS registered for ${url.toString()}`);
      }
      return getKey;
    }),
  };
});

let providerConfigOverride: Record<string, unknown> = {};
let configOverride: Partial<EnvironmentVariables> = {};

async function makeHeaderToken(): Promise<string> {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const kid = 'test-kid';
  const jwk = await exportJWK(publicKey);
  jwk.kid = kid;
  headerJwksRegistry.set(JWKS_URI, createLocalJWKSet({ keys: [jwk] }));

  return new SignJWT({ sub: 'header-user-1' })
    .setProtectedHeader({ alg: 'RS256', kid })
    .setIssuer(PROVIDER_ISSUER)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(privateKey);
}

/* A completion that streams one chunk, standing in for the generation. */
const completionsService = {
  streamCompletion: vi.fn(async function* (request: {
    onReadyToStream: () => void;
  }) {
    request.onReadyToStream();
    yield 'data: [DONE]\n\n';
  }),
  markConversationUnviewed: vi.fn().mockResolvedValue(undefined),
};

const buildApp = (): Promise<INestApplication> =>
  buildAuthApp({
    providerConfig: () => providerConfigOverride,
    config: () => configOverride,
    extraControllers: [ConversationGenerationController],
    extraProviders: [
      ConversationCompletionsResponder,
      { provide: ConversationService, useValue: completionsService },
      { provide: ConversationGenerationService, useValue: {} },
    ],
  });

describe('AuthController (integration)', () => {
  let app!: INestApplication;

  beforeEach(async () => {
    providerConfigOverride = {};
    configOverride = {};
    MOCK_CLIENT.userinfo.mockReset().mockResolvedValue({ sub: 'user-1' });
    MOCK_CLIENT.issuer.metadata['userinfo_endpoint'] =
      `${PROVIDER_ISSUER}/protocol/openid-connect/userinfo`;
    app = await buildApp();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    MOCK_REFRESH_SERVICE.refresh.mockReset();
    await app?.close();
  });

  describe('GET /api/v1/auth/me', () => {
    it('renews the configured lifetime and rejects replay of the expired original cookie', async () => {
      const now = Math.floor(Date.now() / 1000);
      const clock = vi.spyOn(Date, 'now').mockReturnValue(now * 1000);
      configOverride.AUTH_SESSION_MAX_AGE_SECONDS = 120;
      const payload = {
        ...sampleSession,
        session_exp: now + 120,
        at_exp: now + 3600,
        rt_exp: undefined,
        bucket: 'test-bucket',
      };
      const originalCookie = await makeSessionCookie(payload);
      const refresh = new RefreshService(
        app.get(ProviderRegistryService),
        app.get(ConfigService),
      );
      MOCK_REFRESH_SERVICE.refresh.mockImplementation((session) =>
        refresh.refresh(session),
      );
      MOCK_CLIENT.refresh.mockResolvedValue({
        access_token: 'renewed-at',
        expires_at: now + 7200,
        refresh_token: 'renewed-rt',
      });

      clock.mockReturnValue((now + 100) * 1000);
      const response = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', `${COOKIE_NAME}=${originalCookie}`)
        .expect(200);
      const cookies = [response.headers['set-cookie']].flat() as string[];
      const cookie = cookies.find((value) =>
        value.startsWith(`${COOKIE_NAME}=`),
      );
      if (!cookie) throw new Error('Expected renewed session cookie');
      const cookiePair = cookie.split(';')[0];
      const renewed = await app
        .get(SessionService)
        .decrypt(cookiePair.slice(COOKIE_NAME.length + 1));
      expect(renewed.session_exp).toBe(now + 220);
      expect(renewed.iat).toBe(now + 100);
      expect(renewed.csrf).toBe(payload.csrf);
      expect(cookie).toContain('Max-Age=120');

      clock.mockReturnValue((now + 121) * 1000);
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', cookiePair)
        .expect(200);
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', `${COOKIE_NAME}=${originalCookie}`)
        .expect(401);
      expect(MOCK_CLIENT.refresh).toHaveBeenCalledTimes(1);
    });

    it.each([
      { v: 1, session_exp: undefined },
      { session_exp: 0 },
      { session_exp: '9999999999' },
      { rt_exp: 0 },
    ])(
      'rejects replayed legacy or expired session %j despite a valid access token',
      async (overrides) => {
        const token = await makeSessionCookie({
          ...sampleSession,
          ...overrides,
        });
        const res = await request(app.getHttpServer())
          .get('/api/v1/auth/me')
          .set('Cookie', `${COOKIE_NAME}=${token}`)
          .expect(401);
        expect(res.headers['set-cookie']).toEqual(
          expect.arrayContaining([
            expect.stringMatching(/__Host-chat\.sess=; Max-Age=0/),
          ]),
        );
        expect(MOCK_REFRESH_SERVICE.refresh).not.toHaveBeenCalled();
        expect(MOCK_BUCKET_SERVICE.getUserBucket).not.toHaveBeenCalled();
      },
    );
    it('returns UserProfile with valid session cookie', async () => {
      const sessCookie = await makeSessionCookie(sampleSession);
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(200);
      expect(res.body.sub).toBe('user-1');
      expect(res.body.providerId).toBe('keycloak');
      expect(res.body.isAdmin).toBe(false);
    });

    it('returns isAdmin true when the roles claim intersects adminRoles', async () => {
      providerConfigOverride = { adminRoles: ['org-admin'] };
      const sessCookie = await makeSessionCookie({
        ...sampleSession,
        claims: { ...sampleSession.claims, roles: ['member', 'org-admin'] },
      });
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(200);
      expect(res.body.isAdmin).toBe(true);
    });

    it('returns isAdmin false when the roles claim does not intersect adminRoles', async () => {
      providerConfigOverride = { adminRoles: ['org-admin'] };
      const sessCookie = await makeSessionCookie({
        ...sampleSession,
        claims: { ...sampleSession.claims, roles: ['member'] },
      });
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(200);
      expect(res.body.isAdmin).toBe(false);
    });

    it('returns isAdmin true for a dot-notation rolesClaim stored as a flat key', async () => {
      providerConfigOverride = {
        rolesClaim: 'realm_access.roles',
        adminRoles: ['admin'],
      };
      const sessCookie = await makeSessionCookie({
        ...sampleSession,
        claims: {
          ...sampleSession.claims,
          'realm_access.roles': ['admin'],
        },
      });
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(200);
      expect(res.body.isAdmin).toBe(true);
    });

    it('returns isAdmin false when the provider has no adminRoles configured', async () => {
      const sessCookie = await makeSessionCookie({
        ...sampleSession,
        claims: { ...sampleSession.claims, roles: ['org-admin'] },
      });
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(200);
      expect(res.body.isAdmin).toBe(false);
    });

    it('returns 401 without session cookie', async () => {
      await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    });

    it('returns 401 with tampered cookie', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', `${COOKIE_NAME}=tampered.value.here`)
        .expect(401);
    });

    it('under header auth: returns the profile with no X-CSRF-Token header', async () => {
      const token = await makeHeaderToken();
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.sub).toBe('header-user-1');
      expect(res.body.providerId).toBe('keycloak');
      expect(res.headers['x-csrf-token']).toBeUndefined();
    });

    it('under header auth: header wins when a valid session cookie is also present', async () => {
      const token = await makeHeaderToken();
      const sessCookie = await makeSessionCookie(sampleSession);

      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`)
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(200);

      expect(res.body.sub).toBe('header-user-1');
      expect(res.headers['x-csrf-token']).toBeUndefined();
    });
  });

  describe('Global SessionGuard (Slice 2)', () => {
    it('allows GET /api/v1/auth/providers without session (public route)', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/auth/providers')
        .expect(200);
    });

    it('blocks a protected route without session cookie', async () => {
      await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    });

    it('triggers refresh and sets new cookie when at is near-expired', async () => {
      const now = Math.floor(Date.now() / 1000);
      const nearExpiredSession: SessionPayload = {
        ...sampleSession,
        sid: randomUUID(),
        at_exp: now + 30, // below the 60-second threshold
      };
      const refreshedSession: SessionPayload = {
        ...nearExpiredSession,
        at: 'refreshed-access-token',
        at_exp: now + 3600,
        csrf: randomUUID(),
      };
      MOCK_REFRESH_SERVICE.refresh.mockResolvedValue({
        payload: refreshedSession,
        refreshed: true,
      });

      const sessCookie = await makeSessionCookie(nearExpiredSession);
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(200);

      const cookies: string[] = Array.isArray(res.headers['set-cookie'])
        ? (res.headers['set-cookie'] as string[])
        : [res.headers['set-cookie'] as string];
      const newSessCookie = cookies.find((c) => c?.startsWith(COOKIE_NAME));
      expect(newSessCookie).toBeDefined();
      expect(MOCK_REFRESH_SERVICE.refresh).toHaveBeenCalledTimes(1);
    });

    it('refreshes a half-spent token on the completions route before the stream starts', async () => {
      const now = Math.floor(Date.now() / 1000);
      const halfSpentSession: SessionPayload = {
        ...sampleSession,
        sid: randomUUID(),
        iat: now - 180,
        at_exp: now + 120,
      };
      MOCK_REFRESH_SERVICE.refresh.mockResolvedValue({
        payload: {
          ...halfSpentSession,
          at: 'refreshed-access-token',
          at_exp: now + 300,
        },
        refreshed: true,
      });

      const sessCookie = await makeSessionCookie(halfSpentSession);
      const res = await request(app.getHttpServer())
        .post('/api/v1/conversations/completions')
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .send({
          path: 'bucket/conversation',
          model: 'gpt-4o',
          message: 'Hello',
          mode: 'append',
          generationId: 'cfeaf733-4ecd-4898-ad3b-d6835c0b5fc8',
        })
        .expect(200);

      expect(MOCK_REFRESH_SERVICE.refresh).toHaveBeenCalledTimes(1);
      const cookies: string[] = Array.isArray(res.headers['set-cookie'])
        ? (res.headers['set-cookie'] as string[])
        : [res.headers['set-cookie'] as string];
      expect(cookies.some((c) => c?.startsWith(COOKIE_NAME))).toBe(true);
      expect(res.headers['x-csrf-token']).toBe(halfSpentSession.csrf);
      expect(res.text).toContain('[DONE]');
      const [streamRequest] = completionsService.streamCompletion.mock
        .calls[0] as unknown as [{ credentials: { initialToken: string } }];
      expect(streamRequest.credentials.initialToken).toBe(
        'refreshed-access-token',
      );
    });

    it('keeps the 60-second rule for a half-spent token on a route without headroom', async () => {
      const now = Math.floor(Date.now() / 1000);
      const halfSpentSession: SessionPayload = {
        ...sampleSession,
        sid: randomUUID(),
        iat: now - 180,
        at_exp: now + 120,
      };

      const sessCookie = await makeSessionCookie(halfSpentSession);
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(200);

      expect(MOCK_REFRESH_SERVICE.refresh).not.toHaveBeenCalled();
    });
  });
});
