import type { ThemeCatalogDto } from '@epam/ai-dial-chat-api-client';
import { themesApi } from './api-client';
import { ApiEndpoints } from './base';

/**
 * Fetches the canonical camelCase theme catalog (`GET /api/v1/themes`);
 * rejects on any non-2xx response. The legacy `/api/themes` passthrough is not
 * used by the app.
 */
export const getThemeCatalog = (
  signal?: AbortSignal,
): Promise<ThemeCatalogDto> => themesApi.getThemeCatalog({ signal });

/**
 * Builds the URL of a branding asset the catalog registers
 * (`GET /api/v1/themes/assets/{assetId}`), for `<img>`, CSS backgrounds and
 * `<link rel="icon">`, which need a URL rather than fetched bytes. The only
 * place in the app that knows this path.
 */
export const getThemeAssetUrl = (assetId: string): string =>
  `${ApiEndpoints.THEME_ASSETS}/${encodeURIComponent(assetId)}`;
