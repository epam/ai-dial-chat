import type { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../../config/environment.config';
import {
  createLegacyCookieMiddleware,
  createPermissionsPolicyMiddleware,
} from '../middleware';

const makeConfig = (
  overrides: Partial<EnvironmentVariables>,
): ConfigService<EnvironmentVariables, true> =>
  ({
    get: vi.fn((key: keyof EnvironmentVariables) => overrides[key]),
  }) as unknown as ConfigService<EnvironmentVariables, true>;

const makeApp = (overrides: Partial<EnvironmentVariables>) => {
  const next = vi.fn();
  const app = express();
  app.use(cookieParser());
  app.use(createLegacyCookieMiddleware(makeConfig(overrides)));
  app.get('/', (_req, res) => {
    next();
    res.status(200).send('ok');
  });
  return { app, next };
};

describe('createLegacyCookieMiddleware', () => {
  const config: Partial<EnvironmentVariables> = {
    AUTH_COOKIE_SECURE: true,
    AUTH_LEGACY_COOKIE_NAMES: ['__Secure-next-auth.session-token'],
  };

  it('expires a legacy cookie present on the request and runs next once', async () => {
    const { app, next } = makeApp(config);

    const res = await request(app)
      .get('/')
      .set('Cookie', '__Secure-next-auth.session-token=stale');

    expect(res.status).toBe(200);
    expect(res.headers['set-cookie']).toEqual([
      expect.stringMatching(
        /^__Secure-next-auth\.session-token=; Max-Age=0; Path=\/; Expires=[^;]+; HttpOnly; Secure; SameSite=Lax$/,
      ),
    ]);
    expect(next).toHaveBeenCalledOnce();
  });

  it('sets nothing and still runs next once without a legacy cookie', async () => {
    const { app, next } = makeApp(config);

    const res = await request(app).get('/').set('Cookie', 'other=1');

    expect(res.status).toBe(200);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(next).toHaveBeenCalledOnce();
  });
});

describe('createPermissionsPolicyMiddleware', () => {
  it('sets the Permissions-Policy header on every response and calls next once', async () => {
    const next = vi.fn();
    const app = express();
    app.use(createPermissionsPolicyMiddleware('local-network-access=(self)'));
    app.get('/', (_req, res) => {
      next();
      res.status(200).send('ok');
    });

    const response = await request(app).get('/').expect(200);

    expect(response.headers['permissions-policy']).toBe(
      'local-network-access=(self)',
    );
    expect(next).toHaveBeenCalledOnce();
  });
});
