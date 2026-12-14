import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppConfig } from '../../../context/AppConfigContext';
import { UserConfigStatus } from '../../../types/user-config-status';
import { useIsTextRefinementAvailable } from '../../useTextRefinementCallback';
import { useIsIconGenerationAvailable } from '../useIsIconGenerationAvailable';

vi.mock('../../../context/AppConfigContext', () => ({ useAppConfig: vi.fn() }));

describe('useIsIconGenerationAvailable', () => {
  beforeEach(() => vi.resetAllMocks());
  it.each([
    [{ iconGenerationAvailable: true }, UserConfigStatus.Ready, true],
    [{ iconGenerationAvailable: false }, UserConfigStatus.Ready, false],
    [{}, UserConfigStatus.Ready, false],
    [{ iconGenerationAvailable: true }, UserConfigStatus.Loading, false],
    [
      { aiTextRefinementAvailable: true, iconGenerationAvailable: false },
      UserConfigStatus.Ready,
      false,
    ],
  ])(
    'for %j with config status %s: available=%s',
    (config, status, expected) => {
      vi.mocked(useAppConfig).mockReturnValue({
        status,
        config,
      } as ReturnType<typeof useAppConfig>);

      const { result } = renderHook(() => useIsIconGenerationAvailable());

      expect(result.current).toBe(expected);
    },
  );

  it('is independent of the text refinement rule in both directions', () => {
    vi.mocked(useAppConfig).mockReturnValue({
      status: UserConfigStatus.Ready,
      config: {
        aiTextRefinementAvailable: false,
        iconGenerationAvailable: true,
      },
    } as ReturnType<typeof useAppConfig>);

    expect(
      renderHook(() => useIsIconGenerationAvailable()).result.current,
    ).toBe(true);
    expect(
      renderHook(() => useIsTextRefinementAvailable()).result.current,
    ).toBe(false);
  });
});
