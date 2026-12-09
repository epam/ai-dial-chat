import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  useOrgUnitsActivation,
  type UseOrgUnitsActivationParams,
} from '../useOrgUnitsActivation';

const renderActivation = (overrides: Partial<UseOrgUnitsActivationParams>) => {
  const ensureUnits = vi.fn();
  const refreshUnits = vi.fn();
  const params: UseOrgUnitsActivationParams = {
    isActive: true,
    isEnabled: true,
    orgUnits: { ensureUnits, refreshUnits },
    ...overrides,
  };
  const view = renderHook((props) => useOrgUnitsActivation(props), {
    initialProps: params,
  });
  return { ensureUnits, refreshUnits, view, params };
};

describe('useOrgUnitsActivation', () => {
  it('starts the read while active and enabled', () => {
    const { ensureUnits, refreshUnits } = renderActivation({});

    expect(ensureUnits).toHaveBeenCalledOnce();
    expect(refreshUnits).not.toHaveBeenCalled();
  });

  it('does nothing while inactive or disabled', () => {
    const { ensureUnits: ensureWhenInactive } = renderActivation({
      isActive: false,
    });
    const { ensureUnits: ensureWhenDisabled } = renderActivation({
      isEnabled: false,
    });

    expect(ensureWhenInactive).not.toHaveBeenCalled();
    expect(ensureWhenDisabled).not.toHaveBeenCalled();
  });

  it('refreshes instead of ensuring when asked to refresh on open', () => {
    const { ensureUnits, refreshUnits } = renderActivation({
      shouldRefreshOnOpen: true,
    });

    expect(refreshUnits).toHaveBeenCalledOnce();
    expect(ensureUnits).not.toHaveBeenCalled();
  });

  it('runs again each time the surface activates', () => {
    const { ensureUnits, view, params } = renderActivation({
      isActive: false,
    });

    view.rerender({ ...params, isActive: true });
    view.rerender({ ...params, isActive: false });
    view.rerender({ ...params, isActive: true });

    expect(ensureUnits).toHaveBeenCalledTimes(2);
  });
});
