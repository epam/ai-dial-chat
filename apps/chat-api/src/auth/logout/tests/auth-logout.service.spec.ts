import { ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { errors as oidcErrors } from 'openid-client';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from 'vitest';
import type { EnvironmentVariables } from '../../../config/environment.config';
import {
  AUTH_RESULT_ATTRIBUTE,
  AUTH_REVOCATION_ATTRIBUTE,
  AuthLogoutResult,
  AuthLogoutRevocation,
  authLogout,
} from '../../auth-metrics';
import type { GenerationCredentialsService } from '../../credentials/generation-credentials.service';
import type { ProviderRegistryService } from '../../providers/provider-registry.service';
import type { SessionService } from '../../session/session.service';
import type { SessionPayload } from '../../session/session.types';
import { AuthLogoutService } from '../auth-logout.service';
import {
  AuthLogoutOutcome,
  type AuthLogoutResponse,
} from '../auth-logout.types';

const CALLBACK_BASE = 'http://localhost:5000';
const APP_BASE = 'http://localhost:4207';
const END_SESSION_URL = 'https://idp.example.com/logout?x=1';
const POST_LOGOUT = 'https://app.example.com';

const config = {
  get: (key: string) =>
    (
      ({
        AUTH_CALLBACK_BASE_URL: CALLBACK_BASE,
        CORS_ORIGIN: APP_BASE,
      }) as Record<string, unknown>
    )[key],
} as unknown as ConfigService<EnvironmentVariables, true>;

const sessionPayload = (
  overrides: Partial<SessionPayload> = {},
): SessionPayload => ({
  v: 2,
  sid: 'sid-1',
  providerId: 'keycloak',
  sub: 'user-1',
  at: 'access-token',
  rt: 'refresh-token',
  at_exp: 9999999999,
  session_exp: 9999999999,
  iat: 1,
  csrf: 'csrf-1',
  claims: {},
  bucket: '',
  ...overrides,
});

const logoutPoint = (
  result: AuthLogoutResult,
  revocation: AuthLogoutRevocation,
) => [
  1,
  {
    [AUTH_RESULT_ATTRIBUTE]: result,
    [AUTH_REVOCATION_ATTRIBUTE]: revocation,
  },
];

describe('AuthLogoutService', () => {
  let client: {
    revoke: ReturnType<typeof vi.fn>;
    endSessionUrl: ReturnType<typeof vi.fn>;
    issuer: { metadata: Record<string, string | undefined> };
  };
  let registry: { getProvider: ReturnType<typeof vi.fn> };
  let session: { decrypt: ReturnType<typeof vi.fn> };
  let service: AuthLogoutService;
  let addSpy: ReturnType<typeof vi.spyOn>;
  let clearSessionCookie: Mock<() => void>;

  const redirectUrlOf = (response: AuthLogoutResponse): string | undefined =>
    response.outcome === AuthLogoutOutcome.Redirect
      ? response.redirectUrl
      : undefined;
  /* A browser logout from the primary base URL; resolves to the redirect URL. */
  const endSession = async (sessionToken: string | undefined) =>
    redirectUrlOf(
      await service.logout(
        { headers: { origin: CALLBACK_BASE }, sessionToken },
        clearSessionCookie,
      ),
    );
  const checkOrigin = (headers: Record<string, string>) =>
    service.logout({ headers, sessionToken: undefined }, clearSessionCookie);

  let credentials: { forget: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    addSpy = vi.spyOn(authLogout, 'add');
    clearSessionCookie = vi.fn();
    client = {
      revoke: vi.fn().mockResolvedValue(undefined),
      endSessionUrl: vi.fn().mockReturnValue(END_SESSION_URL),
      issuer: { metadata: {} },
    };
    registry = {
      getProvider: vi.fn().mockReturnValue({
        client,
        config: { id: 'keycloak', postLogoutRedirectUri: POST_LOGOUT },
      }),
    };
    session = { decrypt: vi.fn().mockResolvedValue(sessionPayload()) };
    credentials = { forget: vi.fn() };
    service = new AuthLogoutService(
      registry as unknown as ProviderRegistryService,
      session as unknown as SessionService,
      config,
      credentials as unknown as GenerationCredentialsService,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('answers a header-authenticated logout with a no-op, clears no cookie and records no revocation attempt', async () => {
    await expect(
      service.logout(
        {
          headers: {
            authorization: 'Bearer t',
            origin: 'https://evil.example.com',
          },
          sessionToken: 'token',
        },
        clearSessionCookie,
      ),
    ).resolves.toEqual({ outcome: AuthLogoutOutcome.HeaderNoop });

    expect(clearSessionCookie).not.toHaveBeenCalled();
    expect(session.decrypt).not.toHaveBeenCalled();
    expect(addSpy.mock.calls).toEqual([
      logoutPoint(
        AuthLogoutResult.HeaderNoop,
        AuthLogoutRevocation.NotAttempted,
      ),
    ]);
  });

  describe('origin check', () => {
    it('prefers the Origin header over the Referer', async () => {
      await expect(
        checkOrigin({
          origin: APP_BASE,
          referer: 'https://evil.example.com/page',
        }),
      ).resolves.toEqual({
        outcome: AuthLogoutOutcome.Redirect,
        redirectUrl: '/',
      });
    });

    it('falls back to the origin of the Referer', async () => {
      await expect(
        checkOrigin({ referer: `${CALLBACK_BASE}/some/page` }),
      ).resolves.toEqual({
        outcome: AuthLogoutOutcome.Redirect,
        redirectUrl: '/',
      });
    });

    it.each([
      ['no Origin or Referer', {}],
      ['a foreign Origin', { origin: 'https://evil.example.com' }],
      ['a malformed Referer without Origin', { referer: 'not a url' }],
      ['a wildcard Referer without Origin', { referer: '*' }],
    ])(
      'throws 403, clears no cookie and records origin_rejected for %s',
      async (_label, headers) => {
        await expect(checkOrigin(headers)).rejects.toThrow(
          new ForbiddenException('Origin check failed'),
        );
        expect(clearSessionCookie).not.toHaveBeenCalled();
        expect(addSpy.mock.calls).toEqual([
          logoutPoint(
            AuthLogoutResult.OriginRejected,
            AuthLogoutRevocation.NotAttempted,
          ),
        ]);
      },
    );
  });

  describe('end session', () => {
    it('clears the cookie before it decrypts the session', async () => {
      await endSession('token');

      expect(clearSessionCookie).toHaveBeenCalledOnce();
      expect(clearSessionCookie.mock.invocationCallOrder[0]).toBeLessThan(
        session.decrypt.mock.invocationCallOrder[0],
      );
    });

    it("forgets the session's known generation credential", async () => {
      await endSession('token');

      expect(credentials.forget).toHaveBeenCalledWith('c:sid-1');
    });

    it('forgets nothing for a session token that does not decrypt', async () => {
      session.decrypt.mockRejectedValueOnce(new Error('bad token'));

      await endSession('token');

      expect(credentials.forget).not.toHaveBeenCalled();
    });

    it('returns / without a session token and records cookie_cleared without revocation', async () => {
      await expect(endSession(undefined)).resolves.toBe('/');

      expect(session.decrypt).not.toHaveBeenCalled();
      expect(addSpy.mock.calls).toEqual([
        logoutPoint(
          AuthLogoutResult.CookieCleared,
          AuthLogoutRevocation.NotAttempted,
        ),
      ]);
    });

    it('returns / for a session token that does not decrypt', async () => {
      session.decrypt.mockRejectedValueOnce(new Error('tampered'));

      await expect(endSession('token')).resolves.toBe('/');

      expect(registry.getProvider).not.toHaveBeenCalled();
    });

    it.each([
      [
        'an advertised endpoint and a refresh token',
        'https://idp/revoke',
        'rt-1',
        true,
      ],
      ['no refresh token', 'https://idp/revoke', '', false],
      ['no advertised endpoint', undefined, 'rt-1', false],
    ])('revokes only with %s', async (_label, endpoint, rt, shouldRevoke) => {
      client.issuer.metadata = { revocation_endpoint: endpoint };
      session.decrypt.mockResolvedValueOnce(sessionPayload({ rt }));

      await endSession('token');

      if (shouldRevoke) {
        expect(client.revoke).toHaveBeenCalledWith('rt-1');
      } else {
        expect(client.revoke).not.toHaveBeenCalled();
      }
      expect(addSpy.mock.calls).toEqual([
        logoutPoint(
          AuthLogoutResult.CookieCleared,
          shouldRevoke
            ? AuthLogoutRevocation.Success
            : AuthLogoutRevocation.NotAttempted,
        ),
      ]);
    });

    it('records a failed revocation, logs a one-line summary as a warning under its own context and still logs out', async () => {
      const failure = new oidcErrors.OPError(
        { error: 'invalid_token', error_description: 'bad refresh-token' },
        { statusCode: 400 } as never,
      );
      const warnings: { context: string | undefined; args: unknown[] }[] = [];
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(function (
        this: unknown,
        ...args: unknown[]
      ) {
        warnings.push({
          context: (this as { context?: string }).context,
          args,
        });
      });
      client.issuer.metadata = {
        revocation_endpoint: 'https://idp/revoke',
        end_session_endpoint: 'https://idp/logout',
      };
      client.revoke.mockRejectedValueOnce(failure);

      await expect(endSession('token')).resolves.toBe(END_SESSION_URL);

      expect(warnings).toEqual([
        {
          context: AuthLogoutService.name,
          args: [
            'Token revocation failed (non-fatal): OPError: invalid_token (bad refresh-token) [error=invalid_token, status=400]',
          ],
        },
      ]);
      expect(addSpy.mock.calls).toEqual([
        logoutPoint(
          AuthLogoutResult.CookieCleared,
          AuthLogoutRevocation.Failed,
        ),
      ]);
    });

    it('passes id_token_hint only when the session holds an ID token', async () => {
      client.issuer.metadata = { end_session_endpoint: 'https://idp/logout' };
      session.decrypt.mockResolvedValueOnce(
        sessionPayload({ it: 'id-token-1' }),
      );

      await endSession('token');
      await endSession('token');

      expect(client.endSessionUrl.mock.calls).toEqual([
        [
          {
            post_logout_redirect_uri: POST_LOGOUT,
            id_token_hint: 'id-token-1',
          },
        ],
        [{ post_logout_redirect_uri: POST_LOGOUT }],
      ]);
    });

    it('rejects when the provider lookup throws and still records cookie_cleared once', async () => {
      const unknownProvider = new NotFoundException('Unknown provider: x');
      registry.getProvider.mockImplementationOnce(() => {
        throw unknownProvider;
      });

      await expect(endSession('token')).rejects.toBe(unknownProvider);

      expect(addSpy.mock.calls).toEqual([
        logoutPoint(
          AuthLogoutResult.CookieCleared,
          AuthLogoutRevocation.NotAttempted,
        ),
      ]);
    });
  });
});
