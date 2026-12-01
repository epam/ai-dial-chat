import type { ThemeCatalogDto } from '@epam/ai-dial-chat-api-client';
import { themesApi } from './api-client';

/**
 * Fetches the canonical camelCase theme catalog (`GET /api/v1/themes`);
 * rejects on any non-2xx response. The legacy `/api/themes` passthrough is not
 * used by the app.
 */
export const getThemeCatalog = (
  signal?: AbortSignal,
): Promise<ThemeCatalogDto> => themesApi.getThemeCatalog({ signal });
