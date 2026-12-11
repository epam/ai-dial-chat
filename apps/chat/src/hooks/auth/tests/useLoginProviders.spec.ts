import type { ProviderInfoDto } from '@epam/ai-dial-chat-api-client';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getProviders } from '../../../server-api/auth.api';
import { useLoginProviders } from '../useLoginProviders';

vi.mock('../../../server-api/auth.api', () => ({
  getProviders: vi.fn(),
}));

const PROVIDERS: ProviderInfoDto[] = [{ id: 'keycloak', label: 'Keycloak' }];

describe('useLoginProviders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts with no providers and no error, then exposes the loaded list', async () => {
    vi.mocked(getProviders).mockResolvedValue(PROVIDERS);

    const { result } = renderHook(() => useLoginProviders());

    expect(result.current).toEqual({ providers: null, hasError: false });
    await waitFor(() => expect(result.current.providers).toBe(PROVIDERS));
    expect(result.current.hasError).toBe(false);
    expect(getProviders).toHaveBeenCalledTimes(1);
  });

  it('reports a failed request', async () => {
    vi.mocked(getProviders).mockRejectedValue(new Error('offline'));

    const { result } = renderHook(() => useLoginProviders());

    await waitFor(() => expect(result.current.hasError).toBe(true));
    expect(result.current.providers).toBeNull();
  });

  it('drops a response that arrives after unmount', async () => {
    let resolve: (value: ProviderInfoDto[]) => void = () => undefined;
    vi.mocked(getProviders).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const consoleError = vi.spyOn(console, 'error');

    const { result, unmount } = renderHook(() => useLoginProviders());
    unmount();
    resolve(PROVIDERS);
    await Promise.resolve();

    expect(result.current.providers).toBeNull();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
