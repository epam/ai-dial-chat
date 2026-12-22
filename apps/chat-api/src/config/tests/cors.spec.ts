import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { HttpRequest } from '../../http';
import { buildCorsOptionsDelegate, isCorsDeniedPath } from '../cors';

const DEFAULT_OPTIONS: CorsOptions = {
  origin: ['https://chat.example.com'],
  credentials: true,
};

const requestFor = (path: string, origin?: string): HttpRequest =>
  ({
    path,
    headers: origin == null ? {} : { origin },
  }) as unknown as HttpRequest;

const resolveOptions = (req: HttpRequest) => {
  const callback = vi.fn();
  buildCorsOptionsDelegate(DEFAULT_OPTIONS)(req, callback);
  expect(callback).toHaveBeenCalledOnce();
  return callback.mock.calls[0];
};

describe('isCorsDeniedPath', () => {
  it.each([
    '/api/v1/toolsets/search-tool/mcp-app-resource',
    '/api/v2/toolsets/search-tool/mcp-app-tool-call',
    '/api/v1/toolsets/search-tool/mcp-app-resource/extra',
  ])('denies the MCP Apps route %s', (path) => {
    expect(isCorsDeniedPath(path)).toBe(true);
  });

  it.each([
    '/api/v1/toolsets/search-tool',
    '/api/v1/models',
    '/api/v1/toolsets/a/b/mcp-app-resource',
  ])('allows the other route %s', (path) => {
    expect(isCorsDeniedPath(path)).toBe(false);
  });
});

describe('buildCorsOptionsDelegate', () => {
  it('returns the default options for an allowed origin on an ordinary route', () => {
    const [error, options] = resolveOptions(
      requestFor('/api/v1/models', 'https://chat.example.com'),
    );

    expect(error).toBeNull();
    expect(options).toBe(DEFAULT_OPTIONS);
  });

  it('denies CORS for an MCP Apps route reached with a query string', async () => {
    const app = express();
    app.use((req, res) => {
      buildCorsOptionsDelegate(DEFAULT_OPTIONS)(
        req as unknown as HttpRequest,
        (_error, options) => res.json(options),
      );
    });

    const response = await request(app)
      .get(
        '/api/v1/toolsets/search-tool/mcp-app-resource?resourceUri=ui%3A%2F%2Fx',
      )
      .set('Origin', 'https://chat.example.com')
      .expect(200);

    expect(response.body).toEqual({ origin: false, credentials: false });
  });

  it('returns the default options when the request carries no Origin header', () => {
    const [error, options] = resolveOptions(requestFor('/api/v1/models'));

    expect(error).toBeNull();
    expect(options).toBe(DEFAULT_OPTIONS);
  });
});
