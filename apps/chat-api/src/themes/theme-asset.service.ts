import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  BadGatewayException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Cache } from 'cache-manager';
import {
  readVerifiedUpstream,
  VerifiedReadError,
  VerifiedReadFailure,
} from '../common/utils/verified-upstream-read';
import type { EnvironmentVariables } from '../config/environment.config';
import { ThemeService } from './theme.service';
import type { ThemeAssetMediaType } from './types/theme-catalog';

const DEFAULT_TIMEOUT_MS = 5000;
const ASSET_CACHE_PREFIX = 'themes:asset:';

/** Verified bytes of one branding asset and the media type it is served with. */
export interface ThemeAsset {
  body: Buffer;
  mediaType: ThemeAssetMediaType;
}

/**
 * Serves branding assets registered in the theme catalog's `assets`. The
 * catalog decides which IDs exist and where they live; this service only
 * reads a registered path under the themes host and verifies its declared
 * size and SHA-256 before the bytes are cached or served. Upstream paths never
 * leave the server.
 *
 * Raw `fetch` (through `readVerifiedUpstream`) is used because the themes host
 * is a static non-DIAL upstream.
 */
@Injectable()
export class ThemeAssetService {
  private readonly logger = new Logger(ThemeAssetService.name);
  private readonly base: URL | undefined;
  private readonly timeoutMs: number;

  constructor(
    private readonly themeService: ThemeService,
    configService: ConfigService<EnvironmentVariables>,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {
    const themesUrl = configService.get('THEMES_CONFIG_URL', { infer: true });
    this.base = themesUrl
      ? new URL(themesUrl.endsWith('/') ? themesUrl : `${themesUrl}/`)
      : undefined;
    this.timeoutMs =
      configService.get('THEMES_SERVICE_TIMEOUT_MS', { infer: true }) ??
      DEFAULT_TIMEOUT_MS;
  }

  /**
   * Returns the verified bytes of a registered branding asset.
   *
   * @throws {NotFoundException} The current catalog does not register the ID, or its path leaves the themes directory
   * @throws {BadGatewayException} The upstream answers a non-2xx status, or the bytes do not match the registered size or hash
   * @throws {ServiceUnavailableException} The themes host is not configured, timed out or is unreachable
   */
  async getThemeAsset(assetId: string): Promise<ThemeAsset> {
    const { catalog, assetPaths } =
      await this.themeService.getThemeCatalogNormalization();
    const registered = Object.hasOwn(catalog.assets ?? {}, assetId)
      ? catalog.assets?.[assetId]
      : undefined;
    const path = assetPaths.get(assetId);
    if (!registered || !path) {
      throw new NotFoundException('Theme asset not found');
    }

    const cacheKey = `${ASSET_CACHE_PREFIX}${assetId}`;
    const cached = await this.cacheManager.get<ThemeAsset>(cacheKey);
    /*
     * The ID pins the bytes, not the media type: a later revision may
     * correct it, and the current registration is what the route serves.
     */
    if (cached) return { body: cached.body, mediaType: registered.mediaType };

    if (!this.base) {
      throw new ServiceUnavailableException('Themes service is not configured');
    }
    const url = this.resolve(this.base, assetId, path);
    try {
      const body = await readVerifiedUpstream({
        url,
        maxBytes: registered.bytes,
        timeoutMs: this.timeoutMs,
        expected: { bytes: registered.bytes, sha256: registered.sha256 },
      });
      const asset: ThemeAsset = { body, mediaType: registered.mediaType };
      await this.cacheManager.set(cacheKey, asset);
      return asset;
    } catch (error) {
      if (error instanceof VerifiedReadError) {
        throw this.toHttpException(error, assetId);
      }
      throw error;
    }
  }

  /*
   * The normalizer already rejects `.`/`..` segments; this is a second,
   * URL-level guard that the resolved URL stays under the themes directory.
   */
  private resolve(base: URL, assetId: string, path: string): URL {
    const url = new URL(path, base);
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) {
      this.reject(assetId, 'path leaves the themes directory');
      throw new NotFoundException('Theme asset not found');
    }
    return url;
  }

  private toHttpException(
    error: VerifiedReadError,
    assetId: string,
  ): HttpException {
    switch (error.failure) {
      case VerifiedReadFailure.Status:
        this.reject(assetId, `upstream status ${error.details.status}`);
        return new BadGatewayException('Theme asset is unavailable');
      case VerifiedReadFailure.Oversize:
      case VerifiedReadFailure.Size:
      case VerifiedReadFailure.Hash:
        this.reject(assetId, `${error.failure} differs from the registration`);
        return new BadGatewayException('Theme asset is invalid');
      case VerifiedReadFailure.Timeout:
        this.reject(assetId, `timed out after ${this.timeoutMs}ms`);
        return new ServiceUnavailableException(
          'Theme service request timed out',
        );
      case VerifiedReadFailure.Unreachable:
        this.reject(assetId, 'upstream unreachable');
        return new ServiceUnavailableException(
          'Theme service is currently unavailable',
        );
    }
  }

  private reject(assetId: string, reason: string): void {
    this.logger.warn(`Rejected theme asset ${assetId}: ${reason}`);
  }
}
