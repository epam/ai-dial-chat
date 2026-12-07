import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lazy, useMemo, useState, type FC } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { LazyContentBoundary } from '../LazyContentBoundary';

interface TestHarnessProps {
  factory: () => Promise<{ default: FC }>;
  hasExternalStatus?: boolean;
  onError?: () => void;
}

/*
 * `lazy()` calls its factory at most once and caches a rejected promise
 * forever, so recreating the `lazy()` reference (not just resetting the
 * error boundary) is the only way a retry can genuinely re-attempt the
 * import. This harness mirrors how `AttachmentCanvasBody`/`CodeContent`
 * recreate their `lazy()` reference from a `retryKey`-keyed `useMemo`.
 */
const TestHarness: FC<TestHarnessProps> = ({
  factory,
  hasExternalStatus,
  onError,
}) => {
  const [retryKey, setRetryKey] = useState(0);
  const LazyChild = useMemo(() => lazy(factory), [retryKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const handleRetry = () => setRetryKey((key) => key + 1);

  return (
    <LazyContentBoundary
      retryKey={retryKey}
      onRetry={handleRetry}
      hasExternalStatus={hasExternalStatus}
      onError={onError}
      labels={{
        loadingLabel: 'Loading…',
        errorLabel: 'Failed to load content',
        retryLabel: 'Retry',
      }}
    >
      <LazyChild />
    </LazyContentBoundary>
  );
};

describe('LazyContentBoundary', () => {
  it('announces the pending import through its one always-mounted status region', () => {
    const neverResolves = () => new Promise<{ default: FC }>(() => undefined);
    render(<TestHarness factory={neverResolves} />);

    /* The spinner is hidden, so the boundary's region is the only one read. */
    expect(screen.getByRole('status').textContent).toBe('Loading…');
  });

  it('announces the failure through the region that announced the pending import, with a retry control', async () => {
    const factory = vi.fn(() => Promise.reject(new Error('boom')));
    render(<TestHarness factory={factory} />);
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('Loading…');

    await screen.findByRole('button', { name: 'Retry' });
    expect(region.isConnected).toBe(true);
    expect(region.textContent).toBe('Failed to load content');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('re-attempts the import on retry instead of replaying the cached rejection, and renders the real content once it succeeds', async () => {
    const factory = vi
      .fn<() => Promise<{ default: FC }>>()
      .mockImplementationOnce(() => Promise.reject(new Error('boom')))
      .mockImplementation(() =>
        Promise.resolve({ default: () => <div>Loaded content</div> }),
      );
    render(<TestHarness factory={factory} />);

    await screen.findByRole('button', { name: 'Retry' });
    expect(factory).toHaveBeenCalledOnce();

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Loaded content')).toBeTruthy();
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it('draws and announces nothing when the caller owns the status, and reports a failed import for the caller to announce', async () => {
    const onError = vi.fn();
    const factory = vi.fn(() => Promise.reject(new Error('boom')));
    render(
      <TestHarness factory={factory} hasExternalStatus onError={onError} />,
    );

    expect(screen.queryByRole('status')).toBeNull();

    await screen.findByRole('button', { name: 'Retry' });
    expect(onError).toHaveBeenCalledOnce();
    /* The caller's region carries the failure; the drawn message is not read a second time. */
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Failed to load content')).toBeTruthy();
    expect(
      screen.queryByText('Failed to load content', { ignore: '[aria-hidden]' }),
    ).toBeNull();
  });
});
