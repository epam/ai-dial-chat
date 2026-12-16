import type { ProviderInfoDto } from '@epam/ai-dial-chat-api-client';
import { useCallback, useEffect, useState } from 'react';
import { getProviders } from '../../server-api/auth.api';

/** What the login page renders from the provider list request. */
export interface LoginProvidersState {
  /** The configured sign-in providers; `null` until the request resolves. */
  providers: ProviderInfoDto[] | null;
  /** Whether the request failed. */
  hasError: boolean;
}

/**
 * Loads the sign-in providers once per mount for the login page, so the page
 * never imports `server-api`. A response that arrives after unmount is
 * dropped.
 */
export const useLoginProviders = (): LoginProvidersState => {
  const [providers, setProviders] = useState<ProviderInfoDto[] | null>(null);
  const [hasError, setHasError] = useState(false);

  const loadProviders = useCallback(
    async (signal: { isCancelled: boolean }) => {
      try {
        const data = await getProviders();
        if (!signal.isCancelled) {
          setProviders(data);
        }
      } catch {
        if (!signal.isCancelled) {
          setHasError(true);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const signal = { isCancelled: false };
    loadProviders(signal);
    return () => {
      signal.isCancelled = true;
    };
  }, [loadProviders]);

  return { providers, hasError };
};
