import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ResourceConsentOrigin,
  type SigninConsentRow as ConsentRow,
} from '../../../models/signin-interrupt-dialog';
import { SigninConsentRow } from '../SigninConsentRow';

const row: ConsentRow = {
  id: 'application',
  displayName: 'Research assistant',
  applicationId: 'applications/public/research__1.0',
  origin: ResourceConsentOrigin.Published,
  isReadOnly: false,
  hasAdminRights: false,
  isLoading: false,
  isProcessing: false,
  isReportRetry: false,
};
const renderRow = (overrides: Partial<ConsentRow> = {}) => {
  const callbacks = {
    onAllowConsent: vi.fn(),
    onRefuseConsent: vi.fn(),
    onRetryConsentLoad: vi.fn(),
    onRetryConsentReport: vi.fn(),
  };
  return {
    ...render(
      <SigninConsentRow row={{ ...row, ...overrides }} {...callbacks} />,
    ),
    callbacks,
  };
};

const loadingLabel = `Loading access details for ${row.displayName}`;

const advanceTime = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

/* `SkeletonShimmer` marks its container `aria-busy`; the container has no role or name of its own. */
const queryBusyRegion = () =>
  // eslint-disable-next-line testing-library/no-node-access
  document.body.querySelector('[aria-busy="true"]');

const findAnnouncingRegion = () =>
  screen
    .queryAllByRole('status')
    .find((region) => (region.textContent ?? '').trim() === loadingLabel) ??
  null;

/* The reveal class the kit hands out once a drawn skeleton settles. */
const getSkeletonRevealClassName = () => {
  const view = renderHook(({ isLoading }) => useSkeletonTiming(isLoading), {
    initialProps: { isLoading: true },
  });
  advanceTime(SKELETON_DELAY_MS);
  view.rerender({ isLoading: false });
  advanceTime(SKELETON_MIN_DURATION_MS);
  const { contentClassName } = view.result.current;
  view.unmount();
  expect(contentClassName).toBeTruthy();
  return contentClassName;
};

describe('SigninConsentRow', () => {
  afterEach(() => vi.useRealTimers());

  it.each([
    [ResourceConsentOrigin.Own, 'Your application'],
    [ResourceConsentOrigin.Published, 'Published application'],
    [ResourceConsentOrigin.Administrators, 'From administrators'],
    [ResourceConsentOrigin.Shared, 'Shared application'],
  ])('shows the full identity and %s origin', (origin, originLabel) => {
    renderRow({ origin });
    const group = screen.getByRole('group', { name: row.displayName });
    expect(within(group).getByText(row.applicationId)).toBeTruthy();
    expect(within(group).getByText(originLabel)).toBeTruthy();
  });

  it('shows read-only and administrator qualifiers', () => {
    renderRow({ isReadOnly: true, hasAdminRights: true });
    expect(screen.getByText('Read only')).toBeTruthy();
    expect(screen.getByText('Including administrator rights')).toBeTruthy();
  });

  it('allows or refuses the displayed application', () => {
    const { callbacks } = renderRow();
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(callbacks.onAllowConsent).toHaveBeenCalledWith(row.id);
    expect(callbacks.onRefuseConsent).toHaveBeenCalledWith(row.id);
  });

  it('keeps refusal available during a load and retries only the failed read', () => {
    const { callbacks } = renderRow({
      loadErrorMessage: 'Access details failed',
    });
    expect(screen.getAllByText('Access details failed').length).toBeGreaterThan(
      0,
    );
    expect(
      screen.getByRole('button', { name: 'Allow' }).hasAttribute('disabled'),
    ).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Decline' }).hasAttribute('disabled'),
    ).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(callbacks.onRetryConsentLoad).toHaveBeenCalledWith(row.id);
    expect(callbacks.onRetryConsentReport).not.toHaveBeenCalled();
  });

  it('retries only the decision report and cannot reverse that decision', () => {
    const { callbacks } = renderRow({
      isReportRetry: true,
      errorMessage: 'Confirmation failed',
    });
    expect(screen.getAllByText('Confirmation failed').length).toBeGreaterThan(
      0,
    );
    expect(
      screen.getByRole('button', { name: 'Decline' }).hasAttribute('disabled'),
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(callbacks.onRetryConsentReport).toHaveBeenCalledWith(row.id);
    expect(callbacks.onAllowConsent).not.toHaveBeenCalled();
  });

  it('marks a processing row busy and disables all its actions', () => {
    renderRow({ isProcessing: true });
    expect(
      screen
        .getByRole('group', { name: row.displayName })
        .getAttribute('aria-busy'),
    ).toBe('true');
    screen
      .getAllByRole('button')
      .forEach((button) => expect(button.hasAttribute('disabled')).toBe(true));
  });

  it('keeps identity and refusal real while its access region loads', () => {
    renderRow({ isLoading: true });
    expect(screen.getByText(row.applicationId)).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Decline' }).hasAttribute('disabled'),
    ).toBe(false);
    expect(
      screen.getByRole('button', { name: 'Allow' }).hasAttribute('disabled'),
    ).toBe(true);
    expect(
      screen.queryByText('Access to all your data in DIAL with your rights'),
    ).toBeNull();
  });

  it.each([false, true])(
    'times the access skeleton before settled error=%s',
    (hasError) => {
      vi.useFakeTimers();
      const settledText = hasError
        ? 'Access details failed'
        : 'Access to all your data in DIAL with your rights';
      const revealClassName = getSkeletonRevealClassName();
      const querySettled = () =>
        screen
          .queryAllByText(settledText)
          .find((element) => element.getAttribute('role') !== 'status') ?? null;

      const { rerender } = render(
        <SigninConsentRow row={{ ...row, isLoading: true }} />,
      );
      const regionsBeforeText = screen.queryAllByRole('status');
      expect(findAnnouncingRegion()).toBeNull();
      expect(querySettled()).toBeNull();
      expect(queryBusyRegion()).toBeTruthy();

      advanceTime(SKELETON_DELAY_MS);
      const announcing = findAnnouncingRegion();
      expect(announcing).toBeTruthy();
      expect(regionsBeforeText).toContain(announcing);
      expect(queryBusyRegion()).toBeTruthy();

      rerender(
        <SigninConsentRow
          row={{
            ...row,
            loadErrorMessage: hasError ? settledText : undefined,
          }}
        />,
      );
      advanceTime(SKELETON_MIN_DURATION_MS - 1);
      expect(querySettled()).toBeNull();
      expect(findAnnouncingRegion()).toBeTruthy();
      expect(queryBusyRegion()).toBeTruthy();

      advanceTime(1);
      expect(querySettled()).toBeTruthy();
      expect(findAnnouncingRegion()).toBeNull();
      /* The crossfade keeps the leaving skeleton, still busy, over the settled state for the reveal. */
      expect(queryBusyRegion()).toBeTruthy();
      advanceTime(SKELETON_REVEAL_DURATION_MS);
      expect(queryBusyRegion()).toBeNull();

      expect(
        screen.getByText(
          (_, element) =>
            element?.classList.contains(revealClassName) === true &&
            element.textContent?.includes(settledText) === true,
        ),
      ).toBeTruthy();
    },
  );

  it('does not draw or announce a skeleton for a fast load', () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <SigninConsentRow row={{ ...row, isLoading: true }} />,
    );
    const regionsBefore = screen.queryAllByRole('status');
    const halfDelay = Math.floor(SKELETON_DELAY_MS / 2);
    advanceTime(halfDelay);
    expect(findAnnouncingRegion()).toBeNull();

    rerender(<SigninConsentRow row={row} />);
    const expectSettledWithoutSkeleton = () => {
      expect(findAnnouncingRegion()).toBeNull();
      expect(queryBusyRegion()).toBeNull();
      expect(
        screen.getByText('Access to all your data in DIAL with your rights'),
      ).toBeTruthy();
      for (const region of screen.queryAllByRole('status')) {
        expect(regionsBefore).toContain(region);
      }
    };
    /* Checked just past the moment a skeleton would have been drawn, and again after its minimum display time, so a late flash fails too. */
    advanceTime(SKELETON_DELAY_MS - halfDelay + 1);
    expectSettledWithoutSkeleton();
    advanceTime(SKELETON_MIN_DURATION_MS);
    expectSettledWithoutSkeleton();
  });

  it('supports translated labels, typography overrides and RTL actions', () => {
    const onAllowConsent = vi.fn();
    render(
      <div dir="rtl">
        <SigninConsentRow
          row={row}
          labels={{ allow: 'السماح', refuse: 'رفض' }}
          onAllowConsent={onAllowConsent}
          onRefuseConsent={vi.fn()}
          consentAccessClassName="host-access"
        />
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'السماح' }));
    expect(onAllowConsent).toHaveBeenCalledWith(row.id);
    expect(screen.getByRole('button', { name: 'رفض' })).toBeTruthy();
    expect(
      screen
        .getByText('Access to all your data in DIAL with your rights')
        .classList.contains('host-access'),
    ).toBe(true);
  });
});
