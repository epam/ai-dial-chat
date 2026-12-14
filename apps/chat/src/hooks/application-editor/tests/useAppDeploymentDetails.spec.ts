import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDeploymentDetails } from '../../../server-api/deployments';
import { useAppDeploymentDetails } from '../useAppDeploymentDetails';

vi.mock('../../../server-api/deployments', () => ({
  getDeploymentDetails: vi.fn(),
}));

const DETAILS = { applicationDetails: { id: 'app-1' } };

describe('useAppDeploymentDetails', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads the app details', async () => {
    vi.mocked(getDeploymentDetails).mockResolvedValue(DETAILS as never);

    const { result } = renderHook(() => useAppDeploymentDetails('app-1'));

    expect(result.current).toEqual({
      appDeploymentDetails: null,
      isAppDetailsLoading: true,
    });
    await waitFor(() => expect(result.current.isAppDetailsLoading).toBe(false));
    expect(result.current.appDeploymentDetails).toBe(DETAILS);
    expect(getDeploymentDetails).toHaveBeenCalledWith('app-1');
  });

  it('leaves the details empty when the request fails', async () => {
    vi.mocked(getDeploymentDetails).mockRejectedValue(new Error('offline'));

    const { result } = renderHook(() => useAppDeploymentDetails('app-1'));

    await waitFor(() => expect(result.current.isAppDetailsLoading).toBe(false));
    expect(result.current.appDeploymentDetails).toBeNull();
  });

  it('drops the previous app and ignores its late response', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    const second = { applicationDetails: { id: 'app-2' } };
    vi.mocked(getDeploymentDetails)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        }) as never,
      )
      .mockResolvedValueOnce(second as never);

    const { result, rerender } = renderHook(
      ({ appId }) => useAppDeploymentDetails(appId),
      { initialProps: { appId: 'app-1' } },
    );
    rerender({ appId: 'app-2' });
    await waitFor(() =>
      expect(result.current.appDeploymentDetails).toBe(second),
    );
    await act(async () => {
      resolveFirst(DETAILS);
    });

    expect(result.current.appDeploymentDetails).toBe(second);
  });
});
