import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DetailsPanel } from '../DetailsPanel';
import { makeItem, renderPanel } from './details-panel-fixtures';

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockUiKit(importOriginal),
);
vi.mock('@tabler/icons-react', async () =>
  (await import('./details-panel-mocks')).mockTablerIcons(),
);
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockChatShared(importOriginal),
);
vi.mock('../../StarToggleButton/StarToggleButton', async () =>
  (await import('./details-panel-mocks')).mockStarToggleButton(),
);
vi.mock('../Header/Header', async () =>
  (await import('./details-panel-mocks')).mockHeader(),
);
vi.mock('../Credentials/CredentialsBanner/CredentialsBanner', async () =>
  (await import('./details-panel-mocks')).mockCredentialsBanner(),
);
vi.mock(
  '../Credentials/CredentialsManagementPanel/CredentialsManagementPanel',
  async () =>
    (await import('./details-panel-mocks')).mockCredentialsManagementPanel(),
);
vi.mock('../TabsContent/About', async () =>
  (await import('./details-panel-mocks')).mockAboutTab(),
);
vi.mock('../TabsContent/Pricing', async () =>
  (await import('./details-panel-mocks')).mockPricing(),
);
vi.mock('../TabsContent/Limits/Limits', async () =>
  (await import('./details-panel-mocks')).mockLimitsTab(),
);
vi.mock('../TabsContent/Tools/Tools', async () =>
  (await import('./details-panel-mocks')).mockTools(),
);
vi.mock('../ApiDetails', async () =>
  (await import('./details-panel-mocks')).mockApiDetails(),
);
vi.mock('@epam/ai-dial-publish-panel', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockPublishPanel(importOriginal),
);
vi.mock('../TabsContent/ContentPreviewSkeleton', () => ({
  ContentPreviewSkeleton: ({ className }: { className?: string }) => (
    <div aria-busy="true" className={className}>
      text lines placeholder
    </div>
  ),
}));

/* The kit shimmer marks the loading region `aria-busy`; it has no role or text of its own. */
const getBusyRegions = () => document.querySelectorAll('[aria-busy]'); // eslint-disable-line testing-library/no-node-access

/*
 * Switches the details tab under Vitest fake timers. `userEvent` cannot be used
 * here: Testing Library's async wrapper ends every action on a `setTimeout(0)`
 * that it flushes only for Jest fake timers, so under `vi.useFakeTimers()` the
 * click never resolves. `fireEvent` is synchronous and leaves the skeleton
 * clock exactly where the test put it.
 */
const clickTabUnderFakeTimers = (name: string) => {
  fireEvent.click(within(screen.getByRole('tablist')).getByText(name));
};

describe('DetailsPanel', () => {
  /* Restored here rather than in a `finally`: a test that times out never reaches its own cleanup. */
  afterEach(() => {
    vi.useRealTimers();
  });

  it('announces a fetched body only after its loading delay', () => {
    vi.useFakeTimers();
    renderPanel({
      item: makeItem({ details: { overview: { sections: [] } } }),
      isDetailsLoading: true,
    });
    const regions = screen.getAllByRole('status');
    expect(screen.queryByText('Loading details')).toBeNull();
    clickTabUnderFakeTimers('Overview');
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(regions).toContain(screen.getByText('Loading details'));
  });

  it('does not show a loading placeholder when isDetailsLoading is false', () => {
    render(
      <DetailsPanel
        item={makeItem()}
        isOpen
        isDetailsLoading={false}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByText('Loading details')).toBeNull();
  });

  it('uses a custom detailsLoadingAriaLabel after the body skeleton delay', () => {
    vi.useFakeTimers();
    renderPanel({
      item: makeItem({ details: { overview: { sections: [] } } }),
      isDetailsLoading: true,
      texts: { detailsLoadingAriaLabel: 'Fetching details' },
    });
    clickTabUnderFakeTimers('Overview');
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getByText('Fetching details')).toBeTruthy();
  });
});

describe('DetailsPanel — details loading skeleton', () => {
  const modelWithOverview = makeItem({
    description: 'A capable model',
    details: {
      overview: {
        sections: [
          { title: 'Prompt', specs: [{ label: 'Folder', value: 'Work' }] },
        ],
      },
    },
  });

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('hides fetched values during the delay and announces only when the skeleton is visible', () => {
    renderPanel({ item: modelWithOverview, isDetailsLoading: true });
    const regions = screen.getAllByRole('status');
    clickTabUnderFakeTimers('Overview');

    expect(screen.queryByText('Work')).toBeNull();
    expect(screen.queryByText('Loading details')).toBeNull();
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(regions).toContain(screen.getByText('Loading details'));
    expect(screen.queryByText('Work')).toBeNull();
  });

  it('does not show an empty state during loading or the minimum skeleton duration', () => {
    const emptyModel = makeItem({
      description: 'A capable model',
      details: { overview: { sections: [] } },
    });
    const { rerender } = renderPanel({
      item: emptyModel,
      isDetailsLoading: true,
    });
    clickTabUnderFakeTimers('Overview');
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<DetailsPanel item={emptyModel} isOpen onClose={vi.fn()} />);

    expect(screen.queryByText('No data')).toBeNull();
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
    expect(screen.getByText('No data')).toBeTruthy();
  });

  it('leaves About readable without a skeleton or loading announcement', () => {
    renderPanel({ item: modelWithOverview, isDetailsLoading: true });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getByText('about content')).toBeTruthy();
    expect(screen.queryAllByText('skeleton')).toHaveLength(0);
    expect(screen.queryByText('Loading details')).toBeNull();
  });

  it('reveals a fast details response without announcing a skeleton', () => {
    const { rerender } = renderPanel({
      item: modelWithOverview,
      isDetailsLoading: true,
    });
    clickTabUnderFakeTimers('Overview');
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS - 1));
    rerender(
      <DetailsPanel item={modelWithOverview} isOpen onClose={vi.fn()} />,
    );

    expect(screen.getByText('Work')).toBeTruthy();
    expect(screen.queryByText('Loading details')).toBeNull();
  });

  it('holds a shown skeleton for its minimum duration before revealing fetched values', () => {
    const { rerender } = renderPanel({
      item: modelWithOverview,
      isDetailsLoading: true,
    });
    clickTabUnderFakeTimers('Overview');
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(
      <DetailsPanel item={modelWithOverview} isOpen onClose={vi.fn()} />,
    );

    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1));
    expect(screen.queryByText('Work')).toBeNull();
    expect(screen.getByText('Loading details')).toBeTruthy();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByText('Work')).toBeTruthy();
    expect(screen.queryByText('Loading details')).toBeNull();
  });

  it('crossfades the body skeleton into the fetched values', () => {
    const { rerender } = renderPanel({
      item: modelWithOverview,
      isDetailsLoading: true,
    });
    clickTabUnderFakeTimers('Overview');
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(getBusyRegions()).toHaveLength(1);
    rerender(
      <DetailsPanel item={modelWithOverview} isOpen onClose={vi.fn()} />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));

    /* Both are mounted while the skeleton fades out over the values. */
    expect(screen.getByText('Work')).toBeTruthy();
    expect(getBusyRegions()).toHaveLength(1);
    expect(screen.queryByText('Loading details')).toBeNull();

    act(() => vi.advanceTimersByTime(SKELETON_REVEAL_DURATION_MS));
    expect(getBusyRegions()).toHaveLength(0);
    expect(screen.getByText('Work')).toBeTruthy();
  });
});

describe('DetailsPanel — Content tab loading skeleton', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('announces a skill loading only after the instructions skeleton becomes visible', () => {
    renderPanel({
      item: makeItem({ type: CatalogEntityType.Skill, description: '' }),
      isDetailsLoading: true,
    });

    expect(screen.queryByText('Loading details')).toBeNull();
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(screen.getByText('Loading details')).toBeTruthy();
  });

  it('draws text lines, not label and value groups, while a skill waits for its instructions', () => {
    renderPanel({
      item: makeItem({ type: CatalogEntityType.Skill, description: '' }),
      isDetailsLoading: true,
    });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getByText('text lines placeholder')).toBeTruthy();
    expect(screen.queryAllByText('skeleton')).toHaveLength(0);
    expect(getBusyRegions()).toHaveLength(1);
  });

  it('does not mask instructions that were available before the details refresh', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Skill,
        description: '',
        details: { promptContent: { content: 'Cached instructions' } },
      }),
      isDetailsLoading: true,
    });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getByText('Cached instructions')).toBeTruthy();
    expect(screen.queryByText('Loading details')).toBeNull();
  });

  it('holds new instructions back until the visible skeleton minimum duration ends', () => {
    const skill = makeItem({
      id: 'skill-1',
      type: CatalogEntityType.Skill,
      description: '',
    });
    const { rerender } = renderPanel({ item: skill, isDetailsLoading: true });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(
      <DetailsPanel
        item={{
          ...skill,
          details: { promptContent: { content: 'Loaded instructions' } },
        }}
        isOpen
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByText('Loaded instructions')).toBeNull();
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
    expect(screen.getByText('Loaded instructions')).toBeTruthy();
    expect(screen.queryByText('Loading details')).toBeNull();
  });

  it('does not carry a previous item minimum duration onto an already-loaded prompt', () => {
    const { rerender } = renderPanel({
      item: makeItem({
        id: 'skill-1',
        type: CatalogEntityType.Skill,
        description: '',
      }),
      isDetailsLoading: true,
    });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(
      <DetailsPanel
        item={makeItem({
          id: 'prompt-2',
          type: CatalogEntityType.Prompt,
          details: { promptContent: { content: 'Cached prompt' } },
        })}
        isOpen
        isDetailsLoading
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('Cached prompt')).toBeTruthy();
    expect(screen.queryByText('Loading details')).toBeNull();
  });

  it('shows cached Content immediately when switching away from a loading Overview', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Skill,
        details: {
          promptContent: { content: 'Cached instructions' },
          overview: { sections: [] },
        },
      }),
      isDetailsLoading: true,
    });
    clickTabUnderFakeTimers('Overview');
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(screen.getByText('Loading details')).toBeTruthy();
    clickTabUnderFakeTimers('Details');

    expect(screen.getByText('Cached instructions')).toBeTruthy();
    expect(screen.queryByText('Loading details')).toBeNull();
  });
});
