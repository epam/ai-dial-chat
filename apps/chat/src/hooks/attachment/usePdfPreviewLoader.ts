import { useCallback, useMemo } from 'react';
import { useAppConfig } from '../../context/AppConfigContext';
import { fetchPdfPreviewBlob } from '../../server-api/pdf-preview.api';
import { normalizeAllowedOrigins } from '../../utils/allowed-origins';

/** Loads PDFs for preview; normalizes the configured connection origins that may receive browser credentials. */
export const usePdfPreviewLoader = (): ((url: string) => Promise<Blob>) => {
  const { config } = useAppConfig();
  const allowedOrigins = useMemo(
    () => normalizeAllowedOrigins(config.allowedConnectOrigins ?? []),
    [config.allowedConnectOrigins],
  );

  return useCallback(
    (url: string) => fetchPdfPreviewBlob(url, { allowedOrigins }),
    [allowedOrigins],
  );
};
