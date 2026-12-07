import { randomUUID } from 'crypto';
import { INestApplication } from '@nestjs/common';
import { UnsecuredJWT, type JWTVerifyGetKey } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { ProviderRegistryService } from '../providers/provider-registry.service';
import { SessionService } from '../session/session.service';
import type { SessionPayload } from '../session/session.types';
import {
  request,
  COOKIE_NAME,
  TX_COOKIE,
  CALLBACK_BASE,
  APP_BASE,
  PROXY_BASE,
  PROVIDER_ISSUER,
  MOCK_CLIENT,
  MOCK_REFRESH_SERVICE,
  MOCK_BUCKET_SERVICE,
  buildAuthApp,
  makeSessionCookie,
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

  describe('GET /api/v1/auth/callback/:providerId', () => {
    it.each([
      {
        scope: 'openid profile',
        refresh_token: 'rt',
        refresh_expires_in: undefined,
        lifetime: 120,
      },
      {
        scope: 'openid profile offline_access',
        refresh_token: 'rt',
        refresh_expires_in: undefined,
        lifetime: 120,
      },
      {
        scope: 'openid profile offline_access',
        refresh_token: 'rt',
        refresh_expires_in: 0,
        lifetime: 120,
      },
      {
        scope: 'openid profile',
        refresh_token: 'rt',
        refresh_expires_in: 60,
        lifetime: 60,
      },
      {
        scope: 'openid profile',
        refresh_token: 'rt',
        refresh_expires_in: 600,
        lifetime: 120,
      },
      {
        scope: 'openid profile offline_access',
        refresh_token: undefined,
        refresh_expires_in: undefined,
        lifetime: 90,
      },
    ])(
      'issues a scope-independent session with the effective lifetime: %j',
      async ({ scope, refresh_token, refresh_expires_in, lifetime }) => {
        configOverride = { AUTH_SESSION_MAX_AGE_SECONDS: 120 };
        providerConfigOverride = { scope };
        const now = Math.floor(Date.now() / 1000);
        const state = 'lifetime-state';
        /* Finish a pre-upgrade transaction to verify the migration boundary. */
        const txCookie = await makeSessionCookie({
          v: 1,
          sub: '',
          rt: '',
          at_exp: now + 600,
          at: JSON.stringify({
            state,
            nonce: 'nonce',
            codeVerifier: 'verifier',
            providerId: 'keycloak',
            callbackUrl: APP_BASE,
          }),
        });
        MOCK_CLIENT.callbackParams.mockReturnValue({ code: 'code', state });
        MOCK_CLIENT.callback.mockResolvedValue({
          access_token: 'at',
          refresh_token,
          refresh_expires_in,
          expires_at: now + 90,
          claims: () => ({ sub: 'user-1' }),
        });

        const res = await request(app.getHttpServer())
          .get(`/api/v1/auth/callback/keycloak?code=code&state=${state}`)
          .set('Cookie', `${TX_COOKIE}=${txCookie}`)
          .expect(302);
        const cookies = res.headers['set-cookie'] as unknown as string[];
        const cookie = cookies.find((value) =>
          value.startsWith(`${COOKIE_NAME}=`),
        );
        if (!cookie) throw new Error('Expected a session cookie');
        const token = cookie.split(';')[0].slice(COOKIE_NAME.length + 1);
        const session = await app.get(SessionService).decrypt(token);
        expect(session.v).toBe(2);
        expect(session.session_exp - session.iat).toBe(120);
        const maxAge = Number(cookie.match(/Max-Age=(\d+)/)?.[1]);
        expect(maxAge).toBeGreaterThanOrEqual(lifetime - 2);
        expect(maxAge).toBeLessThanOrEqual(lifetime);
        if (refresh_expires_in) {
          expect(session.rt_exp).toBeGreaterThanOrEqual(
            now + refresh_expires_in,
          );
          expect(session.rt_exp).toBeLessThanOrEqual(
            Math.floor(Date.now() / 1000) + refresh_expires_in,
          );
        } else {
          expect(session.rt_exp).toBeUndefined();
        }
      },
    );

    it('sets session cookie and redirects to callbackUrl with valid code+state', async () => {
      const state = 'valid-state';
      const txCookieValue = await makeTxCookie({
        state,
        nonce: 'nonce',
        codeVerifier: 'verifier',
        providerId: 'keycloak',
        callbackUrl: `${APP_BASE}/conversation`,
      });

      MOCK_CLIENT.callbackParams.mockReturnValue({ code: 'code', state });
      MOCK_CLIENT.callback.mockResolvedValue({
        access_token: 'at',
        refresh_token: 'rt',
        expires_at: 9999999999,
        claims: () => ({
          sub: 'user-1',
          email: 'u@example.com',
        }),
      });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/auth/callback/keycloak?code=code&state=${state}`)
        .set('Cookie', `${TX_COOKIE}=${txCookieValue}`)
        .expect(302);

      expect(res.headers.location).toBe(`${APP_BASE}/conversation`);
      /* A transaction that recorded no redirect URI was built from AUTH_CALLBACK_BASE_URL. */
      expect(MOCK_CLIENT.callback).toHaveBeenCalledWith(
        `${CALLBACK_BASE}/api/v1/auth/callback/keycloak`,
        expect.anything(),
        expect.anything(),
      );
      const cookies: string[] = Array.isArray(res.headers['set-cookie'])
        ? (res.headers['set-cookie'] as string[])
        : [res.headers['set-cookie'] as string];
      const sessCookie = cookies.find((c) => c.startsWith(COOKIE_NAME));
      expect(sessCookie).toBeDefined();
    });

    it('exchanges the code with the redirect URI the transaction recorded', async () => {
      configOverride = { AUTH_ADDITIONAL_CALLBACK_BASE_URLS: [PROXY_BASE] };
      const state = 'proxy-state';
      const redirectUri = `${PROXY_BASE}/api/v1/auth/callback/keycloak`;
      const txCookieValue = await makeTxCookie({
        state,
        nonce: 'nonce',
        codeVerifier: 'verifier',
        providerId: 'keycloak',
        callbackUrl: `${PROXY_BASE}/conversation`,
        redirectUri,
      });
      MOCK_CLIENT.callbackParams.mockReturnValue({ code: 'code', state });
      MOCK_CLIENT.callback.mockResolvedValue({
        access_token: 'at',
        refresh_token: 'rt',
        expires_at: 9999999999,
        claims: () => ({ sub: 'user-1' }),
      });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/auth/callback/keycloak?code=code&state=${state}`)
        .set('Cookie', `${TX_COOKIE}=${txCookieValue}`)
        .expect(302);

      expect(res.headers.location).toBe(`${PROXY_BASE}/conversation`);
      expect(MOCK_CLIENT.callback).toHaveBeenCalledWith(
        redirectUri,
        expect.anything(),
        expect.anything(),
      );
    });

    it('exchanges the code with the recorded redirect URI on an instance whose configuration does not list it', async () => {
      /* Mid-rollout, the callback can reach an instance without AUTH_ADDITIONAL_CALLBACK_BASE_URLS. */
      const state = 'rollout-proxy-state';
      const redirectUri = `${PROXY_BASE}/api/v1/auth/callback/keycloak`;
      const txCookieValue = await makeTxCookie({
        state,
        nonce: 'nonce',
        codeVerifier: 'verifier',
        providerId: 'keycloak',
        callbackUrl: `${APP_BASE}/conversation`,
        redirectUri,
      });
      MOCK_CLIENT.callbackParams.mockReturnValue({ code: 'code', state });
      MOCK_CLIENT.callback.mockResolvedValue({
        access_token: 'at',
        refresh_token: 'rt',
        expires_at: 9999999999,
        claims: () => ({ sub: 'user-1' }),
      });

      await request(app.getHttpServer())
        .get(`/api/v1/auth/callback/keycloak?code=code&state=${state}`)
        .set('Cookie', `${TX_COOKIE}=${txCookieValue}`)
        .expect(302);

      expect(MOCK_CLIENT.callback).toHaveBeenCalledWith(
        redirectUri,
        expect.anything(),
        expect.anything(),
      );
    });

    it('sets SameSite=None session cookies for secure overlay embedding', async () => {
      await app?.close();
      configOverride = {
        AUTH_COOKIE_SECURE: true,
        OVERLAY_ENABLED: true,
        ALLOWED_IFRAME_ORIGINS: ['https://host.example.com'],
      };
      app = await buildApp();

      const state = 'valid-state';
      const txCookieValue = await makeTxCookie({
        state,
        nonce: 'nonce',
        codeVerifier: 'verifier',
        providerId: 'keycloak',
        callbackUrl: `${APP_BASE}/auth/popup-callback?channel=flow-1`,
      });

      MOCK_CLIENT.callbackParams.mockReturnValue({ code: 'code', state });
      MOCK_CLIENT.callback.mockResolvedValue({
        access_token: 'at',
        refresh_token: 'rt',
        expires_at: 9999999999,
        claims: () => ({
          sub: 'user-1',
          email: 'u@example.com',
        }),
      });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/auth/callback/keycloak?code=code&state=${state}`)
        .set('Cookie', `${TX_COOKIE}=${txCookieValue}`)
        .expect(302);

      const cookies: string[] = Array.isArray(res.headers['set-cookie'])
        ? (res.headers['set-cookie'] as string[])
        : [res.headers['set-cookie'] as string];
      const sessCookie = cookies.find((c) => c.startsWith(COOKIE_NAME));
      expect(sessCookie).toContain('SameSite=None');
      expect(sessCookie).toContain('Secure');
    });

    it('splits a large session cookie into chunks', async () => {
      const state = 'valid-state';
      const txCookieValue = await makeTxCookie({
        state,
        nonce: 'nonce',
        codeVerifier: 'verifier',
        providerId: 'keycloak',
        callbackUrl: `${APP_BASE}/conversation`,
      });

      MOCK_CLIENT.callbackParams.mockReturnValue({ code: 'code', state });
      MOCK_CLIENT.callback.mockResolvedValue({
        access_token: 'x'.repeat(5000),
        refresh_token: 'rt',
        expires_at: 9999999999,
        claims: () => ({
          sub: 'user-1',
          email: 'u@example.com',
        }),
      });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/auth/callback/keycloak?code=code&state=${state}`)
        .set('Cookie', `${TX_COOKIE}=${txCookieValue}`)
        .expect(302);

      const cookies: string[] = Array.isArray(res.headers['set-cookie'])
        ? (res.headers['set-cookie'] as string[])
        : [res.headers['set-cookie'] as string];
      const clearedBaseCookie = cookies.find((c) =>
        c.startsWith(`${COOKIE_NAME}=`),
      );
      const sessionChunks = cookies
        .filter((c) => c.startsWith(`${COOKIE_NAME}.`))
        .sort((a, b) => {
          const aIndex = Number(a.slice(COOKIE_NAME.length + 1).split('=')[0]);
          const bIndex = Number(b.slice(COOKIE_NAME.length + 1).split('=')[0]);
          return aIndex - bIndex;
        });
      const cookieValue = sessionChunks
        .map((c) => c.match(/^[^=]+=([^;]+)/)?.[1] ?? '')
        .join('');

      expect(clearedBaseCookie).toMatch(/Max-Age=0/i);
      expect(sessionChunks.length).toBeGreaterThan(1);
      const payload = await app.get(SessionService).decrypt(cookieValue);
      expect(payload.at).toBe('x'.repeat(5000));
      expect(payload.at_exp).toBe(9999999999);
      expect(payload.rt).toBe('rt');
    });

    it('defaults callback redirect to app root when tx cookie has no callbackUrl', async () => {
      const state = 'valid-state';
      const txCookieValue = await makeTxCookie({
        state,
        nonce: 'nonce',
        codeVerifier: 'verifier',
        providerId: 'keycloak',
      });

      MOCK_CLIENT.callbackParams.mockReturnValue({ code: 'code', state });
      MOCK_CLIENT.callback.mockResolvedValue({
        access_token: 'at',
        refresh_token: 'rt',
        expires_at: 9999999999,
        claims: () => ({
          sub: 'user-1',
          email: 'u@example.com',
        }),
      });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/auth/callback/keycloak?code=code&state=${state}`)
        .set('Cookie', `${TX_COOKIE}=${txCookieValue}`)
        .expect(302);

      expect(res.headers.location).toBe(`${APP_BASE}/`);
    });

    it('returns 400 on state mismatch', async () => {
      const txCookieValue = await makeTxCookie({
        state: 'correct-state',
        nonce: 'nonce',
        codeVerifier: 'verifier',
        providerId: 'keycloak',
      });
      MOCK_CLIENT.callbackParams.mockReturnValue({
        code: 'code',
        state: 'wrong-state',
      });

      await request(app.getHttpServer())
        .get('/api/v1/auth/callback/keycloak?code=code&state=wrong-state')
        .set('Cookie', `${TX_COOKIE}=${txCookieValue}`)
        .expect(400);
    });

    it('accepts Keycloak-style extra query params (iss, session_state)', async () => {
      const state = 'valid-state';
      const txCookieValue = await makeTxCookie({
        state,
        nonce: 'nonce',
        codeVerifier: 'verifier',
        providerId: 'keycloak',
      });
      MOCK_CLIENT.callbackParams.mockReturnValue({ code: 'code', state });
      MOCK_CLIENT.callback.mockResolvedValue({
        access_token: 'at',
        refresh_token: 'rt',
        expires_at: 9999999999,
        claims: () => ({ sub: 'user-1', email: 'u@example.com' }),
      });

      const issEncoded = encodeURIComponent(
        'https://kc.example.com/realms/chat',
      );
      const res = await request(app.getHttpServer())
        .get(
          `/api/v1/auth/callback/keycloak?code=code&state=${state}&iss=${issEncoded}&session_state=abc-123`,
        )
        .set('Cookie', `${TX_COOKIE}=${txCookieValue}`)
        .expect(302);

      expect(res.headers.location).toBe(`${APP_BASE}/`);
    });

    it('returns 400 with the error code but never reflects the IdP error_description (was reflected)', async () => {
      const res = await request(app.getHttpServer())
        .get(
          '/api/v1/auth/callback/keycloak?error=access_denied&error_description=User%20cancelled',
        )
        .expect(400);
      expect(res.body.message).toBe('Authentication failed: access_denied');
      expect(JSON.stringify(res.body)).not.toContain('User cancelled');
    });

    it('returns 400 with a fixed message when the IdP error is not an OAuth error code', async () => {
      const res = await request(app.getHttpServer())
        .get(
          '/api/v1/auth/callback/keycloak?error=%3Cb%3Eoops%3C%2Fb%3E%0D%0Aforged',
        )
        .expect(400);
      expect(res.body.message).toBe('Authentication failed');
    });

    it('returns 400 on issuer mismatch (RFC 9207)', async () => {
      const state = 'valid-state';
      const txCookieValue = await makeTxCookie({
        state,
        nonce: 'nonce',
        codeVerifier: 'verifier',
        providerId: 'keycloak',
      });

      await request(app.getHttpServer())
        .get(
          `/api/v1/auth/callback/keycloak?code=code&state=${state}&iss=https%3A%2F%2Fevil.example.com`,
        )
        .set('Cookie', `${TX_COOKIE}=${txCookieValue}`)
        .expect(400);
    });

    it('returns 400 when code is missing', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/auth/callback/keycloak?state=some-state')
        .expect(400);
    });

    it('returns 400 when transaction cookie is expired', async () => {
      const state = 'valid-state';
      const expiredTxCookie = await (async () => {
        const inner = {
          v: 1 as const,
          sid: randomUUID(),
          providerId: 'keycloak',
          sub: '',
          at: JSON.stringify({
            state,
            nonce: 'nonce',
            codeVerifier: 'verifier',
            providerId: 'keycloak',
          }),
          rt: '',
          at_exp: Math.floor(Date.now() / 1000) - 1, // already expired
          rt_exp: 0,
          iat: Math.floor(Date.now() / 1000) - 700,
          csrf: randomUUID(),
          claims: {},
          bucket: '',
        };
        return makeSessionCookie(inner);
      })();

      await request(app.getHttpServer())
        .get(`/api/v1/auth/callback/keycloak?code=code&state=${state}`)
        .set('Cookie', `${TX_COOKIE}=${expiredTxCookie}`)
        .expect(400);
    });

    it('stores only allowlisted claims in session cookie', async () => {
      const state = 'valid-state';
      const txCookieValue = await makeTxCookie({
        state,
        nonce: 'nonce',
        codeVerifier: 'verifier',
        providerId: 'keycloak',
        callbackUrl: `${APP_BASE}/conversation`,
      });

      MOCK_CLIENT.callbackParams.mockReturnValue({ code: 'code', state });
      MOCK_CLIENT.callback.mockResolvedValue({
        access_token: 'at',
        refresh_token: 'rt',
        expires_at: 9999999999,
        claims: () => ({
          sub: 'user-1',
          email: 'u@example.com',
          name: 'Test User',
          phone_number: '+1234567890', // should NOT be stored
          address: { formatted: '123 St' }, // should NOT be stored
          roles: ['admin'],
        }),
      });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/auth/callback/keycloak?code=code&state=${state}`)
        .set('Cookie', `${TX_COOKIE}=${txCookieValue}`)
        .expect(302);

      const rawCookies: string[] = Array.isArray(res.headers['set-cookie'])
        ? (res.headers['set-cookie'] as string[])
        : [res.headers['set-cookie'] as string];
      const sessCookieHeader = rawCookies.find((c) =>
        c.startsWith(COOKIE_NAME),
      );
      expect(sessCookieHeader).toBeDefined();
      if (!sessCookieHeader) {
        throw new Error('Expected session cookie header to be present');
      }
      const cookieValue = sessCookieHeader.split(';')[0].split('=')[1];
      const payload = await app.get(SessionService).decrypt(cookieValue);

      expect(payload.session_exp - payload.iat).toBe(2592000);
      expect(payload.claims['email']).toBe('u@example.com');
      expect(payload.claims['name']).toBe('Test User');
      expect(payload.claims['roles']).toEqual(['admin']);
      expect(payload.claims['phone_number']).toBeUndefined();
      expect(payload.claims['address']).toBeUndefined();
    });

    describe('characterization: callback side effects', () => {
      const setCookies = (res: { headers: Record<string, unknown> }) =>
        [res.headers['set-cookie'] ?? []].flat() as string[];

      const expectNoWrites = (res: { headers: Record<string, unknown> }) => {
        expect(res.headers['set-cookie']).toBeUndefined();
        expect(res.headers['location']).toBeUndefined();
      };

      const validTx = (overrides: Record<string, unknown> = {}) =>
        makeTxCookie({
          state: 'char-state',
          nonce: 'char-nonce',
          codeVerifier: 'char-verifier',
          providerId: 'keycloak',
          callbackUrl: `${APP_BASE}/conversation`,
          ...overrides,
        });

      const callbackWithTx = (txCookie: string, state = 'char-state') =>
        request(app.getHttpServer())
          .get(`/api/v1/auth/callback/keycloak?code=code&state=${state}`)
          .set('Cookie', `${TX_COOKIE}=${txCookie}`);

      const mockExchange = (tokenSet: Record<string, unknown> = {}) => {
        MOCK_CLIENT.callbackParams.mockReturnValue({
          code: 'code',
          state: 'char-state',
        });
        MOCK_CLIENT.callback.mockResolvedValue({
          access_token: 'at',
          refresh_token: 'rt',
          expires_at: 9999999999,
          claims: () => ({ sub: 'user-1' }),
          ...tokenSet,
        });
      };

      const readSession = async (res: {
        headers: Record<string, unknown>;
      }): Promise<SessionPayload> => {
        const cookie = setCookies(res).find((value) =>
          value.startsWith(`${COOKIE_NAME}=`),
        );
        if (!cookie) throw new Error('Expected a session cookie');
        const token = cookie.split(';')[0].slice(COOKIE_NAME.length + 1);
        return app.get(SessionService).decrypt(token);
      };

      it('rejects an IdP error without a description using the error code and writes nothing', async () => {
        const res = await request(app.getHttpServer())
          .get('/api/v1/auth/callback/keycloak?error=access_denied')
          .expect(400);

        expect(res.body.message).toBe('Authentication failed: access_denied');
        expectNoWrites(res);
      });

      it('rejects a code without a state as missing callback parameters', async () => {
        const res = await request(app.getHttpServer())
          .get('/api/v1/auth/callback/keycloak?code=code')
          .expect(400);

        expect(res.body.message).toBe(
          'Missing required callback parameters (code, state)',
        );
        expectNoWrites(res);
      });

      it('rejects a callback without a transaction cookie before resolving the provider', async () => {
        const res = await request(app.getHttpServer())
          .get('/api/v1/auth/callback/keycloak?code=code&state=char-state')
          .expect(400);

        expect(res.body.message).toBe('Missing transaction cookie');
        expect(
          app.get(ProviderRegistryService).getProvider,
        ).not.toHaveBeenCalled();
        expect(MOCK_CLIENT.callback).not.toHaveBeenCalled();
        expectNoWrites(res);
      });

      it('rejects a transaction cookie that does not decrypt as invalid', async () => {
        const res = await callbackWithTx('not-a-jwe').expect(400);

        expect(res.body.message).toBe('Invalid transaction cookie');
        expectNoWrites(res);
      });

      it('rejects a transaction cookie whose payload is not JSON as invalid', async () => {
        const txCookie = await makeSessionCookie({
          v: 2,
          sid: randomUUID(),
          providerId: 'keycloak',
          sub: '',
          at: 'not json',
          rt: '',
          at_exp: 9999999999,
          session_exp: 9999999999,
          iat: Math.floor(Date.now() / 1000),
          csrf: randomUUID(),
          claims: {},
          bucket: '',
        });

        const res = await callbackWithTx(txCookie).expect(400);

        expect(res.body.message).toBe('Invalid transaction cookie');
        expectNoWrites(res);
      });

      it('rejects a transaction cookie with a non-integer expiry as expired', async () => {
        const txCookie = await makeSessionCookie({
          v: 2,
          sid: randomUUID(),
          providerId: 'keycloak',
          sub: '',
          at: JSON.stringify({
            state: 'char-state',
            nonce: 'char-nonce',
            codeVerifier: 'char-verifier',
            providerId: 'keycloak',
          }),
          rt: '',
          at_exp: 9999999999.5,
          session_exp: 9999999999,
          iat: Math.floor(Date.now() / 1000),
          csrf: randomUUID(),
          claims: {},
          bucket: '',
        });

        const res = await callbackWithTx(txCookie).expect(400);

        expect(res.body.message).toBe('Transaction expired');
        expectNoWrites(res);
      });

      it('rejects a transaction recorded for another provider before resolving the provider', async () => {
        const txCookie = await validTx({ providerId: 'other-provider' });

        const res = await callbackWithTx(txCookie).expect(400);

        expect(res.body.message).toBe('Provider mismatch');
        expect(
          app.get(ProviderRegistryService).getProvider,
        ).not.toHaveBeenCalled();
        expect(MOCK_CLIENT.callback).not.toHaveBeenCalled();
        expectNoWrites(res);
      });

      it('answers 502 when the code exchange fails and keeps the transaction cookie', async () => {
        MOCK_CLIENT.callbackParams.mockReturnValue({
          code: 'code',
          state: 'char-state',
        });
        MOCK_CLIENT.callback.mockRejectedValueOnce(new Error('idp down'));
        const txCookie = await validTx();

        const res = await callbackWithTx(txCookie).expect(502);

        expect(res.body.message).toBe('Token exchange failed');
        expectNoWrites(res);
      });

      it('exchanges the code with the request parameters and the transaction state, nonce and PKCE verifier', async () => {
        mockExchange();
        const txCookie = await validTx({
          nonce: 'pkce-nonce',
          codeVerifier: 'pkce-verifier',
        });

        await callbackWithTx(txCookie).expect(302);

        expect(MOCK_CLIENT.callbackParams).toHaveBeenCalledTimes(1);
        const [incoming] = MOCK_CLIENT.callbackParams.mock.calls[0] as [
          { url: string; method: string },
        ];
        expect(incoming.method).toBe('GET');
        expect(incoming.url).toBe(
          '/api/v1/auth/callback/keycloak?code=code&state=char-state',
        );
        expect(MOCK_CLIENT.callback).toHaveBeenCalledWith(
          `${CALLBACK_BASE}/api/v1/auth/callback/keycloak`,
          { code: 'code', state: 'char-state' },
          {
            state: 'char-state',
            nonce: 'pkce-nonce',
            code_verifier: 'pkce-verifier',
          },
        );
      });

      it('expires the transaction cookie and sets the session cookie with its security attributes', async () => {
        mockExchange();
        const txCookie = await validTx();

        const res = await callbackWithTx(txCookie).expect(302);

        const cookies = setCookies(res);
        const txCleared = cookies.find((value) =>
          value.startsWith(`${TX_COOKIE}=;`),
        );
        expect(txCleared).toBeDefined();
        expect(txCleared).toMatch(/Max-Age=0/);
        const session = cookies.find((value) =>
          value.startsWith(`${COOKIE_NAME}=`),
        );
        expect(session).toBeDefined();
        for (const cookie of [txCleared, session]) {
          expect(cookie).toContain('HttpOnly');
          expect(cookie).toContain('Secure');
          expect(cookie).toContain('SameSite=Lax');
          expect(cookie).toContain('Path=/');
        }
        expect(
          cookies.findIndex((value) => value.startsWith(`${COOKIE_NAME}=`)),
        ).toBeLessThan(
          cookies.findIndex((value) => value.startsWith(`${TX_COOKIE}=`)),
        );
      });

      it('stores the roles claim from the access token instead of the ID token', async () => {
        mockExchange({
          access_token: new UnsecuredJWT({ roles: ['from-access-token'] })
            .setSubject('user-1')
            .encode(),
          claims: () => ({ sub: 'user-1', roles: ['from-id-token'] }),
        });
        const txCookie = await validTx();

        const res = await callbackWithTx(txCookie).expect(302);

        const session = await readSession(res);
        expect(session.claims['roles']).toEqual(['from-access-token']);
      });

      it('stores a dotted roles claim resolved from the access token under its flat key', async () => {
        providerConfigOverride = { rolesClaim: 'realm_access.roles' };
        mockExchange({
          access_token: new UnsecuredJWT({
            realm_access: { roles: ['realm-admin'] },
          })
            .setSubject('user-1')
            .encode(),
        });
        const txCookie = await validTx();

        const res = await callbackWithTx(txCookie).expect(302);

        const session = await readSession(res);
        expect(session.claims['realm_access.roles']).toEqual(['realm-admin']);
        expect(session.claims['realm_access']).toBeUndefined();
      });

      it('completes the login with an empty bucket when the bucket lookup fails', async () => {
        mockExchange();
        MOCK_BUCKET_SERVICE.getUserBucket.mockRejectedValueOnce(
          new Error('core down'),
        );

        const failed = await callbackWithTx(await validTx()).expect(302);
        expect((await readSession(failed)).bucket).toBe('');

        const succeeded = await callbackWithTx(await validTx()).expect(302);
        expect((await readSession(succeeded)).bucket).toBe('test-bucket');
      });

      it('fills the session defaults for a token set without expiry or refresh token', async () => {
        mockExchange({
          expires_at: undefined,
          refresh_token: undefined,
          id_token: 'id-token-value',
        });
        const txCookie = await validTx();
        const before = Math.floor(Date.now() / 1000);

        const res = await callbackWithTx(txCookie).expect(302);

        const after = Math.floor(Date.now() / 1000);
        const session = await readSession(res);
        expect(session.at_exp).toBeGreaterThanOrEqual(before + 3600);
        expect(session.at_exp).toBeLessThanOrEqual(after + 3600);
        expect(session.rt).toBe('');
        expect(session.it).toBe('id-token-value');
        expect('pic' in session).toBe(false);
      });

      it('rejects a transaction whose callbackUrl is on an unconfigured origin before the exchange', async () => {
        mockExchange();
        const txCookie = await validTx({
          callbackUrl: 'https://evil.example.com/conversation',
        });

        const res = await callbackWithTx(txCookie).expect(400);

        expect(res.body.message).toBe('Invalid callbackUrl');
        expect(MOCK_CLIENT.callback).not.toHaveBeenCalled();
        expectNoWrites(res);
      });
    });
  });
});
