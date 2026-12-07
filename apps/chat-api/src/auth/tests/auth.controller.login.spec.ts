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

    describe('characterization: login side effects', () => {
      const setCookies = (res: { headers: Record<string, unknown> }) => {
        const header = res.headers['set-cookie'];
        if (header === undefined) return [];
        return Array.isArray(header) ? (header as string[]) : [String(header)];
      };

      const readTransactionEnvelope = async (res: {
        headers: Record<string, unknown>;
      }) => {
        const txCookie = setCookies(res).find((c) =>
          c.startsWith(`${TX_COOKIE}=`),
        );
        if (!txCookie) throw new Error('Expected a transaction cookie');
        return app
          .get(SessionService)
          .decrypt(txCookie.split(';')[0].slice(TX_COOKIE.length + 1));
      };

      it('sets the transaction cookie as the only cookie, with a ten-minute Max-Age', async () => {
        const res = await request(app.getHttpServer())
          .get('/api/v1/auth/login/keycloak')
          .expect(302);

        const cookies = setCookies(res);
        expect(cookies).toHaveLength(1);
        expect(cookies[0].startsWith(`${TX_COOKIE}=`)).toBe(true);
        expect(cookies[0]).toContain('Max-Age=600');
      });

      it('builds the authorization URL from exactly the PKCE, state, nonce, scope and redirect URI parameters', async () => {
        const res = await request(app.getHttpServer())
          .get('/api/v1/auth/login/keycloak')
          .expect(302);

        expect(MOCK_CLIENT.authorizationUrl).toHaveBeenCalledTimes(1);
        const params = MOCK_CLIENT.authorizationUrl.mock.calls[0][0];
        expect(Object.keys(params).sort()).toEqual([
          'code_challenge',
          'code_challenge_method',
          'nonce',
          'redirect_uri',
          'scope',
          'state',
        ]);
        expect(params).toMatchObject({
          redirect_uri: `${CALLBACK_BASE}/api/v1/auth/callback/keycloak`,
          scope: 'openid email profile',
          code_challenge_method: 'S256',
        });
        expect(res.headers.location).toBe(
          MOCK_CLIENT.authorizationUrl.mock.results[0].value,
        );
      });

      it('seals the transaction in a ten-minute envelope with no session data', async () => {
        const callbackUrl = `${APP_BASE}/conversation`;
        const res = await request(app.getHttpServer())
          .get(
            `/api/v1/auth/login/keycloak?callbackUrl=${encodeURIComponent(callbackUrl)}`,
          )
          .expect(302);

        const envelope = await readTransactionEnvelope(res);
        expect(Object.keys(envelope)).toEqual([
          'v',
          'sid',
          'providerId',
          'sub',
          'at',
          'rt',
          'at_exp',
          'session_exp',
          'iat',
          'csrf',
          'claims',
          'bucket',
        ]);
        expect(envelope).toMatchObject({
          v: 2,
          providerId: 'keycloak',
          sub: '',
          rt: '',
          claims: {},
          bucket: '',
        });
        expect(envelope.sid).toEqual(expect.any(String));
        expect(envelope.csrf).toEqual(expect.any(String));
        expect(envelope.at_exp).toBe(envelope.iat + 600);
        expect(envelope.session_exp).toBe(envelope.iat + 600);

        const transaction = JSON.parse(envelope.at) as Record<string, string>;
        const { state, nonce, code_challenge } =
          MOCK_CLIENT.authorizationUrl.mock.calls[0][0];
        expect(Object.keys(transaction)).toEqual([
          'state',
          'nonce',
          'codeVerifier',
          'providerId',
          'callbackUrl',
          'redirectUri',
        ]);
        expect(transaction).toMatchObject({
          state,
          nonce,
          providerId: 'keycloak',
          callbackUrl,
          redirectUri: `${CALLBACK_BASE}/api/v1/auth/callback/keycloak`,
        });
        expect(generators.codeChallenge(transaction.codeVerifier)).toBe(
          code_challenge,
        );
      });

      it('answers 404 for an unknown provider without a cookie or a redirect', async () => {
        const res = await request(app.getHttpServer())
          .get('/api/v1/auth/login/unknown')
          .expect(404);

        expect(res.headers['set-cookie']).toBeUndefined();
        expect(res.headers.location).toBeUndefined();
        expect(MOCK_CLIENT.authorizationUrl).not.toHaveBeenCalled();
      });

      it('answers 400 for an unsafe callbackUrl without a cookie or a redirect', async () => {
        const res = await request(app.getHttpServer())
          .get(
            `/api/v1/auth/login/keycloak?callbackUrl=${encodeURIComponent('https://evil.example.com')}`,
          )
          .expect(400);

        expect(res.body.message).toBe('Invalid callbackUrl');
        expect(res.headers['set-cookie']).toBeUndefined();
        expect(res.headers.location).toBeUndefined();
        expect(MOCK_CLIENT.authorizationUrl).not.toHaveBeenCalled();
      });

      it('answers 404 for an unknown provider before it checks the callbackUrl', async () => {
        const res = await request(app.getHttpServer())
          .get(
            `/api/v1/auth/login/unknown?callbackUrl=${encodeURIComponent('https://evil.example.com')}`,
          )
          .expect(404);

        expect(res.headers['set-cookie']).toBeUndefined();
      });

      it('returns to the root of the first allowed origin when no callbackUrl is given', async () => {
        const res = await request(app.getHttpServer())
          .get('/api/v1/auth/login/keycloak')
          .expect(302);

        const envelope = await readTransactionEnvelope(res);
        expect(JSON.parse(envelope.at)).toMatchObject({
          callbackUrl: `${APP_BASE}/`,
          redirectUri: `${CALLBACK_BASE}/api/v1/auth/callback/keycloak`,
        });
      });
    });
  });
});
