import {
  BadRequestException,
  NotFoundException,
  type Type,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { generators } from 'openid-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../../config/environment.config';
import { openAuthTransaction } from '../../callback/auth-transaction';
import type { KeysService } from '../../keys/keys.service';
import type { ProviderRegistryService } from '../../providers/provider-registry.service';
import { AuthProviderId } from '../../providers/provider.types';
import { SessionService } from '../../session/session.service';
import { AuthLoginService } from '../auth-login.service';

const CALLBACK_BASE = 'http://localhost:5000';
const APP_BASE = 'http://localhost:4207';
const PROXY_BASE = 'https://chat-proxy.example.net';
const AUTHORIZATION_URL = 'https://idp.example.com/authorize?x=1';
const PROVIDER = AuthProviderId.Google;

const buildConfig = (
  overrides: Partial<EnvironmentVariables> = {},
): ConfigService<EnvironmentVariables, true> =>
  ({
    get: (key: keyof EnvironmentVariables) =>
      (
        ({
          AUTH_CALLBACK_BASE_URL: CALLBACK_BASE,
          CORS_ORIGIN: APP_BASE,
          ...overrides,
        }) as Partial<EnvironmentVariables>
      )[key],
  }) as unknown as ConfigService<EnvironmentVariables, true>;

/* Asserts the exception class and its message, which the controller answers with. */
const expectRejection = async (
  pending: Promise<unknown>,
  exception: Type<Error>,
  message: string,
): Promise<void> => {
  const rejection = await pending.then(
    () => undefined,
    (err: unknown) => err,
  );
  expect(rejection).toBeInstanceOf(exception);
  expect((rejection as Error).message).toBe(message);
};

describe('AuthLoginService', () => {
  let session: SessionService;
  let authorizationUrl: ReturnType<typeof vi.fn>;
  let registry: { getProvider: ReturnType<typeof vi.fn> };
  let providerConfig: Record<string, unknown>;

  const buildService = (
    config = buildConfig(),
    sessionService: Pick<SessionService, 'encrypt'> = session,
  ): AuthLoginService =>
    new AuthLoginService(
      registry as unknown as ProviderRegistryService,
      sessionService as SessionService,
      config,
    );

  const authorizationParams = (): Record<string, unknown> =>
    authorizationUrl.mock.calls[0][0];

  beforeEach(() => {
    session = new SessionService(
      {
        activeKey: new Uint8Array(32).fill(5),
        previousKey: undefined,
      } as KeysService,
      buildConfig(),
    );
    authorizationUrl = vi.fn().mockReturnValue(AUTHORIZATION_URL);
    providerConfig = { id: PROVIDER, scope: 'openid email' };
    registry = {
      getProvider: vi.fn((id: string) => {
        if (id !== PROVIDER) {
          throw new NotFoundException(`Unknown provider: ${id}`);
        }
        return { client: { authorizationUrl }, config: providerConfig };
      }),
    };
  });

  it('builds the authorization URL from the redirect URI, scope, state, nonce and an S256 PKCE challenge', async () => {
    const result = await buildService().startLogin({ providerId: PROVIDER });

    expect(result.authorizationUrl).toBe(AUTHORIZATION_URL);
    expect(authorizationParams()).toEqual({
      redirect_uri: `${CALLBACK_BASE}/api/v1/auth/callback/${PROVIDER}`,
      scope: 'openid email',
      state: expect.any(String),
      nonce: expect.any(String),
      code_challenge: expect.any(String),
      code_challenge_method: 'S256',
    });
  });

  it('passes the provider audience when one is configured', async () => {
    providerConfig = { ...providerConfig, audience: 'https://core.example' };

    await buildService().startLogin({ providerId: PROVIDER });

    expect(authorizationParams()).toMatchObject({
      audience: 'https://core.example',
    });
  });

  it('seals the state, nonce and the verifier of the challenge it sent into a ten-minute transaction', async () => {
    const callbackUrl = `${APP_BASE}/conversation`;

    const result = await buildService().startLogin({
      providerId: PROVIDER,
      callbackUrl,
    });

    expect(result.transactionCookieMaxAge).toBe(600_000);
    const transaction = await openAuthTransaction(
      session,
      result.transactionToken,
    );
    const { state, nonce, code_challenge } = authorizationParams();
    expect(transaction).toEqual({
      state,
      nonce,
      codeVerifier: expect.any(String),
      providerId: PROVIDER,
      callbackUrl,
      redirectUri: `${CALLBACK_BASE}/api/v1/auth/callback/${PROVIDER}`,
    });
    expect(generators.codeChallenge(transaction.codeVerifier)).toBe(
      code_challenge,
    );
  });

  it('builds the redirect URI on the additional public base URL the callbackUrl comes from', async () => {
    const config = buildConfig({
      AUTH_ADDITIONAL_CALLBACK_BASE_URLS: [PROXY_BASE],
    });

    const result = await buildService(config).startLogin({
      providerId: PROVIDER,
      callbackUrl: `${PROXY_BASE}/conversation`,
    });

    const redirectUri = `${PROXY_BASE}/api/v1/auth/callback/${PROVIDER}`;
    expect(authorizationParams()).toMatchObject({ redirect_uri: redirectUri });
    await expect(
      openAuthTransaction(session, result.transactionToken),
    ).resolves.toMatchObject({ redirectUri });
  });

  it('logs a callbackUrl on CORS_ORIGIN in through AUTH_CALLBACK_BASE_URL', async () => {
    const config = buildConfig({
      AUTH_ADDITIONAL_CALLBACK_BASE_URLS: [PROXY_BASE],
    });

    await buildService(config).startLogin({
      providerId: PROVIDER,
      callbackUrl: `${APP_BASE}/conversation`,
    });

    expect(authorizationParams()).toMatchObject({
      redirect_uri: `${CALLBACK_BASE}/api/v1/auth/callback/${PROVIDER}`,
    });
  });

  it('returns to the root of the first allowed origin when no callbackUrl is given', async () => {
    const result = await buildService().startLogin({ providerId: PROVIDER });

    await expect(
      openAuthTransaction(session, result.transactionToken),
    ).resolves.toMatchObject({ callbackUrl: `${APP_BASE}/` });
  });

  it('rejects an unknown provider with 404 before it checks the callbackUrl', async () => {
    await expectRejection(
      buildService().startLogin({
        providerId: AuthProviderId.Okta,
        callbackUrl: 'https://evil.example.com',
      }),
      NotFoundException,
      `Unknown provider: ${AuthProviderId.Okta}`,
    );
    expect(authorizationUrl).not.toHaveBeenCalled();
  });

  it('rejects an unsafe callbackUrl with 400 and seals nothing', async () => {
    const encrypt = vi.fn();

    await expectRejection(
      buildService(buildConfig(), { encrypt }).startLogin({
        providerId: PROVIDER,
        callbackUrl: 'https://evil.example.com',
      }),
      BadRequestException,
      'Invalid callbackUrl',
    );
    expect(authorizationUrl).not.toHaveBeenCalled();
    expect(encrypt).not.toHaveBeenCalled();
  });
});
