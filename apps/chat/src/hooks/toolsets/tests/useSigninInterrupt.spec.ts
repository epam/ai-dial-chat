import * as chatHooks from '@epam/ai-dial-chat-hooks/external-services';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { getExternalService } from '../../../server-api/external-services';
import { getToolset } from '../../../server-api/toolsets';
import { useSigninInterrupt } from '../useSigninInterrupt';

vi.mock('@epam/ai-dial-chat-hooks/external-services', () => ({
  useSigninInterrupt: vi.fn(),
}));
vi.mock('../../../server-api/external-services', () => ({
  getExternalService: vi.fn(),
}));
vi.mock('../../../server-api/toolsets', () => ({
  getToolset: vi.fn(),
}));

describe('useSigninInterrupt', () => {
  it('adds the toolset and external-service reads and returns the lib result', () => {
    const libResult = { canLogInAll: false } as unknown as ReturnType<
      typeof chatHooks.useSigninInterrupt
    >;
    vi.mocked(chatHooks.useSigninInterrupt).mockReturnValue(libResult);
    const options = {
      pendingEvents: [],
      toolsets: [],
    } as unknown as Parameters<typeof useSigninInterrupt>[0];

    const { result } = renderHook(() => useSigninInterrupt(options));

    expect(chatHooks.useSigninInterrupt).toHaveBeenCalledWith({
      ...options,
      getToolset,
      getExternalService,
    });
    expect(result.current).toBe(libResult);
  });
});
