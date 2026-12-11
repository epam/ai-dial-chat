import { INestApplication } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EXPECTED_EXTENDED_CATALOG,
  EXPECTED_LEGACY_CATALOG,
  readExtendedThemeConfig,
  readLegacyThemeConfig,
} from './theme-catalog.fixtures';
import {
  THEMES_URL,
  createThemesTestApp,
  jsonResponse,
  request,
} from './themes-test-app';

describe('ThemeCatalogController (integration)', () => {
  let app: INestApplication;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    app = await createThemesTestApp();
  });

  afterEach(async () => {
    await app.close();
    vi.unstubAllGlobals();
  });

  describe('GET /api/v1/themes', () => {
    it('returns the canonical catalog with a 5-minute public cache header', async () => {
      fetchMock.mockResolvedValue(jsonResponse(readLegacyThemeConfig()));

      const response = await request(app.getHttpServer())
        .get('/api/v1/themes')
        .expect(200);

      expect(response.body).toEqual(EXPECTED_LEGACY_CATALOG);
      expect(response.headers['cache-control']).toBe('public, max-age=300');
      expect(fetchMock).toHaveBeenCalledWith(
        `${THEMES_URL}/config.json`,
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });

    it('serves the S5 metadata of an extended catalog without upstream paths', async () => {
      fetchMock.mockResolvedValue(jsonResponse(readExtendedThemeConfig()));

      const response = await request(app.getHttpServer())
        .get('/api/v1/themes')
        .expect(200);

      expect(response.body).toEqual(EXPECTED_EXTENDED_CATALOG);
      expect(response.text).not.toContain('"path"');
      expect(response.text).not.toContain('brandPortal');
    });

    it('is reachable without a session cookie under the global SessionGuard', async () => {
      fetchMock.mockResolvedValue(jsonResponse({ themes: [] }));

      await request(app.getHttpServer()).get('/api/v1/themes').expect(200);
    });

    it('ignores an unknown query parameter', async () => {
      fetchMock.mockResolvedValue(jsonResponse(readLegacyThemeConfig()));

      const response = await request(app.getHttpServer())
        .get('/api/v1/themes?foo=bar')
        .expect(200);

      expect(response.body).toEqual(EXPECTED_LEGACY_CATALOG);
    });

    it('returns 404 when the themes host has no config.json', async () => {
      fetchMock.mockResolvedValue(jsonResponse({}, 404));

      const response = await request(app.getHttpServer())
        .get('/api/v1/themes')
        .expect(404);

      expect(response.body).toEqual({
        statusCode: 404,
        message: 'Theme configuration not found',
        error: 'Not Found',
      });
    });

    it('returns 502 when the themes host answers with an error status', async () => {
      fetchMock.mockResolvedValue(jsonResponse({}, 500));

      await request(app.getHttpServer()).get('/api/v1/themes').expect(502);
    });

    it('returns 502 for a catalog whose themes is not an array, while the legacy endpoint still serves it', async () => {
      const document = { themes: {}, images: {} };
      fetchMock.mockResolvedValue(jsonResponse(document));

      const response = await request(app.getHttpServer())
        .get('/api/v1/themes')
        .expect(502);
      expect(response.body.message).toBe(
        'Theme configuration has an invalid structure',
      );

      const legacy = await request(app.getHttpServer())
        .get('/api/themes')
        .expect(200);
      expect(legacy.body).toEqual(document);
    });

    it('returns 503 when the themes host times out', async () => {
      fetchMock.mockRejectedValue(
        Object.assign(new Error('Aborted'), { name: 'AbortError' }),
      );

      const response = await request(app.getHttpServer())
        .get('/api/v1/themes')
        .expect(503);

      expect(response.body).toEqual({
        statusCode: 503,
        message: 'Theme service request timed out',
        error: 'Service Unavailable',
      });
    });

    it('returns 503 without the upstream URL when the themes host refuses the connection', async () => {
      fetchMock.mockRejectedValue(new TypeError('fetch failed'));

      const response = await request(app.getHttpServer())
        .get('/api/v1/themes')
        .expect(503);

      expect(response.body.message).toBe(
        'Theme service is currently unavailable',
      );
      expect(JSON.stringify(response.body)).not.toContain(THEMES_URL);
    });
  });

  it('serves no versioned icon route', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/themes/icon?iconName=icon.svg')
      .expect(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe('legacy parity', () => {
    it('serves the legacy document unchanged before and after a catalog request, from one upstream fetch', async () => {
      fetchMock.mockResolvedValue(jsonResponse(readLegacyThemeConfig()));
      const server = app.getHttpServer();

      const before = await request(server).get('/api/themes').expect(200);
      await request(server).get('/api/v1/themes').expect(200);
      const after = await request(server).get('/api/themes').expect(200);

      expect(before.body).toEqual(readLegacyThemeConfig());
      expect(after.text).toBe(before.text);
      expect(after.headers['cache-control']).toBe('public, max-age=300');
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    it('keeps the dropped keys in the legacy response', async () => {
      fetchMock.mockResolvedValue(jsonResponse(readLegacyThemeConfig()));
      const server = app.getHttpServer();

      const catalog = await request(server).get('/api/v1/themes').expect(200);
      const legacy = await request(server).get('/api/themes').expect(200);

      expect(catalog.body.images).not.toHaveProperty('modelGardenLogoDark');
      expect(catalog.body.images).not.toHaveProperty('model-garden-logo-dark');
      expect(legacy.body.images).toMatchObject({
        'model-garden-logo-light': 'model-garden-logo-light.svg',
        'model-garden-logo-dark': 'model-garden-logo-dark.svg',
        'model-garden-favicon': 'model-garden-favicon.png',
        'admin-logo': 'admin-logo.svg',
      });
      expect(legacy.body.themes[0]).toHaveProperty('topicColors');
    });

    it('keeps asset paths and unknown fields in the legacy response for an extended catalog', async () => {
      fetchMock.mockResolvedValue(jsonResponse(readExtendedThemeConfig()));
      const server = app.getHttpServer();

      await request(server).get('/api/v1/themes').expect(200);
      const legacy = await request(server).get('/api/themes').expect(200);

      expect(legacy.body).toEqual(readExtendedThemeConfig());
    });
  });
});
