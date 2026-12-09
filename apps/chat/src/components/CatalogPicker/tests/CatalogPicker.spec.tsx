import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CatalogPicker from '../CatalogPicker';

/* Holds the lazy `CatalogView` chunk back until the test releases it. */
const chunk = vi.hoisted(() => {
  let release: () => void = () => undefined;
  const loaded = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { loaded, release: () => release() };
});

vi.mock('../../CatalogView/CatalogView', async () => {
  await chunk.loaded;
  return {
    default: ({
      isFallbackSkeletonDrawn,
    }: {
      isFallbackSkeletonDrawn?: boolean;
    }) => (
      <output aria-label="isFallbackSkeletonDrawn">
        {String(Boolean(isFallbackSkeletonDrawn))}
      </output>
    ),
  };
});

const flushTimers = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });

describe('CatalogPicker', () => {
  it('skips the catalog skeleton delay only on an open whose fallback skeleton was drawn', async () => {
    const view = render(<CatalogPicker isOpen onClose={vi.fn()} />);
    /* The fallback announces once it is drawn, which happens at once in an open dialog. */
    await flushTimers();
    expect(screen.getByRole('status').textContent).not.toBe('');

    await act(async () => chunk.release());

    expect(
      (await screen.findByLabelText('isFallbackSkeletonDrawn')).textContent,
    ).toBe('true');

    /* The chunk is cached now: a later open draws no fallback, so the catalog keeps its delay. */
    view.rerender(<CatalogPicker isOpen={false} onClose={vi.fn()} />);
    view.rerender(<CatalogPicker isOpen onClose={vi.fn()} />);

    expect(
      (await screen.findByLabelText('isFallbackSkeletonDrawn')).textContent,
    ).toBe('false');
  });
});
