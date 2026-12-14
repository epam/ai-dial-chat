import { useCallback, useMemo } from 'react';
import { useAppConfig } from '../../context/AppConfigContext';
import { fetchPdfPreviewBlob } from '../../server-api/pdf-preview.api';

/** Loads PDFs for preview; normalizes the configured connection origins that may receive browser credentials. */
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
    (url: string) => fetchPdfPreviewBlob(url, { allowedOrigins }),
    [allowedOrigins],
  );
};
