import {
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  SKELETON_SHORT_BAR_WIDTH,
  Skeleton,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import { render, screen } from '@testing-library/react';
import { type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ScheduledTaskCardSkeleton } from '../ScheduledTaskCardSkeleton';

/* The real kit `Skeleton` draws the bars; only the card frame is simplified. */
vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-ui-kit')>()),
  CardShell: ({
    children,
    ...rest
  }: { children: ReactNode } & Record<string, unknown>) => (
    <article {...rest}>{children}</article>
  ),
}));

/*
 * The kit paints a tone with a class of its own. Read that class from a kit
 * bar, as the one a toned bar has and an untoned bar lacks, so the spec names
 * no kit utility.
 */
const getToneClassName = (tone: SkeletonTone): string => {
  const { container, unmount } = render(
    <>
      <Skeleton variant={SkeletonVariant.Text} tone={tone} active={false} />
      <Skeleton variant={SkeletonVariant.Text} active={false} />
    </>,
  );
  // eslint-disable-next-line testing-library/no-node-access -- the reference bars have no role or text
  const [toned, untoned] = Array.from(container.children);
  const toneClassName = Array.from(toned.classList).find(
    (className) => !untoned.classList.contains(className),
  );
  unmount();
  return toneClassName ?? '';
};

/* The bars are decorative divs with no role or text; each carries the kit bar height as an inline style. */
const getBars = () =>
  Array.from(
    screen
      .getByRole('article', { hidden: true })
      // eslint-disable-next-line testing-library/no-node-access -- see above
      .querySelectorAll<HTMLElement>(
        `[style*="height: ${SKELETON_BAR_HEIGHT}px"]`,
      ),
  );

describe('ScheduledTaskCardSkeleton', () => {
  it('renders as an aria-hidden card', () => {
    render(<ScheduledTaskCardSkeleton />);

    const article = screen.getByRole('article', { hidden: true });
    expect(article.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws a title bar, a two-line description and a short status bar', () => {
    render(<ScheduledTaskCardSkeleton />);

    expect(getBars().map((bar) => bar.style.width)).toEqual([
      SKELETON_BAR_WIDTHS[0],
      SKELETON_BAR_WIDTHS[2],
      SKELETON_BAR_WIDTHS[1],
      `${SKELETON_SHORT_BAR_WIDTH}px`,
    ]);
  });

  it('draws the title in the dark tone and the description and status in the light tone, never a colour override', () => {
    const sunkenClassName = getToneClassName(SkeletonTone.Sunken);
    const baseClassName = getToneClassName(SkeletonTone.Base);
    render(<ScheduledTaskCardSkeleton />);

    const [title, ...secondary] = getBars();
    expect(title.classList.contains(sunkenClassName)).toBe(true);
    secondary.forEach((bar) => {
      expect(bar.classList.contains(baseClassName)).toBe(true);
    });
    getBars().forEach((bar) => {
      expect(bar.style.backgroundColor).toBe('');
    });
  });

  it('cycles the title bar width through the kit rhythm by card index', () => {
    render(
      <ScheduledTaskCardSkeleton index={SKELETON_BAR_WIDTHS.length + 1} />,
    );

    expect(getBars()[0].style.width).toBe(SKELETON_BAR_WIDTHS[1]);
  });
});
