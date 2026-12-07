import { SKELETON_BAR_WIDTHS } from '@epam/ai-dial-ui-kit';
import { render, screen } from '@testing-library/react';
import { type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ScheduledTaskCardSkeleton } from '../ScheduledTaskCardSkeleton';

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-ui-kit')>()),
  CardShell: ({
    children,
    ...rest
  }: { children: ReactNode } & Record<string, unknown>) => (
    <article {...rest}>{children}</article>
  ),
  Skeleton: ({
    color,
    tone,
    width,
  }: {
    color?: string;
    tone?: string;
    width?: string | number;
  }) => (
    <div
      data-skeleton
      data-color={color}
      data-tone={tone}
      data-width={String(width)}
    />
  ),
}));

/* The bars are plain decorative divs with no accessible role or text; the mocked `Skeleton` marks them. */
const getBars = () => document.querySelectorAll('[data-skeleton]'); // eslint-disable-line testing-library/no-node-access

describe('ScheduledTaskCardSkeleton', () => {
  it('renders as an aria-hidden card', () => {
    render(<ScheduledTaskCardSkeleton />);

    const article = screen.getByRole('article', { hidden: true });
    expect(article.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws a title bar, a two-line description and a status bar', () => {
    render(<ScheduledTaskCardSkeleton />);

    expect(getBars()).toHaveLength(4);
  });

  it('takes every bar colour from a kit tone, never a colour override', () => {
    render(<ScheduledTaskCardSkeleton />);

    getBars().forEach((bar) => {
      expect(bar.getAttribute('data-tone')).toBeTruthy();
      expect(bar.getAttribute('data-color')).toBeNull();
    });
  });

  it('cycles the title bar width through the kit rhythm by card index', () => {
    render(
      <ScheduledTaskCardSkeleton index={SKELETON_BAR_WIDTHS.length + 1} />,
    );

    expect(getBars()[0].getAttribute('data-width')).toBe(
      SKELETON_BAR_WIDTHS[1],
    );
  });
});
