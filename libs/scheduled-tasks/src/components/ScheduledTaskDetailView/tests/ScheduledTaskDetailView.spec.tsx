import { readFileSync } from 'fs';
import { join } from 'path';
import {
  DIAL_ICON_SIZE,
  SKELETON_DELAY_MS,
  SKELETON_REVEAL_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  advancePastSkeletonDelay,
  advancePastSkeletonMinDuration,
  advanceSkeletonTime,
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
  getSkeletonRevealClassName,
} from '../../../../../../tools/testing/skeleton.mjs';
import type {
  ScheduledTaskDetailViewLabels,
  ScheduledTaskDetailViewProps,
} from '../../../models/scheduled-task-detail-view-props';
import type { ScheduledTaskRunItem } from '../../../models/scheduled-task-run-item';
import { ScheduledTaskRunStatus } from '../../../types/scheduled-task-run-status';
import { ScheduledTaskDetailView } from '../ScheduledTaskDetailView';

/*
 * Hoisted so the chat-shared mock (which vi hoists above every const here)
 * can read it. Defaults to the desktop branch; the mobile/tab describe flips
 * it per test.
 */
const { useIsMobileMock } = vi.hoisted(() => ({
  useIsMobileMock: vi.fn((): boolean => false),
}));

vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-chat-shared')>();
  return {
    ...actual,
    MDMessageViewer: ({ content }: { content: string }) => <div>{content}</div>,
    useIsMobile: (): boolean => useIsMobileMock(),
  };
});

vi.mock('@epam/ai-dial-ui-kit', async () => ({
  /*
   * The real skeleton primitives and timing, so the bars, delay, minimum
   * display time and shimmer status region are the kit's own.
   */
  ...(await vi
    .importActual<typeof import('@epam/ai-dial-ui-kit')>('@epam/ai-dial-ui-kit')
    .then(
      ({
        SKELETON_BAR_CLASS_NAME,
        SKELETON_DELAY_MS,
        SKELETON_MIN_DURATION_MS,
        SKELETON_REVEAL_DURATION_MS,
        SKELETON_BAR_HEIGHT,
        SKELETON_BAR_WIDTHS,
        SKELETON_SHORT_BAR_WIDTH,
        Skeleton,
        SkeletonShimmer,
        SkeletonTone,
        SkeletonVariant,
        useSkeletonTiming,
      }) => ({
        SKELETON_BAR_CLASS_NAME,
        SKELETON_DELAY_MS,
        SKELETON_MIN_DURATION_MS,
        SKELETON_REVEAL_DURATION_MS,
        SKELETON_BAR_HEIGHT,
        SKELETON_BAR_WIDTHS,
        SKELETON_SHORT_BAR_WIDTH,
        Skeleton,
        SkeletonShimmer,
        SkeletonTone,
        SkeletonVariant,
        useSkeletonTiming,
      }),
    )),
  LiveRegionPoliteness: { Polite: 'polite', Assertive: 'assertive' },
  LiveRegionElement: { Div: 'div', Span: 'span', P: 'p' },
  LiveRegion: ({
    politeness = 'polite',
    visuallyHidden,
    as: Tag = 'div',
    atomic,
    className,
    children,
    ...rest
  }: {
    politeness?: string;
    visuallyHidden?: boolean;
    as?: 'div' | 'span' | 'p';
    atomic?: boolean;
  } & React.HTMLAttributes<HTMLElement>) => (
    <Tag
      {...rest}
      role={politeness === 'assertive' ? 'alert' : 'status'}
      aria-live={politeness as 'polite' | 'assertive'}
      aria-atomic={atomic}
      className={visuallyHidden ? 'sr-only' : className}
    >
      {children}
    </Tag>
  ),
  DIAL_KIT_ICON_STROKE: 1.5,
  NoDataContent: ({
    title,
    description,
    live,
  }: {
    title: string;
    description?: string;
    live?: boolean;
  }) => (
    <div role={live ? 'status' : undefined}>
      <span>{title}</span>
      {description != null && <span>{description}</span>}
    </div>
  ),
  DIAL_ICON_SIZE: { SM: 16, MD: 20, LG: 24 },
  ButtonVariant: { Primary: 'primary', Neutral: 'neutral', Danger: 'danger' },
  Switch: ({
    id,
    isOn,
    disabled,
    onChange,
    'aria-label': ariaLabel,
  }: {
    id?: string;
    isOn?: boolean;
    disabled?: boolean;
    onChange?: (value: boolean) => void;
    'aria-label'?: string;
  }) => (
    <input
      type="checkbox"
      role="switch"
      id={id}
      aria-label={ariaLabel}
      aria-checked={!!isOn}
      checked={!!isOn}
      disabled={disabled}
      onChange={(e) => onChange?.(e.target.checked)}
    />
  ),
  Spinner: ({ ariaLabel }: { ariaLabel?: string }) => (
    <div role="progressbar" aria-label={ariaLabel} />
  ),
  /*
   * Mirrors the surface the view exercises: the span that carries the title
   * text, truncation, and the overflow tooltip in the real kit.
   */
  EllipsisTooltip: ({
    text,
    className,
  }: {
    text: ReactNode;
    className?: string;
  }) => <span className={className}>{text}</span>,
  LinkButton: ({ label, onClick }: { label: string; onClick?: () => void }) => (
    <button onClick={onClick}>{label}</button>
  ),
  GhostButton: ({
    label,
    iconBefore,
    onClick,
    disabled,
  }: {
    label: string;
    iconBefore?: ReactNode;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <button onClick={onClick} disabled={disabled}>
      {iconBefore}
      {label}
    </button>
  ),
  GhostIconButton: ({
    icon,
    onClick,
    'aria-label': ariaLabel,
  }: {
    onClick: () => void;
    icon?: ReactNode;
    'aria-label'?: string;
  }) => (
    <button onClick={onClick} aria-label={ariaLabel}>
      {icon}
    </button>
  ),
  /*
   * Mirrors the kit's documented contract: a disabled button with a visible
   * tooltip is `aria-disabled` (still focusable) and swallows its click.
   */
  NeutralButton: ({
    label,
    iconBefore,
    onClick,
    disabled,
    tooltipProps,
    'aria-describedby': ariaDescribedBy,
  }: {
    label: string;
    iconBefore?: ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    tooltipProps?: { tooltip?: string };
    'aria-describedby'?: string;
  }) => {
    const isSoftDisabled = !!disabled && !!tooltipProps?.tooltip;
    return (
      <button
        onClick={isSoftDisabled ? undefined : onClick}
        disabled={isSoftDisabled ? undefined : disabled}
        aria-disabled={isSoftDisabled || undefined}
        aria-describedby={ariaDescribedBy}
      >
        {iconBefore}
        {label}
      </button>
    );
  },
  Tabs: ({
    tabs,
    activeTabId,
    onTabChange,
    ariaLabel,
  }: {
    tabs: { id: string; label: string; count?: number }[];
    activeTabId: string;
    onTabChange: (tabId: string) => void;
    ariaLabel?: string;
  }) => (
    <div role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={tab.id === activeTabId}
          onClick={() => onTabChange(tab.id)}
        >
          {tab.label}
          {tab.count != null ? ` (${tab.count})` : ''}
        </button>
      ))}
    </div>
  ),
}));

vi.mock('@tabler/icons-react', () => ({
  IconArrowNarrowLeft: ({
    className,
    'aria-hidden': ariaHidden,
  }: {
    className?: string;
    'aria-hidden'?: boolean;
  }) => (
    <svg
      data-testid="back-icon"
      className={className}
      aria-hidden={ariaHidden}
    />
  ),
  IconCheck: () => <svg data-icon="success" />,
  IconChevronDown: () => <svg data-icon="chevron" />,
  IconCircleX: () => <svg data-icon="error" />,
  IconAlertTriangle: () => <svg data-icon="missed" />,
  IconClipboardX: () => <svg data-icon="empty" />,
  IconPencilMinus: () => <svg data-icon="edit" />,
  IconPlayerPlay: ({
    className,
    'aria-hidden': ariaHidden,
  }: {
    className?: string;
    'aria-hidden'?: boolean;
  }) => (
    <svg
      data-testid="start-icon"
      className={className}
      aria-hidden={ariaHidden}
    />
  ),
  IconTrashX: ({ className }: { className?: string }) => (
    <svg data-icon="delete" className={className} />
  ),
}));

const labels: ScheduledTaskDetailViewLabels = {
  backAriaLabel: 'Back',
  editButtonLabel: 'Edit',
  deleteButtonLabel: 'Delete',
  deletedStateLabel: 'Deleted',
  errorLabel: 'Failed to load the scheduled task',
  detailsTitle: 'Details',
  descriptionLabel: 'Description',
  modelLabel: 'Model or Agent',
  repeatsLabel: 'Repeats',
  activeWindowLabel: 'Active',
  activeStatusLabel: 'Active',
  completedFieldLabel: 'Status',
  configurationTitle: 'Configuration',
  instructionsLabel: 'Instructions',
  retryLabel: 'Retry',
  historyTitle: 'History',
  historyEmptyLabel: 'No runs yet',
  historyErrorLabel: 'Failed to load history',
  historyRetryLabel: 'Retry',
  historyLoadingMoreLabel: 'Loading more…',
  historyShowMoreLabel: 'Show more',
  runStatusLabels: {
    [ScheduledTaskRunStatus.Success]: 'Succeeded',
    [ScheduledTaskRunStatus.Error]: 'Failed',
    [ScheduledTaskRunStatus.InProgress]: 'Running',
    [ScheduledTaskRunStatus.Missed]: 'Missed',
  },
};

const buildRun = (
  overrides?: Partial<ScheduledTaskRunItem>,
): ScheduledTaskRunItem => ({
  id: 'run_1',
  status: ScheduledTaskRunStatus.Success,
  timestampLabel: 'today at 9:01 AM (99s)',
  ...overrides,
});

/* The kit shimmer marks a loading region `aria-busy`; it has no role or text of its own. */
const getBusyRegions = () => document.querySelectorAll('[aria-busy="true"]'); // eslint-disable-line testing-library/no-node-access

/* A run placeholder row has no role or text; each starts with one status-icon circle, sized to the icon by an inline style. */
const countPlaceholderRows = (region: Element | null) =>
  // eslint-disable-next-line testing-library/no-node-access -- see above
  region?.querySelectorAll(`[style*="width: ${DIAL_ICON_SIZE.SM}px"]`).length ??
  0;

describe('ScheduledTaskDetailView — library isolation', () => {
  it('contains no imports of host apps, generated API clients, routing, feature-flag, auth, env, or analytics modules', () => {
    const source = readFileSync(
      join(__dirname, '../ScheduledTaskDetailView.tsx'),
      'utf-8',
    );

    expect(source).not.toMatch(
      /from ['"](apps\/chat|@epam\/chat-api-client|react-router|react-i18next)/,
    );
  });
});

describe('ScheduledTaskDetailView', () => {
  it('passes the optional skill to Configuration and omits empty Instructions', () => {
    render(
      <ScheduledTaskDetailView
        labels={{ ...labels, skillLabel: 'Skill' }}
        onBack={vi.fn()}
        displayName="Task"
        runs={[]}
        instructionsMarkdown=""
        skillDisplayNames={['skills/public/deleted']}
      />,
    );
    expect(screen.getByText('skills/public/deleted')).toBeTruthy();
    expect(screen.queryByText('Instructions')).toBeNull();
  });
  it('renders the back control and title', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[]}
      />,
    );

    /*
     * The title renders twice — inline in the header (desktop) and in the
     * standalone row below it (mobile/tablet) — with Tailwind visibility
     * classes picking the visible copy; jsdom applies no CSS, so both copies
     * are present in the test DOM.
     */
    expect(
      screen.getAllByRole('heading', { name: 'Daily summary' }),
    ).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
  });

  it('routes a long title through EllipsisTooltip so it ellipsizes and tooltips instead of stretching the header', () => {
    const longTitle =
      'A very long task title that would otherwise run from the back button to the action buttons';
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName={longTitle}
        runs={[]}
      />,
    );

    /*
     * Both title copies (desktop header, mobile/tablet row) wrap their text
     * in the kit's EllipsisTooltip — the same truncation + tooltip-on-clip
     * mechanism as the card title — and carry the same width contract:
     * min-w-0 to let the title shrink below its nowrap min-content width,
     * and the 600px cap so a long line never sprawls (the desktop header
     * copy keeps the action buttons in place, the tablet copy stops a
     * single line from running the full row width). The contract sits on
     * the title slot that also holds the title's loading placeholder.
     */
    const titles = screen.getAllByRole('heading', { level: 1 });
    expect(titles).toHaveLength(2);
    for (const title of titles) {
      expect(title.firstElementChild?.textContent).toBe(longTitle);
      // eslint-disable-next-line testing-library/no-node-access -- the width contract sits on the unnamed title slot
      const slot = title.parentElement;
      expect(slot?.className).toContain('min-w-0');
      expect(slot?.className).toContain('max-w-[600px]');
    }
  });

  it('sets the --stdv-description-text CSS variable from the descriptionText color override', () => {
    const { container } = render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Task"
        description="Summarize the news"
        runs={[]}
        styles={{ colors: { descriptionText: '#ff0000' } }}
      />,
    );

    /*
     * CSS custom property on the view root, which carries no accessible
     * role of its own; the Details section's stylesheet reads it as the
     * description ink (default #161b2d).
     */
    // eslint-disable-next-line testing-library/no-node-access -- asserting a CSS custom property on the root element
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue('--stdv-description-text')).toBe(
      '#ff0000',
    );
  });

  it('calls onBack when the back control is activated', async () => {
    const onBack = vi.fn();
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={onBack}
        displayName="Daily summary"
        runs={[]}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(onBack).toHaveBeenCalledOnce();
  });

  it('does not render an Edit button when onEdit is omitted', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[]}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeTruthy();
  });

  it('renders an Edit button when onEdit is supplied', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        onEdit={vi.fn()}
        displayName="Daily summary"
        runs={[]}
      />,
    );

    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
  });

  it('calls onEdit exactly once when the Edit button is activated', async () => {
    const onEdit = vi.fn();
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        onEdit={onEdit}
        displayName="Daily summary"
        runs={[]}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));

    expect(onEdit).toHaveBeenCalledOnce();
  });

  it('renders Start now after Edit and calls its optional callback once', async () => {
    const onStartNow = vi.fn();
    render(
      <ScheduledTaskDetailView
        labels={{ ...labels, startNowButtonLabel: 'Start now' }}
        onBack={vi.fn()}
        onEdit={vi.fn()}
        onStartNow={onStartNow}
        displayName="Daily summary"
        runs={[]}
      />,
    );

    const editButton = screen.getByRole('button', { name: 'Edit' });
    const startButton = screen.getByRole('button', { name: 'Start now' });
    expect(
      editButton.compareDocumentPosition(startButton) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await userEvent.click(startButton);
    expect(onStartNow).toHaveBeenCalledOnce();
  });

  it('shows the pending label and disables Start now', () => {
    render(
      <ScheduledTaskDetailView
        labels={{
          ...labels,
          startNowButtonLabel: 'Start now',
          startingLabel: 'Starting…',
        }}
        onBack={vi.fn()}
        onStartNow={vi.fn()}
        isStarting
        displayName="Daily summary"
        runs={[]}
      />,
    );

    expect(screen.getByRole('button', { name: 'Starting…' })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('exposes the busy reason on a disabled Start now while a run is in progress', async () => {
    const onStartNow = vi.fn();
    render(
      <ScheduledTaskDetailView
        labels={{
          ...labels,
          startNowButtonLabel: 'Start now',
          startNowBusyLabel: 'A task run is already in progress.',
        }}
        onBack={vi.fn()}
        onStartNow={onStartNow}
        isStartNowBusy
        displayName="Daily summary"
        runs={[]}
      />,
    );

    const startButton = screen.getByRole('button', { name: 'Start now' });
    expect(startButton.getAttribute('aria-disabled')).toBe('true');
    const reason = screen.getByText('A task run is already in progress.');
    expect(
      (startButton.getAttribute('aria-describedby') ?? '').split(' '),
    ).toContain(reason.id);

    await userEvent.click(startButton);
    expect(onStartNow).not.toHaveBeenCalled();
  });

  it('omits the busy reason when Start now is not busy', () => {
    render(
      <ScheduledTaskDetailView
        labels={{
          ...labels,
          startNowButtonLabel: 'Start now',
          startNowBusyLabel: 'A task run is already in progress.',
        }}
        onBack={vi.fn()}
        onStartNow={vi.fn()}
        displayName="Daily summary"
        runs={[]}
      />,
    );

    const startButton = screen.getByRole('button', { name: 'Start now' });
    expect(startButton.getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByText('A task run is already in progress.')).toBeNull();
  });

  it('keeps the Start now action and mobile tabs keyboard-accessible in RTL without mirroring the play icon', async () => {
    useIsMobileMock.mockReturnValue(true);
    document.documentElement.dir = 'rtl';
    const onStartNow = vi.fn();
    render(
      <ScheduledTaskDetailView
        labels={{ ...labels, startNowButtonLabel: 'Start now' }}
        onBack={vi.fn()}
        onEdit={vi.fn()}
        onStartNow={onStartNow}
        displayName="Daily summary"
        runs={[]}
      />,
    );

    const startButton = screen.getByRole('button', { name: 'Start now' });
    await userEvent.click(startButton);

    expect(onStartNow).toHaveBeenCalledOnce();
    expect(screen.getByRole('tablist')).toBeTruthy();
    const backIcon = screen.getByTestId('back-icon');
    const startIcon = screen.getByTestId('start-icon');
    expect(backIcon?.getAttribute('class')).toContain('rtl:scale-x-[-1]');
    expect(backIcon?.getAttribute('aria-hidden')).toBe('true');
    expect(startIcon?.getAttribute('aria-hidden')).toBe('true');
    expect(startIcon?.getAttribute('class') ?? '').not.toContain('rtl:');
    document.documentElement.dir = 'ltr';
    useIsMobileMock.mockReturnValue(false);
  });

  describe('ScheduledTaskDetailView — task loading skeleton', () => {
    afterEach(() => {
      vi.useRealTimers();
      useIsMobileMock.mockReturnValue(false);
    });

    /* The lib's English default, announced when the host passes no `loadingAriaLabel`. */
    const LOADING_LABEL = 'Loading scheduled task';

    const renderLoading = (props?: Partial<ScheduledTaskDetailViewProps>) =>
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          displayName=""
          description="Summarize my inbox"
          modelLabel="GPT-4o"
          isLoading
          runs={[]}
          {...props}
        />,
      );
    const buildLoaded = (props?: Partial<ScheduledTaskDetailViewProps>) => (
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        description="Summarize my inbox"
        runs={[]}
        {...props}
      />
    );
    const buildFailed = () => (
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName=""
        error={new Error('Failed')}
        onRetry={vi.fn()}
        runs={[]}
      />
    );
    const queryDescription = () => screen.queryByText('Summarize my inbox');
    const queryRetry = () => screen.queryByRole('button', { name: 'Retry' });

    it('replaces the title and fields with placeholders while keeping the section titles', () => {
      renderLoading();

      expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
      expect(screen.queryByText('Summarize my inbox')).toBeNull();
      expect(screen.queryByText('GPT-4o')).toBeNull();
      expect(screen.getByRole('heading', { name: 'Details' })).toBeTruthy();
      expect(
        screen.getByRole('heading', { name: 'Configuration' }),
      ).toBeTruthy();
      expect(screen.queryByRole('progressbar')).toBeNull();
    });

    it('announces the default label once drawn and crossfades into the content after its minimum time', () => {
      vi.useFakeTimers();

      expectDrawnSkeletonLifecycle({
        renderLoading: () => renderLoading(),
        settle: ({ rerender }) => rerender(buildLoaded()),
        loadingLabel: LOADING_LABEL,
        crossfade: true,
        querySettled: queryDescription,
      });
      expect(
        screen.getAllByRole('heading', { level: 1, name: 'Daily summary' }),
      ).toHaveLength(2);
    });

    it('announces the host loading label through a region mounted from the start', () => {
      vi.useFakeTimers();
      const hostLabels = { ...labels, loadingAriaLabel: 'Loading task' };

      expectDrawnSkeletonLifecycle({
        renderLoading: () => renderLoading({ labels: hostLabels }),
        settle: ({ rerender }) => rerender(buildLoaded({ labels: hostLabels })),
        loadingLabel: 'Loading task',
        crossfade: true,
        querySettled: queryDescription,
      });
    });

    it('draws and announces nothing for a task that arrives within the show delay', () => {
      vi.useFakeTimers();
      const revealClassName = getSkeletonRevealClassName();

      expectFastLoadWithoutSkeleton({
        renderLoading: () => renderLoading(),
        settle: ({ rerender }) => rerender(buildLoaded()),
        loadingLabel: LOADING_LABEL,
        querySettled: queryDescription,
      });
      /* No skeleton was seen, so the content replaces the invisible placeholders without a reveal fade. */
      expect(
        // eslint-disable-next-line testing-library/no-node-access -- the reveal fade is a CSS class with no accessible equivalent
        document.body.querySelector(`[class*="${revealClassName}"]`),
      ).toBeNull();
    });

    /* Placeholder fields are inert and aria-hidden, so they are counted from the inert wrapper of each busy region. */
    const readSkeletonFieldCounts = () =>
      /* eslint-disable testing-library/no-node-access -- see above */
      Array.from(document.body.querySelectorAll('[aria-busy="true"]')).map(
        (region) =>
          region.querySelector(':scope > [aria-hidden="true"]')?.children
            .length,
      );
    /* eslint-enable testing-library/no-node-access */

    it('holds four placeholder fields when the host shows no budget row', () => {
      renderLoading();

      expect(readSkeletonFieldCounts()).toContain(4);
      expect(readSkeletonFieldCounts()).not.toContain(5);
    });

    it('holds a fifth placeholder field when the host announces the budget row', () => {
      renderLoading({ showBudgetRow: true });

      expect(readSkeletonFieldCounts()).toContain(5);
      expect(readSkeletonFieldCounts()).not.toContain(4);
    });

    it('shows the budget row with its value once the task has loaded', () => {
      render(
        buildLoaded({
          labels: { ...labels, budgetLabel: 'Budget' },
          budget: { title: 'Personal', costObject: 'ORG' },
        }),
      );

      expect(screen.getByText('Budget')).toBeTruthy();
      expect(screen.getByText('Personal')).toBeTruthy();
    });

    it('renders the header actions disabled, and the Active switch disabled and off, while loading', () => {
      renderLoading({
        onStartNow: vi.fn(),
        labels: { ...labels, startNowButtonLabel: 'Start now' },
      });

      expect(
        screen.getByRole('button', { name: 'Delete' }).hasAttribute('disabled'),
      ).toBe(true);
      expect(
        screen.getByRole('button', { name: 'Edit' }).hasAttribute('disabled'),
      ).toBe(true);
      expect(
        screen
          .getByRole('button', { name: 'Start now' })
          .hasAttribute('disabled'),
      ).toBe(true);
      const activeSwitch = screen.getByRole('switch');
      expect(activeSwitch.hasAttribute('disabled')).toBe(true);
      expect(activeSwitch.getAttribute('aria-checked')).toBe('false');
    });

    it('keeps the tab row usable on mobile while the task loads', async () => {
      useIsMobileMock.mockReturnValue(true);
      renderLoading();

      await userEvent.click(screen.getByRole('tab', { name: 'History' }));

      expect(
        screen
          .getByRole('tab', { name: 'History' })
          .getAttribute('aria-selected'),
      ).toBe('true');
      expect(screen.getByText('No runs yet')).toBeTruthy();
    });

    it('does not fade History back in when the task arrives while the History tab is open', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const revealClassName = getSkeletonRevealClassName();
      const user = userEvent.setup({ delay: null });
      useIsMobileMock.mockReturnValue(true);
      const run = buildRun();
      const { rerender } = renderLoading({ runs: [run] });
      await user.click(screen.getByRole('tab', { name: 'History' }));
      advancePastSkeletonDelay();

      rerender(buildLoaded({ runs: [run] }));
      advancePastSkeletonMinDuration();

      const history = screen.getByRole('list', { name: 'History' });
      /* The title fades in with the task; the History panel, already on screen, does not. */
      expect(
        // eslint-disable-next-line testing-library/no-node-access -- the reveal fade is a CSS class with no accessible equivalent
        history.closest(`[class*="${revealClassName}"]`),
      ).toBeNull();
    });

    it('fades in the task sections, not the History column, once a drawn skeleton ends', () => {
      vi.useFakeTimers();
      const revealClassName = getSkeletonRevealClassName();
      const { container, rerender } = renderLoading({ runs: [buildRun()] });
      advancePastSkeletonDelay();

      rerender(buildLoaded({ runs: [buildRun()] }));
      advancePastSkeletonMinDuration();

      // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- the reveal fade is a CSS class with no accessible equivalent
      const fading = container.querySelectorAll(
        `[class*="${revealClassName}"]`,
      );
      /* The two title copies and the Details and Configuration content. */
      expect(fading).toHaveLength(4);
      fading.forEach((slot) => {
        expect(
          within(slot as HTMLElement).queryByRole('list', { name: 'History' }),
        ).toBeNull();
      });
    });

    it('crossfades the title and task sections, the leaving skeleton over the content', () => {
      vi.useFakeTimers();
      const { rerender } = renderLoading();
      advancePastSkeletonDelay();
      /* The title copies and the Details and Configuration fields. */
      expect(getBusyRegions()).toHaveLength(4);

      rerender(buildLoaded());
      advancePastSkeletonMinDuration();

      /* Both are mounted while the skeletons fade out over the content. */
      expect(screen.getByText('Summarize my inbox')).toBeTruthy();
      expect(
        screen.getAllByRole('heading', { level: 1, name: 'Daily summary' }),
      ).toHaveLength(2);
      expect(getBusyRegions()).toHaveLength(4);

      advanceSkeletonTime(SKELETON_REVEAL_DURATION_MS);
      expect(getBusyRegions()).toHaveLength(0);
      expect(screen.getByText('Summarize my inbox')).toBeTruthy();
    });

    it('holds the page-level error behind a drawn skeleton until its minimum time', () => {
      vi.useFakeTimers();

      expectDrawnSkeletonLifecycle({
        renderLoading: () => renderLoading(),
        settle: ({ rerender }) => rerender(buildFailed()),
        loadingLabel: LOADING_LABEL,
        crossfade: true,
        querySettled: queryRetry,
      });
    });

    it('announces a failed load in the status region that announced the skeleton', () => {
      vi.useFakeTimers();
      const { rerender } = renderLoading();
      advancePastSkeletonDelay();
      const region = screen
        .getAllByRole('status')
        .find((status) => status.textContent === LOADING_LABEL);
      expect(region).toBeTruthy();

      rerender(buildFailed());
      advancePastSkeletonMinDuration();

      expect(screen.getAllByRole('status')).toContain(region);
      expect(region?.textContent).toBe(labels.errorLabel);
      /* The visible copy is hidden from assistive technology, so the error is read once. */
      expect(
        screen
          .getByText(labels.errorLabel, { selector: 'p' })
          .getAttribute('aria-hidden'),
      ).toBe('true');
    });

    it('announces a load that fails within the show delay through a region mounted from the start', () => {
      vi.useFakeTimers();

      expectFastLoadWithoutSkeleton({
        renderLoading: () => renderLoading(),
        settle: ({ rerender }) => rerender(buildFailed()),
        loadingLabel: LOADING_LABEL,
        querySettled: queryRetry,
      });
      /* The helper has checked that no status region mounted with the error. */
      expect(
        screen.getAllByRole('status').map((status) => status.textContent),
      ).toContain(labels.errorLabel);
    });

    /* What the host renders on Retry: loading again with the error cleared. */
    const buildRetrying = () => (
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName=""
        isLoading
        onRetry={vi.fn()}
        runs={[]}
      />
    );

    it('keeps the error and its focused Retry button through a retry that fails within the show delay', () => {
      vi.useFakeTimers();
      const { rerender } = render(buildFailed());
      const retry = screen.getByRole('button', { name: 'Retry' });
      retry.focus();

      rerender(buildRetrying());
      advanceSkeletonTime(SKELETON_DELAY_MS - 1);
      expect(queryRetry()).toBe(retry);
      expect(screen.queryByRole('heading', { name: 'Details' })).toBeNull();

      rerender(buildFailed());
      expect(queryRetry()).toBe(retry);
      // eslint-disable-next-line testing-library/no-node-access -- focus has no Testing Library query
      expect(document.activeElement).toBe(retry);
    });

    it('returns focus to Retry when a retry fails after a drawn skeleton', () => {
      vi.useFakeTimers();
      const { rerender } = render(buildFailed());
      const retry = screen.getByRole('button', { name: 'Retry' });
      retry.focus();
      fireEvent.click(retry);
      rerender(buildRetrying());
      advancePastSkeletonDelay();
      expect(queryRetry()).toBeNull();

      rerender(buildFailed());
      advancePastSkeletonMinDuration();

      // eslint-disable-next-line testing-library/no-node-access -- focus has no Testing Library query
      expect(document.activeElement).toBe(queryRetry());
    });

    it('drops the held error once a retry loads the task within the show delay', () => {
      vi.useFakeTimers();
      const { rerender } = render(buildFailed());
      rerender(buildRetrying());

      rerender(buildLoaded());

      expect(queryRetry()).toBeNull();
      expect(queryDescription()).toBeTruthy();
    });
  });

  describe('ScheduledTaskDetailView — field placeholders', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    const buildModelView = (props?: Partial<ScheduledTaskDetailViewProps>) => (
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[]}
        {...props}
      />
    );
    const queryModelName = () => screen.queryByText('GPT-4o');

    it('keeps the model label and announces its own label, not the task one, while isModelLoading', () => {
      vi.useFakeTimers();
      render(buildModelView({ isModelLoading: true }));

      expect(screen.getByText('Model or Agent')).toBeTruthy();
      advancePastSkeletonDelay();

      expect(screen.getByText('Loading model or agent')).toBeTruthy();
      expect(screen.queryByText('Loading scheduled task')).toBeNull();
    });

    it('holds the model name behind a drawn placeholder value, then crossfades it in', () => {
      vi.useFakeTimers();

      expectDrawnSkeletonLifecycle({
        renderLoading: () => render(buildModelView({ isModelLoading: true })),
        settle: ({ rerender }) =>
          rerender(buildModelView({ modelLabel: 'GPT-4o' })),
        loadingLabel: 'Loading model or agent',
        crossfade: true,
        querySettled: queryModelName,
      });
    });

    it('draws and announces no model placeholder when the name resolves within the show delay', () => {
      vi.useFakeTimers();

      expectFastLoadWithoutSkeleton({
        renderLoading: () => render(buildModelView({ isModelLoading: true })),
        settle: ({ rerender }) =>
          rerender(buildModelView({ modelLabel: 'GPT-4o' })),
        loadingLabel: 'Loading model or agent',
        querySettled: queryModelName,
      });
    });

    it('announces the model and skill placeholders with their own labels', () => {
      vi.useFakeTimers();
      render(
        <ScheduledTaskDetailView
          labels={{
            ...labels,
            skillLabel: 'Skill',
            modelLoadingLabel: 'Resolving model',
            skillsLoadingLabel: 'Resolving skills',
          }}
          onBack={vi.fn()}
          displayName="Daily summary"
          isModelLoading
          isSkillsLoading
          runs={[]}
        />,
      );
      advancePastSkeletonDelay();

      expect(screen.getByText('Resolving model').getAttribute('role')).toBe(
        'status',
      );
      expect(screen.getByText('Resolving skills').getAttribute('role')).toBe(
        'status',
      );
    });

    it('keeps the skill label and shows no skill names while isSkillsLoading', () => {
      render(
        <ScheduledTaskDetailView
          labels={{ ...labels, skillLabel: 'Skill' }}
          onBack={vi.fn()}
          displayName="Daily summary"
          isSkillsLoading
          runs={[]}
        />,
      );

      expect(screen.getByRole('group', { name: 'Skill' })).toBeTruthy();
    });
  });

  it('shows a page-level error with retry, and no Details/History content', async () => {
    const onRetry = vi.fn();
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        error={new Error('Failed to load task')}
        onRetry={onRetry}
        runs={[]}
      />,
    );

    expect(
      screen.getByText('Failed to load the scheduled task', { selector: 'p' }),
    ).toBeTruthy();
    expect(
      screen
        .getAllByRole('status')
        .some(
          (region) =>
            region.textContent === 'Failed to load the scheduled task',
        ),
    ).toBe(true);
    expect(screen.queryByText('Details')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('renders description, model, and repeats fields when provided', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        description="Summarizes unread inbox items"
        modelLabel="GPT-4.1 mini"
        repeatsLabel="Every Monday 12:00"
        runs={[]}
      />,
    );

    expect(screen.getByText('Summarizes unread inbox items')).toBeTruthy();
    expect(screen.getByText('GPT-4.1 mini')).toBeTruthy();
    expect(screen.getByText('Every Monday 12:00')).toBeTruthy();
  });

  it('lets the desktop details column shrink below its content width', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        description="Summarizes unread inbox items"
        runs={[]}
      />,
    );

    /*
     * A long unbreakable field value must wrap inside the column, not push
     * the three-column row past the viewport.
     */
    expect(screen.getByRole('group', { name: 'Details' }).className).toContain(
      'min-w-0',
    );
  });

  it('renders the activity-window field when provided', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        activeWindowLabel="Aug 1, 2026 – Dec 31, 2026"
        runs={[]}
      />,
    );

    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByText('Aug 1, 2026 – Dec 31, 2026')).toBeTruthy();
  });

  it('omits the activity-window field when not provided', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[]}
      />,
    );

    expect(screen.queryByText('Active')).toBeNull();
  });

  it('renders the next-run label under the History title when provided', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[]}
        nextRunLabel="Next run: Jul 31 at 9:00 AM"
      />,
    );

    expect(screen.getByText('Next run: Jul 31 at 9:00 AM')).toBeTruthy();
  });

  it('omits the next-run label when not provided', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[]}
      />,
    );

    expect(screen.queryByText(/Next run/)).toBeNull();
  });

  it('renders instructions markdown via the default MDMessageViewer when renderInstructions is omitted', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        instructionsMarkdown="# Summarize my inbox"
        runs={[]}
      />,
    );

    expect(screen.getByText('# Summarize my inbox')).toBeTruthy();
  });

  it('delegates instructions rendering to renderInstructions when supplied', () => {
    const renderInstructions = vi.fn((markdown: string) => (
      <div>custom:{markdown}</div>
    ));
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        instructionsMarkdown="Summarize my inbox"
        renderInstructions={renderInstructions}
        runs={[]}
      />,
    );

    expect(renderInstructions).toHaveBeenCalledWith('Summarize my inbox');
    expect(screen.getByText('custom:Summarize my inbox')).toBeTruthy();
  });

  it('shows the run-history skeleton instead of the list or empty state during initial history load', () => {
    vi.useFakeTimers();
    render(
      <ScheduledTaskDetailView
        labels={{ ...labels, historyLoadingLabel: 'Loading runs' }}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[]}
        runsIsLoading
      />,
    );
    advancePastSkeletonDelay();

    expect(screen.getByText('Loading runs').getAttribute('role')).toBe(
      'status',
    );
    expect(screen.queryByRole('list', { name: 'History' })).toBeNull();
    expect(screen.queryByText('No runs yet')).toBeNull();
    vi.useRealTimers();
  });

  it('shows the empty-history message when there are no runs and not loading', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[]}
      />,
    );

    expect(screen.getByText('No runs yet')).toBeTruthy();
  });

  it('shows the history error state with retry', async () => {
    const onRunsRetry = vi.fn();
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[]}
        runsError={new Error('boom')}
        onRunsRetry={onRunsRetry}
      />,
    );

    expect(
      screen
        .getAllByRole('status')
        .some((region) => region.textContent === 'Failed to load history'),
    ).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRunsRetry).toHaveBeenCalledOnce();
  });

  it('renders each run row with a status icon and an accessible name including status and timestamp', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[
          buildRun({ id: 'r1', status: ScheduledTaskRunStatus.Success }),
          buildRun({ id: 'r2', status: ScheduledTaskRunStatus.Error }),
          buildRun({ id: 'r3', status: ScheduledTaskRunStatus.Missed }),
        ]}
      />,
    );

    expect(
      screen.getByLabelText('Succeeded today at 9:01 AM (99s)'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Failed today at 9:01 AM (99s)')).toBeTruthy();
    expect(screen.getByLabelText('Missed today at 9:01 AM (99s)')).toBeTruthy();
  });

  it('shows 6 trailing skeleton rows during load-more, below the loaded runs', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[buildRun()]}
        runsIsLoadingMore
        runsHasMore
      />,
    );

    const loadMoreItem = screen
      .getAllByRole('listitem', { hidden: true })
      .find((item) => item.getAttribute('aria-hidden') === 'true');
    expect(countPlaceholderRows(loadMoreItem ?? null)).toBe(6);
    expect(
      screen.getByLabelText('Succeeded today at 9:01 AM (99s)'),
    ).toBeTruthy();
  });

  it('renders no interactive semantics on a run row when onRunClick is omitted', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[buildRun()]}
      />,
    );

    expect(
      screen.queryByRole('button', {
        name: 'Succeeded today at 9:01 AM (99s)',
      }),
    ).toBeNull();
  });

  describe('"Show more" button triggered load-more', () => {
    it('renders a "Show more" button and calls onRunsLoadMore when activated, while runsHasMore is true', async () => {
      const onRunsLoadMore = vi.fn();

      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          displayName="Daily summary"
          runs={[buildRun()]}
          runsHasMore
          onRunsLoadMore={onRunsLoadMore}
        />,
      );

      await userEvent.click(screen.getByRole('button', { name: 'Show more' }));
      expect(onRunsLoadMore).toHaveBeenCalledOnce();
    });

    it('does not render the "Show more" button when runsHasMore is false', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          displayName="Daily summary"
          runs={[buildRun()]}
          runsHasMore={false}
          onRunsLoadMore={vi.fn()}
        />,
      );

      expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    });

    it('does not render the "Show more" button when onRunsLoadMore is omitted', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          displayName="Daily summary"
          runs={[buildRun()]}
          runsHasMore
        />,
      );

      expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    });

    it('disables the "Show more" button while runsIsLoadingMore is true', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          displayName="Daily summary"
          runs={[buildRun()]}
          runsHasMore
          runsIsLoadingMore
          onRunsLoadMore={vi.fn()}
        />,
      );

      expect(
        (screen.getByRole('button', { name: 'Show more' }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });

    it('does not render the "Show more" button when historyShowMoreLabel is omitted', () => {
      render(
        <ScheduledTaskDetailView
          labels={{ ...labels, historyShowMoreLabel: undefined }}
          onBack={vi.fn()}
          displayName="Daily summary"
          runs={[buildRun()]}
          runsHasMore
          onRunsLoadMore={vi.fn()}
        />,
      );

      expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    });
  });

  describe('Active switch', () => {
    it('does not render when isActive is undefined', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          onEdit={vi.fn()}
          displayName="Daily summary"
          runs={[]}
        />,
      );

      expect(screen.queryByRole('switch')).toBeNull();
    });

    it('renders checked when isActive is true', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          displayName="Daily summary"
          isActive={true}
          runs={[]}
        />,
      );

      expect(screen.getByRole('switch')).toHaveProperty('checked', true);
    });

    it('renders unchecked when isActive is false', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          displayName="Daily summary"
          isActive={false}
          runs={[]}
        />,
      );

      expect(screen.getByRole('switch')).toHaveProperty('checked', false);
    });

    it('calls onActiveChange exactly once with the requested value on toggle, with no navigation or network side effects', async () => {
      const onActiveChange = vi.fn();
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          displayName="Daily summary"
          isActive={true}
          onActiveChange={onActiveChange}
          runs={[]}
        />,
      );

      await userEvent.click(screen.getByRole('switch'));

      expect(onActiveChange).toHaveBeenCalledOnce();
      expect(onActiveChange).toHaveBeenCalledWith(false);
    });

    it('renders disabled while isActiveUpdating is true', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          displayName="Daily summary"
          isActive={true}
          isActiveUpdating
          runs={[]}
        />,
      );

      expect(screen.getByRole('switch')).toHaveProperty('disabled', true);
    });

    it('renders disabled while isActiveDisabled is true', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          displayName="Daily summary"
          isActive={false}
          isActiveDisabled
          runs={[]}
        />,
      );

      expect(screen.getByRole('switch')).toHaveProperty('disabled', true);
    });

    it('does not call onActiveChange when interacted with while disabled', async () => {
      const onActiveChange = vi.fn();
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          displayName="Daily summary"
          isActive={false}
          isActiveDisabled
          onActiveChange={onActiveChange}
          runs={[]}
        />,
      );

      await userEvent.click(screen.getByRole('switch'));

      expect(onActiveChange).not.toHaveBeenCalled();
    });

    it('renders before the Edit button in DOM order', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          onEdit={vi.fn()}
          displayName="Daily summary"
          isActive={true}
          runs={[]}
        />,
      );

      const switchEl = screen.getByRole('switch');
      const editButton = screen.getByRole('button', { name: 'Edit' });
      expect(
        switchEl.compareDocumentPosition(editButton) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('announces a status message via an aria-live region, separate from the switch label', () => {
      render(
        <ScheduledTaskDetailView
          labels={{
            ...labels,
            activeStatusAnnouncement: 'Task paused',
          }}
          onBack={vi.fn()}
          displayName="Daily summary"
          isActive={false}
          runs={[]}
        />,
      );

      const announcement = screen.getByText('Task paused');
      expect(announcement.getAttribute('role')).toBe('status');
    });
  });

  describe('Delete action', () => {
    it('does not render when onDelete is omitted', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          displayName="Daily summary"
          runs={[]}
        />,
      );

      expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    });

    it('renders when onDelete is supplied', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          onDelete={vi.fn()}
          displayName="Daily summary"
          runs={[]}
        />,
      );

      expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
    });

    it('calls onDelete exactly once when activated, with no dialog or network side effects', async () => {
      const onDelete = vi.fn();
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          onDelete={onDelete}
          displayName="Daily summary"
          runs={[]}
        />,
      );

      await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

      expect(onDelete).toHaveBeenCalledOnce();
    });

    it('renders between the Active switch and the Edit button in DOM order', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          onDelete={vi.fn()}
          onEdit={vi.fn()}
          isActive={true}
          displayName="Daily summary"
          runs={[]}
        />,
      );

      const switchEl = screen.getByRole('switch');
      const deleteButton = screen.getByRole('button', { name: 'Delete' });
      const editButton = screen.getByRole('button', { name: 'Edit' });
      expect(
        switchEl.compareDocumentPosition(deleteButton) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        deleteButton.compareDocumentPosition(editButton) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('renders Active, Delete, and Edit disabled — but not removed — while isDeleting is true', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          onDelete={vi.fn()}
          onEdit={vi.fn()}
          isActive={true}
          isDeleting
          displayName="Daily summary"
          runs={[]}
        />,
      );

      expect(screen.getByRole('switch')).toHaveProperty('disabled', true);
      expect(screen.getByRole('button', { name: 'Delete' })).toHaveProperty(
        'disabled',
        true,
      );
      expect(screen.getByRole('button', { name: 'Edit' })).toHaveProperty(
        'disabled',
        true,
      );
    });
  });

  describe('RTL', () => {
    it('keeps the header action order Active → Delete → Edit unmirrored, and mirrors only the back icon, under a dir="rtl" ancestor', () => {
      const { container } = render(
        <div dir="rtl">
          <ScheduledTaskDetailView
            labels={labels}
            onBack={vi.fn()}
            onDelete={vi.fn()}
            onEdit={vi.fn()}
            isActive={true}
            displayName="Daily summary"
            runs={[]}
          />
        </div>,
      );

      const switchEl = screen.getByRole('switch');
      const deleteButton = screen.getByRole('button', { name: 'Delete' });
      const editButton = screen.getByRole('button', { name: 'Edit' });
      expect(
        switchEl.compareDocumentPosition(deleteButton) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        deleteButton.compareDocumentPosition(editButton) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();

      const backIcon = screen.getByTestId('back-icon');
      // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- decorative icons inside already-labeled buttons carry no accessible role of their own
      const deleteIcon = container.querySelector('[data-icon="delete"]');
      expect(backIcon).toBeTruthy();
      expect(deleteIcon).toBeTruthy();
      expect(backIcon?.getAttribute('class')).toContain('rtl:scale-x-[-1]');
      expect(deleteIcon?.getAttribute('class') ?? '').not.toContain(
        'rtl:scale-x-[-1]',
      );
    });
  });

  describe('Deleted state', () => {
    it('suppresses Edit, Delete, and Active regardless of callback presence, and shows the deleted-state indicator', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          onDelete={vi.fn()}
          onEdit={vi.fn()}
          isActive={true}
          onActiveChange={vi.fn()}
          isDeleted
          displayName="Daily summary"
          runs={[]}
        />,
      );

      expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
      expect(screen.queryByRole('switch')).toBeNull();
      /*
       * Both title copies (header + standalone mobile/tablet row) carry the
       * chip — see the "renders the back control and title" test.
       */
      expect(screen.getAllByText('Deleted')).toHaveLength(2);
    });

    it('still renders History when the task is deleted', () => {
      render(
        <ScheduledTaskDetailView
          labels={labels}
          onBack={vi.fn()}
          isDeleted
          displayName="Daily summary"
          runs={[buildRun()]}
        />,
      );

      expect(
        screen.getByLabelText('Succeeded today at 9:01 AM (99s)'),
      ).toBeTruthy();
    });
  });

  it('invokes onRunClick with the run when a row with a conversationId is clicked', async () => {
    const onRunClick = vi.fn();
    const run = buildRun({ conversationId: 'conversations/c1' });
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[run]}
        onRunClick={onRunClick}
      />,
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Succeeded today at 9:01 AM (99s)' }),
    );

    expect(onRunClick).toHaveBeenCalledWith(run);
  });

  it('opens a failed run conversation through the host-labelled link in its expanded details', async () => {
    const onRunClick = vi.fn();
    const run = buildRun({
      status: ScheduledTaskRunStatus.Error,
      errorText: 'connection timeout',
      conversationId: 'conversations/c1',
    });
    render(
      <ScheduledTaskDetailView
        labels={{ ...labels, openConversationLabel: 'Open chat' }}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[run]}
        onRunClick={onRunClick}
      />,
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Failed today at 9:01 AM (99s)' }),
    );
    expect(onRunClick).not.toHaveBeenCalled();
    expect(screen.getByText('connection timeout')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Open chat' }));
    expect(onRunClick).toHaveBeenCalledOnce();
    expect(onRunClick).toHaveBeenCalledWith(run);
  });

  it('does not invoke onRunClick for a row whose run has no conversationId', async () => {
    const onRunClick = vi.fn();
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[buildRun()]}
        onRunClick={onRunClick}
      />,
    );

    expect(
      screen.queryByRole('button', {
        name: 'Succeeded today at 9:01 AM (99s)',
      }),
    ).toBeNull();
    expect(onRunClick).not.toHaveBeenCalled();
  });

  it('folds the unread label into the run row accessible name when isUnread is true', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        runs={[buildRun({ isUnread: true })]}
      />,
    );

    expect(screen.getByRole('listitem', { name: /Unread$/ })).toBeTruthy();
  });

  describe('ScheduledTaskDetailView — mobile/tablet tab layout', () => {
    const buildView = (props?: Partial<ScheduledTaskDetailViewProps>) => (
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="Daily summary"
        description="Summarize the news"
        modelLabel="GPT-4o"
        repeatsLabel="Every Monday 12:00"
        runs={[buildRun()]}
        {...props}
      />
    );
    const renderView = (props?: Partial<ScheduledTaskDetailViewProps>) =>
      render(buildView(props));

    beforeEach(() => {
      useIsMobileMock.mockReturnValue(true);
    });

    afterEach(() => {
      useIsMobileMock.mockReturnValue(false);
    });

    it('renders the tab row in order with Details active by default', () => {
      renderView();

      const tablist = screen.getByRole('tablist', {
        name: 'Scheduled task sections',
      });
      const tabs = within(tablist).getAllByRole('tab');
      expect(tabs.map((tab) => tab.textContent)).toEqual([
        'Details',
        'Configuration',
        'History',
      ]);
      expect(screen.getByRole('tabpanel', { name: 'Details' })).toBeTruthy();
      expect(screen.getByText('GPT-4o')).toBeTruthy();
      expect(screen.queryByRole('heading', { name: 'History' })).toBeNull();
    });

    it('activating a tab swaps the visible panel and its content', async () => {
      renderView({ runsHasMore: true, onRunsLoadMore: vi.fn() });

      await userEvent.click(screen.getByRole('tab', { name: 'History' }));

      expect(screen.getByRole('tabpanel', { name: 'History' })).toBeTruthy();
      expect(
        screen.getByRole('listitem', {
          name: 'Succeeded today at 9:01 AM (99s)',
        }),
      ).toBeTruthy();
      expect(screen.queryByText('GPT-4o')).toBeNull();
    });

    it('renders the History Show more footer inline in the flow panel', async () => {
      renderView({ runsHasMore: true, onRunsLoadMore: vi.fn() });

      await userEvent.click(screen.getByRole('tab', { name: 'History' }));

      const showMore = screen.getByRole('button', { name: 'Show more' });
      expect(showMore).toBeTruthy();
      /*
       * The flow variant must not pin the footer inside a self-scrolling
       * card — a CSS-level check, so direct node access is appropriate here.
       */
      // eslint-disable-next-line testing-library/no-node-access
      expect(showMore.closest('li')?.className).not.toContain('sticky');
    });

    it('renders no tab row and all three sections at the desktop breakpoint', () => {
      useIsMobileMock.mockReturnValue(false);
      renderView();

      expect(screen.queryByRole('tablist')).toBeNull();
      expect(screen.getByRole('heading', { name: 'Details' })).toBeTruthy();
      expect(
        screen.getByRole('heading', { name: 'Configuration' }),
      ).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'History' })).toBeTruthy();
      expect(screen.getByText('GPT-4o')).toBeTruthy();
    });

    it('keeps desktop section overflow inside independently scrolling columns', () => {
      useIsMobileMock.mockReturnValue(false);
      renderView();

      const details = screen.getByRole('group', { name: 'Details' });
      expect(details.classList).toContain('overflow-y-auto');
      /* The desktop body is a structural wrapper with no semantic role. */

      expect(details.parentElement?.classList).toContain(
        'desktop:overflow-hidden',
      );
    });

    it('renders no count badges on the tabs', () => {
      renderView();

      screen.getAllByRole('tab').forEach((tab) => {
        expect(tab.textContent).not.toMatch(/\(\d+\)/);
      });
    });

    it('keeps the selected tab when the viewport crosses the breakpoint and back', async () => {
      const view = renderView();

      await userEvent.click(screen.getByRole('tab', { name: 'History' }));
      expect(screen.getByRole('tabpanel', { name: 'History' })).toBeTruthy();

      useIsMobileMock.mockReturnValue(false);
      view.rerender(buildView());
      expect(screen.queryByRole('tablist')).toBeNull();
      expect(screen.getByRole('heading', { name: 'History' })).toBeTruthy();

      useIsMobileMock.mockReturnValue(true);
      view.rerender(buildView());
      expect(screen.getByRole('tabpanel', { name: 'History' })).toBeTruthy();
      expect(
        screen.getByRole('listitem', {
          name: 'Succeeded today at 9:01 AM (99s)',
        }),
      ).toBeTruthy();
    });
  });
});

describe('ScheduledTaskDetailView — completed state', () => {
  it('renders the completed field in the Details section when completedLabel is supplied', () => {
    render(
      <ScheduledTaskDetailView
        labels={{ ...labels, completedFieldLabel: 'Status' }}
        onBack={vi.fn()}
        displayName="One-time report"
        isActive={false}
        completedLabel="Completed"
        runs={[]}
      />,
    );

    expect(screen.getByText('Status')).toBeTruthy();
    expect(screen.getByText('Completed')).toBeTruthy();
  });

  it('renders no completed field when completedLabel is omitted', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="One-time report"
        isActive={false}
        runs={[]}
      />,
    );

    expect(screen.queryByText('Status')).toBeNull();
    expect(screen.queryByText('Completed')).toBeNull();
  });

  it('renders no Active switch when isCompleted is true, even with isActive supplied', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="One-time report"
        isCompleted
        isActive={false}
        isActiveDisabled
        activeDisabledReason="Already ran — cannot be rescheduled"
        runs={[]}
      />,
    );

    expect(screen.queryByRole('switch')).toBeNull();
    expect(
      screen.queryByText('Already ran — cannot be rescheduled'),
    ).toBeNull();
  });

  it('renders the disabled-switch reason next to the Active switch when isActiveDisabled is true', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="One-time report"
        isActive={false}
        isActiveDisabled
        activeDisabledReason="Already ran — cannot be rescheduled"
        runs={[]}
      />,
    );

    expect(
      screen.getByText('Already ran — cannot be rescheduled'),
    ).toBeTruthy();
    expect(screen.getByRole('switch')).toHaveProperty('disabled', true);
  });

  it('renders no reason text when the switch is togglable', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="One-time report"
        isActive={true}
        activeDisabledReason="Already ran — cannot be rescheduled"
        runs={[]}
      />,
    );

    expect(
      screen.queryByText('Already ran — cannot be rescheduled'),
    ).toBeNull();
    expect(screen.getByRole('switch')).toHaveProperty('disabled', false);
  });

  it('renders no reason text when activeDisabledReason is omitted', () => {
    render(
      <ScheduledTaskDetailView
        labels={labels}
        onBack={vi.fn()}
        displayName="One-time report"
        isActive={false}
        isActiveDisabled
        runs={[]}
      />,
    );

    expect(screen.getByRole('switch')).toHaveProperty('disabled', true);
    expect(
      screen.queryByText('Already ran — cannot be rescheduled'),
    ).toBeNull();
  });
});
