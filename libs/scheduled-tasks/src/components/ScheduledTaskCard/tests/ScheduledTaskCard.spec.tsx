import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SCHEDULED_TASKS_CLASS } from '../../../constants/public-class-names';
import {
  ScheduledTaskPresentationStatus,
  type ScheduledTaskItem,
} from '../../../models/scheduled-task-item';
import { ScheduledTaskCard } from '../ScheduledTaskCard';

const { mockUseIsMobile } = vi.hoisted(() => ({
  mockUseIsMobile: vi.fn(() => false),
}));

vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  useIsMobile: mockUseIsMobile,
}));

vi.mock('@epam/ai-dial-ui-kit', () => ({
  DIAL_KIT_ICON_STROKE: 1.5,
  CardShell: ({
    children,
    ...rest
  }: { children: ReactNode } & Record<string, unknown>) => (
    <article {...rest}>{children}</article>
  ),
  DIAL_ICON_SIZE: { SM: 16, MD: 20, LG: 24 },
  Highlight: ({
    text,
    query,
    className,
    maxLines,
  }: {
    text: string;
    query?: string;
    className?: string;
    maxLines?: number;
  }) => {
    if (!query)
      return (
        <span className={className} data-max-lines={maxLines}>
          {text}
        </span>
      );
    const index = text.toLowerCase().indexOf(query.toLowerCase());
    if (index === -1) return <span className={className}>{text}</span>;
    return (
      <span className={className}>
        {text.slice(0, index)}
        <mark>{text.slice(index, index + query.length)}</mark>
        {text.slice(index + query.length)}
      </span>
    );
  },
  FolderPath: ({
    segments,
    className,
  }: {
    segments: string[];
    className?: string;
  }) => (
    <div className={className}>
      {segments.map((segment, i) => (
        <span key={i}>{segment}</span>
      ))}
    </div>
  ),
  EllipsisTooltip: ({
    text,
    className,
  }: {
    text: ReactNode;
    className?: string;
  }) => <span className={className}>{text}</span>,
}));

vi.mock('@tabler/icons-react', () => ({
  IconPlayerPause: () => <svg data-icon="pause" />,
  IconCheck: ({ 'aria-hidden': ariaHidden }: { 'aria-hidden'?: boolean }) => (
    <svg data-icon="check" aria-hidden={ariaHidden} />
  ),
}));

const buildItem = (
  overrides?: Partial<ScheduledTaskItem>,
): ScheduledTaskItem => ({
  id: 'sched_1',
  displayName: 'Competitor Updates',
  scheduleLabel: 'Every Monday 12:00',
  ...overrides,
});

describe('ScheduledTaskCard', () => {
  it('highlights the matching substring of the title', () => {
    render(<ScheduledTaskCard item={buildItem()} searchQuery="comp" />);

    const mark = screen.getByText('Comp', { selector: 'mark' });
    expect(mark).toBeTruthy();
  });

  it('renders the schedule pill and location breadcrumb verbatim', () => {
    render(
      <ScheduledTaskCard
        item={buildItem({ locationSegments: ['Public', 'Project folder'] })}
      />,
    );

    expect(screen.getByText('Every Monday 12:00')).toBeTruthy();
    expect(screen.getByText('Public')).toBeTruthy();
    expect(screen.getByText('Project folder')).toBeTruthy();
  });

  it('renders no interactive control when onCardClick is omitted', () => {
    render(<ScheduledTaskCard item={buildItem()} />);

    expect(screen.queryByRole('button')).toBeNull();
  });

  it('renders the "new" badge when isNew is set', () => {
    render(<ScheduledTaskCard item={buildItem({ isNew: true })} />);

    expect(screen.getByText('NEW')).toBeTruthy();
  });

  it("renders the item's own badge text over the shared label", () => {
    render(
      <ScheduledTaskCard
        item={buildItem({ isNew: true, newBadgeLabel: '3 NEW' })}
        labels={{ newBadgeLabel: 'NEW' }}
      />,
    );

    expect(screen.getByText('3 NEW')).toBeTruthy();
  });

  it('renders the card with a fixed height', () => {
    render(<ScheduledTaskCard item={buildItem()} />);

    expect(screen.getByRole('article').className).toContain(
      'h-(--st-card-height,232px)',
    );
  });

  it('keeps the title on one line at desktop widths', () => {
    mockUseIsMobile.mockReturnValue(false);
    render(<ScheduledTaskCard item={buildItem()} />);

    expect(
      screen.getByText('Competitor Updates').getAttribute('data-max-lines'),
    ).toBe('1');
  });

  it('lets the title wrap to two lines at mobile widths', () => {
    mockUseIsMobile.mockReturnValue(true);
    render(<ScheduledTaskCard item={buildItem()} />);

    expect(
      screen.getByText('Competitor Updates').getAttribute('data-max-lines'),
    ).toBe('2');
    mockUseIsMobile.mockReturnValue(false);
  });

  it('clamps a long description instead of growing the card', () => {
    render(
      <ScheduledTaskCard
        item={buildItem({
          descriptionPreview: 'a'.repeat(600),
        })}
      />,
    );

    expect(screen.getByText('a'.repeat(600)).className).toContain(
      'line-clamp-3',
    );
    /*
     * A flex-grown box is taller than its clamped lines, and the lines past
     * the ellipsis would show through — the clamp needs the auto height.
     */
    expect(screen.getByText('a'.repeat(600)).className).not.toContain('flex-1');
  });

  it('renders the description as dial-small-paragraph-text by default', () => {
    render(
      <ScheduledTaskCard
        item={buildItem({ descriptionPreview: 'Daily inbox summary' })}
      />,
    );

    expect(screen.getByText('Daily inbox summary').className).toContain(
      'dial-small-paragraph-text',
    );
  });

  it('wraps an unbreakable description inside the card instead of stretching it past the grid track', () => {
    render(
      <ScheduledTaskCard
        item={buildItem({
          descriptionPreview: 'a'.repeat(600),
        })}
      />,
    );

    const description = screen.getByText('a'.repeat(600));
    expect(description.className).toContain('min-w-0');
    expect(description.className).toContain('wrap-anywhere');
    expect(screen.getByRole('article').className).toContain('min-w-0');
  });

  it('collapses whitespace in the description preview instead of preserving the author line breaks', () => {
    render(
      <ScheduledTaskCard
        item={buildItem({
          descriptionPreview: '\n\nSummarize the daily inbox\nby sender',
        })}
      />,
    );

    /*
     * The preview is the raw textarea description — preserved blank lines
     * would spend the clamp budget before any text (unlike the detail
     * view, which pre-wraps the full description). getByText matches
     * against the whitespace-collapsed text — the same collapse the card
     * applies without pre-wrap.
     */
    const description = screen.getByText('Summarize the daily inbox by sender');
    expect(description.className).not.toContain('whitespace-pre-wrap');
  });

  it('invokes onCardClick with the item id when the card body is clicked', async () => {
    const onCardClick = vi.fn();
    render(<ScheduledTaskCard item={buildItem()} onCardClick={onCardClick} />);

    await userEvent.click(
      screen.getByRole('button', { name: 'Competitor Updates' }),
    );

    expect(onCardClick).toHaveBeenCalledWith('sched_1');
  });

  it('renders a clickable card as an unroled article holding a native button', () => {
    render(<ScheduledTaskCard item={buildItem()} onCardClick={vi.fn()} />);

    // An `<article>` may not take `role="button"` (axe aria-allowed-role).
    const card = screen.getByRole('article');
    expect(card.getAttribute('role')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Competitor Updates' }).tagName,
    ).toBe('BUTTON');
  });

  it('invokes onCardClick on Enter/Space keyboard activation', async () => {
    const onCardClick = vi.fn();
    render(<ScheduledTaskCard item={buildItem()} onCardClick={onCardClick} />);

    const card = screen.getByRole('button', { name: 'Competitor Updates' });
    card.focus();
    await userEvent.keyboard('{Enter}');

    expect(onCardClick).toHaveBeenCalledWith('sched_1');
  });

  it('renders no added interactive semantics when onCardClick is omitted', () => {
    render(<ScheduledTaskCard item={buildItem()} />);

    expect(
      screen.queryByRole('button', { name: 'Competitor Updates' }),
    ).toBeNull();
    expect(screen.getByRole('article')).toBeTruthy();
  });

  it('renders the "Paused" badge instead of the schedule pill when isActive is false', () => {
    render(<ScheduledTaskCard item={buildItem({ isActive: false })} />);

    expect(screen.getByText('Paused')).toBeTruthy();
    expect(screen.queryByText('Every Monday 12:00')).toBeNull();
  });

  it('renders the schedule pill when isActive is true or omitted', () => {
    render(<ScheduledTaskCard item={buildItem({ isActive: true })} />);

    expect(screen.getByText('Every Monday 12:00')).toBeTruthy();
    expect(screen.queryByText('Paused')).toBeNull();

    render(<ScheduledTaskCard item={buildItem()} />);
    expect(screen.getAllByText('Every Monday 12:00').length).toBeGreaterThan(0);
  });

  it('gives an explicit completed status precedence over legacy isActive', () => {
    render(
      <ScheduledTaskCard
        item={buildItem({
          isActive: false,
          presentationStatus: ScheduledTaskPresentationStatus.Completed,
        })}
        labels={{ completedBadgeLabel: 'Finished' }}
      />,
    );

    expect(screen.getByText('Finished')).toBeTruthy();
    expect(screen.queryByText('Paused')).toBeNull();
  });

  it('pins the schedule pill to the bottom of the card regardless of description length', () => {
    const { container } = render(
      <ScheduledTaskCard
        item={buildItem({ locationSegments: ['Public', 'Project folder'] })}
      />,
    );

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- verifying CSS layout (the mt-auto wrapper) which carries no accessible role/text of its own
    const bottomGroup = container.querySelector('div.mt-auto');
    expect(bottomGroup).toBeTruthy();
    expect(bottomGroup?.textContent).toContain('Every Monday 12:00');
    expect(bottomGroup?.textContent).toContain('Public');
  });
});

describe('ScheduledTaskCard — public class names', () => {
  it('stamps the card whether or not it is clickable', () => {
    const { unmount } = render(<ScheduledTaskCard item={buildItem()} />);
    expect(screen.getByRole('article').classList).toContain(
      SCHEDULED_TASKS_CLASS.card,
    );
    unmount();

    render(<ScheduledTaskCard item={buildItem()} onCardClick={vi.fn()} />);
    expect(screen.getByRole('article').classList).toContain(
      SCHEDULED_TASKS_CLASS.card,
    );
  });
});

describe('ScheduledTaskCard — completed state', () => {
  it('renders the "Completed" badge instead of the schedule pill when isCompleted is true', () => {
    render(<ScheduledTaskCard item={buildItem({ isCompleted: true })} />);

    expect(screen.getByText('Completed')).toBeTruthy();
    expect(screen.queryByText('Every Monday 12:00')).toBeNull();
  });

  it('renders exactly one status element — the Completed badge wins over Paused', () => {
    render(
      <ScheduledTaskCard
        item={buildItem({ isCompleted: true, isActive: false })}
      />,
    );

    expect(screen.getByText('Completed')).toBeTruthy();
    /*
     * the badge shape, not the rounded-lg schedule pill — catches a status
     * that resolves to undefined and silently falls into the pill branch
     */
    expect(screen.getByText('Completed').className).toContain('rounded-full');
    expect(screen.queryByText('Paused')).toBeNull();
    expect(screen.queryByText('Every Monday 12:00')).toBeNull();
  });

  it('shows the check icon hidden from assistive technology, with the label as the accessible text', () => {
    const { container } = render(
      <ScheduledTaskCard item={buildItem({ isCompleted: true })} />,
    );

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- SVG carries no role; asserting the aria-hidden attribute directly
    const checkIcon = container.querySelector('svg[data-icon="check"]');
    expect(checkIcon?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('Completed')).toBeTruthy();
  });

  it('uses the completedBadgeLabel override when provided', () => {
    render(
      <ScheduledTaskCard
        item={buildItem({ isCompleted: true })}
        labels={{ completedBadgeLabel: 'Terminé' }}
      />,
    );

    expect(screen.getByText('Terminé')).toBeTruthy();
    expect(screen.queryByText('Completed')).toBeNull();
  });

  it('applies the completedBadgeClassName typography override to the badge text', () => {
    render(
      <ScheduledTaskCard
        item={buildItem({ isCompleted: true })}
        styles={{ typography: { completedBadgeClassName: 'dial-small-text' } }}
      />,
    );

    expect(screen.getByText('Completed').className).toContain(
      'dial-small-text',
    );
  });

  it('sets the --stc-completed-text CSS variable from the completedBadgeText color override', () => {
    const { container } = render(
      <ScheduledTaskCard
        item={buildItem({ isCompleted: true })}
        styles={{ colors: { completedBadgeText: '#123456' } }}
      />,
    );

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- verifying the CSS custom property on the card root, which carries no role
    const cardRoot = container.querySelector('article');
    expect(cardRoot?.getAttribute('style')).toContain(
      '--stc-completed-text: #123456',
    );
  });

  it("renders exactly today's behavior when isCompleted is false or omitted", () => {
    const { unmount } = render(
      <ScheduledTaskCard
        item={buildItem({ isCompleted: false, isActive: false })}
      />,
    );
    expect(screen.getByText('Paused')).toBeTruthy();
    expect(screen.queryByText('Completed')).toBeNull();
    unmount();

    render(<ScheduledTaskCard item={buildItem()} />);
    expect(screen.getByText('Every Monday 12:00')).toBeTruthy();
    expect(screen.queryByText('Completed')).toBeNull();
  });
});
