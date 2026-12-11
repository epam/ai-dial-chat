import {
  BadGatewayException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { ThemeAssetService } from '../theme-asset.service';
import { normalizeThemeCatalog } from '../theme-catalog.normalizer';
import type { ThemeService } from '../theme.service';
import type { ThemeCatalogNormalizationResult } from '../types/theme-catalog';
import { LOGO, configWithAssets } from './theme-asset.fixtures';

const THEMES_URL = 'https://themes.example.com/static';

const normalization = (): ThemeCatalogNormalizationResult => {
  const result = normalizeThemeCatalog(configWithAssets(LOGO));
  if (!result.ok) throw new Error('fixture must normalize');
  return result;
};

const configWith = (values: Record<string, unknown>) =>
  ({
    get: (key: string) => values[key],
  }) as unknown as ConfigService<EnvironmentVariables>;

describe('ThemeAssetService', () => {
  let themeService: { getThemeCatalogNormalization: ReturnType<typeof vi.fn> };
  let store: Map<string, unknown>;
  let cache: ConstructorParameters<typeof ThemeAssetService>[2];
  let warn: ReturnType<typeof vi.spyOn>;

  const createService = (
    values: Record<string, unknown> = {
      THEMES_CONFIG_URL: THEMES_URL,
      THEMES_SERVICE_TIMEOUT_MS: 1000,
    },
  ) =>
    new ThemeAssetService(
      themeService as unknown as ThemeService,
      configWith(values),
      cache,
    );

  beforeEach(() => {
    themeService = {
      getThemeCatalogNormalization: vi.fn().mockResolvedValue(normalization()),
    };
    store = new Map();
    cache = {
      get: vi.fn(async (key: string) => store.get(key)),
      set: vi.fn(async (key: string, value: unknown) => {
        store.set(key, value);
      }),
    } as unknown as ConstructorParameters<typeof ThemeAssetService>[2];
    warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('reads the registered path under THEMES_CONFIG_URL and caches the verified bytes', async () => {
    const fetchMock = vi.fn(async (_url: URL) => new Response(LOGO.bytes));
    vi.stubGlobal('fetch', fetchMock);

    const asset = await createService().getThemeAsset(LOGO.assetId);

    expect(asset.body.equals(LOGO.bytes)).toBe(true);
    expect(asset.mediaType).toBe('image/svg+xml');
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `${THEMES_URL}/${LOGO.path}`,
    );
    expect(cache.set).toHaveBeenCalledWith(
      `themes:asset:${LOGO.assetId}`,
      asset,
    );
  });

  it('serves a cached asset without an upstream request', async () => {
    const fetchMock = vi.fn(async (_url: URL) => new Response(LOGO.bytes));
    vi.stubGlobal('fetch', fetchMock);
    const service = createService();

    await service.getThemeAsset(LOGO.assetId);
    await service.getThemeAsset(LOGO.assetId);

    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('serves a cached asset with the media type of the current registration', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: URL) => new Response(LOGO.bytes)),
    );
    const service = createService();
    await service.getThemeAsset(LOGO.assetId);
    const corrected = normalizeThemeCatalog(
      configWithAssets({ ...LOGO, mediaType: 'image/png' }),
    );
    themeService.getThemeCatalogNormalization.mockResolvedValue(corrected);

    const asset = await service.getThemeAsset(LOGO.assetId);

    expect(asset.mediaType).toBe('image/png');
    expect(asset.body.equals(LOGO.bytes)).toBe(true);
  });

  it('answers 404 for an inherited property name without an upstream request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(createService().getThemeAsset('constructor')).rejects.toThrow(
      NotFoundException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an ID the catalog stopped registering, even when its bytes are cached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: URL) => new Response(LOGO.bytes)),
    );
    const service = createService();
    await service.getThemeAsset(LOGO.assetId);
    const withoutAssets = normalizeThemeCatalog({ themes: [] });
    themeService.getThemeCatalogNormalization.mockResolvedValue(withoutAssets);

    await expect(service.getThemeAsset(LOGO.assetId)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('propagates a catalog load failure', async () => {
    themeService.getThemeCatalogNormalization.mockRejectedValue(
      new ServiceUnavailableException('Theme service request timed out'),
    );

    await expect(createService().getThemeAsset(LOGO.assetId)).rejects.toThrow(
      'Theme service request timed out',
    );
  });

  it.each([
    [
      'an upstream error',
      () => new Response(null, { status: 500 }),
      'Theme asset is unavailable',
    ],
    [
      'a hash mismatch',
      () => new Response(Buffer.alloc(LOGO.bytes.length)),
      'Theme asset is invalid',
    ],
    [
      'a short body',
      () => new Response(LOGO.bytes.subarray(1)),
      'Theme asset is invalid',
    ],
  ])(
    'maps %s to 502 and logs only the asset ID',
    async (_case, respond, message) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => respond()),
      );

      const promise = createService().getThemeAsset(LOGO.assetId);
      await expect(promise).rejects.toThrow(BadGatewayException);
      await expect(promise).rejects.toThrow(message);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(`Rejected theme asset ${LOGO.assetId}`),
      );
      expect(cache.set).not.toHaveBeenCalled();
    },
  );

  it('maps a timeout to 503', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: URL, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(
                Object.assign(new Error('Aborted'), { name: 'AbortError' }),
              ),
            );
          }),
      ),
    );

    const promise = createService().getThemeAsset(LOGO.assetId);
    const expectation = expect(promise).rejects.toThrow(
      'Theme service request timed out',
    );
    await vi.advanceTimersByTimeAsync(1000);
    await expectation;
  });

  it('answers 503 when THEMES_CONFIG_URL is unset', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(createService({}).getThemeAsset(LOGO.assetId)).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
