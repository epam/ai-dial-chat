import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  buildCorsOptionsDelegate,
  CORS_DISABLED_OPTIONS,
  resolveCorsOrigin,
} from '../cors';

describe('resolveCorsOrigin', () => {
  const PLACEHOLDER = 'http://localhost:5000';

  it('turns CORS off when sign-in is disabled and CORS_ORIGIN fell back to the callback placeholder', () => {
    expect(
      resolveCorsOrigin({
        corsOrigin: PLACEHOLDER,
        callbackBaseUrl: PLACEHOLDER,
        signInDisabled: true,
      }),
    ).toBe(false);
  });

  it('compares origins, so a path or trailing slash on either side does not matter', () => {
    expect(
      resolveCorsOrigin({
        corsOrigin: 'https://cli.example.com/',
        callbackBaseUrl: 'https://cli.example.com/base',
        signInDisabled: true,
      }),
    ).toBe(false);
  });

  it('keeps CORS for a separately served frontend when sign-in is disabled', () => {
    expect(
      resolveCorsOrigin({
        corsOrigin: 'https://page.example.com',
        callbackBaseUrl: PLACEHOLDER,
        signInDisabled: true,
      }),
    ).toBe('https://page.example.com');
  });

  it('leaves CORS unchanged when sign-in is enabled', () => {
    expect(
      resolveCorsOrigin({
        corsOrigin: 'https://chat.example.com',
        callbackBaseUrl: 'https://chat.example.com',
        signInDisabled: false,
      }),
    ).toBe('https://chat.example.com');
  });

  it('sends no CORS headers with the disabled options', async () => {
    const app = express();
    app.use((req, res, next) => {
      buildCorsOptionsDelegate(CORS_DISABLED_OPTIONS)(
        req,
        (_error, options) => {
          res.locals['options'] = options;
          next();
        },
      );
    });
    app.use((_req, res) => res.json(res.locals['options']));

    const response = await request(app)
      .get('/api/v1/client-config')
      .set('Origin', 'https://evil.example.com')
      .expect(200);

    expect(response.body).toEqual({ origin: false, credentials: false });
  });
});
