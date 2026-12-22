import { INestApplication } from '@nestjs/common';
import { type JWTVerifyGetKey } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import {
  request,
  COOKIE_NAME,
  TX_COOKIE,
  APP_BASE,
  PROVIDER_ISSUER,
  MOCK_CLIENT,
  MOCK_REFRESH_SERVICE,
  buildAuthApp,
  makeTxCookie,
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

const buildApp = (): Promise<INestApplication> =>
  buildAuthApp({
    providerConfig: () => providerConfigOverride,
    config: () => configOverride,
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

  describe('job title and picture from Keycloak UserInfo', () => {
    const AVATAR_URL = 'https://keycloak.example.com/avatars/user-1.png';
    const loginAndGetProfile = async (
      idTokenClaims: Record<string, unknown> = {},
    ): Promise<{ body: Record<string, unknown>; sessionCookies: string }> => {
      const state = 'job-title-state';
      const txCookieValue = await makeTxCookie({
        state,
        nonce: 'nonce',
        codeVerifier: 'verifier',
        providerId: 'keycloak',
        callbackUrl: APP_BASE,
      });
      MOCK_CLIENT.callbackParams.mockReturnValue({ code: 'code', state });
      MOCK_CLIENT.callback.mockResolvedValue({
        access_token: 'at',
        refresh_token: 'rt',
        expires_at: 9999999999,
        claims: () => ({ sub: 'user-1', ...idTokenClaims }),
      });

      const callback = await request(app.getHttpServer())
        .get(`/api/v1/auth/callback/keycloak?code=code&state=${state}`)
        .set('Cookie', `${TX_COOKIE}=${txCookieValue}`)
        .expect(302);
      const cookies = [callback.headers['set-cookie']].flat() as string[];
      const sessionCookies = cookies
        .filter((cookie) => cookie.startsWith(COOKIE_NAME))
        .map((cookie) => cookie.split(';')[0])
        .join('; ');
      const profile = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', sessionCookies)
        .expect(200);
      return { body: profile.body, sessionCookies };
    };
    const loginAndGetClaims = async (
      idTokenClaims: Record<string, unknown> = {},
    ): Promise<Record<string, unknown>> =>
      (await loginAndGetProfile(idTokenClaims)).body['claims'] as Record<
        string,
        unknown
      >;
    const INLINE_PICTURE_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    const INLINE_PICTURE = `data:image/jpeg;base64,${INLINE_PICTURE_BYTES.toString('base64')}`;

    it('persists a UserInfo-only job title without copying other profile claims', async () => {
      MOCK_CLIENT.userinfo.mockResolvedValue({
        sub: 'user-1',
        job_title: 'Lead Engineer',
        roles: ['admin'],
        phone_number: '+1234567890',
      });

      const claims = await loginAndGetClaims();

      expect(claims).toEqual({ sub: 'user-1', job_title: 'Lead Engineer' });
      expect(MOCK_CLIENT.userinfo).toHaveBeenCalledWith('at');
    });

    it('keeps the ID-token job title and picture without requesting UserInfo', async () => {
      const claims = await loginAndGetClaims({
        job_title: 'Engineer',
        picture: AVATAR_URL,
      });

      expect(claims['job_title']).toBe('Engineer');
      expect(claims['picture']).toBe(AVATAR_URL);
      expect(MOCK_CLIENT.userinfo).not.toHaveBeenCalled();
    });

    it('persists a UserInfo-only picture next to the ID-token job title', async () => {
      MOCK_CLIENT.userinfo.mockResolvedValue({
        sub: 'user-1',
        job_title: 'Ignored Title',
        picture: AVATAR_URL,
      });

      const claims = await loginAndGetClaims({ job_title: 'Engineer' });

      expect(claims).toEqual({
        sub: 'user-1',
        job_title: 'Engineer',
        picture: AVATAR_URL,
      });
    });

    it.each(['', '   ', 'javascript:alert(1)', 'not a url', 42, null])(
      'stores no picture key for an unusable picture value (%j)',
      async (picture) => {
        MOCK_CLIENT.userinfo.mockResolvedValue({ sub: 'user-1', picture });

        expect(await loginAndGetClaims({ picture })).toEqual({ sub: 'user-1' });
      },
    );

    it('ignores a UserInfo picture when its subject does not match', async () => {
      MOCK_CLIENT.userinfo.mockResolvedValue({
        sub: 'another-user',
        picture: AVATAR_URL,
      });

      expect(await loginAndGetClaims()).toEqual({ sub: 'user-1' });
    });

    it('stores a valid ID-token picture for non-Keycloak providers', async () => {
      providerConfigOverride = { id: 'auth0' };

      expect(await loginAndGetClaims({ picture: AVATAR_URL })).toEqual({
        sub: 'user-1',
        picture: AVATAR_URL,
      });
      expect(MOCK_CLIENT.userinfo).not.toHaveBeenCalled();
    });

    it.each([undefined, null, '', 42, ['Engineer']])(
      'allows login without forwarding an unusable UserInfo job title (%j)',
      async (jobTitle) => {
        MOCK_CLIENT.userinfo.mockResolvedValue({
          sub: 'user-1',
          job_title: jobTitle,
        });

        expect(await loginAndGetClaims()).toEqual({ sub: 'user-1' });
      },
    );

    it.each(['another-user', undefined])(
      'ignores UserInfo when its subject does not match the ID token (%j)',
      async (sub) => {
        MOCK_CLIENT.userinfo.mockResolvedValue({
          sub,
          job_title: 'Another user job title',
        });

        expect(await loginAndGetClaims()).toEqual({ sub: 'user-1' });
      },
    );

    it('keeps login available when the optional UserInfo request fails', async () => {
      MOCK_CLIENT.userinfo.mockRejectedValue(new Error('UserInfo unavailable'));

      expect(await loginAndGetClaims()).toEqual({ sub: 'user-1' });
    });

    it('skips UserInfo when the provider does not advertise its endpoint', async () => {
      delete MOCK_CLIENT.issuer.metadata['userinfo_endpoint'];

      expect(await loginAndGetClaims()).toEqual({ sub: 'user-1' });
      expect(MOCK_CLIENT.userinfo).not.toHaveBeenCalled();
    });

    it.each(['', '   ', 42, null, ['Engineer']])(
      'stores no job_title key for an unusable ID-token job title (%j)',
      async (jobTitle) => {
        providerConfigOverride = { id: 'auth0' };

        const claims = await loginAndGetClaims({ job_title: jobTitle });

        expect(claims).toEqual({ sub: 'user-1' });
        expect(claims).not.toHaveProperty('job_title');
      },
    );

    it('stores a valid ID-token job title for non-Keycloak providers', async () => {
      providerConfigOverride = { id: 'auth0' };

      const claims = await loginAndGetClaims({ job_title: 'Lead Engineer' });

      expect(claims).toEqual({ sub: 'user-1', job_title: 'Lead Engineer' });
    });

    it('falls back to UserInfo when the ID-token job title is whitespace', async () => {
      MOCK_CLIENT.userinfo.mockResolvedValue({
        sub: 'user-1',
        job_title: 'Lead Engineer',
      });

      const claims = await loginAndGetClaims({ job_title: '   ' });

      expect(claims).toEqual({ sub: 'user-1', job_title: 'Lead Engineer' });
      expect(MOCK_CLIENT.userinfo).toHaveBeenCalledWith('at');
    });

    it('stores no job_title key when both ID token and UserInfo values are unusable', async () => {
      MOCK_CLIENT.userinfo.mockResolvedValue({ sub: 'user-1', job_title: ' ' });

      expect(await loginAndGetClaims({ job_title: '' })).toEqual({
        sub: 'user-1',
      });
    });

    it('keeps other providers on their existing ID-token claim path', async () => {
      providerConfigOverride = { id: 'auth0' };

      expect(await loginAndGetClaims()).toEqual({ sub: 'user-1' });
      expect(MOCK_CLIENT.userinfo).not.toHaveBeenCalled();
    });

    it('advertises an http(s) picture claim as pictureUrl', async () => {
      const { body } = await loginAndGetProfile({ picture: AVATAR_URL });

      expect(body['pictureUrl']).toBe(AVATAR_URL);
    });

    it('keeps an inline UserInfo picture out of the session and serves it from /auth/me/picture', async () => {
      MOCK_CLIENT.userinfo.mockResolvedValue({
        sub: 'user-1',
        picture: INLINE_PICTURE,
      });

      const { body, sessionCookies } = await loginAndGetProfile();

      expect(body['claims']).toEqual({ sub: 'user-1' });
      expect(body['pictureUrl']).toMatch(
        /^\/api\/v1\/auth\/me\/picture\?u=[\w-]{16}$/,
      );

      const picture = await request(app.getHttpServer())
        .get(body['pictureUrl'] as string)
        .set('Cookie', sessionCookies)
        .expect(200);
      expect(picture.headers['content-type']).toBe('image/jpeg');
      expect(picture.headers['cache-control']).toBe('private, max-age=3600');
      expect(Buffer.from(picture.body)).toEqual(INLINE_PICTURE_BYTES);
    });

    it('serves the inline picture with complete-body parity: bytes, Content-Length, ETag and a 304 on revalidation', async () => {
      MOCK_CLIENT.userinfo.mockResolvedValue({
        sub: 'user-1',
        picture: INLINE_PICTURE,
      });
      const { body, sessionCookies } = await loginAndGetProfile();
      const pictureUrl = body['pictureUrl'] as string;

      const first = await request(app.getHttpServer())
        .get(pictureUrl)
        .set('Cookie', sessionCookies)
        .expect(200);

      expect(Buffer.from(first.body)).toEqual(INLINE_PICTURE_BYTES);
      expect(first.headers['content-type']).toBe('image/jpeg');
      expect(first.headers['content-length']).toBe(
        String(INLINE_PICTURE_BYTES.length),
      );
      expect(first.headers['cache-control']).toBe('private, max-age=3600');
      expect(first.headers['etag']).toBeTruthy();

      const second = await request(app.getHttpServer())
        .get(pictureUrl)
        .set('Cookie', sessionCookies)
        .set('If-None-Match', first.headers['etag'])
        .expect(304);

      expect(second.headers['etag']).toBe(first.headers['etag']);
      expect(second.headers['cache-control']).toBe('private, max-age=3600');
    });

    it('advertises a different inline pictureUrl per user so a cached image is not shown to the next user (#9890)', async () => {
      MOCK_CLIENT.userinfo.mockResolvedValue({
        sub: 'user-1',
        picture: INLINE_PICTURE,
      });
      const first = await loginAndGetProfile();
      const firstAgain = await loginAndGetProfile();

      MOCK_CLIENT.userinfo.mockResolvedValue({
        sub: 'user-2',
        picture: INLINE_PICTURE,
      });
      const second = await loginAndGetProfile({ sub: 'user-2' });

      expect(firstAgain.body['pictureUrl']).toBe(first.body['pictureUrl']);
      expect(second.body['pictureUrl']).toEqual(expect.any(String));
      expect(second.body['pictureUrl']).not.toBe(first.body['pictureUrl']);
    });

    it.each([
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      'data:text/html;base64,PGI+aGk8L2I+',
      'data:image/jpeg;base64,',
    ])('ignores an unusable inline picture (%j)', async (picture) => {
      MOCK_CLIENT.userinfo.mockResolvedValue({ sub: 'user-1', picture });

      const { body, sessionCookies } = await loginAndGetProfile();

      expect(body).not.toHaveProperty('pictureUrl');
      await request(app.getHttpServer())
        .get('/api/v1/auth/me/picture')
        .set('Cookie', sessionCookies)
        .expect(404);
    });

    it('returns 502 when the picture UserInfo lookup fails', async () => {
      MOCK_CLIENT.userinfo.mockResolvedValue({
        sub: 'user-1',
        picture: INLINE_PICTURE,
      });
      const { sessionCookies } = await loginAndGetProfile();
      MOCK_CLIENT.userinfo.mockRejectedValue(new Error('UserInfo unavailable'));

      await request(app.getHttpServer())
        .get('/api/v1/auth/me/picture')
        .set('Cookie', sessionCookies)
        .expect(502);
    });

    it('returns 404 when the picture UserInfo belongs to another subject', async () => {
      MOCK_CLIENT.userinfo.mockResolvedValue({
        sub: 'user-1',
        picture: INLINE_PICTURE,
      });
      const { sessionCookies } = await loginAndGetProfile();
      MOCK_CLIENT.userinfo.mockResolvedValue({
        sub: 'another-user',
        picture: INLINE_PICTURE,
      });

      await request(app.getHttpServer())
        .get('/api/v1/auth/me/picture')
        .set('Cookie', sessionCookies)
        .expect(404);
    });
  });
});
