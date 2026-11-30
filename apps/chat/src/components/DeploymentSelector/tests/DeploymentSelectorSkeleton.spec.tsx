import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DeploymentSelectorSkeleton from '../DeploymentSelectorSkeleton';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('DeploymentSelectorSkeleton', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('mounts the live region on the first render before it carries any text', () => {
    vi.useFakeTimers();
    render(<DeploymentSelectorSkeleton />);

    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('announces the loading label at once, without waiting for the default show delay', () => {
    vi.useFakeTimers();
    render(<DeploymentSelectorSkeleton />);
    const region = screen.getByRole('status');

    act(() => {
      vi.advanceTimersByTime(0);
    });

    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('deploymentSelector.loading');
  });
});
