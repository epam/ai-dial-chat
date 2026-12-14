import { useCallback, useMemo } from 'react';
import { useAppConfig } from '../../context/AppConfigContext';
import { fetchPdfPreviewBlob } from '../../server-api/pdf-preview.api';
import { matchesAllowedOrigin } from '../../utils/overlay-origin';

/** Loads external PDFs with browser credentials only for configured connection origins. */
export const usePdfPreviewLoader = (): ((url: string) => Promise<Blob>) => {
  const { config } = useAppConfig();
  const allowedOrigins = useMemo(
    () =>
      (config.allowedConnectOrigins ?? []).flatMap((origin) => {
        try {
          /*
           * Some browsers serialize a wildcard hostname's * as %2A. Normalize
           * only the base origin, then restore the pattern for the matcher.
           */
          const isWildcard = /^https?:\/\/\*\./.test(origin);
          const normalized = new URL(
            isWildcard ? origin.replace('://*.', '://') : origin,
          );
          return [
            isWildcard
              ? `${normalized.protocol}//*.${normalized.host}`
              : normalized.origin,
          ];
        } catch {
          return [];
        }
      }),
    [config.allowedConnectOrigins],
  );

  return useCallback(
    async (url: string) => {
      const target = new URL(url, window.location.href);
      return fetchPdfPreviewBlob(url, {
        withExternalCredentials:
          (target.protocol === 'https:' || target.protocol === 'http:') &&
          target.origin !== window.location.origin &&
          matchesAllowedOrigin(target.origin, allowedOrigins),
      });
    },
    [allowedOrigins],
  );
};
