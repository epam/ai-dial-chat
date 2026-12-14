import * as usageLimitHooks from '@epam/ai-dial-chat-hooks/usage-limits';
import * as utilHooks from '@epam/ai-dial-chat-hooks/utils';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDeploymentUsage } from '../../../server-api/deployment-limits';
import { getUserUsage } from '../../../server-api/user-limits';
import { useDeploymentUsageLimits } from '../useDeploymentUsageLimits';
import { useUsageData } from '../useUsageData';
import { useUsageLimitBanner } from '../useUsageLimitBanner';

vi.mock('@epam/ai-dial-chat-hooks/usage-limits', () => ({
  useDeploymentUsageLimits: vi.fn(),
  useUsageLimitBanner: vi.fn(),
}));
vi.mock('@epam/ai-dial-chat-hooks/utils', () => ({
  useUsageData: vi.fn(),
}));
vi.mock('../../../server-api/deployment-limits', () => ({
  getDeploymentUsage: vi.fn(),
}));
vi.mock('../../../server-api/user-limits', () => ({
  getUserUsage: vi.fn(),
}));

describe('usage bindings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('useUsageLimitBanner supplies the deployment and account usage requests', () => {
    const options = {
      deploymentId: 'gpt-4',
      warningThresholdPercent: 80,
      activeLocale: 'en',
      t: vi.fn(),
    } as unknown as Parameters<typeof useUsageLimitBanner>[0];

    renderHook(() => useUsageLimitBanner(options));

    expect(usageLimitHooks.useUsageLimitBanner).toHaveBeenCalledWith({
      ...options,
      getDeploymentUsage,
      getAccountUsage: getUserUsage,
    });
  });

  it('useDeploymentUsageLimits passes one stable usage API', () => {
    const { rerender } = renderHook(() => useDeploymentUsageLimits('gpt-4'));
    rerender();

    const calls = vi.mocked(usageLimitHooks.useDeploymentUsageLimits).mock
      .calls;
    expect(calls[0]).toEqual([
      'gpt-4',
      { getDeploymentUsage, getAccountUsage: getUserUsage },
    ]);
    expect(calls[1][1]).toBe(calls[0][1]);
  });

  it('useUsageData reads the account usage with the given flags', () => {
    renderHook(() => useUsageData(false, 3));

    expect(utilHooks.useUsageData).toHaveBeenCalledWith(getUserUsage, false, 3);
  });
});
