import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  BadGatewayException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeService } from '../theme.service';
import {
  EXPECTED_EXTENDED_CATALOG,
  EXPECTED_LEGACY_CATALOG,
  readExtendedThemeConfig,
  readLegacyThemeConfig,
} from './theme-catalog.fixtures';

describe('ThemeService', () => {
  let service: ThemeService;

  const mockConfigService = {
    get: vi.fn((key: string) => {
      const config = {
        THEMES_CONFIG_URL: 'https://themes.example.com',
        THEMES_SERVICE_TIMEOUT_MS: 5000,
      };
      return config[key as keyof typeof config];
    }),
  };

  const mockCacheManager = {
    get: vi.fn(),
    set: vi.fn(),
  };

  const mockFetchThatRejectsOnAbort = () =>
    vi.fn((_url: string, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
        });
      });
    });

  beforeEach(async () => {
    mockCacheManager.get.mockResolvedValue(undefined);
    mockCacheManager.set.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ThemeService,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
        {
          provide: CACHE_MANAGER,
          useValue: mockCacheManager,
        },
      ],
    }).compile();

    service = module.get<ThemeService>(ThemeService);

    // Reset mocks
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getThemes', () => {
    it('should successfully fetch and return theme configuration', async () => {
      const mockThemeConfig = {
        themes: [
          { id: 'light', name: 'Light Theme' },
          { id: 'dark', name: 'Dark Theme' },
        ],
      };

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue(mockThemeConfig),
      } as unknown as Response);

      const result = await service.getThemes();

      expect(result).toEqual(mockThemeConfig);
      expect(global.fetch).toHaveBeenCalledWith(
        'https://themes.example.com/config.json',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });

    it('should throw NotFoundException when theme configuration is not found (404)', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        statusText: 'Not Found',
      } as unknown as Response);

      await expect(service.getThemes()).rejects.toThrow(NotFoundException);
      await expect(service.getThemes()).rejects.toThrow(
        'Theme configuration not found',
      );
    });

    it('should throw BadGatewayException for non-404 HTTP errors', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
      } as unknown as Response);

      await expect(service.getThemes()).rejects.toThrow(BadGatewayException);
      await expect(service.getThemes()).rejects.toThrow(
        'Failed to fetch theme configuration',
      );
    });

    it('should throw ServiceUnavailableException when fetch fails', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

      await expect(service.getThemes()).rejects.toThrow(
        ServiceUnavailableException,
      );
      await expect(service.getThemes()).rejects.toThrow(
        'Theme service is currently unavailable',
      );
    });

    it('should throw ServiceUnavailableException on timeout', async () => {
      vi.useFakeTimers();

      global.fetch = mockFetchThatRejectsOnAbort() as unknown as typeof fetch;

      const promise = service.getThemes();
      const exceptionExpectation = expect(promise).rejects.toThrow(
        ServiceUnavailableException,
      );

      // Fast-forward time to trigger timeout
      await vi.advanceTimersByTimeAsync(5000);

      await exceptionExpectation;
      await expect(promise).rejects.toThrow('Theme service request timed out');

      vi.useRealTimers();
    });

    it('should handle invalid JSON response', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: vi.fn().mockRejectedValue(new Error('Invalid JSON')),
      } as unknown as Response);

      await expect(service.getThemes()).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });

  describe('getThemeIcon', () => {
    it('should successfully fetch and return theme icon', async () => {
      const mockSvgContent = '<svg>...</svg>';

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        text: vi.fn().mockResolvedValue(mockSvgContent),
      } as unknown as Response);

      const result = await service.getThemeIcon('icon-light.svg');

      expect(result).toBe(mockSvgContent);
      expect(global.fetch).toHaveBeenCalledWith(
        'https://themes.example.com/icon-light.svg',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });

    it('should throw NotFoundException when icon is not found (404)', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        statusText: 'Not Found',
      } as unknown as Response);

      await expect(service.getThemeIcon('missing-icon.svg')).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.getThemeIcon('missing-icon.svg')).rejects.toThrow(
        "Theme icon 'missing-icon.svg' not found",
      );
    });

    it('should throw BadGatewayException for non-404 HTTP errors', async () => {
      global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
      } as unknown as Response);

      await expect(service.getThemeIcon('icon.svg')).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('should throw ServiceUnavailableException when fetch fails', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

      await expect(service.getThemeIcon('icon.svg')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('should throw ServiceUnavailableException on timeout', async () => {
      vi.useFakeTimers();

      global.fetch = mockFetchThatRejectsOnAbort() as unknown as typeof fetch;

      const promise = service.getThemeIcon('icon.svg');
      const exceptionExpectation = expect(promise).rejects.toThrow(
        ServiceUnavailableException,
      );

      await vi.advanceTimersByTimeAsync(5000);

      await exceptionExpectation;
      await expect(promise).rejects.toThrow('Theme service request timed out');

      vi.useRealTimers();
    });
  });

  describe('getThemeCatalog', () => {
    const respondWith = (document: unknown) =>
      vi.fn().mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue(document),
      } as unknown as Response);

    /* A real key/value store, so the shared `themes:config` entry is observable. */
    const useMapBackedCache = () => {
      const store = new Map<string, unknown>();
      mockCacheManager.get.mockImplementation(async (key: string) =>
        store.get(key),
      );
      mockCacheManager.set.mockImplementation(
        async (key: string, value: unknown) => {
          store.set(key, value);
        },
      );
    };

    it.each([
      ['legacy', readLegacyThemeConfig, EXPECTED_LEGACY_CATALOG],
      ['extended', readExtendedThemeConfig, EXPECTED_EXTENDED_CATALOG],
    ])(
      'returns the normalized camelCase catalog for the %s fixture',
      async (_case, read, expected) => {
        global.fetch = respondWith(read());

        await expect(service.getThemeCatalog()).resolves.toEqual(expected);
      },
    );

    it('exposes the asset paths only through the internal normalization', async () => {
      global.fetch = respondWith(readExtendedThemeConfig());

      const normalization = await service.getThemeCatalogNormalization();

      expect(normalization.assetPaths.get('acme-logo-3f9a1c2b7d4e5f60')).toBe(
        'brands/acme/1.0.0/logo.3f9a1c2b7d4e5f60.svg',
      );
      expect(JSON.stringify(normalization.catalog)).not.toContain('"path"');
    });

    it.each([
      [404, NotFoundException, 'Theme configuration not found'],
      [500, BadGatewayException, 'Failed to fetch theme configuration'],
    ])(
      'propagates the legacy error mapping for an upstream %i',
      async (status, exception, message) => {
        global.fetch = vi.fn().mockResolvedValue({
          ok: false,
          status,
          statusText: 'Error',
        } as unknown as Response);

        const promise = service.getThemeCatalog();
        await expect(promise).rejects.toThrow(exception);
        await expect(promise).rejects.toThrow(message);
      },
    );

    it('throws ServiceUnavailableException when the themes host is unreachable', async () => {
      global.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

      await expect(service.getThemeCatalog()).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('throws ServiceUnavailableException on timeout', async () => {
      vi.useFakeTimers();
      global.fetch = mockFetchThatRejectsOnAbort() as unknown as typeof fetch;

      const promise = service.getThemeCatalog();
      const expectation = expect(promise).rejects.toThrow(
        'Theme service request timed out',
      );
      await vi.advanceTimersByTimeAsync(5000);
      await expectation;

      vi.useRealTimers();
    });

    it.each([
      ['themes is not an array', { themes: {}, images: {} }],
      ['the root is an array', []],
    ])('throws BadGatewayException when %s', async (_case, document) => {
      global.fetch = respondWith(document);

      const promise = service.getThemeCatalog();
      await expect(promise).rejects.toThrow(BadGatewayException);
      await expect(promise).rejects.toThrow(
        'Theme configuration has an invalid structure',
      );
    });

    it('shares one upstream fetch with getThemes through the themes:config cache entry', async () => {
      useMapBackedCache();
      global.fetch = respondWith(readLegacyThemeConfig());

      const legacy = await service.getThemes();
      const catalog = await service.getThemeCatalog();

      expect(global.fetch).toHaveBeenCalledOnce();
      expect(mockCacheManager.set).toHaveBeenCalledWith(
        'themes:config',
        legacy,
      );
      expect(catalog).toEqual(EXPECTED_LEGACY_CATALOG);
    });

    it('leaves the cached legacy document unchanged', async () => {
      useMapBackedCache();
      global.fetch = respondWith(readLegacyThemeConfig());

      await service.getThemeCatalog();

      await expect(service.getThemes()).resolves.toEqual(
        readLegacyThemeConfig(),
      );
    });

    it('logs dropped entries once per cached document', async () => {
      useMapBackedCache();
      const warn = vi.spyOn(Logger.prototype, 'warn');
      global.fetch = respondWith({
        themes: [{ id: 'light', displayName: 'Light' }, { displayName: 'x' }],
      });

      await service.getThemeCatalog();
      await service.getThemeCatalog();

      expect(warn).toHaveBeenCalledOnce();
      expect(warn).toHaveBeenCalledWith(
        'Dropped invalid theme configuration entries: themes[1]: missing id',
      );
    });

    it('logs dropped S5 metadata once, without upstream values', async () => {
      useMapBackedCache();
      const warn = vi.spyOn(Logger.prototype, 'warn');
      global.fetch = respondWith({
        ...readExtendedThemeConfig(),
        defaultThemeId: 'secret-theme',
        systemThemeIds: { light: 'light', dark: 'secret-theme' },
      });

      await service.getThemeCatalog();
      await service.getThemeCatalog();

      expect(warn).toHaveBeenCalledOnce();
      expect(warn).toHaveBeenCalledWith(
        'Dropped invalid theme configuration entries: defaultThemeId: not a served theme; systemThemeIds: not a valid light/dark pair',
      );
    });
  });
});
