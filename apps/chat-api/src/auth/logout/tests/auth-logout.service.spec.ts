import { ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../../config/environment.config';
import {
  AUTH_RESULT_ATTRIBUTE,
  AUTH_REVOCATION_ATTRIBUTE,
  AuthLogoutResult,
  AuthLogoutRevocation,
  authLogout,
} from '../../auth-metrics';
import type { ProviderRegistryService } from '../../providers/provider-registry.service';
import type { SessionService } from '../../session/session.service';
import type { SessionPayload } from '../../session/session.types';
import {
  AuthLogoutService,
  isAllowedLogoutOrigin,
} from '../auth-logout.service';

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

describe('isAllowedLogoutOrigin', () => {
  const PROXY_BASE = 'https://chat-proxy.example.net';

  it.each([
    ['the primary public base URL origin', CALLBACK_BASE],
    ['an additional public base URL origin', PROXY_BASE],
    ['the first CORS_ORIGIN entry', APP_BASE],
    ['a later CORS_ORIGIN entry', 'https://second.example.com'],
  ])('accepts %s', (_label, origin) => {
    expect(
      isAllowedLogoutOrigin(
        origin,
        [CALLBACK_BASE, `${PROXY_BASE}/chat`],
        `${APP_BASE}, https://second.example.com/app`,
      ),
    ).toBe(true);
  });

  it('rejects an origin that is neither a public base URL nor a CORS_ORIGIN entry', () => {
    expect(
      isAllowedLogoutOrigin(
        'https://evil.example.com',
        [CALLBACK_BASE],
        APP_BASE,
      ),
    ).toBe(false);
  });

  it('skips the * wildcard and unparseable CORS_ORIGIN entries', () => {
    expect(isAllowedLogoutOrigin('*', [CALLBACK_BASE], '*, not a url')).toBe(
      false,
    );
    expect(
      isAllowedLogoutOrigin(
        APP_BASE,
        [CALLBACK_BASE],
        `*, not a url, ${APP_BASE}`,
      ),
    ).toBe(true);
  });

  it('accepts only the public base URL origins when CORS_ORIGIN is unset', () => {
    expect(
      isAllowedLogoutOrigin(CALLBACK_BASE, [CALLBACK_BASE], undefined),
    ).toBe(true);
    expect(isAllowedLogoutOrigin(APP_BASE, [CALLBACK_BASE], undefined)).toBe(
      false,
    );
  });
});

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

  beforeEach(() => {
    addSpy = vi.spyOn(authLogout, 'add');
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
    service = new AuthLogoutService(
      registry as unknown as ProviderRegistryService,
      session as unknown as SessionService,
      config,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('records a header-authenticated logout as a no-op without a revocation attempt', () => {
    service.recordHeaderNoop();

    expect(addSpy.mock.calls).toEqual([
      logoutPoint(
        AuthLogoutResult.HeaderNoop,
        AuthLogoutRevocation.NotAttempted,
      ),
    ]);
  });

  describe('resolveTrustedOrigin', () => {
    it('prefers the Origin header over the Referer', () => {
      expect(
        service.resolveTrustedOrigin({
          origin: APP_BASE,
          referer: 'https://evil.example.com/page',
        }),
      ).toBe(APP_BASE);
      expect(addSpy).not.toHaveBeenCalled();
    });

    it('falls back to the origin of the Referer', () => {
      expect(
        service.resolveTrustedOrigin({ referer: `${CALLBACK_BASE}/some/page` }),
      ).toBe(CALLBACK_BASE);
    });

    it.each([
      ['no Origin or Referer', {}],
      ['a foreign Origin', { origin: 'https://evil.example.com' }],
    ])('throws 403 and records origin_rejected for %s', (_label, headers) => {
      expect(() => service.resolveTrustedOrigin(headers)).toThrow(
        new ForbiddenException('Origin check failed'),
      );
      expect(addSpy.mock.calls).toEqual([
        logoutPoint(
          AuthLogoutResult.OriginRejected,
          AuthLogoutRevocation.NotAttempted,
        ),
      ]);
    });
  });

  describe('endSession', () => {
    it('returns / without a session token and records cookie_cleared without revocation', async () => {
      await expect(service.endSession(undefined, CALLBACK_BASE)).resolves.toBe(
        '/',
      );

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

      await expect(service.endSession('token', CALLBACK_BASE)).resolves.toBe(
        '/',
      );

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

      await service.endSession('token', CALLBACK_BASE);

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

    it('records a failed revocation, logs it as a warning under its own context and still logs out', async () => {
      const failure = new Error('revoke failed');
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

      await expect(service.endSession('token', CALLBACK_BASE)).resolves.toBe(
        END_SESSION_URL,
      );

      expect(warnings).toEqual([
        {
          context: AuthLogoutService.name,
          args: ['Token revocation failed (non-fatal)', failure],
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

      await service.endSession('token', CALLBACK_BASE);
      await service.endSession('token', CALLBACK_BASE);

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

      await expect(service.endSession('token', CALLBACK_BASE)).rejects.toBe(
        unknownProvider,
      );

      expect(addSpy.mock.calls).toEqual([
        logoutPoint(
          AuthLogoutResult.CookieCleared,
          AuthLogoutRevocation.NotAttempted,
        ),
      ]);
    });
  });
});
