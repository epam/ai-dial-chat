import { Logger, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProviderRegistryService } from '../../providers/provider-registry.service';
import {
  type RefreshService,
  RefreshTokenRejectedException,
} from '../../refresh/refresh.service';
import {
  InvalidSessionException,
  SessionExpiredDuringRefreshException,
} from '../../session/session-expiration';
import type { SessionPayload } from '../../session/session.types';
import { GenerationCredentialsService } from '../generation-credentials.service';
import { createGenerationCredentialsService } from './generation-credentials.fixtures';

const NOW_SECONDS = 1_800_000_000;
const PRINCIPAL = 'c:sid-1';

const payload = (at: string, atExp: number): SessionPayload =>
  ({
    v: 2,
    sid: 'sid-1',
    providerId: 'keycloak',
    sub: 'user',
    at,
    rt: 'refresh-token',
    at_exp: atExp,
    session_exp: NOW_SECONDS + 86_400,
    iat: NOW_SECONDS - 60,
    csrf: 'csrf',
    claims: {},
    bucket: 'bucket',
  }) as SessionPayload;

const cookieRequest = (
  service: GenerationCredentialsService,
  at: string,
  atExp: number,
): Request => {
  const req = { user: { at } } as unknown as Request;
  service.bind(req, payload(at, atExp));
  return req;
};

describe('GenerationCredentialsService', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('gives a generation the start token until a fresher one is offered', async () => {
    const service = createGenerationCredentialsService();
    const credentials = service.acquire(
      cookieRequest(service, 'start', NOW_SECONDS + 60),
    );

    expect(credentials.initialToken).toBe('start');
    expect(await credentials.current()).toBe('start');

    service.offer(PRINCIPAL, 'refreshed', NOW_SECONDS + 300);

    expect(await credentials.current()).toBe('refreshed');
    expect(credentials.initialToken).toBe('start');
  });

  it('never replaces a known token with one that expires earlier', async () => {
    const service = createGenerationCredentialsService();
    const credentials = service.acquire(
      cookieRequest(service, 'start', NOW_SECONDS + 300),
    );

    service.offer(PRINCIPAL, 'older', NOW_SECONDS + 60);

    expect(await credentials.current()).toBe('start');
  });

  it('keeps nothing for a session no generation holds', async () => {
    const service = createGenerationCredentialsService();
    service.offer(PRINCIPAL, 'refreshed', NOW_SECONDS + 300);

    const credentials = service.acquire(
      cookieRequest(service, 'start', NOW_SECONDS + 60),
    );

    expect(await credentials.current()).toBe('start');
  });

  it('drops the known token when the last handle is released', async () => {
    const service = createGenerationCredentialsService();
    const first = service.acquire(
      cookieRequest(service, 'start', NOW_SECONDS + 60),
    );
    const retained = first.retain();
    service.offer(PRINCIPAL, 'refreshed', NOW_SECONDS + 300);

    first.release();
    first.release();
    expect(await retained.current()).toBe('refreshed');

    retained.release();
    const next = service.acquire(
      cookieRequest(service, 'next', NOW_SECONDS + 60),
    );
    expect(await next.current()).toBe('next');
  });

  it('forgets the known token of a logged-out session and ignores later offers', async () => {
    const service = createGenerationCredentialsService();
    const credentials = service.acquire(
      cookieRequest(service, 'start', NOW_SECONDS + 60),
    );
    service.offer(PRINCIPAL, 'refreshed', NOW_SECONDS + 300);

    service.forget(PRINCIPAL);
    service.offer(PRINCIPAL, 'after-logout', NOW_SECONDS + 600);

    expect(await credentials.current()).toBe('start');
  });

  it('reports a fresher token only when it expires later than the rejected one', async () => {
    const service = createGenerationCredentialsService();
    const credentials = service.acquire(
      cookieRequest(service, 'start', NOW_SECONDS + 60),
    );

    expect(await credentials.fresherThan('start')).toBeUndefined();

    service.offer(PRINCIPAL, 'refreshed', NOW_SECONDS + 300);

    expect(await credentials.fresherThan('start')).toBe('refreshed');
    expect(await credentials.fresherThan('refreshed')).toBeUndefined();
  });

  it('resolves a wait with the next fresher offer', async () => {
    const service = createGenerationCredentialsService();
    const credentials = service.acquire(
      cookieRequest(service, 'start', NOW_SECONDS + 60),
    );
    const controller = new AbortController();

    const waiting = credentials.waitForFresh(
      'start',
      Date.now() + 60_000,
      controller.signal,
    );
    service.offer(PRINCIPAL, 'start', NOW_SECONDS + 60);
    service.offer(PRINCIPAL, 'refreshed', NOW_SECONDS + 300);

    await expect(waiting).resolves.toBe('refreshed');
  });

  it('ends a wait without a token at the deadline and on abort', async () => {
    vi.useFakeTimers();
    const service = createGenerationCredentialsService();
    const credentials = service.acquire(
      cookieRequest(service, 'start', NOW_SECONDS + 60),
    );

    const timedOut = credentials.waitForFresh(
      'start',
      Date.now() + 1_000,
      new AbortController().signal,
    );
    vi.advanceTimersByTime(1_000);
    await expect(timedOut).resolves.toBeUndefined();

    const controller = new AbortController();
    const aborted = credentials.waitForFresh(
      'start',
      Date.now() + 60_000,
      controller.signal,
    );
    controller.abort();
    await expect(aborted).resolves.toBeUndefined();
  });

  it('gives a header-token request a static source that never waits', async () => {
    const service = createGenerationCredentialsService();
    const req = { user: { at: 'bearer' } } as unknown as Request;

    const credentials = service.acquire(req);
    service.offer(PRINCIPAL, 'refreshed', NOW_SECONDS + 300);

    expect(credentials.canWait).toBe(false);
    expect(await credentials.current()).toBe('bearer');
    expect(await credentials.fresherThan('bearer')).toBeUndefined();
    await expect(
      credentials.waitForFresh(
        'bearer',
        Date.now() + 60_000,
        new AbortController().signal,
      ),
    ).resolves.toBeUndefined();
  });

  describe('in-stream renewal', () => {
    const registry = (isReusable: boolean) =>
      ({
        getProvider: vi.fn(() => ({
          config: { reusableRefreshToken: isReusable },
        })),
      }) as unknown as ProviderRegistryService;
    const renewed = (from: SessionPayload) => ({
      payload: {
        ...from,
        at: 'renewed',
        rt: 'renewed-refresh-token',
        at_exp: NOW_SECONDS + 300,
        session_exp: NOW_SECONDS + 999_999,
      },
      refreshed: true,
    });
    const setup = (isReusable: boolean, sessionExp = NOW_SECONDS + 86_400) => {
      const refresh = { refresh: vi.fn() };
      const service = new GenerationCredentialsService(
        refresh as unknown as RefreshService,
        registry(isReusable),
      );
      const req = { user: { at: 'start' } } as unknown as Request;
      const session = {
        ...payload('start', Math.floor(Date.now() / 1000) + 30),
        session_exp: sessionExp,
      };
      service.bind(req, session);
      return { refresh, service, credentials: service.acquire(req), session };
    };

    it('renews once for concurrent callers when every known token is about to expire', async () => {
      const { refresh, credentials, session } = setup(true);
      let resolve!: (value: unknown) => void;
      refresh.refresh.mockReturnValue(
        new Promise((r) => {
          resolve = r;
        }),
      );

      const first = credentials.current();
      const second = credentials.current();
      resolve(renewed(session));

      await expect(first).resolves.toBe('renewed');
      await expect(second).resolves.toBe('renewed');
      expect(refresh.refresh).toHaveBeenCalledOnce();
      expect(refresh.refresh).toHaveBeenCalledWith(session);
    });

    it('renews from the newest refresh token without extending the session deadline', async () => {
      const { refresh, credentials, session } = setup(true);
      refresh.refresh.mockResolvedValueOnce(renewed(session));
      await credentials.current();

      await credentials.fresherThan('renewed');

      expect(refresh.refresh).toHaveBeenLastCalledWith(
        expect.objectContaining({
          rt: 'renewed-refresh-token',
          session_exp: session.session_exp,
        }),
      );
    });

    it('never renews for a provider without reusable refresh tokens', async () => {
      const { refresh, credentials } = setup(false);

      expect(await credentials.current()).toBe('start');
      expect(await credentials.fresherThan('start')).toBeUndefined();
      expect(refresh.refresh).not.toHaveBeenCalled();
    });

    it('never renews a session past its deadline', async () => {
      const { refresh, credentials } = setup(
        true,
        Math.floor(Date.now() / 1000) - 1,
      );

      expect(await credentials.current()).toBe('start');
      expect(refresh.refresh).not.toHaveBeenCalled();
    });

    it('falls back to the known token when the renewal fails, and does not retry at once', async () => {
      const { refresh, credentials } = setup(true);
      refresh.refresh.mockRejectedValue(new Error('IdP unavailable'));
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);

      expect(await credentials.current()).toBe('start');
      expect(await credentials.current()).toBe('start');

      expect(refresh.refresh).toHaveBeenCalledOnce();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('In-stream token renewal failed'),
      );
    });

    it('retries an identity-provider failure once the retry delay has passed', async () => {
      vi.useFakeTimers({ now: Date.now() });
      const { refresh, credentials } = setup(true);
      refresh.refresh.mockRejectedValue(
        new UnauthorizedException('Token refresh failed'),
      );
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

      await credentials.current();
      vi.advanceTimersByTime(30_000);
      await credentials.current();

      expect(refresh.refresh).toHaveBeenCalledTimes(2);
    });

    it.each([
      [
        'absorbs the refresh token as already exchanged',
        (from: SessionPayload) =>
          Promise.resolve({ payload: from, refreshed: false }),
      ],
      [
        'rejects the refresh token',
        () => Promise.reject(new RefreshTokenRejectedException()),
      ],
      [
        'finds the session invalid',
        () => Promise.reject(new InvalidSessionException('Session expired')),
      ],
      [
        'expires the session during the exchange',
        () => Promise.reject(new SessionExpiredDuringRefreshException()),
      ],
    ])(
      'never exchanges the refresh token again once the identity provider %s',
      async (_label, outcome) => {
        vi.useFakeTimers({ now: Date.now() });
        const { refresh, credentials, session } = setup(true);
        refresh.refresh.mockImplementation(() => outcome(session));
        const warn = vi
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);

        expect(await credentials.current()).toBe('start');
        vi.advanceTimersByTime(60_000);
        expect(await credentials.current()).toBe('start');
        expect(await credentials.fresherThan('start')).toBeUndefined();

        expect(refresh.refresh).toHaveBeenCalledOnce();
        expect(warn).toHaveBeenCalledWith(
          expect.stringContaining('In-stream token renewal stopped'),
        );
      },
    );

    it('renews again for a later generation of the session after its refresh token was rejected', async () => {
      const { refresh, service, credentials, session } = setup(true);
      refresh.refresh.mockRejectedValueOnce(
        new RefreshTokenRejectedException(),
      );
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      await credentials.current();

      const req = { user: { at: 'start' } } as unknown as Request;
      const later = { ...session, rt: 'browser-refresh-token' };
      service.bind(req, later);
      const next = service.acquire(req);
      refresh.refresh.mockResolvedValueOnce(renewed(later));

      expect(await next.current()).toBe('renewed');
      expect(refresh.refresh).toHaveBeenLastCalledWith(
        expect.objectContaining({ rt: 'browser-refresh-token' }),
      );
    });

    it('renews after a rejection even when the known token is not about to expire', async () => {
      const { refresh, credentials, session } = setup(true);
      refresh.refresh.mockResolvedValue(renewed(session));
      await credentials.current();

      expect(await credentials.fresherThan('renewed')).toBeUndefined();
      expect(refresh.refresh).toHaveBeenCalledTimes(2);
    });
  });
});
