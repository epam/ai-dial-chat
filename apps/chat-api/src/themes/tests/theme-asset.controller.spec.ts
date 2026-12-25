import { INestApplication } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SVG_CONTENT_SECURITY_POLICY } from '../../common/utils/svg-content-security-policy';
import {
  FAVICON,
  LOGO,
  configWithAssets,
  type RegisteredAsset,
} from './theme-asset.fixtures';
import {
  THEMES_URL,
  createThemesTestApp,
  jsonResponse,
  request,
} from './themes-test-app';

const CONFIG_URL = `${THEMES_URL}/config.json`;

describe('ThemeAssetController (integration)', () => {
  let app: INestApplication;
  let fetchMock: ReturnType<typeof vi.fn>;
  let assetBodies: Map<string, () => Response>;

  const requestedUrls = (): string[] =>
    fetchMock.mock.calls.map(([url]) => String(url));

  const serve = (asset: RegisteredAsset, response?: () => Response) =>
    assetBodies.set(
      `${THEMES_URL}/${asset.path}`,
      response ?? (() => new Response(asset.bytes)),
    );

  beforeEach(async () => {
    assetBodies = new Map();
    fetchMock = vi.fn(async (url: string | URL) => {
      const key = String(url);
      if (key === CONFIG_URL)
        return jsonResponse(configWithAssets(LOGO, FAVICON));
      const respond = assetBodies.get(key);
      return respond ? respond() : new Response(null, { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    app = await createThemesTestApp();
  });

  afterEach(async () => {
    await app.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each([
    ['an SVG logo', LOGO],
    ['a PNG favicon', FAVICON],
  ])(
    'serves %s with immutable caching and a sandbox policy',
    async (_case, asset) => {
      serve(asset);

      const response = await request(app.getHttpServer())
        .get(`/api/v1/themes/assets/${asset.assetId}`)
        .buffer(true)
        .parse((res, callback) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);

      expect(Buffer.compare(response.body as Buffer, asset.bytes)).toBe(0);
      expect(response.headers['content-type']).toContain(asset.mediaType);
      expect(response.headers['cache-control']).toBe(
        'public, max-age=31536000, immutable',
      );
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['content-security-policy']).toBe(
        SVG_CONTENT_SECURITY_POLICY,
      );
    },
  );

  it.each([
    ['an SVG logo', LOGO],
    ['a PNG favicon', FAVICON],
  ])(
    'serves %s with complete-body parity: Content-Length, ETag and a 304 on revalidation',
    async (_case, asset) => {
      serve(asset);
      const url = `/api/v1/themes/assets/${asset.assetId}`;

      const first = await request(app.getHttpServer())
        .get(url)
        .buffer(true)
        .parse((res, callback) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => callback(null, Buffer.concat(chunks)));
        })
        .expect(200);

      expect(Buffer.compare(first.body as Buffer, asset.bytes)).toBe(0);
      expect(first.headers['content-type']).toBe(asset.mediaType);
      expect(first.headers['content-length']).toBe(String(asset.bytes.length));
      expect(first.headers['etag']).toBeTruthy();

      const second = await request(app.getHttpServer())
        .get(url)
        .set('If-None-Match', first.headers['etag'])
        .expect(304);

      expect(second.headers['etag']).toBe(first.headers['etag']);
      expect(second.headers['cache-control']).toBe(
        'public, max-age=31536000, immutable',
      );
    },
  );

  it('is reachable without a session cookie under the global SessionGuard', async () => {
    serve(LOGO);

    await request(app.getHttpServer())
      .get(`/api/v1/themes/assets/${LOGO.assetId}`)
      .expect(200);
  });

  it.each([
    ['an encoded traversal', '..%2Fconfig.json'],
    ['uppercase letters', 'Acme-Logo-0123456789abcdef'],
    ['a leading dash', '-acme-0123456789abcdef'],
  ])('answers 400 for %s without any upstream request', async (_case, id) => {
    const response = await request(app.getHttpServer())
      .get(`/api/v1/themes/assets/${id}`)
      .expect(400);

    expect(response.body.message).toEqual([
      'assetId must be a lowercase asset identifier',
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers 404 for an unregistered ID without requesting an asset', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/themes/assets/unknown-0123456789abcdef')
      .expect(404);

    expect(response.body).toEqual({
      statusCode: 404,
      message: 'Theme asset not found',
      error: 'Not Found',
    });
    expect(requestedUrls()).toEqual([CONFIG_URL]);
  });

  it.each([
    ['a hash mismatch', () => new Response(Buffer.alloc(LOGO.bytes.length))],
    [
      'an oversized body',
      () => new Response(Buffer.concat([LOGO.bytes, LOGO.bytes])),
    ],
    ['an upstream 404', () => new Response(null, { status: 404 })],
    ['an upstream 500', () => new Response(null, { status: 500 })],
  ])('answers 502 for %s and caches nothing', async (_case, response) => {
    serve(LOGO, response);
    const server = app.getHttpServer();

    await request(server)
      .get(`/api/v1/themes/assets/${LOGO.assetId}`)
      .expect(502);
    serve(LOGO);
    await request(server)
      .get(`/api/v1/themes/assets/${LOGO.assetId}`)
      .expect(200);
  });

  it('answers 503 when the themes host is unreachable', async () => {
    serve(LOGO, () => {
      throw new TypeError('fetch failed');
    });

    await request(app.getHttpServer())
      .get(`/api/v1/themes/assets/${LOGO.assetId}`)
      .expect(503);
  });

  it('requests an asset once for two calls within the cache TTL', async () => {
    serve(LOGO);
    const server = app.getHttpServer();

    await request(server)
      .get(`/api/v1/themes/assets/${LOGO.assetId}`)
      .expect(200);
    await request(server)
      .get(`/api/v1/themes/assets/${LOGO.assetId}`)
      .expect(200);

    expect(requestedUrls()).toEqual([CONFIG_URL, `${THEMES_URL}/${LOGO.path}`]);
  });

  it('still has no /api/v1/themes/icon route', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/themes/icon?iconName=icon.svg')
      .expect(404);
  });
});
