import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { EnvironmentVariables } from '../../config/environment.config';
import { AuthSource } from '../auth-source.enum';
import { SessionUser } from '../session/session.types';
import { CsrfErrorCode, CsrfGuard } from './csrf.guard';

const APP_ORIGIN = 'https://app.example.com';
const PROXY_ORIGIN = 'https://app-proxy.example.net';

const VALID_USER: SessionUser = {
  sid: 'sid-1',
  sub: 'user-1',
  providerId: 'keycloak',
  claims: {},
  at: 'access-token',
  bucket: 'user-bucket',
  csrf: 'csrf-secret-token',
};

function buildGuard(
  isPublic = false,
  additionalCallbackBaseUrls?: string[],
): CsrfGuard {
  const values: Partial<EnvironmentVariables> = {
    CORS_ORIGIN: APP_ORIGIN,
    AUTH_ADDITIONAL_CALLBACK_BASE_URLS: additionalCallbackBaseUrls,
  };
  const config = {
    get: (key: keyof EnvironmentVariables) => values[key],
  } as unknown as ConfigService<EnvironmentVariables, true>;

  const reflector = {
    getAllAndOverride: vi.fn().mockReturnValue(isPublic),
  } as unknown as Reflector;

  return new CsrfGuard(config, reflector);
}

function buildContext(options: {
  method?: string;
  origin?: string;
  referer?: string;
  csrfHeader?: string;
  user?: SessionUser | null;
  isPublic?: boolean;
  authSource?: AuthSource;
}): ExecutionContext {
  const req = {
    method: options.method ?? 'POST',
    headers: {
      ...(options.origin ? { origin: options.origin } : {}),
      ...(options.referer ? { referer: options.referer } : {}),
      ...(options.csrfHeader ? { 'x-csrf-token': options.csrfHeader } : {}),
    },
    user: options.user != null ? options.user : VALID_USER,
    authSource: options.authSource ?? AuthSource.Cookie,
  };

  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

function expectInvalidCsrfError(action: () => void): void {
  expect.assertions(2);
  let error: unknown;
  try {
    action();
  } catch (caught) {
    error = caught;
  }

  expect(error).toBeInstanceOf(ForbiddenException);
  if (!(error instanceof ForbiddenException)) {
    return;
  }

  expect(error.getResponse()).toMatchObject({
    code: CsrfErrorCode.Invalid,
    error: 'Forbidden',
    message: 'Invalid CSRF token',
    statusCode: 403,
  });
}

describe('CsrfGuard', () => {
  it.each(['GET', 'HEAD', 'OPTIONS'])(
    'allows %s requests without any CSRF check',
    (method) => {
      const guard = buildGuard();
      const ctx = buildContext({ method, user: null });
      expect(guard.canActivate(ctx)).toBe(true);
    },
  );

  it('skips CSRF check for @Public() routes', () => {
    const guard = buildGuard(true);
    const ctx = buildContext({ method: 'POST', user: null });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('throws ForbiddenException when Origin header is missing', () => {
    const guard = buildGuard();
    const ctx = buildContext({ csrfHeader: VALID_USER.csrf });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('throws ForbiddenException when Origin does not match app origin', () => {
    const guard = buildGuard();
    const ctx = buildContext({
      origin: 'https://evil.example.com',
      csrfHeader: VALID_USER.csrf,
    });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('accepts an Origin on an additional callback base URL', () => {
    const guard = buildGuard(false, [`${PROXY_ORIGIN}/chat`]);
    const ctx = buildContext({
      origin: PROXY_ORIGIN,
      csrfHeader: VALID_USER.csrf,
    });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('rejects an Origin on an additional callback base URL that is not configured', () => {
    const guard = buildGuard();
    const ctx = buildContext({
      origin: PROXY_ORIGIN,
      csrfHeader: VALID_USER.csrf,
    });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('accepts Referer as fallback when Origin is absent', () => {
    const guard = buildGuard();
    const ctx = buildContext({
      referer: `${APP_ORIGIN}/some/page`,
      csrfHeader: VALID_USER.csrf,
    });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('rejects a malformed Referer without Origin as an untrusted origin with 403', () => {
    const guard = buildGuard();
    const ctx = buildContext({
      referer: 'not a url',
      csrfHeader: VALID_USER.csrf,
    });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    expect(() => guard.canActivate(ctx)).toThrow('Origin check failed');
  });

  it('throws ForbiddenException when X-CSRF-Token header is missing', () => {
    const guard = buildGuard();
    const ctx = buildContext({ origin: APP_ORIGIN });
    expectInvalidCsrfError(() => guard.canActivate(ctx));
  });

  it('throws ForbiddenException when X-CSRF-Token does not match session csrf', () => {
    const guard = buildGuard();
    const ctx = buildContext({
      origin: APP_ORIGIN,
      csrfHeader: 'wrong-token',
    });
    expectInvalidCsrfError(() => guard.canActivate(ctx));
  });

  it('passes when Origin matches and X-CSRF-Token is correct', () => {
    const guard = buildGuard();
    const ctx = buildContext({
      origin: APP_ORIGIN,
      csrfHeader: VALID_USER.csrf,
    });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('passes a mutating anonymous request with no Origin, Referer, or X-CSRF-Token', () => {
    const guard = buildGuard();
    const ctx = buildContext({
      authSource: AuthSource.Anonymous,
      user: { ...VALID_USER, sid: undefined, csrf: undefined },
    });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  describe('header-authenticated requests', () => {
    it('passes a mutating request with no Origin, Referer, or X-CSRF-Token', () => {
      const guard = buildGuard();
      const ctx = buildContext({
        authSource: AuthSource.Header,
        user: { ...VALID_USER, sid: undefined, csrf: undefined },
      });
      expect(guard.canActivate(ctx)).toBe(true);
    });

    it('still requires a matching X-CSRF-Token for a cookie-authenticated request', () => {
      const guard = buildGuard();
      const ctx = buildContext({
        authSource: AuthSource.Cookie,
        origin: APP_ORIGIN,
      });
      expectInvalidCsrfError(() => guard.canActivate(ctx));
    });
  });
});
