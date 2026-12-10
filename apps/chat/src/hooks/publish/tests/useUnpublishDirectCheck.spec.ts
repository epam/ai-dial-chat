import { OrgUnitsStatus } from '@epam/ai-dial-chat-hooks/utils';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlag } from '../../../context/AppConfigContext';
import { useUser } from '../../../context/auth/UserContext';
import { useOrgUnitsContext } from '../../../context/OrgUnitsContext';
import { useUnpublishDirectCheck } from '../useUnpublishDirectCheck';

vi.mock('../../../context/AppConfigContext', () => ({
  useFeatureFlag: vi.fn(),
}));
vi.mock('../../../context/auth/UserContext', () => ({ useUser: vi.fn() }));
vi.mock('../../../context/OrgUnitsContext', () => ({
  useOrgUnitsContext: vi.fn(),
}));

const ensureUnits = vi.fn();
const refreshUnits = vi.fn();

const mockOrgUnits = (overrides: Record<string, unknown> = {}) => {
  vi.mocked(useOrgUnitsContext).mockReturnValue({
    status: OrgUnitsStatus.Ready,
    ensureUnits,
    refreshUnits,
    hasAdminAccess: false,
    canApprovePublicationsAt: (path: string) => path.startsWith('Delivery'),
    ...overrides,
  } as unknown as ReturnType<typeof useOrgUnitsContext>);
};

const renderCheck = (options: Parameters<typeof useUnpublishDirectCheck>[0]) =>
  renderHook((props) => useUnpublishDirectCheck(props), {
    initialProps: options,
  });

describe('useUnpublishDirectCheck', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useFeatureFlag).mockReturnValue(true);
    vi.mocked(useUser).mockReturnValue({
      user: { isAdmin: false },
    } as unknown as ReturnType<typeof useUser>);
    mockOrgUnits();
  });

  it('loads the rights when it becomes active', () => {
    const { rerender } = renderCheck({ isActive: false });
    expect(ensureUnits).not.toHaveBeenCalled();

    rerender({ isActive: true });

    expect(ensureUnits).toHaveBeenCalled();
  });

  it('loads nothing while the flag is off, and a non-administrator gets the request copy', () => {
    vi.mocked(useFeatureFlag).mockReturnValue(false);

    const { result } = renderCheck({ isActive: true });

    expect(ensureUnits).not.toHaveBeenCalled();
    expect(result.current(['Delivery/Teams'])).toBe(false);
  });

  it('treats an administrator as direct even before the rights load', () => {
    vi.mocked(useUser).mockReturnValue({
      user: { isAdmin: true },
    } as unknown as ReturnType<typeof useUser>);
    mockOrgUnits({ status: OrgUnitsStatus.Idle });

    const { result } = renderCheck({ isActive: true });

    expect(result.current(['Anything'])).toBe(true);
  });

  it('gives a non-administrator the request copy until the rights are ready', () => {
    mockOrgUnits({ status: OrgUnitsStatus.Loading });

    const { result } = renderCheck({ isActive: true });

    expect(result.current(['Delivery/Teams'])).toBe(false);
  });

  it('is direct only when every folder is approved by the loaded rights', () => {
    const { result } = renderCheck({ isActive: true });

    expect(result.current(['Delivery/A', 'Delivery/B'])).toBe(true);
    expect(result.current(['Delivery/A', 'Finance/B'])).toBe(false);
  });

  it('re-reads loaded rights on activation only with shouldRefreshOnOpen', () => {
    renderCheck({ isActive: true });
    expect(refreshUnits).not.toHaveBeenCalled();

    renderCheck({ isActive: true, shouldRefreshOnOpen: true });
    expect(refreshUnits).toHaveBeenCalledOnce();
  });

  it('leaves the first load to refreshUnits while the rights are not loaded yet', () => {
    mockOrgUnits({ status: OrgUnitsStatus.Loading });

    renderCheck({ isActive: true, shouldRefreshOnOpen: true });

    expect(refreshUnits).toHaveBeenCalledOnce();
  });
});
