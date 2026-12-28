import type { ConfigService } from '@nestjs/config';
import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import type { HttpRequest, HttpResponse } from '../../http';
import { toHttpResponse } from '../../http/express/express-bridge';
import {
  clearLegacyCookies,
  getCookieOptions,
  getCookieSameSite,
  getSessionCookieName,
  setCookieValue,
} from './cookie-options';

const makeConfig = (
  overrides: Partial<EnvironmentVariables> = {},
): ConfigService<EnvironmentVariables, true> =>
  ({
    get: vi.fn((key: keyof EnvironmentVariables) => overrides[key]),
  }) as unknown as ConfigService<EnvironmentVariables, true>;

describe('cookie options', () => {
  it('uses SameSite=Lax by default', () => {
    expect(getCookieSameSite(makeConfig())).toBe('lax');
  });

  it('uses SameSite=None for secure overlay embedding', () => {
    const config = makeConfig({
      AUTH_COOKIE_SECURE: true,
      OVERLAY_ENABLED: true,
      ALLOWED_IFRAME_ORIGINS: ['https://host.example.com'],
    });

    expect(getCookieOptions(config)).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
    });
  });

  it('keeps SameSite=Lax when local insecure cookies are enabled', () => {
    const config = makeConfig({
      AUTH_COOKIE_SECURE: false,
      OVERLAY_ENABLED: true,
      ALLOWED_IFRAME_ORIGINS: ['http://localhost:3005'],
    });

    expect(getCookieOptions(config)).toMatchObject({
      secure: false,
      sameSite: 'lax',
    });
    expect(getSessionCookieName(config)).toBe('chat.sess');
  });
});

describe('clearLegacyCookies', () => {
  const makeRes = (): HttpResponse & { cookie: ReturnType<typeof vi.fn> } =>
    ({ cookie: vi.fn() }) as unknown as HttpResponse & {
      cookie: ReturnType<typeof vi.fn>;
    };

  it('does nothing when AUTH_LEGACY_COOKIE_NAMES is unset', () => {
    const config = makeConfig();
    const res = makeRes();
    const req = {
      cookies: { 'next-auth.session-token': 'value' },
    } as unknown as HttpRequest;

    clearLegacyCookies(req, res, config);

    expect(res.cookie).not.toHaveBeenCalled();
  });

  it('expires only legacy cookies actually present on the request', () => {
    const config = makeConfig({
      AUTH_LEGACY_COOKIE_NAMES: [
        '__Secure-next-auth.session-token',
        '__Host-next-auth.csrf-token',
      ],
    });
    const res = makeRes();
    const req = {
      cookies: { '__Secure-next-auth.session-token': 'stale' },
    } as unknown as HttpRequest;

    clearLegacyCookies(req, res, config);

    expect(res.cookie).toHaveBeenCalledOnce();
    expect(res.cookie).toHaveBeenCalledWith(
      '__Secure-next-auth.session-token',
      '',
      expect.objectContaining({ maxAge: 0 }),
    );
  });

  it('does nothing when the request has no cookies at all', () => {
    const config = makeConfig({
      AUTH_LEGACY_COOKIE_NAMES: ['__Secure-next-auth.session-token'],
    });
    const res = makeRes();
    const req = {} as unknown as HttpRequest;

    clearLegacyCookies(req, res, config);

    expect(res.cookie).not.toHaveBeenCalled();
  });
});

describe('setCookieValue', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('writes a three-chunk session cookie, expiring stale chunks, with a fixed clock', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const value = 'a'.repeat(3800) + 'b'.repeat(3800) + 'c'.repeat(10);
    const app = express();
    app.get('/', (_req, res) => {
      setCookieValue(
        toHttpResponse(res),
        'chat.sess',
        value,
        { httpOnly: true, secure: true, sameSite: 'lax', path: '/' },
        { 'chat.sess': 'old', 'chat.sess.3': 'old3' },
      );
      res.status(204).end();
    });

    const res = await request(app).get('/');

    expect(res.headers['set-cookie']).toEqual([
      'chat.sess=; Max-Age=0; Path=/; Expires=Thu, 01 Jan 2026 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax',
      'chat.sess.3=; Max-Age=0; Path=/; Expires=Thu, 01 Jan 2026 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax',
      `chat.sess.0=${'a'.repeat(3800)}; Path=/; HttpOnly; Secure; SameSite=Lax`,
      `chat.sess.1=${'b'.repeat(3800)}; Path=/; HttpOnly; Secure; SameSite=Lax`,
      `chat.sess.2=${'c'.repeat(10)}; Path=/; HttpOnly; Secure; SameSite=Lax`,
    ]);
  });
});
