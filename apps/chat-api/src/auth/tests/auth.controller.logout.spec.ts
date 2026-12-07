import { INestApplication } from '@nestjs/common';
import { type JWTVerifyGetKey } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import {
  request,
  COOKIE_NAME,
  CALLBACK_BASE,
  APP_BASE,
  PROXY_BASE,
  PROVIDER_ISSUER,
  MOCK_CLIENT,
  MOCK_REFRESH_SERVICE,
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

  describe('POST /api/v1/auth/logout', () => {
    afterEach(() => {
      MOCK_CLIENT.issuer.metadata = {};
    });

    it('clears session cookie and redirects to / when provider has no end_session_endpoint', async () => {
      const sessCookie = await makeSessionCookie(sampleSession);
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Origin', CALLBACK_BASE)
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(302);

      expect(res.headers.location).toBe('/');
      const cookies: string[] = Array.isArray(res.headers['set-cookie'])
        ? (res.headers['set-cookie'] as string[])
        : [res.headers['set-cookie'] as string];
      const cleared = cookies.find((c) => c?.startsWith(COOKIE_NAME));
      expect(cleared).toBeDefined();
      expect(cleared).toMatch(/Max-Age=0/i);
    });

    it('redirects to end_session_endpoint when provider supports it', async () => {
      MOCK_CLIENT.issuer.metadata = {
        end_session_endpoint: 'https://keycloak.example.com/end-session',
      };
      const sessCookie = await makeSessionCookie(sampleSession);
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Origin', CALLBACK_BASE)
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(302);

      expect(res.headers.location).toContain(
        'keycloak.example.com/end-session',
      );
      expect(MOCK_CLIENT.endSessionUrl).toHaveBeenCalledTimes(1);
    });

    it('moves the post-logout redirect onto the additional callback base URL the browser logs out from', async () => {
      configOverride = { AUTH_ADDITIONAL_CALLBACK_BASE_URLS: [PROXY_BASE] };
      providerConfigOverride = { postLogoutRedirectUri: CALLBACK_BASE };
      MOCK_CLIENT.issuer.metadata = {
        end_session_endpoint: 'https://keycloak.example.com/end-session',
      };
      const sessCookie = await makeSessionCookie(sampleSession);
      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Origin', PROXY_BASE)
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(302);

      expect(MOCK_CLIENT.endSessionUrl).toHaveBeenCalledWith(
        expect.objectContaining({ post_logout_redirect_uri: PROXY_BASE }),
      );
    });

    it('keeps the configured post-logout redirect for a logout from AUTH_CALLBACK_BASE_URL', async () => {
      configOverride = { AUTH_ADDITIONAL_CALLBACK_BASE_URLS: [PROXY_BASE] };
      providerConfigOverride = { postLogoutRedirectUri: CALLBACK_BASE };
      MOCK_CLIENT.issuer.metadata = {
        end_session_endpoint: 'https://keycloak.example.com/end-session',
      };
      const sessCookie = await makeSessionCookie(sampleSession);
      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Origin', CALLBACK_BASE)
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(302);

      expect(MOCK_CLIENT.endSessionUrl).toHaveBeenCalledWith(
        expect.objectContaining({ post_logout_redirect_uri: CALLBACK_BASE }),
      );
    });

    it('responds 302 gracefully with no session cookie', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Origin', CALLBACK_BASE)
        .expect(302);

      expect(res.headers.location).toBe('/');
    });

    it('returns 403 when Origin header is absent (CSRF logout protection)', async () => {
      const sessCookie = await makeSessionCookie(sampleSession);
      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(403);
    });

    it('returns 403 when Origin is from an untrusted domain', async () => {
      const sessCookie = await makeSessionCookie(sampleSession);
      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Origin', 'https://evil.example.com')
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(403);
    });

    it('accepts Referer as fallback for Origin check', async () => {
      const sessCookie = await makeSessionCookie(sampleSession);
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Referer', `${CALLBACK_BASE}/some/page`)
        .set('Cookie', `${COOKIE_NAME}=${sessCookie}`)
        .expect(302);

      expect(res.headers.location).toBe('/');
    });

    it('decrypts and clears chunked session cookies on logout', async () => {
      const sessCookie = await makeSessionCookie({
        ...sampleSession,
        at: 'x'.repeat(5000),
      });
      const splitAt = 3800;
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Origin', CALLBACK_BASE)
        .set('Cookie', [
          `${COOKIE_NAME}.0=${sessCookie.slice(0, splitAt)}`,
          `${COOKIE_NAME}.1=${sessCookie.slice(splitAt)}`,
        ])
        .expect(302);

      expect(res.headers.location).toBe('/');
      const cookies: string[] = Array.isArray(res.headers['set-cookie'])
        ? (res.headers['set-cookie'] as string[])
        : [res.headers['set-cookie'] as string];
      expect(cookies.find((c) => c.startsWith(`${COOKIE_NAME}.0=`))).toMatch(
        /Max-Age=0/i,
      );
      expect(cookies.find((c) => c.startsWith(`${COOKIE_NAME}.1=`))).toMatch(
        /Max-Age=0/i,
      );
    });

    it('under header auth: is a no-op success with no Set-Cookie and no redirect', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Authorization', 'Bearer some-token')
        .expect(200);

      expect(res.headers['set-cookie']).toBeUndefined();
      expect(res.headers.location).toBeUndefined();
    });

    describe('characterization: logout side effects', () => {
      const END_SESSION = 'https://keycloak.example.com/end-session';

      const sessionCookieHeader = (res: {
        headers: Record<string, unknown>;
      }): string | undefined =>
        ([res.headers['set-cookie'] ?? []].flat() as string[]).find((value) =>
          value.startsWith(`${COOKIE_NAME}=`),
        );

      const logoutWith = (cookie: string) =>
        request(app.getHttpServer())
          .post('/api/v1/auth/logout')
          .set('Origin', CALLBACK_BASE)
          .set('Cookie', `${COOKIE_NAME}=${cookie}`);

      it('accepts an Origin listed in CORS_ORIGIN', async () => {
        const res = await request(app.getHttpServer())
          .post('/api/v1/auth/logout')
          .set('Origin', APP_BASE)
          .expect(302);

        expect(res.headers.location).toBe('/');
      });

      it('rejects a malformed Referer without Origin as an untrusted origin with 403 (was 500)', async () => {
        const res = await request(app.getHttpServer())
          .post('/api/v1/auth/logout')
          .set('Referer', 'not a url')
          .expect(403);

        expect(res.body.message).toBe('Origin check failed');

        expect(res.headers['set-cookie']).toBeUndefined();
        expect(res.headers.location).toBeUndefined();
      });

      it('expires a session cookie that does not decrypt and redirects to / without contacting the IdP', async () => {
        MOCK_CLIENT.issuer.metadata = {
          revocation_endpoint: 'https://keycloak.example.com/revoke',
          end_session_endpoint: END_SESSION,
        };

        const res = await logoutWith('not-a-jwe').expect(302);

        expect(res.headers.location).toBe('/');
        expect(sessionCookieHeader(res)).toMatch(/Max-Age=0/);
        expect(MOCK_CLIENT.revoke).not.toHaveBeenCalled();
        expect(MOCK_CLIENT.endSessionUrl).not.toHaveBeenCalled();
      });

      it('revokes the session refresh token only when the provider advertises revocation and a token exists', async () => {
        MOCK_CLIENT.issuer.metadata = {
          revocation_endpoint: 'https://keycloak.example.com/revoke',
        };

        await logoutWith(await makeSessionCookie(sampleSession)).expect(302);
        expect(MOCK_CLIENT.revoke).toHaveBeenCalledTimes(1);
        expect(MOCK_CLIENT.revoke).toHaveBeenCalledWith('refresh-token');

        MOCK_CLIENT.revoke.mockClear();
        await logoutWith(
          await makeSessionCookie({ ...sampleSession, rt: '' }),
        ).expect(302);
        expect(MOCK_CLIENT.revoke).not.toHaveBeenCalled();
      });

      it('passes the stored ID token as id_token_hint only when the session holds one', async () => {
        MOCK_CLIENT.issuer.metadata = { end_session_endpoint: END_SESSION };

        await logoutWith(
          await makeSessionCookie({ ...sampleSession, it: 'id-token-value' }),
        ).expect(302);
        expect(MOCK_CLIENT.endSessionUrl).toHaveBeenLastCalledWith({
          post_logout_redirect_uri: 'https://app.example.com',
          id_token_hint: 'id-token-value',
        });

        await logoutWith(await makeSessionCookie(sampleSession)).expect(302);
        const [lastArgs] = MOCK_CLIENT.endSessionUrl.mock.lastCall as [
          Record<string, unknown>,
        ];
        expect('id_token_hint' in lastArgs).toBe(false);
      });

      it('still expires the session cookie when the session names an unknown provider', async () => {
        const res = await logoutWith(
          await makeSessionCookie({ ...sampleSession, providerId: 'unknown' }),
        ).expect(404);

        expect(sessionCookieHeader(res)).toMatch(/Max-Age=0/);
        expect(res.headers.location).toBeUndefined();
      });

      it('still redirects to the end-session URL when revocation fails', async () => {
        MOCK_CLIENT.issuer.metadata = {
          revocation_endpoint: 'https://keycloak.example.com/revoke',
          end_session_endpoint: END_SESSION,
        };
        MOCK_CLIENT.revoke.mockRejectedValueOnce(new Error('revoke failed'));

        const res = await logoutWith(
          await makeSessionCookie(sampleSession),
        ).expect(302);

        expect(res.headers.location).toBe(END_SESSION);
        expect(MOCK_CLIENT.revoke).toHaveBeenCalledTimes(1);
      });
    });
  });
});
