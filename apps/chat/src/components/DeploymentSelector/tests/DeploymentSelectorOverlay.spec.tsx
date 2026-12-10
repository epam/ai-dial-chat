import { SKELETON_DELAY_MS } from '@epam/ai-dial-ui-kit';
import { act, render, screen } from '@testing-library/react';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import DeploymentSelectorOverlay from '../DeploymentSelectorOverlay';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('DeploymentSelectorOverlay', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('announces the models loading label, not the generic one, once the skeleton is drawn', () => {
    render(
      <DeploymentSelectorOverlay
        favorites={[]}
        isLoading
        onSelect={vi.fn()}
        onToggleFavorite={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const region = screen.getAllByRole('status')[0];
    expect(region.textContent).toBe('');

    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getByText('deploymentSelector.loading')).toBe(region);
    expect(screen.queryByText('basic.loading')).toBeNull();
  });
});
