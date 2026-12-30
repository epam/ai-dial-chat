import { randomUUID } from 'crypto';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  INestApplication,
  type Provider,
  type Type,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { CompactEncrypt } from 'jose';
import { type Mock, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { AdminRoleService } from '../admin-role.service';
import { AuthController } from '../auth.controller';
import { BucketService } from '../bucket/bucket.service';
import { AuthCallbackService } from '../callback/auth-callback.service';
import { GenerationCredentialsService } from '../credentials/generation-credentials.service';
import { KeysService } from '../keys/keys.service';
import { AuthLoginService } from '../login/auth-login.service';
import { AuthLogoutService } from '../logout/auth-logout.service';
import { ProviderRegistryService } from '../providers/provider-registry.service';
import { RefreshService } from '../refresh/refresh.service';
import { SessionGuard } from '../session/session.guard';
import { SessionService } from '../session/session.service';
import type { SessionPayload } from '../session/session.types';
import { AUTH_STRATEGIES } from '../strategies/auth-strategies.token';
import { CookieSessionStrategy } from '../strategies/cookie-session.strategy';
import { HeaderTokenStrategy } from '../strategies/header-token.strategy';
import { UserRolesService } from '../user-roles.service';

// supertest is CJS; use require to avoid vite ESM interop issues
export const request = require('supertest') as (
  app: Parameters<typeof import('supertest')>[0],
) => import('supertest').SuperTest<import('supertest').Test>;

const ACTIVE_HEX = 'a'.repeat(64);
const ACTIVE_KEY = new Uint8Array(Buffer.from(ACTIVE_HEX, 'hex'));

export const COOKIE_NAME = '__Host-chat.sess';
export const TX_COOKIE = '__Host-chat.tx';
export const CALLBACK_BASE = 'http://localhost:5000';
export const APP_BASE = 'http://localhost:4207';
export const PROXY_BASE = 'https://chat-proxy.example.net';
export const PROVIDER_ISSUER = 'https://kc.example.com/realms/chat';
export const JWKS_URI = 'https://kc.example.com/realms/chat/jwks';

export const MOCK_CLIENT = {
  authorizationUrl: (vi.fn() as Mock).mockReturnValue(
    'https://keycloak.example.com/auth?state=s&nonce=n',
  ),
  callbackParams: vi.fn() as Mock,
  callback: vi.fn() as Mock,
  refresh: vi.fn() as Mock,
  userinfo: vi.fn() as Mock,
  revoke: (vi.fn() as Mock).mockResolvedValue(undefined),
  endSessionUrl: (vi.fn() as Mock).mockReturnValue(
    'https://keycloak.example.com/end-session',
  ),
  issuer: {
    metadata: { jwks_uri: JWKS_URI } as Record<string, string | undefined>,
  },
};

export const MOCK_REFRESH_SERVICE = {
  refresh: vi.fn() as Mock,
};

export const MOCK_BUCKET_SERVICE = {
  getUserBucket: (vi.fn() as Mock).mockResolvedValue({ bucket: 'test-bucket' }),
};

const MOCK_CACHE_MANAGER = {
  get: (vi.fn() as Mock).mockResolvedValue(undefined),
  set: vi.fn() as Mock,
};

/** The spec file's reassignable overrides, read lazily at request time. */
export interface AuthAppOverrides {
  providerConfig: () => Record<string, unknown>;
  config: () => Partial<EnvironmentVariables>;
  /** Controllers mounted next to `AuthController` behind the same guard. */
  extraControllers?: Type<unknown>[];
  /** Providers those controllers need. */
  extraProviders?: Provider[];
}

/** Builds the `AuthController` Nest app over the module-level mocks and the spec file's overrides. */
export const buildAuthApp = async (
  overrides: AuthAppOverrides,
): Promise<INestApplication> => {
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
    listProviders: (vi.fn() as Mock).mockReturnValue([
      { id: 'keycloak', label: 'Keycloak' },
    ]),
    getProvider: (vi.fn() as Mock).mockImplementation((id: string) => {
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
          ...overrides.providerConfig(),
        },
      };
    }),
    findByIssuer: (vi.fn() as Mock).mockImplementation((issuer: string) => {
      if (issuer !== PROVIDER_ISSUER) return undefined;
      return {
        client: MOCK_CLIENT,
        config: {
          id: 'keycloak',
          issuer: PROVIDER_ISSUER,
          scope: 'openid email profile',
          rolesClaim: 'roles',
          postLogoutRedirectUri: 'https://app.example.com',
          ...overrides.providerConfig(),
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
        ...overrides.config(),
      };
      return map[key as keyof EnvironmentVariables];
    },
  };

  const moduleFixture: TestingModule = await Test.createTestingModule({
    controllers: [AuthController, ...(overrides.extraControllers ?? [])],
    providers: [
      ...(overrides.extraProviders ?? []),
      { provide: KeysService, useValue: keysServiceMock },
      { provide: SessionService, useValue: sessionService },
      { provide: ProviderRegistryService, useValue: registryMock },
      UserRolesService,
      AdminRoleService,
      { provide: ConfigService, useValue: configMock },
      { provide: RefreshService, useValue: MOCK_REFRESH_SERVICE },
      { provide: BucketService, useValue: MOCK_BUCKET_SERVICE },
      GenerationCredentialsService,
      AuthLoginService,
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
};

export const makeSessionCookie = async (payload: object): Promise<string> => {
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  return new CompactEncrypt(plaintext)
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .encrypt(ACTIVE_KEY);
};

export const makeTxCookie = async (txData: object): Promise<string> => {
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
};

export const sampleSession: SessionPayload = {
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
