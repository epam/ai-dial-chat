import { SKELETON_DELAY_MS } from '@epam/ai-dial-ui-kit';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FormControlSkeletonFallback } from '../FormControlSkeletonFallback';

/* The kit shimmer marks the loading region `aria-busy`; it has no role or text of its own. */
const getBusyRegions = () =>
  // eslint-disable-next-line testing-library/no-node-access -- see above
  document.querySelectorAll('[aria-busy="true"]');

describe('FormControlSkeletonFallback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('is busy at once and announces the load only after the delay', () => {
    render(
      <FormControlSkeletonFallback loadingLabel="Loading prompt editor" />,
    );
    const region = screen.getByRole('status');

    expect(getBusyRegions()).toHaveLength(1);
    expect(region.textContent).toBe('');

    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(region.textContent).toBe('Loading prompt editor');
  });

  it('defaults the announcement to a generic editor label', () => {
    render(<FormControlSkeletonFallback />);
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getByRole('status').textContent).toBe('Loading editor');
  });
});
