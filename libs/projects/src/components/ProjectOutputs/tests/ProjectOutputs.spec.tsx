import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  advancePastSkeletonDelay,
  advancePastSkeletonMinDuration,
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
} from '../../../../../../tools/testing/skeleton.mjs';
import type {
  ProjectOutputItem,
  ProjectOutputsProps,
} from '../../../models/project-outputs-props';
import { ProjectOutputs } from '../ProjectOutputs';

const itemsOf = (count: number): ProjectOutputItem[] =>
  Array.from({ length: count }, (_, index) => ({
    name: `report-${index + 1}.pdf`,
    contentType: 'application/pdf',
  }));

const renderOutputs = (props: Partial<ProjectOutputsProps> = {}) => {
  const onOpenOutput = vi.fn();
  const view = render(
    <ProjectOutputs
      items={itemsOf(2)}
      onOpenOutput={onOpenOutput}
      {...props}
    />,
  );
  return { ...view, onOpenOutput };
};

const cards = () =>
  within(screen.getByRole('list')).getAllByRole('button', {
    name: /^Preview /,
  });

describe('ProjectOutputs', () => {
  it('renders only an empty live region when there are no outputs', () => {
    renderOutputs({ items: [] });

    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('holds the Outputs empty state until the loading skeleton is finished', () => {
    vi.useFakeTimers();
    const props = { items: [], onOpenOutput: vi.fn(), isEmptyStateShown: true };

    try {
      expectDrawnSkeletonLifecycle({
        renderLoading: () => render(<ProjectOutputs {...props} isLoading />),
        settle: ({ rerender }) => rerender(<ProjectOutputs {...props} />),
        loadingLabel: 'Loading outputs',
        querySettled: () => screen.queryByText('No outputs yet'),
        crossfade: true,
      });
      expect(screen.getByRole('region', { name: 'Outputs' })).toBeTruthy();
      expect(screen.getByRole('status').textContent).toContain(
        'No outputs yet',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('holds a failed Outputs read until the skeleton finishes and announces the error once', () => {
    vi.useFakeTimers();
    const props = { items: [], onOpenOutput: vi.fn(), onRetry: vi.fn() };
    const errorLabel = 'Could not load outputs';

    try {
      expectDrawnSkeletonLifecycle({
        renderLoading: () => render(<ProjectOutputs {...props} isLoading />),
        settle: ({ rerender }) =>
          rerender(<ProjectOutputs {...props} hasError />),
        loadingLabel: 'Loading outputs',
        querySettled: () => screen.queryByRole('button', { name: 'Retry' }),
        crossfade: true,
      });
      const announcement = screen.getByRole('status');
      expect(announcement.textContent).toBe(errorLabel);
      expect(screen.getAllByRole('status')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps a previous Outputs error hidden while its retry is loading', () => {
    vi.useFakeTimers();
    const props = { items: [], onOpenOutput: vi.fn(), onRetry: vi.fn() };

    try {
      expectDrawnSkeletonLifecycle({
        renderLoading: () =>
          render(<ProjectOutputs {...props} isLoading hasError />),
        settle: ({ rerender }) =>
          rerender(<ProjectOutputs {...props} hasError />),
        loadingLabel: 'Loading outputs',
        querySettled: () => screen.queryByRole('button', { name: 'Retry' }),
        crossfade: true,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows a fast Outputs failure without flashing or announcing loading', () => {
    vi.useFakeTimers();
    const props = { items: [], onOpenOutput: vi.fn(), onRetry: vi.fn() };

    try {
      expectFastLoadWithoutSkeleton({
        renderLoading: () => render(<ProjectOutputs {...props} isLoading />),
        settle: ({ rerender }) =>
          rerender(<ProjectOutputs {...props} hasError />),
        loadingLabel: 'Loading outputs',
        querySettled: () => screen.queryByRole('button', { name: 'Retry' }),
      });
      expect(screen.getByRole('status').textContent).toBe(
        'Could not load outputs',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders a section named by its Outputs heading', () => {
    renderOutputs();

    expect(
      screen.getByRole('heading', { level: 2, name: 'Outputs' }),
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Outputs' })).toBeTruthy();
    expect(cards()).toHaveLength(2);
  });

  it('shows the preview limit and a collapsed See all when more outputs exist', () => {
    renderOutputs({ items: itemsOf(9) });

    expect(cards()).toHaveLength(6);
    const seeAll = screen.getByRole('button', { name: 'See all (9)' });
    expect(seeAll.getAttribute('aria-expanded')).toBe('false');
    expect(seeAll.getAttribute('aria-controls')).toBe(
      screen.getByRole('list').id,
    );
  });

  it('expands every output in place and collapses again', async () => {
    renderOutputs({ items: itemsOf(9) });

    await userEvent.click(screen.getByRole('button', { name: 'See all (9)' }));

    expect(cards()).toHaveLength(9);
    const showLess = screen.getByRole('button', { name: 'Show less' });
    expect(showLess.getAttribute('aria-expanded')).toBe('true');

    await userEvent.click(showLess);

    expect(cards()).toHaveLength(6);
    // eslint-disable-next-line testing-library/no-node-access -- Focus has no role query.
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'See all (9)' }),
    );
  });

  it('keeps the expanded state when the outputs change', async () => {
    const { rerender, onOpenOutput } = renderOutputs({ items: itemsOf(9) });
    await userEvent.click(screen.getByRole('button', { name: 'See all (9)' }));

    rerender(
      <ProjectOutputs items={itemsOf(10)} onOpenOutput={onOpenOutput} />,
    );

    expect(cards()).toHaveLength(10);
    expect(screen.getByRole('button', { name: 'Show less' })).toBeTruthy();
  });

  it('honours a custom preview limit', () => {
    renderOutputs({ items: itemsOf(4), previewLimit: 3 });

    expect(cards()).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'See all (4)' })).toBeTruthy();
  });

  it('offers no See all when every output fits', () => {
    renderOutputs({ items: itemsOf(4) });

    expect(cards()).toHaveLength(4);
    expect(screen.queryByRole('button', { name: /See all/ })).toBeNull();
  });

  it('calls onOpenOutput with the file name when a card is activated', async () => {
    const { onOpenOutput } = renderOutputs();

    await userEvent.click(
      screen.getByRole('button', { name: 'Preview report-2.pdf' }),
    );

    expect(onOpenOutput).toHaveBeenCalledWith('report-2.pdf');
  });

  it('calls onDownloadOutput with the file name from a card download button', async () => {
    const onDownloadOutput = vi.fn();
    const { onOpenOutput } = renderOutputs({ onDownloadOutput });

    await userEvent.click(
      screen.getByRole('button', { name: 'Download report-2.pdf' }),
    );

    expect(onDownloadOutput).toHaveBeenCalledWith('report-2.pdf');
    expect(onOpenOutput).not.toHaveBeenCalled();
  });

  it('calls onDownloadOutput with the output identity, not its display name', async () => {
    const onDownloadOutput = vi.fn();
    renderOutputs({
      onDownloadOutput,
      items: [
        {
          id: 'run-2/report.pdf',
          name: 'report.pdf',
          contentType: 'application/pdf',
        },
      ],
      labels: { downloadOutputLabel: (name, id) => `Download ${id ?? name}` },
    });

    await userEvent.click(
      screen.getByRole('button', { name: 'Download run-2/report.pdf' }),
    );

    expect(onDownloadOutput).toHaveBeenCalledWith('run-2/report.pdf');
  });

  it('names the download button with the host label', () => {
    renderOutputs({
      onDownloadOutput: vi.fn(),
      labels: { downloadOutputLabel: (name) => `Save ${name}` },
    });

    expect(
      screen.getByRole('button', { name: 'Save report-1.pdf' }),
    ).toBeTruthy();
  });

  it('shows no download button without onDownloadOutput', () => {
    renderOutputs();

    expect(screen.queryByRole('button', { name: /^Download / })).toBeNull();
  });

  it('offers no rename, delete or upload action', () => {
    renderOutputs();

    expect(
      screen.queryByRole('button', { name: /rename|delete|remove|upload/i }),
    ).toBeNull();
  });

  it('opens and selects duplicate filenames by opaque identity without showing the path', async () => {
    const { onOpenOutput } = renderOutputs({
      items: [
        {
          id: 'run-1/report.pdf',
          name: 'report.pdf',
          contentType: 'application/pdf',
        },
        {
          id: 'run-2/report.pdf',
          name: 'report.pdf',
          contentType: 'application/pdf',
        },
      ],
      selectedOutputName: 'run-2/report.pdf',
      labels: { openOutputLabel: (name, id) => `Preview ${name} (${id})` },
    });
    const first = screen.getByRole('button', {
      name: 'Preview report.pdf (run-1/report.pdf)',
    });
    const second = screen.getByRole('button', {
      name: 'Preview report.pdf (run-2/report.pdf)',
    });
    expect(first.getAttribute('aria-pressed')).toBe('false');
    expect(second.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getAllByText('report')).toHaveLength(2);
    expect(screen.queryByText('run-1/report')).toBeNull();
    await userEvent.click(second);
    expect(onOpenOutput).toHaveBeenCalledWith('run-2/report.pdf');
  });

  it('retains legacy name-only selection', () => {
    renderOutputs({ selectedOutputName: 'report-2.pdf' });
    expect(
      screen
        .getByRole('button', { name: 'Preview report-2.pdf' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('does not select a path-qualified card by its display name', () => {
    renderOutputs({
      items: [
        {
          id: 'run-1/report.pdf',
          name: 'report.pdf',
          contentType: 'application/pdf',
        },
      ],
      selectedOutputName: 'report.pdf',
    });

    expect(
      screen
        .getByRole('button', { name: 'Preview report.pdf' })
        .getAttribute('aria-pressed'),
    ).toBe('false');
  });

  it('announces a failure through the live region that was mounted before it', () => {
    const { rerender } = renderOutputs({ items: [] });
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');

    rerender(
      <ProjectOutputs
        items={[]}
        hasError
        onRetry={vi.fn()}
        onOpenOutput={vi.fn()}
      />,
    );

    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('Could not load outputs');
    expect(screen.getByRole('heading', { name: 'Outputs' })).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('calls onRetry from the retry action of the error state', async () => {
    const onRetry = vi.fn();
    renderOutputs({ items: [], hasError: true, onRetry });

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('moves focus to the heading when a retry brings the outputs', async () => {
    const onOpenOutput = vi.fn();
    const { rerender } = render(
      <ProjectOutputs
        items={[]}
        hasError
        onRetry={vi.fn()}
        onOpenOutput={onOpenOutput}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    rerender(<ProjectOutputs items={itemsOf(2)} onOpenOutput={onOpenOutput} />);

    expect(screen.getByRole('heading', { name: 'Outputs' })).toHaveProperty(
      'tabIndex',
      -1,
    );
    // eslint-disable-next-line testing-library/no-node-access -- Focus has no role query.
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Outputs' }),
    );
  });

  it.each([
    { outcome: 'failure', hasError: true, changeFocus: false },
    { outcome: 'success', hasError: false, changeFocus: false },
    {
      outcome: 'failure after moving focus',
      hasError: true,
      changeFocus: true,
    },
  ])(
    'keeps retry focus through loading and $outcome',
    ({ hasError, changeFocus }) => {
      vi.useFakeTimers();
      const onRetry = vi.fn();

      try {
        const onOpenOutput = vi.fn();
        const { rerender } = render(
          <ProjectOutputs
            items={[]}
            hasError
            onRetry={onRetry}
            onOpenOutput={onOpenOutput}
          />,
          {
            wrapper: ({ children }) => (
              <>
                <button type="button">Other action</button>
                {children}
              </>
            ),
          },
        );
        const heading = screen.getByRole('heading', { name: 'Outputs' });

        const retryButton = screen.getByRole('button', { name: 'Retry' });
        act(() => retryButton.focus());
        fireEvent.click(retryButton);
        expect(onRetry).toHaveBeenCalledOnce();
        // eslint-disable-next-line testing-library/no-node-access -- The regression is keyboard focus leaving the section.
        expect(document.activeElement).toBe(heading);

        rerender(
          <ProjectOutputs
            items={[]}
            isLoading
            hasError
            onRetry={onRetry}
            onOpenOutput={onOpenOutput}
          />,
        );
        advancePastSkeletonDelay();
        expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
        // eslint-disable-next-line testing-library/no-node-access -- The persistent heading must hold focus during loading.
        expect(document.activeElement).toBe(heading);

        const otherAction = screen.getByRole('button', {
          name: 'Other action',
        });
        if (changeFocus) act(() => otherAction.focus());

        rerender(
          <ProjectOutputs
            items={hasError ? [] : itemsOf(1)}
            hasError={hasError}
            onRetry={onRetry}
            onOpenOutput={onOpenOutput}
          />,
        );
        advancePastSkeletonMinDuration();

        const retryTarget = hasError
          ? screen.getByRole('button', { name: 'Retry' })
          : heading;
        const expectedFocus = changeFocus ? otherAction : retryTarget;
        // eslint-disable-next-line testing-library/no-node-access -- A failed retry must return focus to its replacement Retry button.
        expect(document.activeElement).toBe(expectedFocus);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('does not move focus when the outputs change without a retry', () => {
    const onOpenOutput = vi.fn();
    const { rerender } = render(
      <ProjectOutputs items={itemsOf(1)} onOpenOutput={onOpenOutput} />,
    );

    rerender(<ProjectOutputs items={itemsOf(2)} onOpenOutput={onOpenOutput} />);

    // eslint-disable-next-line testing-library/no-node-access -- Focus has no role query.
    expect(document.activeElement).toBe(document.body);
  });

  it('applies the host labels', () => {
    renderOutputs({
      items: itemsOf(7),
      labels: {
        title: 'Ergebnisse',
        seeAllLabel: (count) => `Alle ${count}`,
        openOutputLabel: (name) => `Öffnen ${name}`,
      },
    });

    expect(screen.getByRole('heading', { name: 'Ergebnisse' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Alle 7' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Öffnen report-1.pdf' }),
    ).toBeTruthy();
  });

  it('scrolls the collapsed row inside its column and wraps once expanded', async () => {
    renderOutputs({ items: itemsOf(9) });
    const list = screen.getByRole('list');

    expect(list.className).toContain('overflow-x-auto');
    expect(list.className).toContain('flex-nowrap');
    expect(list.className).toContain('min-w-0');

    await userEvent.click(screen.getByRole('button', { name: 'See all (9)' }));

    expect(screen.getByRole('list').className).toContain('flex-wrap');
  });

  it('uses only logical direction classes under RTL', () => {
    const { container } = render(
      <div dir="rtl">
        <ProjectOutputs items={itemsOf(9)} onOpenOutput={vi.fn()} />
      </div>,
    );

    /* The class names are the assertion; no role query reaches them. */
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    const classNames = Array.from(container.querySelectorAll('[class]'))
      .map((element) => element.getAttribute('class') ?? '')
      .join(' ');
    expect(classNames).not.toMatch(
      /(^|\s)(ml|mr|pl|pr|left|right)-|text-(left|right)(\s|$)/,
    );
  });

  it('merges styles.listClassName over the default layout of the list', () => {
    renderOutputs({ styles: { listClassName: 'grid grid-cols-3' } });

    const list = screen.getByRole('list');
    const classes = list.className.split(' ');
    expect(classes).toContain('grid');
    expect(classes).toContain('grid-cols-3');
    expect(classes).not.toContain('flex');
  });

  it('keeps the flex row and adds no grid class without styles.listClassName', async () => {
    renderOutputs({ items: itemsOf(9) });

    expect(screen.getByRole('list').className.split(' ')).toContain('flex');
    expect(screen.getByRole('list').className.split(' ')).not.toContain('grid');

    await userEvent.click(screen.getByRole('button', { name: 'See all (9)' }));

    expect(screen.getByRole('list').className.split(' ')).toContain('flex');
    expect(screen.getByRole('list').className.split(' ')).not.toContain('grid');
  });

  it('applies styles.listClassName both collapsed and expanded', async () => {
    renderOutputs({
      items: itemsOf(9),
      styles: { listClassName: 'grid grid-cols-3' },
    });

    const collapsed = screen.getByRole('list').className.split(' ');
    expect(collapsed).toContain('grid');
    expect(collapsed).toContain('grid-cols-3');
    expect(collapsed).not.toContain('flex');

    await userEvent.click(screen.getByRole('button', { name: 'See all (9)' }));

    const expanded = screen.getByRole('list').className.split(' ');
    expect(expanded).toContain('grid');
    expect(expanded).toContain('grid-cols-3');
    expect(expanded).not.toContain('flex');
  });
});
