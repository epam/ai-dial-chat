import { FilterTab } from '@epam/ai-dial-chat-shared';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentType } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  advancePastSkeletonDelay,
  advancePastSkeletonMinDuration,
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
} from '../../../../../../tools/testing/skeleton.mjs';
import type { ConversationListSectionProps } from '../../../models/conversation-list-section';
import type { ConversationSelectionAction } from '../../../models/conversation-selection';
import type { ConversationItem } from '../../../models/panel-props';
import { ConversationListSection } from '../ConversationListSection';

/* jsdom has no layout, so the virtual list renders every row instead. */
vi.mock('react-window', () => ({
  List: ({
    rowComponent: RowComponent,
    rowCount,
    rowProps,
    role,
  }: {
    rowComponent: ComponentType<Record<string, unknown>>;
    rowCount: number;
    rowProps: Record<string, unknown>;
    role?: string;
  }) => (
    <div role={role}>
      {Array.from({ length: rowCount }, (_, index) => (
        <RowComponent key={index} index={index} style={{}} {...rowProps} />
      ))}
    </div>
  ),
}));

const LOADING_LABEL = 'Loading the chats';

const labels = {
  title: 'Chats',
  searchOpenLabel: 'Open search',
  searchCloseLabel: 'Close search',
  searchPlaceholder: 'Search chats',
  filterLabels: {
    all: 'All',
    myChats: 'My chats',
    shared: 'Shared',
    organization: 'Organization',
  },
  emptyLabel: 'No chats',
  noResultsLabel: 'No results',
  loadingLabel: LOADING_LABEL,
};

const items: ConversationItem[] = [
  { id: 'a', title: 'Alpha plan', source: FilterTab.MyChats },
  { id: 'b', title: 'Beta notes', source: FilterTab.MyChats },
];

const actions: ConversationSelectionAction[] = [
  { key: 'export', label: 'Export', onAction: vi.fn() },
];

const section = (props?: Partial<ConversationListSectionProps>) => (
  <ConversationListSection
    conversations={items}
    labels={labels}
    onSelectConversation={vi.fn()}
    isSelectionMode
    onSelectionModeChange={vi.fn()}
    selectionActions={actions}
    {...props}
  />
);

const queryFirstRow = () =>
  screen.queryByRole('checkbox', { name: /Alpha plan/ });

describe('ConversationListSection — select mode while loading', () => {
  beforeAll(() => {
    class ObserverStub {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      takeRecords = () => [];
    }
    vi.stubGlobal('IntersectionObserver', ObserverStub);
    vi.stubGlobal('ResizeObserver', ObserverStub);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('holds the rows behind the list skeleton until it has met its minimum time', () => {
    vi.useFakeTimers();

    expectDrawnSkeletonLifecycle({
      renderLoading: () =>
        render(section({ conversations: items, isLoading: true })),
      settle: ({ rerender }) => rerender(section({ conversations: items })),
      loadingLabel: LOADING_LABEL,
      crossfade: true,
      querySettled: queryFirstRow,
    });
  });

  it('announces nothing for a load that ends within the show delay', () => {
    vi.useFakeTimers();

    expectFastLoadWithoutSkeleton({
      renderLoading: () =>
        render(section({ conversations: items, isLoading: true })),
      settle: ({ rerender }) => rerender(section({ conversations: items })),
      loadingLabel: LOADING_LABEL,
      querySettled: queryFirstRow,
    });
  });

  it('keeps the chrome usable but disables Select all and the actions while the skeleton is drawn', () => {
    vi.useFakeTimers();
    render(section({ isLoading: true }));
    advancePastSkeletonDelay();

    expect(
      (screen.getByRole('checkbox', { name: 'Select all' }) as HTMLInputElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Export' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.getByRole('button', { name: 'Open search' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Cancel selection' }),
    ).toBeTruthy();
  });

  it('keeps the picked rows through a refresh and shows them selected again', () => {
    vi.useFakeTimers();
    const { rerender } = render(section());
    fireEvent.click(screen.getByRole('checkbox', { name: /Alpha plan/ }));

    rerender(section({ isLoading: true }));
    advancePastSkeletonDelay();
    rerender(section());
    advancePastSkeletonMinDuration();

    expect(
      screen
        .getByRole('checkbox', { name: /Alpha plan/ })
        .getAttribute('aria-checked'),
    ).toBe('true');
  });
});
