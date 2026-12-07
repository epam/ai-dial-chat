import { randomUUID } from 'crypto';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import {
  CompactEncrypt,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  UnsecuredJWT,
  type JWTVerifyGetKey,
} from 'jose';
import { generators } from 'openid-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../config/environment.config';
import { AdminRoleService } from './admin-role.service';
import { AuthController } from './auth.controller';
import { BucketService } from './bucket/bucket.service';
import { AuthCallbackService } from './callback/auth-callback.service';
import { KeysService } from './keys/keys.service';
import { AuthLogoutService } from './logout/auth-logout.service';
import { ProviderRegistryService } from './providers/provider-registry.service';
import { RefreshService } from './refresh/refresh.service';
import { SessionGuard } from './session/session.guard';
import { SessionService } from './session/session.service';
import type { SessionPayload } from './session/session.types';
import { AUTH_STRATEGIES } from './strategies/auth-strategies.token';
import { CookieSessionStrategy } from './strategies/cookie-session.strategy';
import { HeaderTokenStrategy } from './strategies/header-token.strategy';
import { UserRolesService } from './user-roles.service';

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

// supertest is CJS; use require to avoid vite ESM interop issues
const request = require('supertest') as (
  app: Parameters<typeof import('supertest')>[0],
) => import('supertest').SuperTest<import('supertest').Test>;

const ACTIVE_HEX = 'a'.repeat(64);
const ACTIVE_KEY = new Uint8Array(Buffer.from(ACTIVE_HEX, 'hex'));
const COOKIE_NAME = '__Host-chat.sess';
const TX_COOKIE = '__Host-chat.tx';
const CALLBACK_BASE = 'http://localhost:5000';
const APP_BASE = 'http://localhost:4207';
const PROXY_BASE = 'https://chat-proxy.example.net';
const PROVIDER_ISSUER = 'https://kc.example.com/realms/chat';
const JWKS_URI = 'https://kc.example.com/realms/chat/jwks';

const MOCK_CLIENT = {
  authorizationUrl: vi
    .fn()
    .mockReturnValue('https://keycloak.example.com/auth?state=s&nonce=n'),
  callbackParams: vi.fn(),
  callback: vi.fn(),
  refresh: vi.fn(),
  userinfo: vi.fn(),
  revoke: vi.fn().mockResolvedValue(undefined),
  endSessionUrl: vi
    .fn()
    .mockReturnValue('https://keycloak.example.com/end-session'),
  issuer: {
    metadata: { jwks_uri: JWKS_URI } as Record<string, string | undefined>,
  },
};

const MOCK_REFRESH_SERVICE = {
  refresh: vi.fn(),
};

const MOCK_BUCKET_SERVICE = {
  getUserBucket: vi.fn().mockResolvedValue({ bucket: 'test-bucket' }),
};

const MOCK_CACHE_MANAGER = {
  get: vi.fn().mockResolvedValue(undefined),
  set: vi.fn(),
};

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

async function buildApp(): Promise<INestApplication> {
  const keysServiceMock: Partial<KeysService> = {
    activeKey: ACTIVE_KEY,
    previousKey: undefined,
  };

  const sessionService = new SessionService(
    keysServiceMock as KeysService,
    {
      get: (key: string) => {
        const map: Record<string, string> = {
          AUTH_SESSION_COOKIE_NAME: COOKIE_NAME,
        };
        return map[key];
      },
    } as unknown as ConfigService<EnvironmentVariables, true>,
  );

  const registryMock: Partial<ProviderRegistryService> = {
    listProviders: vi
      .fn()
      .mockReturnValue([{ id: 'keycloak', label: 'Keycloak' }]),
    getProvider: vi.fn().mockImplementation((id: string) => {
      if (id !== 'keycloak') {
        const { NotFoundException } = require('@nestjs/common');
        throw new NotFoundException(`Unknown provider: ${id}`);
      }
      return {
        client: MOCK_CLIENT,
        config: {
          id: 'keycloak',
          issuer: PROVIDER_ISSUER,
          scope: 'openid email profile',
          rolesClaim: 'roles',
          postLogoutRedirectUri: 'https://app.example.com',
          ...providerConfigOverride,
        },
      };
    }),
    findByIssuer: vi.fn().mockImplementation((issuer: string) => {
      if (issuer !== PROVIDER_ISSUER) return undefined;
      return {
        client: MOCK_CLIENT,
        config: {
          id: 'keycloak',
          issuer: PROVIDER_ISSUER,
          scope: 'openid email profile',
          rolesClaim: 'roles',
          postLogoutRedirectUri: 'https://app.example.com',
          ...providerConfigOverride,
        },
      };
    }),
  };

  const configMock = {
    get: (key: string) => {
      const map: Partial<EnvironmentVariables> = {
        AUTH_CALLBACK_BASE_URL: CALLBACK_BASE,
        AUTH_SESSION_MAX_AGE_SECONDS: 2592000,
        AUTH_SESSION_COOKIE_NAME: COOKIE_NAME,
        CORS_ORIGIN: APP_BASE,
        AUTH_HEADER_TOKEN_ENABLED: true,
        AUTH_HEADER_TOKEN_ALLOWED_ISSUERS: [PROVIDER_ISSUER],
        AUTH_HEADER_TOKEN_CLOCK_TOLERANCE_SECONDS: 30,
        AUTH_HEADER_TOKEN_JWKS_CACHE_TTL_SECONDS: 600,
        AUTH_HEADER_TOKEN_BUCKET_CACHE_TTL_SECONDS: 60,
        ...configOverride,
      };
      return map[key as keyof EnvironmentVariables];
    },
  };

  const moduleFixture: TestingModule = await Test.createTestingModule({
    controllers: [AuthController],
    providers: [
      { provide: KeysService, useValue: keysServiceMock },
      { provide: SessionService, useValue: sessionService },
      { provide: ProviderRegistryService, useValue: registryMock },
      UserRolesService,
      AdminRoleService,
      { provide: ConfigService, useValue: configMock },
      { provide: RefreshService, useValue: MOCK_REFRESH_SERVICE },
      { provide: BucketService, useValue: MOCK_BUCKET_SERVICE },
      AuthCallbackService,
      AuthLogoutService,
      { provide: CACHE_MANAGER, useValue: MOCK_CACHE_MANAGER },
      HeaderTokenStrategy,
      CookieSessionStrategy,
      {
        provide: AUTH_STRATEGIES,
        useFactory: (
          headerStrategy: HeaderTokenStrategy,
          cookieStrategy: CookieSessionStrategy,
        ) => [headerStrategy, cookieStrategy],
        inject: [HeaderTokenStrategy, CookieSessionStrategy],
      },
      { provide: APP_GUARD, useClass: SessionGuard },
    ],
  }).compile();

  const app = moduleFixture.createNestApplication();
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableVersioning({ type: VersioningType.URI });
  app.setGlobalPrefix('api');
  await app.init();
  await app.listen(0, '127.0.0.1');
  return app;
}

async function makeSessionCookie(payload: object): Promise<string> {
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  return new CompactEncrypt(plaintext)
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .encrypt(ACTIVE_KEY);
}

async function makeTxCookie(txData: object): Promise<string> {
  const inner: SessionPayload = {
    v: 2,
    sid: randomUUID(),
    providerId: 'keycloak',
    sub: '',
    at: JSON.stringify(txData),
    rt: '',
    at_exp: 9999999999,
    session_exp: 9999999999,
    rt_exp: 9999999999,
    iat: Math.floor(Date.now() / 1000),
    csrf: randomUUID(),
    claims: {},
    bucket: '',
  };
  return makeSessionCookie(inner);
}

const sampleSession: SessionPayload = {
  v: 2,
  sid: randomUUID(),
  providerId: 'keycloak',
  sub: 'user-1',
  at: 'access-token',
  rt: 'refresh-token',
  at_exp: 9999999999,
  session_exp: 9999999999,
  rt_exp: 9999999999,
  iat: Math.floor(Date.now() / 1000),
  csrf: randomUUID(),
  claims: { email: 'u@example.com' },
  bucket: '',
};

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
  });
});
