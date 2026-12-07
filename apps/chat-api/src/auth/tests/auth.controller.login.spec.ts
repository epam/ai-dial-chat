import { INestApplication } from '@nestjs/common';
import { type JWTVerifyGetKey } from 'jose';
import { generators } from 'openid-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { SessionService } from '../session/session.service';
import {
  request,
  TX_COOKIE,
  CALLBACK_BASE,
  APP_BASE,
  PROXY_BASE,
  PROVIDER_ISSUER,
  MOCK_CLIENT,
  MOCK_REFRESH_SERVICE,
  buildAuthApp,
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

  describe('GET /api/v1/auth/providers', () => {
    it('returns provider list', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/providers')
        .expect(200);
      expect(res.body).toEqual([{ id: 'keycloak', label: 'Keycloak' }]);
    });
  });

  describe('GET /api/v1/auth/login/:providerId', () => {
    it('redirects to IdP and sets tx cookie', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/login/keycloak')
        .expect(302);
      expect(res.headers.location).toContain('keycloak.example.com');
      const cookies: string[] = Array.isArray(res.headers['set-cookie'])
        ? (res.headers['set-cookie'] as string[])
        : [res.headers['set-cookie'] as string];
      const txCookie = cookies.find((c) => c.startsWith(TX_COOKIE));
      expect(txCookie).toBeDefined();
      expect(txCookie).toContain('HttpOnly');
      expect(txCookie).toContain('Secure');
      expect(txCookie).toContain('SameSite=Lax');
      expect(txCookie).toContain('Path=/');
    });

    it('writes a transaction cookie the callback completes the login with', async () => {
      const callbackUrl = `${APP_BASE}/conversation`;
      const login = await request(app.getHttpServer())
        .get(
          `/api/v1/auth/login/keycloak?callbackUrl=${encodeURIComponent(callbackUrl)}`,
        )
        .expect(302);
      const txCookie = (login.headers['set-cookie'] as unknown as string[])
        .find((c) => c.startsWith(`${TX_COOKIE}=`))
        ?.split(';')[0];
      if (!txCookie) throw new Error('Expected a transaction cookie');
      const { state, nonce, code_challenge } =
        MOCK_CLIENT.authorizationUrl.mock.calls.at(-1)?.[0] ?? {};
      MOCK_CLIENT.callbackParams.mockReturnValue({ code: 'code', state });
      MOCK_CLIENT.callback.mockResolvedValue({
        access_token: 'at',
        refresh_token: 'rt',
        expires_at: 9999999999,
        claims: () => ({ sub: 'user-1' }),
      });

      const res = await request(app.getHttpServer())
        .get(`/api/v1/auth/callback/keycloak?code=code&state=${state}`)
        .set('Cookie', txCookie)
        .expect(302);

      expect(res.headers.location).toBe(callbackUrl);
      const [redirectUri, , checks] =
        MOCK_CLIENT.callback.mock.calls.at(-1) ?? [];
      expect(redirectUri).toBe(
        `${CALLBACK_BASE}/api/v1/auth/callback/keycloak`,
      );
      expect(checks).toMatchObject({ state, nonce });
      expect(generators.codeChallenge(checks.code_verifier)).toBe(
        code_challenge,
      );
    });

    it('accepts a safe callbackUrl query', async () => {
      const callbackUrl = encodeURIComponent(`${APP_BASE}/conversation?x=1`);
      const res = await request(app.getHttpServer())
        .get(`/api/v1/auth/login/keycloak?callbackUrl=${callbackUrl}`)
        .expect(302);

      expect(res.headers.location).toContain('keycloak.example.com');
    });

    it('still accepts a callbackUrl on the auth callback base origin when CORS_ORIGIN is unset', async () => {
      configOverride = { CORS_ORIGIN: undefined };
      const callbackUrl = encodeURIComponent(
        `${CALLBACK_BASE}/conversation?x=1`,
      );
      const res = await request(app.getHttpServer())
        .get(`/api/v1/auth/login/keycloak?callbackUrl=${callbackUrl}`)
        .expect(302);

      expect(res.headers.location).toContain('keycloak.example.com');
    });

    it('builds the redirect URI on the additional callback base URL the callbackUrl comes from', async () => {
      configOverride = { AUTH_ADDITIONAL_CALLBACK_BASE_URLS: [PROXY_BASE] };
      const res = await request(app.getHttpServer())
        .get(
          `/api/v1/auth/login/keycloak?callbackUrl=${encodeURIComponent(`${PROXY_BASE}/conversation`)}`,
        )
        .expect(302);

      const redirectUri = `${PROXY_BASE}/api/v1/auth/callback/keycloak`;
      expect(MOCK_CLIENT.authorizationUrl).toHaveBeenCalledWith(
        expect.objectContaining({ redirect_uri: redirectUri }),
      );
      const cookies = res.headers['set-cookie'] as unknown as string[];
      const txCookie = cookies.find((c) => c.startsWith(`${TX_COOKIE}=`));
      if (!txCookie) throw new Error('Expected a transaction cookie');
      const txPayload = await app
        .get(SessionService)
        .decrypt(txCookie.split(';')[0].slice(TX_COOKIE.length + 1));
      expect(JSON.parse(txPayload.at)).toMatchObject({
        callbackUrl: `${PROXY_BASE}/conversation`,
        redirectUri,
      });
    });

    it('keeps the AUTH_CALLBACK_BASE_URL redirect URI for a callbackUrl on CORS_ORIGIN', async () => {
      configOverride = { AUTH_ADDITIONAL_CALLBACK_BASE_URLS: [PROXY_BASE] };
      await request(app.getHttpServer())
        .get(
          `/api/v1/auth/login/keycloak?callbackUrl=${encodeURIComponent(`${APP_BASE}/conversation`)}`,
        )
        .expect(302);

      expect(MOCK_CLIENT.authorizationUrl).toHaveBeenCalledWith(
        expect.objectContaining({
          redirect_uri: `${CALLBACK_BASE}/api/v1/auth/callback/keycloak`,
        }),
      );
    });

    it('returns 400 for a callbackUrl on a proxy origin that is not configured', async () => {
      await request(app.getHttpServer())
        .get(
          `/api/v1/auth/login/keycloak?callbackUrl=${encodeURIComponent(`${PROXY_BASE}/conversation`)}`,
        )
        .expect(400);
    });

    it('passes provider audience to authorization request when configured', async () => {
      await app?.close();
      providerConfigOverride = { audience: 'https://dial-core.example.com' };
      app = await buildApp();

      await request(app.getHttpServer())
        .get('/api/v1/auth/login/keycloak')
        .expect(302);

      expect(MOCK_CLIENT.authorizationUrl).toHaveBeenCalledWith(
        expect.objectContaining({
          audience: 'https://dial-core.example.com',
        }),
      );
    });

    it('returns 400 for unsafe callbackUrl query', async () => {
      await request(app.getHttpServer())
        .get(
          `/api/v1/auth/login/keycloak?callbackUrl=${encodeURIComponent('https://evil.example.com')}`,
        )
        .expect(400);
    });

    it('returns 404 for unknown provider', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/auth/login/unknown')
        .expect(404);
    });

    it('returns 400 for path traversal attempt', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/auth/login/..%2Ftraversal')
        .expect(400);
    });
  });
});
