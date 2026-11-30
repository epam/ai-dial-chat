import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ModelSelectorSkeletonRows } from './ModelSelectorSkeleton';

/* The placeholders are decorative (no role, text or test id), so the shimmer
   container is found by its busy state, which the kit sets for assistive tech. */
const getBusyRegion = (): Element | null =>
  // eslint-disable-next-line testing-library/no-node-access
  document.querySelector('[aria-busy="true"]');

describe('ModelSelectorSkeletonRows', () => {
  it('renders one busy shimmer container that announces nothing itself', () => {
    render(<ModelSelectorSkeletonRows />);

    expect(getBusyRegion()).toBeTruthy();
    /* The shimmer's own live region stays empty: the parent announces loading. */
    for (const status of screen.queryAllByRole('status')) {
      expect(status.textContent).toBe('');
    }
  });

  it('merges the caller class onto the shimmer container', () => {
    render(<ModelSelectorSkeletonRows className="caller-class" />);

    expect(getBusyRegion()?.classList.contains('caller-class')).toBe(true);
  });
});
