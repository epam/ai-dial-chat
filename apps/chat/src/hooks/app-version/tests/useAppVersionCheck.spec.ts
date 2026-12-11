import { useAppVersionCheck as useLibAppVersionCheck } from '@epam/ai-dial-chat-hooks/utils';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { checkHealth } from '../../../server-api/health.api';
import { useAppVersionCheck } from '../useAppVersionCheck';

vi.mock('@epam/ai-dial-chat-hooks/utils', () => ({
  useAppVersionCheck: vi.fn(() => ({ isNewVersionAvailable: true })),
}));
vi.mock('../../../server-api/health.api', () => ({ checkHealth: vi.fn() }));

describe('useAppVersionCheck', () => {
  it('binds the lib version check to the app health endpoint', () => {
    const { result } = renderHook(() => useAppVersionCheck());

    expect(useLibAppVersionCheck).toHaveBeenCalledWith({ checkHealth });
    expect(result.current).toEqual({ isNewVersionAvailable: true });
  });
});
