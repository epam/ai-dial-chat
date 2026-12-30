import * as chatHooks from '@epam/ai-dial-chat-hooks/oauth';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { signInExternalService } from '../../../server-api/external-services';
import { signInOfflineCredentials } from '../../../server-api/offline-credentials';
import { loginToolset } from '../../../server-api/toolsets';
import { useOAuthCallbackCompletion } from '../useOAuthCallbackCompletion';

const exchange = vi.hoisted(() => vi.fn());
/* The exchange is built when the module loads; Vitest clears mock calls before each test. */
const exchangeFactoryCalls = vi.hoisted((): unknown[][] => []);

vi.mock('@epam/ai-dial-chat-hooks/oauth', () => ({
  createOAuthCallbackExchange: vi.fn((...args: unknown[]) => {
    exchangeFactoryCalls.push(args);
    return exchange;
  }),
  useOAuthCallbackCompletion: vi.fn(),
}));
vi.mock('../../../server-api/external-services', () => ({
  signInExternalService: vi.fn(),
}));
vi.mock('../../../server-api/offline-credentials', () => ({
  signInOfflineCredentials: vi.fn(),
}));
vi.mock('../../../server-api/toolsets', () => ({
  loginToolset: vi.fn(),
}));

describe('useOAuthCallbackCompletion', () => {
  it('builds one exchange over the three sign-in calls and passes it on', () => {
    const options = {
      searchParams: new URLSearchParams('code=abc'),
      callbackPath: '/toolset-editor/callback',
    };

    renderHook(() => useOAuthCallbackCompletion(options));

    expect(exchangeFactoryCalls).toEqual([
      [{ loginToolset, signInExternalService, signInOfflineCredentials }],
    ]);
    expect(chatHooks.useOAuthCallbackCompletion).toHaveBeenCalledWith({
      ...options,
      exchange,
    });
  });
});
