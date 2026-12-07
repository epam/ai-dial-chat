import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PROMPTS_CLASS } from '../../../constants/public-class-names';
import type { FavoritePromptItem } from '../../../models/favorite-prompt-item';
import { FavoritePromptsPanel } from '../FavoritePromptsPanel';

const makeItem = (
  overrides: Partial<FavoritePromptItem> = {},
): FavoritePromptItem => ({
  id: 'prompt-1',
  name: 'Summarizer',
  content: 'Summarize: {{text}}',
  ...overrides,
});

const renderPanel = (
  props?: Partial<ComponentProps<typeof FavoritePromptsPanel>>,
) =>
  render(
    <FavoritePromptsPanel
      favorites={[]}
      onSelect={vi.fn()}
      onToggleFavorite={vi.fn()}
      onBrowse={vi.fn()}
      {...props}
    />,
  );

/*
 * Walking up to an unlabeled container is the only way to assert a class on it:
 * the element has no role or text of its own, and querying *by* the class would
 * still pass with the class on the wrong node.
 */
const closestWithClass = (from: Element, className: string): Element | null =>
  // eslint-disable-next-line testing-library/no-node-access -- see above
  from.closest(`.${className}`);

describe('FavoritePromptsPanel', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders the "My Collection" header', () => {
    renderPanel();

    expect(screen.getByText('My Collection')).toBeTruthy();
  });

  it('shows the empty-state hint when there are no favorites', () => {
    renderPanel({ favorites: [] });

    expect(screen.getByText('Star a prompt to pin it here')).toBeTruthy();
  });

  it('shows the "Browse" button even when there are no favorites', () => {
    renderPanel({ favorites: [] });

    expect(screen.getByRole('menuitem', { name: 'Browse' })).toBeTruthy();
  });

  it('renders a favorite row with its name and a pressed star toggle', () => {
    renderPanel({ favorites: [makeItem()] });

    expect(screen.getByText('Summarizer')).toBeTruthy();
    const star = screen.getByRole('button', {
      name: 'Remove from favorites',
    });
    expect(star.getAttribute('aria-pressed')).toBe('true');
  });

  it('calls onSelect with the item when a row is clicked', async () => {
    const onSelect = vi.fn();
    const item = makeItem();
    renderPanel({ favorites: [item], onSelect });

    await userEvent.click(screen.getByText('Summarizer'));

    expect(onSelect).toHaveBeenCalledWith(item);
  });

  it('does not call onToggleFavorite synchronously on click', async () => {
    const onToggleFavorite = vi.fn();
    renderPanel({
      favorites: [makeItem({ id: 'prompt-2' })],
      onToggleFavorite,
    });

    await userEvent.click(
      screen.getByRole('button', { name: 'Remove from favorites' }),
    );

    expect(onToggleFavorite).not.toHaveBeenCalled();
  });

  it('calls onToggleFavorite with the id once the exit animation finishes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null });
    const onToggleFavorite = vi.fn();
    renderPanel({
      favorites: [makeItem({ id: 'prompt-2' })],
      onToggleFavorite,
    });

    await user.click(
      screen.getByRole('button', { name: 'Remove from favorites' }),
    );

    await waitFor(() =>
      expect(onToggleFavorite).toHaveBeenCalledWith('prompt-2'),
    );
  });

  it('calls onBrowse when "Browse" is clicked', async () => {
    const onBrowse = vi.fn();
    renderPanel({ onBrowse });

    await userEvent.click(screen.getByRole('menuitem', { name: 'Browse' }));

    expect(onBrowse).toHaveBeenCalledOnce();
  });

  it('renders the description in the row tooltip when a described row is hovered', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPanel({
      favorites: [makeItem({ description: 'Summarizes long text' })],
    });

    /*
     * The kit's hover listener is a native `mouseenter` listener on the row
     * wrapper that `asChild` creates, and `mouseenter` does not bubble, so
     * user-event's hover on the inner row button never reaches it — dispatch
     * the enter event directly instead.
     */
    fireEvent.mouseEnter(screen.getByRole('menuitem', { name: 'Summarizer' }));

    expect(await screen.findByText('Summarizes long text')).toBeTruthy();
  });

  it('renders no row tooltip when isRowTooltipHidden is set', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPanel({
      favorites: [makeItem({ description: 'Summarizes long text' })],
      isRowTooltipHidden: true,
    });

    fireEvent.mouseEnter(screen.getByRole('menuitem', { name: 'Summarizer' }));
    await vi.advanceTimersByTimeAsync(1000);

    expect(screen.queryByText('Summarizes long text')).toBeNull();
  });

  describe('FavoritePromptsPanel — public class names', () => {
    it('stamps the panel root', () => {
      renderPanel();

      expect(
        closestWithClass(
          screen.getByText('My Collection'),
          PROMPTS_CLASS.favoritesPanel,
        ),
      ).toBeTruthy();
    });
  });

  describe('FavoritePromptsPanel — loading', () => {
    /* The kit shimmer marks the skeleton `aria-busy`; it has no role or text of its own. */
    const getBusyRegion = () =>
      // eslint-disable-next-line testing-library/no-node-access
      document.querySelector('[aria-busy="true"]');

    const renderLoading = (
      isLoading: boolean,
      favorites: FavoritePromptItem[],
    ) => (
      <FavoritePromptsPanel
        favorites={favorites}
        isLoading={isLoading}
        onSelect={vi.fn()}
        onToggleFavorite={vi.fn()}
        onBrowse={vi.fn()}
      />
    );

    it('keeps the header and Browse real, and holds the empty hint back while loading', () => {
      vi.useFakeTimers();
      render(renderLoading(true, []));

      expect(screen.getByText('My Collection')).toBeTruthy();
      expect(screen.getByRole('menuitem', { name: 'Browse' })).toBeTruthy();
      expect(getBusyRegion()).toBeTruthy();
      expect(screen.queryByText('Star a prompt to pin it here')).toBeNull();
    });

    it('announces loading only once the skeleton is drawn, from a region mounted before', () => {
      vi.useFakeTimers();
      render(renderLoading(true, []));
      const region = screen.getByRole('status');
      expect(region.textContent).toBe('');

      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });

      expect(screen.getByRole('status')).toBe(region);
      expect(region.textContent).toBe('Loading prompts');
    });

    it('announces labels.loadingLabel', () => {
      vi.useFakeTimers();
      render(
        <FavoritePromptsPanel
          favorites={[]}
          isLoading
          onSelect={vi.fn()}
          onToggleFavorite={vi.fn()}
          onBrowse={vi.fn()}
          labels={{ loadingLabel: 'Chargement des prompts' }}
        />,
      );

      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });

      expect(screen.getByRole('status').textContent).toBe(
        'Chargement des prompts',
      );
    });

    it('crossfades: rows arrive under the leaving skeleton after its minimum time, which then goes', () => {
      vi.useFakeTimers();
      const { rerender } = render(renderLoading(true, []));
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });
      rerender(renderLoading(false, [makeItem()]));

      act(() => {
        vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1);
      });
      expect(screen.queryByRole('menuitem', { name: 'Summarizer' })).toBeNull();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.getByRole('menuitem', { name: 'Summarizer' })).toBeTruthy();
      expect(getBusyRegion()).toBeTruthy();
      expect(screen.queryByText('Loading prompts')).toBeNull();

      act(() => {
        vi.advanceTimersByTime(SKELETON_REVEAL_DURATION_MS);
      });
      expect(getBusyRegion()).toBeNull();
      expect(screen.getByRole('menuitem', { name: 'Summarizer' })).toBeTruthy();
    });

    it('shows the empty hint once a load that found no favorites has finished', () => {
      vi.useFakeTimers();
      const { rerender } = render(renderLoading(true, []));
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });
      rerender(renderLoading(false, []));
      expect(screen.queryByText('Star a prompt to pin it here')).toBeNull();

      act(() => {
        vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS);
      });
      expect(screen.getByText('Star a prompt to pin it here')).toBeTruthy();
    });
  });
});
