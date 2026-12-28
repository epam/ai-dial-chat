import { randomUUID } from 'crypto';
import {
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import { errors as oidcErrors } from 'openid-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { redactStackForLog } from '../../../common/utils/log-safe';
import type { HttpResponse } from '../../../http';
import { BucketService } from '../../bucket/bucket.service';
import { GenerationCredentialsService } from '../../credentials/generation-credentials.service';
import { createGenerationCredentialsService } from '../../credentials/tests/generation-credentials.fixtures';
import { RefreshService } from '../../refresh/refresh.service';
import { SessionExpiredDuringRefreshException } from '../../session/session-expiration';
import { SessionService } from '../../session/session.service';
import type { SessionPayload } from '../../session/session.types';
import { CookieSessionStrategy } from '../cookie-session.strategy';

const COOKIE_NAME = '__Host-chat.sess';

function makePayload(overrides?: Partial<SessionPayload>): SessionPayload {
  const now = Math.floor(Date.now() / 1000);
  return {
    v: 2,
    sid: randomUUID(),
    providerId: 'keycloak',
    sub: 'user-1',
    at: 'access-token',
    rt: 'refresh-token',
    at_exp: now + 3600,
    session_exp: now + 86400,
    rt_exp: now + 86400,
    iat: now,
    csrf: randomUUID(),
    claims: {},
    bucket: 'user-bucket',
    ...overrides,
  };
}

function makeReqRes(cookieValue?: string): {
  req: Request;
  res: {
    cookie: ReturnType<typeof vi.fn>;
    setHeader: ReturnType<typeof vi.fn>;
  };
} {
  const req = {
    cookies: cookieValue ? { [COOKIE_NAME]: cookieValue } : {},
    user: undefined,
  } as unknown as Request;
  const res = { cookie: vi.fn(), setHeader: vi.fn() };
  return { req, res: res as unknown as typeof res };
}

describe('CookieSessionStrategy', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  let strategy: CookieSessionStrategy;
  let sessionService: {
    decryptFromRequest: ReturnType<typeof vi.fn>;
    encrypt: ReturnType<typeof vi.fn>;
  };
  let refreshService: { refresh: ReturnType<typeof vi.fn> };
  let bucketService: { getUserBucket: ReturnType<typeof vi.fn> };
  let credentials: {
    bind: ReturnType<typeof vi.fn>;
    offer: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    credentials = { bind: vi.fn(), offer: vi.fn() };
    sessionService = {
      decryptFromRequest: vi.fn(),
      encrypt: vi.fn().mockResolvedValue('new-encrypted-token'),
    };
    refreshService = { refresh: vi.fn() };
    bucketService = { getUserBucket: vi.fn() };

    const module = await Test.createTestingModule({
      providers: [
        CookieSessionStrategy,
        { provide: SessionService, useValue: sessionService },
        { provide: RefreshService, useValue: refreshService },
        { provide: BucketService, useValue: bucketService },
        { provide: GenerationCredentialsService, useValue: credentials },
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) =>
              key === 'AUTH_SESSION_COOKIE_NAME' ? COOKIE_NAME : undefined,
          },
        },
      ],
    }).compile();

    strategy = module.get(CookieSessionStrategy);
  });

  it('supports() is false when no session cookie is present', () => {
    const { req } = makeReqRes();
    expect(strategy.supports(req)).toBe(false);
  });

  it('rejects an expired session with a valid access token and clears every cookie chunk', async () => {
    const now = Math.floor(Date.now() / 1000);
    sessionService.decryptFromRequest.mockResolvedValue(
      makePayload({ session_exp: now }),
    );
    const { req, res } = makeReqRes('expired');
    req.cookies[`${COOKIE_NAME}.0`] = 'chunk0';
    req.cookies[`${COOKIE_NAME}.1`] = 'chunk1';

    await expect(
      strategy.authenticate(req, res as unknown as HttpResponse),
    ).rejects.toThrow(UnauthorizedException);
    expect(refreshService.refresh).not.toHaveBeenCalled();
    expect(bucketService.getUserBucket).not.toHaveBeenCalled();
    for (const name of [COOKIE_NAME, `${COOKIE_NAME}.0`, `${COOKIE_NAME}.1`]) {
      expect(res.cookie).toHaveBeenCalledWith(
        name,
        '',
        expect.objectContaining({ maxAge: 0 }),
      );
    }
  });

  it('allows a near-expired access token without a refresh token until its actual expiry', async () => {
    const now = Math.floor(Date.now() / 1000);
    const { req, res } = makeReqRes('valid');
    sessionService.decryptFromRequest.mockResolvedValue(
      makePayload({ rt: '', at_exp: now + 30 }),
    );
    await expect(
      strategy.authenticate(req, res as unknown as HttpResponse),
    ).resolves.toMatchObject({ sub: 'user-1' });
    sessionService.decryptFromRequest.mockResolvedValue(
      makePayload({ rt: '', at_exp: now }),
    );
    await expect(
      strategy.authenticate(req, res as unknown as HttpResponse),
    ).rejects.toThrow(UnauthorizedException);
    expect(refreshService.refresh).not.toHaveBeenCalled();
  });

  it('does not authorize a session that expires during bucket resolution', async () => {
    vi.useFakeTimers();
    const now = Math.floor(Date.now() / 1000);
    sessionService.decryptFromRequest.mockResolvedValue(
      makePayload({ session_exp: now + 5, bucket: '', rt: '' }),
    );
    bucketService.getUserBucket.mockImplementation(async () => {
      vi.setSystemTime((now + 10) * 1000);
      return { bucket: 'resolved' };
    });
    const { req, res } = makeReqRes('valid');
    await expect(
      strategy.authenticate(req, res as unknown as HttpResponse),
    ).rejects.toThrow(UnauthorizedException);
    expect(res.cookie).not.toHaveBeenCalledWith(
      COOKIE_NAME,
      'new-encrypted-token',
      expect.anything(),
    );
  });

  it('uses the remaining renewed lifetime when writing a refreshed cookie', async () => {
    vi.useFakeTimers();
    const now = Math.floor(Date.now() / 1000);
    const payload = makePayload({
      session_exp: now + 120,
      at_exp: now + 30,
      rt_exp: undefined,
    });
    sessionService.decryptFromRequest.mockResolvedValue(payload);
    refreshService.refresh.mockImplementation(async () => {
      vi.setSystemTime((now + 10) * 1000);
      return {
        payload: { ...payload, at_exp: now + 3600, session_exp: now + 2592010 },
        refreshed: true,
      };
    });
    const { req, res } = makeReqRes('valid');
    await strategy.authenticate(req, res as unknown as HttpResponse);
    expect(res.cookie).toHaveBeenCalledWith(
      COOKIE_NAME,
      'new-encrypted-token',
      expect.objectContaining({ maxAge: 2592000000 }),
    );
  });

  describe('access-token headroom', () => {
    const headroom = { requireAccessTokenHeadroom: true };
    const halfSpent = () => {
      const now = Math.floor(Date.now() / 1000);
      return makePayload({ iat: now - 180, at_exp: now + 120 });
    };
    const refreshedFrom = (payload: SessionPayload) => ({
      payload: {
        ...payload,
        at: 'refreshed-token',
        at_exp: payload.at_exp + 180,
      },
      refreshed: true,
    });

    it('refreshes a half-spent token when the route asks for headroom', async () => {
      const payload = halfSpent();
      sessionService.decryptFromRequest.mockResolvedValue(payload);
      refreshService.refresh.mockResolvedValue(refreshedFrom(payload));
      const { req, res } = makeReqRes('valid');

      const user = await strategy.authenticate(
        req,
        res as unknown as HttpResponse,
        headroom,
      );

      expect(refreshService.refresh).toHaveBeenCalledOnce();
      expect(user.at).toBe('refreshed-token');
      expect(res.cookie).toHaveBeenCalled();
      expect(res.setHeader).toHaveBeenCalledWith('X-CSRF-Token', payload.csrf);
    });

    it('keeps the 60-second rule for a route without headroom', async () => {
      sessionService.decryptFromRequest.mockResolvedValue(halfSpent());
      const { req, res } = makeReqRes('valid');

      await strategy.authenticate(req, res as unknown as HttpResponse);

      expect(refreshService.refresh).not.toHaveBeenCalled();
    });

    it('does not refresh a token with more than half of its lifetime left', async () => {
      const now = Math.floor(Date.now() / 1000);
      sessionService.decryptFromRequest.mockResolvedValue(
        makePayload({ iat: now - 60, at_exp: now + 240 }),
      );
      const { req, res } = makeReqRes('valid');

      await strategy.authenticate(
        req,
        res as unknown as HttpResponse,
        headroom,
      );

      expect(refreshService.refresh).not.toHaveBeenCalled();
    });

    it('authenticates with the current token when a headroom refresh fails', async () => {
      const payload = halfSpent();
      sessionService.decryptFromRequest.mockResolvedValue(payload);
      refreshService.refresh.mockRejectedValue(
        new UnauthorizedException('Token refresh failed'),
      );
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const { req, res } = makeReqRes('valid');

      const user = await strategy.authenticate(
        req,
        res as unknown as HttpResponse,
        headroom,
      );

      expect(user.at).toBe(payload.at);
      expect(res.cookie).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Headroom token refresh failed'),
      );
    });

    it('logs an unexpected headroom refresh failure as an error with its redacted stack and authenticates', async () => {
      const payload = halfSpent();
      sessionService.decryptFromRequest.mockResolvedValue(payload);
      refreshService.refresh.mockRejectedValue(
        new TypeError('Cannot read properties of undefined'),
      );
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const error = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      const { req, res } = makeReqRes('valid');

      const user = await strategy.authenticate(
        req,
        res as unknown as HttpResponse,
        headroom,
      );

      expect(user.at).toBe(payload.at);
      expect(warn).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledWith(
        expect.stringContaining('Headroom token refresh failed'),
        expect.stringContaining('TypeError'),
      );
    });

    it('still rejects a failed refresh the 60-second rule required', async () => {
      const now = Math.floor(Date.now() / 1000);
      sessionService.decryptFromRequest.mockResolvedValue(
        makePayload({ iat: now - 270, at_exp: now + 30 }),
      );
      refreshService.refresh.mockRejectedValue(new UnauthorizedException());
      const { req, res } = makeReqRes('valid');

      await expect(
        strategy.authenticate(req, res as unknown as HttpResponse, headroom),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('falls back to the 60-second rule when the token lifetime is unknown', async () => {
      const now = Math.floor(Date.now() / 1000);
      sessionService.decryptFromRequest.mockResolvedValue(
        makePayload({ iat: now + 300, at_exp: now + 120 }),
      );
      const { req, res } = makeReqRes('valid');

      await strategy.authenticate(
        req,
        res as unknown as HttpResponse,
        headroom,
      );

      expect(refreshService.refresh).not.toHaveBeenCalled();
    });
  });

  describe('generation credentials', () => {
    it('offers the refreshed token and binds the refreshed session to the request', async () => {
      const now = Math.floor(Date.now() / 1000);
      const payload = makePayload({ at_exp: now + 30 });
      const refreshed = {
        ...payload,
        at: 'refreshed-token',
        at_exp: now + 300,
      };
      sessionService.decryptFromRequest.mockResolvedValue(payload);
      refreshService.refresh.mockResolvedValue({
        payload: refreshed,
        refreshed: true,
      });
      const { req, res } = makeReqRes('valid');

      await strategy.authenticate(req, res as unknown as HttpResponse);

      expect(credentials.bind).toHaveBeenCalledWith(req, refreshed);
      expect(credentials.offer).toHaveBeenCalledWith(
        `c:${payload.sid}`,
        'refreshed-token',
        now + 300,
      );
    });

    it('offers the current token when no refresh is due', async () => {
      const payload = makePayload();
      sessionService.decryptFromRequest.mockResolvedValue(payload);
      const { req, res } = makeReqRes('valid');

      await strategy.authenticate(req, res as unknown as HttpResponse);

      expect(credentials.offer).toHaveBeenCalledWith(
        `c:${payload.sid}`,
        payload.at,
        payload.at_exp,
      );
    });

    it('neither binds nor offers on a rejected session', async () => {
      sessionService.decryptFromRequest.mockRejectedValue(new Error('bad'));
      const { req, res } = makeReqRes('tampered');

      await expect(
        strategy.authenticate(req, res as unknown as HttpResponse),
      ).rejects.toThrow();

      expect(credentials.bind).not.toHaveBeenCalled();
      expect(credentials.offer).not.toHaveBeenCalled();
    });

    it('neither binds nor offers for an optional authentication', async () => {
      sessionService.decryptFromRequest.mockResolvedValue(makePayload());
      const { req } = makeReqRes('valid');

      await strategy.authenticateOptional(req);

      expect(credentials.bind).not.toHaveBeenCalled();
      expect(credentials.offer).not.toHaveBeenCalled();
    });
  });

  it('supports() is true when a session cookie is present', () => {
    const { req } = makeReqRes('valid-token');
    expect(strategy.supports(req)).toBe(true);
  });

  it.each(['session', 'refresh token'])(
    'renews before the %s deadline even when the access token is still fresh',
    async (deadline) => {
      /*
       * Fake timers pin the clock: the cookie maxAge is computed from
       * `session_exp - now`, and on the real clock a tick into the next
       * epoch second between this test's `now` and the strategy's own
       * clock read shortens maxAge by a full 1000ms (2591999000).
       */
      vi.useFakeTimers();
      const now = Math.floor(Date.now() / 1000);
      const payload = makePayload({
        session_exp: now + (deadline === 'session' ? 30 : 86400),
        rt_exp: deadline === 'refresh token' ? now + 30 : undefined,
      });
      sessionService.decryptFromRequest.mockResolvedValue(payload);
      refreshService.refresh.mockResolvedValue({
        payload: { ...payload, session_exp: now + 2592000, rt_exp: undefined },
        refreshed: true,
      });

      const { req, res } = makeReqRes('valid');
      await strategy.authenticate(req, res as unknown as HttpResponse);

      expect(refreshService.refresh).toHaveBeenCalledWith(payload);
      expect(res.cookie).toHaveBeenCalledWith(
        COOKIE_NAME,
        'new-encrypted-token',
        expect.objectContaining({ maxAge: 2592000000 }),
      );
    },
  );

  it('throws UnauthorizedException when cookie is missing', async () => {
    sessionService.decryptFromRequest.mockRejectedValue(
      new UnauthorizedException(),
    );
    const { req, res } = makeReqRes();
    await expect(
      strategy.authenticate(req, res as unknown as HttpResponse),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException when cookie is tampered', async () => {
    sessionService.decryptFromRequest.mockRejectedValue(
      new UnauthorizedException(),
    );
    const { req, res } = makeReqRes('tampered.bad.token');
    await expect(
      strategy.authenticate(req, res as unknown as HttpResponse),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('returns a SessionUser when at is not near-expired', async () => {
    const payload = makePayload(); // at_exp = now + 3600, well above threshold
    sessionService.decryptFromRequest.mockResolvedValue(payload);
    const { req, res } = makeReqRes('valid-token');

    const user = await strategy.authenticate(
      req,
      res as unknown as HttpResponse,
    );
    expect(user).toMatchObject({ sub: 'user-1', sid: payload.sid });
    expect(refreshService.refresh).not.toHaveBeenCalled();
  });

  it('calls RefreshService and sets new cookie when at is near-expired', async () => {
    const now = Math.floor(Date.now() / 1000);
    const payload = makePayload({ at_exp: now + 30 }); // 30s < threshold of 60s
    const refreshed = makePayload({ at_exp: now + 3600, rt_exp: now + 86400 });

    sessionService.decryptFromRequest.mockResolvedValue(payload);
    refreshService.refresh.mockResolvedValue({
      payload: refreshed,
      refreshed: true,
    });

    const { req, res } = makeReqRes('valid-token');

    await strategy.authenticate(req, res as unknown as HttpResponse);
    expect(refreshService.refresh).toHaveBeenCalledWith(payload);
    expect(sessionService.encrypt).toHaveBeenCalledWith(refreshed);
    expect(res.cookie).toHaveBeenCalledWith(
      COOKIE_NAME,
      'new-encrypted-token',
      expect.objectContaining({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
      }),
    );
  });

  it('rethrows a genuine UnauthorizedException from RefreshService as-is', async () => {
    const now = Math.floor(Date.now() / 1000);
    const payload = makePayload({ at_exp: now + 30 });
    sessionService.decryptFromRequest.mockResolvedValue(payload);
    refreshService.refresh.mockRejectedValue(
      new UnauthorizedException('Refresh token expired or revoked'),
    );

    const { req, res } = makeReqRes('valid-token');
    await expect(
      strategy.authenticate(req, res as unknown as HttpResponse),
    ).rejects.toThrow(UnauthorizedException);
    /* Preserve a winning pod's cookie for the frontend recovery probe. */
    expect(res.cookie).not.toHaveBeenCalled();
  });

  it('does not clear the cookie when the exchange completes after the session deadline', async () => {
    const now = Math.floor(Date.now() / 1000);
    const payload = makePayload({ at_exp: now + 30 });
    sessionService.decryptFromRequest.mockResolvedValue(payload);
    refreshService.refresh.mockRejectedValue(
      new SessionExpiredDuringRefreshException('Session expired'),
    );

    const { req, res } = makeReqRes('valid-token');
    await expect(
      strategy.authenticate(req, res as unknown as HttpResponse),
    ).rejects.toThrow(UnauthorizedException);
    /*
     * The session was valid when the request started; the deadline only
     * elapsed mid-exchange, so a still-valid cookie must survive for a retry.
     */
    expect(res.cookie).not.toHaveBeenCalled();
  });

  it('converts an unexpected error from RefreshService into a clean UnauthorizedException', async () => {
    const now = Math.floor(Date.now() / 1000);
    const payload = makePayload({ at_exp: now + 30 });
    sessionService.decryptFromRequest.mockResolvedValue(payload);
    refreshService.refresh.mockRejectedValue(
      new Error('unexpected provider registry failure'),
    );

    const { req, res } = makeReqRes('valid-token');
    await expect(
      strategy.authenticate(req, res as unknown as HttpResponse),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('logs an unexpected refresh failure as a summary and its redacted stack, never the error object or its token', async () => {
    const errorSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const now = Math.floor(Date.now() / 1000);
    sessionService.decryptFromRequest.mockResolvedValue(
      makePayload({ at_exp: now + 30 }),
    );
    refreshService.refresh.mockRejectedValue(
      new oidcErrors.RPError({
        message: 'unexpected JWT alg received',
        jwt: 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ1In0.',
      }),
    );

    const { req, res } = makeReqRes('valid-token');
    await expect(
      strategy.authenticate(req, res as unknown as HttpResponse),
    ).rejects.toThrow(UnauthorizedException);

    expect(errorSpy.mock.calls).toEqual([
      [
        'Unexpected error during token refresh: RPError: unexpected JWT alg received',
        expect.stringMatching(
          /^RPError: unexpected JWT alg received\n\s+at .+:\d+:\d+/,
        ),
      ],
    ]);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(
      'eyJhbGciOiJub25lIn0',
    );
  });

  it('keeps the CSRF token stable when refreshing the session', async () => {
    const now = Math.floor(Date.now() / 1000);
    const payload = makePayload({ at_exp: now + 30 });
    const refreshed = makePayload({
      at_exp: now + 3600,
      rt_exp: now + 86400,
      csrf: payload.csrf,
    });

    sessionService.decryptFromRequest.mockResolvedValue(payload);
    refreshService.refresh.mockResolvedValue({
      payload: refreshed,
      refreshed: true,
    });

    const { req, res } = makeReqRes('valid-token');
    const user = await strategy.authenticate(
      req,
      res as unknown as HttpResponse,
    );

    expect(user.csrf).toBe(payload.csrf);
    expect(res.setHeader).toHaveBeenCalledWith('X-CSRF-Token', payload.csrf);
  });

  describe('cross-pod refresh-token race (issue #8150)', () => {
    /*
     * RefreshService's in-flight mutex is per-instance, mirroring how it's
     * per-pod in production (no shared store). Two separate instances here
     * simulate two pods receiving near-simultaneous requests for the same
     * sid, neither aware of the other's in-flight refresh.
     */
    const makeStrategyWithRealRefreshService = (mockClient: {
      refresh: ReturnType<typeof vi.fn>;
    }) => {
      const realRefreshService = new RefreshService(
        {
          getProvider: vi.fn().mockReturnValue({ client: mockClient }),
        } as never,
        { get: () => 2592000 } as never,
      );
      const strategySessionService = {
        decryptFromRequest: vi.fn(),
        encrypt: vi.fn().mockResolvedValue('new-encrypted-token'),
      };
      const strategyBucketService = { getUserBucket: vi.fn() };
      const strategyInstance = new CookieSessionStrategy(
        strategySessionService as never,
        realRefreshService,
        strategyBucketService as never,
        {
          get: (key: string) =>
            key === 'AUTH_SESSION_COOKIE_NAME' ? COOKIE_NAME : undefined,
        } as never,
        createGenerationCredentialsService(),
      );
      return {
        strategyInstance,
        strategySessionService,
        strategyBucketService,
      };
    };

    it('authorizes the losing pod instead of 401ing it, when the access token is still valid', async () => {
      const now = Math.floor(Date.now() / 1000);
      const payload = makePayload({ at_exp: now + 30, bucket: 'user-bucket' });

      // Pod A: refresh succeeds and rotates the refresh token.
      const podAClient = {
        refresh: vi.fn().mockResolvedValue({
          access_token: 'new-at',
          expires_at: now + 3600,
          refresh_token: 'rotated-rt',
        }),
      };
      const { strategyInstance: strategyA, strategySessionService: sessionA } =
        makeStrategyWithRealRefreshService(podAClient);
      sessionA.decryptFromRequest.mockResolvedValue(payload);
      const { req: reqA, res: resA } = makeReqRes('cookie-v0');

      await expect(
        strategyA.authenticate(reqA, resA as unknown as HttpResponse),
      ).resolves.toMatchObject({ sub: payload.sub, sid: payload.sid });

      expect(resA.cookie).toHaveBeenCalled();

      /*
       * Pod B: same stale payload/cookie, but the IdP has already consumed
       * this refresh token via Pod A — it rejects with invalid_grant.
       */
      const podBClient = {
        refresh: vi.fn().mockRejectedValue({ error: 'invalid_grant' }),
      };
      const { strategyInstance: strategyB, strategySessionService: sessionB } =
        makeStrategyWithRealRefreshService(podBClient);
      sessionB.decryptFromRequest.mockResolvedValue(payload);
      const { req: reqB, res: resB } = makeReqRes('cookie-v0');

      await expect(
        strategyB.authenticate(reqB, resB as unknown as HttpResponse),
      ).resolves.toMatchObject({ sub: payload.sub, sid: payload.sid });
      expect(resB.cookie).not.toHaveBeenCalled();
      expect(sessionB.encrypt).not.toHaveBeenCalled();
    });

    it('still 401s the losing pod when the access token has already expired', async () => {
      const now = Math.floor(Date.now() / 1000);
      const payload = makePayload({ at_exp: now - 5, bucket: 'user-bucket' });

      const podBClient = {
        refresh: vi.fn().mockRejectedValue({ error: 'invalid_grant' }),
      };
      const { strategyInstance: strategyB, strategySessionService: sessionB } =
        makeStrategyWithRealRefreshService(podBClient);
      sessionB.decryptFromRequest.mockResolvedValue(payload);
      const { req: reqB, res: resB } = makeReqRes('cookie-v0');

      await expect(
        strategyB.authenticate(reqB, resB as unknown as HttpResponse),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('does not overwrite the winner after coalescing a lost race or resolving a missing bucket', async () => {
      const now = Math.floor(Date.now() / 1000);
      const payload = makePayload({ at_exp: now + 30, bucket: '' });
      const client = {
        refresh: vi.fn().mockRejectedValue({ error: 'invalid_grant' }),
      };
      const {
        strategyInstance,
        strategySessionService,
        strategyBucketService,
      } = makeStrategyWithRealRefreshService(client);
      strategySessionService.decryptFromRequest
        .mockResolvedValueOnce(payload)
        .mockResolvedValueOnce({ ...payload });
      strategyBucketService.getUserBucket.mockResolvedValue({
        bucket: 'resolved',
      });
      const first = makeReqRes('stale');
      const second = makeReqRes('stale');

      const users = await Promise.all([
        strategyInstance.authenticate(
          first.req,
          first.res as unknown as HttpResponse,
        ),
        strategyInstance.authenticate(
          second.req,
          second.res as unknown as HttpResponse,
        ),
      ]);

      expect(client.refresh).toHaveBeenCalledTimes(1);
      expect(users.map((user) => user.bucket)).toEqual([
        'resolved',
        'resolved',
      ]);
      expect(first.res.cookie).not.toHaveBeenCalled();
      expect(second.res.cookie).not.toHaveBeenCalled();
      expect(strategySessionService.encrypt).not.toHaveBeenCalled();
    });

    it('rejects an absorbed race if its access token expires during bucket resolution', async () => {
      vi.useFakeTimers();
      const now = Math.floor(Date.now() / 1000);
      const payload = makePayload({ at_exp: now + 30, bucket: '' });
      const {
        strategyInstance,
        strategySessionService,
        strategyBucketService,
      } = makeStrategyWithRealRefreshService({
        refresh: vi.fn().mockRejectedValue({ error: 'invalid_grant' }),
      });
      strategySessionService.decryptFromRequest.mockResolvedValue(payload);
      strategyBucketService.getUserBucket.mockImplementation(async () => {
        vi.setSystemTime((now + 30) * 1000);
        return { bucket: 'resolved' };
      });
      const { req, res } = makeReqRes('stale');

      await expect(
        strategyInstance.authenticate(req, res as unknown as HttpResponse),
      ).rejects.toThrow(UnauthorizedException);
      expect(res.cookie).not.toHaveBeenCalled();
    });
  });

  describe('lazy bucket resolution', () => {
    it('fetches bucket and updates session cookie when payload.bucket is empty', async () => {
      const payload = makePayload({ bucket: '' });
      sessionService.decryptFromRequest.mockResolvedValue(payload);
      bucketService.getUserBucket.mockResolvedValue({
        bucket: 'resolved-bucket',
      });

      const { req, res } = makeReqRes('valid-token');
      const user = await strategy.authenticate(
        req,
        res as unknown as HttpResponse,
      );

      expect(bucketService.getUserBucket).toHaveBeenCalledWith('access-token');
      expect(sessionService.encrypt).toHaveBeenCalledWith(
        expect.objectContaining({ bucket: 'resolved-bucket' }),
      );
      expect(res.cookie).toHaveBeenCalledWith(
        COOKIE_NAME,
        'new-encrypted-token',
        expect.objectContaining({ httpOnly: true }),
      );
      expect(user.bucket).toBe('resolved-bucket');
    });

    it('throws ServiceUnavailableException when bucket fetch fails', async () => {
      const payload = makePayload({ bucket: '' });
      sessionService.decryptFromRequest.mockResolvedValue(payload);
      bucketService.getUserBucket.mockRejectedValue(
        new Error('DIAL Core down'),
      );

      const { req, res } = makeReqRes('valid-token');
      await expect(
        strategy.authenticate(req, res as unknown as HttpResponse),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('logs a failed bucket fetch as a one-line summary, never the error object', async () => {
      const errorSpy = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      sessionService.decryptFromRequest.mockResolvedValue(
        makePayload({ bucket: '' }),
      );
      const failure = new Error('DIAL Core down');
      bucketService.getUserBucket.mockRejectedValue(failure);

      const { req, res } = makeReqRes('valid-token');
      await expect(
        strategy.authenticate(req, res as unknown as HttpResponse),
      ).rejects.toThrow(ServiceUnavailableException);

      expect(errorSpy.mock.calls).toEqual([
        [
          'Lazy bucket resolution failed: Error: DIAL Core down',
          redactStackForLog(failure),
        ],
      ]);
    });

    it('skips bucket fetch when payload already has a bucket', async () => {
      const payload = makePayload({ bucket: 'existing-bucket' });
      sessionService.decryptFromRequest.mockResolvedValue(payload);

      const { req, res } = makeReqRes('valid-token');
      await strategy.authenticate(req, res as unknown as HttpResponse);
      expect(bucketService.getUserBucket).not.toHaveBeenCalled();
    });
  });

  describe('authenticateOptional() — used by OptionalSessionGuard', () => {
    it.each(['session', 'access', 'legacy'])(
      'returns no user for %s expiration without side effects',
      async (kind) => {
        const now = Math.floor(Date.now() / 1000);
        const payload = makePayload();
        if (kind === 'session') payload.session_exp = now;
        if (kind === 'access') payload.at_exp = now;
        sessionService.decryptFromRequest.mockResolvedValue(
          kind === 'legacy' ? { ...payload, v: 1 } : payload,
        );
        const { req } = makeReqRes('expired');
        await expect(strategy.authenticateOptional(req)).resolves.toBeNull();
        expect(refreshService.refresh).not.toHaveBeenCalled();
        expect(bucketService.getUserBucket).not.toHaveBeenCalled();
        expect(sessionService.encrypt).not.toHaveBeenCalled();
      },
    );
    it('returns null instead of throwing when the cookie is missing or tampered', async () => {
      sessionService.decryptFromRequest.mockRejectedValue(
        new UnauthorizedException(),
      );
      const { req } = makeReqRes('tampered.bad.token');
      await expect(strategy.authenticateOptional(req)).resolves.toBeNull();
    });

    it('never triggers a refresh even when at_exp is near expiry', async () => {
      const now = Math.floor(Date.now() / 1000);
      const payload = makePayload({ at_exp: now + 30 });
      sessionService.decryptFromRequest.mockResolvedValue(payload);

      const { req } = makeReqRes('valid-token');
      const user = await strategy.authenticateOptional(req);

      expect(refreshService.refresh).not.toHaveBeenCalled();
      expect(user).toMatchObject({ sub: payload.sub, sid: payload.sid });
    });

    it('does not renew a session approaching its own deadline', async () => {
      const payload = makePayload({
        session_exp: Math.floor(Date.now() / 1000) + 30,
      });
      sessionService.decryptFromRequest.mockResolvedValue(payload);
      const { req } = makeReqRes('valid');
      await expect(strategy.authenticateOptional(req)).resolves.toMatchObject({
        sub: payload.sub,
      });
      expect(refreshService.refresh).not.toHaveBeenCalled();
      expect(sessionService.encrypt).not.toHaveBeenCalled();
    });

    it('never resolves the bucket even when payload.bucket is empty', async () => {
      const payload = makePayload({ bucket: '' });
      sessionService.decryptFromRequest.mockResolvedValue(payload);

      const { req } = makeReqRes('valid-token');
      const user = await strategy.authenticateOptional(req);

      expect(bucketService.getUserBucket).not.toHaveBeenCalled();
      expect(user?.bucket).toBe('');
    });
  });
});
