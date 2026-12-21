import {
  BadGatewayException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { errors as oidcErrors } from 'openid-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { redactStackForLog } from '../../../common/utils/log-safe';
import type { EnvironmentVariables } from '../../../config/environment.config';
import type { HttpRequest } from '../../../http';
import type { BucketService } from '../../bucket/bucket.service';
import type { KeysService } from '../../keys/keys.service';
import type { ProviderRegistryService } from '../../providers/provider-registry.service';
import { AuthProviderId } from '../../providers/provider.types';
import { getSessionCookieMaxAge } from '../../session/session-expiration';
import { SessionService } from '../../session/session.service';
import {
  ALLOWED_SESSION_CLAIM_KEYS,
  AuthCallbackService,
  type AuthCallbackInput,
} from '../auth-callback.service';
import type { AuthTransaction } from '../auth-transaction';

const CALLBACK_BASE = 'http://localhost:5000';
const APP_BASE = 'http://localhost:4207';
const ISSUER = 'https://idp.example.com';
const TX_COOKIE = '__Host-chat.tx';
const NOW_MS = Date.UTC(2026, 11, 4, 12, 0, 0);
const ID_TOKEN =
  'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEiLCJub25jZSI6Im4ifQ.c2lnbmF0dXJl';

const config = {
  get: (key: string) =>
    (
      ({
        AUTH_CALLBACK_BASE_URL: CALLBACK_BASE,
        AUTH_SESSION_MAX_AGE_SECONDS: 86400,
        CORS_ORIGIN: APP_BASE,
      }) as Record<string, unknown>
    )[key],
} as unknown as ConfigService<EnvironmentVariables, true>;

const transaction: AuthTransaction = {
  state: 'state-1',
  nonce: 'nonce-1',
  codeVerifier: 'verifier-1',
  providerId: AuthProviderId.Google,
  callbackUrl: `${APP_BASE}/conversation`,
};

interface LoggedLine {
  level: 'error' | 'warn';
  context: string | undefined;
  args: unknown[];
}

describe('AuthCallbackService', () => {
  let session: SessionService;
  let client: {
    callbackParams: ReturnType<typeof vi.fn>;
    callback: ReturnType<typeof vi.fn>;
    userinfo: ReturnType<typeof vi.fn>;
    issuer: { metadata: Record<string, string | undefined> };
  };
  let registry: { getProvider: ReturnType<typeof vi.fn> };
  let bucketService: { getUserBucket: ReturnType<typeof vi.fn> };
  let service: AuthCallbackService;
  let logged: LoggedLine[];

  const record = (level: LoggedLine['level']) =>
    function (this: unknown, ...args: unknown[]): void {
      logged.push({
        level,
        context: (this as { context?: string }).context,
        args,
      });
    };

  const txCookie = (tx: Partial<AuthTransaction> = {}) =>
    session.encrypt({
      v: 2,
      sid: 'tx-sid',
      providerId: AuthProviderId.Google,
      sub: '',
      at: JSON.stringify({ ...transaction, ...tx }),
      rt: '',
      at_exp: Math.floor(NOW_MS / 1000) + 600,
      session_exp: Math.floor(NOW_MS / 1000) + 600,
      iat: Math.floor(NOW_MS / 1000),
      csrf: 'tx-csrf',
      claims: {},
      bucket: '',
    });

  const request = {
    method: 'GET',
    url: '/api/v1/auth/callback/google?code=code-1&state=state-1',
  } as unknown as HttpRequest;

  const input = async (
    overrides: Partial<AuthCallbackInput> = {},
  ): Promise<AuthCallbackInput> => ({
    providerId: AuthProviderId.Google,
    query: { code: 'code-1', state: 'state-1' },
    cookies: { [TX_COOKIE]: await txCookie() },
    request,
    ...overrides,
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW_MS);
    logged = [];
    vi.spyOn(Logger.prototype, 'error').mockImplementation(record('error'));
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(record('warn'));

    session = new SessionService(
      {
        activeKey: new Uint8Array(32).fill(7),
        previousKey: undefined,
      } as unknown as KeysService,
      config,
    );
    client = {
      callbackParams: vi.fn().mockReturnValue({ code: 'code-1' }),
      callback: vi.fn().mockResolvedValue({
        access_token: 'access-token',
        refresh_token: 'refresh-token',
        id_token: 'id-token',
        expires_at: Math.floor(NOW_MS / 1000) + 300,
        claims: () => ({ sub: 'user-1', email: 'u@example.com' }),
      }),
      userinfo: vi.fn(),
      issuer: { metadata: {} },
    };
    registry = {
      getProvider: vi.fn().mockReturnValue({
        client,
        config: { id: AuthProviderId.Google, issuer: ISSUER },
      }),
    };
    bucketService = {
      getUserBucket: vi.fn().mockResolvedValue({ bucket: 'bucket-1' }),
    };
    service = new AuthCallbackService(
      registry as unknown as ProviderRegistryService,
      session,
      config,
      bucketService as unknown as BucketService,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('never resolves the provider when the transaction cookie is missing', async () => {
    await expect(
      service.completeCallback(await input({ cookies: {} })),
    ).rejects.toThrow(new BadRequestException('Missing transaction cookie'));

    expect(registry.getProvider).not.toHaveBeenCalled();
  });

  it('checks the issuer after the provider lookup and before the code exchange', async () => {
    await expect(
      service.completeCallback(
        await input({
          query: {
            code: 'code-1',
            state: 'state-1',
            iss: 'https://evil.example.com',
          },
        }),
      ),
    ).rejects.toThrow(new BadRequestException('Issuer mismatch'));

    expect(registry.getProvider).toHaveBeenCalledWith(AuthProviderId.Google);
    expect(client.callback).not.toHaveBeenCalled();
    expect(logged).toEqual([
      {
        level: 'warn',
        context: AuthCallbackService.name,
        args: [
          `Issuer mismatch on callback: expected ${ISSUER}, got https://evil.example.com`,
        ],
      },
    ]);
  });

  it('logs a forged issuer on one line, with control characters neutralised', async () => {
    await expect(
      service.completeCallback(
        await input({
          query: {
            code: 'code-1',
            state: 'state-1',
            iss: 'https://evil.example.com\r\n[Nest] 1 - LOG forged line',
          },
        }),
      ),
    ).rejects.toThrow(new BadRequestException('Issuer mismatch'));

    expect(logged.map((line) => line.args)).toEqual([
      [
        `Issuer mismatch on callback: expected ${ISSUER}, got https://evil.example.com [Nest] 1 - LOG forged line`,
      ],
    ]);
  });

  describe('an IdP error callback', () => {
    const idpError = async (query: AuthCallbackInput['query']) => {
      const pending = service.completeCallback(await input({ query }));
      await expect(pending).rejects.toBeInstanceOf(BadRequestException);
      return pending.catch((err: BadRequestException) => err.message);
    };

    it('answers with the OAuth error code only and never reflects error_description', async () => {
      const message = await idpError({
        error: 'access_denied',
        error_description: 'User cancelled <img src=x>',
      });

      expect(message).toBe('Authentication failed: access_denied');
      expect(registry.getProvider).not.toHaveBeenCalled();
    });

    it.each([
      ['markup', '<b>denied</b>'],
      ['CR/LF', 'access_denied\r\nforged'],
      ['an over-long value', 'x'.repeat(65)],
    ])(
      'answers with a fixed message when error contains %s',
      async (_label, error) => {
        expect(await idpError({ error })).toBe('Authentication failed');
      },
    );

    it('logs error and error_description on one line, neutralised and capped', async () => {
      await idpError({
        error: 'access_denied\r\n[Nest] forged',
        error_description: `User\u0085cancelled‮ ${'d'.repeat(500)}`,
      });

      expect(logged).toEqual([
        {
          level: 'warn',
          context: AuthCallbackService.name,
          args: [
            `IdP returned error for provider=google: access_denied [Nest] forged - User cancelled  ${'d'.repeat(184)}…`,
          ],
        },
      ]);
    });

    it('logs a missing error_description as "no description"', async () => {
      await idpError({ error: 'login_required' });

      expect(logged.map((line) => line.args)).toEqual([
        [
          'IdP returned error for provider=google: login_required - no description',
        ],
      ]);
    });
  });

  it('exchanges the code with the request parameters and the transaction state, nonce and PKCE verifier', async () => {
    await service.completeCallback(await input());

    expect(client.callbackParams).toHaveBeenCalledWith(request);
    expect(client.callback).toHaveBeenCalledWith(
      `${CALLBACK_BASE}/api/v1/auth/callback/google`,
      { code: 'code-1' },
      { state: 'state-1', nonce: 'nonce-1', code_verifier: 'verifier-1' },
    );
  });

  it('returns the validated redirect, a decryptable session token and its cookie max age', async () => {
    const result = await service.completeCallback(await input());

    expect(result.redirectUrl).toBe(`${APP_BASE}/conversation`);
    const payload = await session.decrypt(result.sessionToken);
    expect(payload).toMatchObject({
      v: 2,
      providerId: AuthProviderId.Google,
      sub: 'user-1',
      at: 'access-token',
      rt: 'refresh-token',
      it: 'id-token',
      session_exp: Math.floor(NOW_MS / 1000) + 86400,
      iat: Math.floor(NOW_MS / 1000),
      claims: { sub: 'user-1', email: 'u@example.com' },
      bucket: 'bucket-1',
    });
    expect(result.sessionCookieMaxAge).toBe(getSessionCookieMaxAge(payload));
  });

  it('allowlists exactly the 13 session claim keys', () => {
    expect([...ALLOWED_SESSION_CLAIM_KEYS]).toEqual([
      'sub',
      'email',
      'email_verified',
      'name',
      'given_name',
      'family_name',
      'middle_name',
      'nickname',
      'preferred_username',
      'picture',
      'locale',
      'zoneinfo',
      'job_title',
    ]);
  });

  it('logs a failed code exchange as a one-line summary under its own context, never the ID token, and answers 502', async () => {
    /* openid-client copies the rejected ID token onto the error as `jwt`. */
    const failure = new oidcErrors.RPError({
      message: 'failed to validate JWT signature',
      jwt: ID_TOKEN,
    });
    client.callback.mockRejectedValueOnce(failure);

    await expect(service.completeCallback(await input())).rejects.toThrow(
      new BadGatewayException('Token exchange failed'),
    );

    expect(logged).toEqual([
      {
        level: 'error',
        context: AuthCallbackService.name,
        args: [
          'Token exchange failed: RPError: failed to validate JWT signature',
          redactStackForLog(failure),
        ],
      },
    ]);
    expect(JSON.stringify(logged)).not.toContain(ID_TOKEN);
    expect(logged[0].args).not.toContain(failure);
  });

  it('logs the OP error code of a rejected token request without the error object', async () => {
    const failure = new oidcErrors.OPError({
      error: 'invalid_grant',
      error_description: 'Code\r\nnot valid',
    });
    client.callback.mockRejectedValueOnce(failure);

    await expect(service.completeCallback(await input())).rejects.toThrow(
      new BadGatewayException('Token exchange failed'),
    );

    expect(logged).toEqual([
      {
        level: 'error',
        context: AuthCallbackService.name,
        args: [
          'Token exchange failed: OPError: invalid_grant (Code not valid) [error=invalid_grant]',
          redactStackForLog(failure),
        ],
      },
    ]);
  });

  it('logs a failed bucket lookup as a warning and stores an empty bucket', async () => {
    const failure = new Error('core down');
    bucketService.getUserBucket.mockRejectedValueOnce(failure);

    const result = await service.completeCallback(await input());

    expect(bucketService.getUserBucket).toHaveBeenCalledWith('access-token');
    expect((await session.decrypt(result.sessionToken)).bucket).toBe('');
    expect(logged).toEqual([
      {
        level: 'warn',
        context: AuthCallbackService.name,
        args: [
          'Bucket fetch failed during callback — will retry on first authenticated request: Error: core down',
        ],
      },
    ]);
  });
});
