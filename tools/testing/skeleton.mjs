/*
 * Vitest helpers for components that time a loading skeleton with the kit's
 * `useSkeletonTiming`. They drive the fake clock by the kit's own constants
 * and assert the loading contract from `.claude/rules/loading-skeleton.md`:
 * nothing is announced during the show delay, the announcing status region
 * exists before its text, the settled state waits for the minimum display
 * time, and `aria-busy` is gone once the content is shown.
 *
 * Import with a relative path from a spec (`…/tools/testing/skeleton.mjs`);
 * the types live in `skeleton.d.mts`. Every helper needs
 * `vi.useFakeTimers()` first.
 */
import { act, renderHook, screen } from '@testing-library/react';
import { expect, vi } from 'vitest';

/*
 * Read from the real kit, so a spec that mocks `@epam/ai-dial-ui-kit` without
 * these exports still gets the delays the component actually uses.
 */
const {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
  useSkeletonTiming,
} = await vi.importActual('@epam/ai-dial-ui-kit');

const assertFakeTimers = (helper) => {
  if (!vi.isFakeTimers()) {
    throw new Error(`${helper} needs vi.useFakeTimers() to be called first.`);
  }
};

export const advanceSkeletonTime = (ms) => {
  assertFakeTimers('advanceSkeletonTime');
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

export const advancePastSkeletonDelay = () =>
  advanceSkeletonTime(SKELETON_DELAY_MS);

export const advancePastSkeletonMinDuration = () =>
  advanceSkeletonTime(SKELETON_MIN_DURATION_MS);

export const queryBusyRegion = (container = document.body) =>
  container.querySelector('[aria-busy="true"]');

export const getStatusRegions = () => screen.queryAllByRole('status');

const findAnnouncingRegion = (loadingLabel) =>
  getStatusRegions().find(
    (region) => (region.textContent ?? '').trim() === loadingLabel,
  ) ?? null;

export const expectDrawnSkeletonLifecycle = ({
  renderLoading,
  settle,
  loadingLabel,
  querySettled,
  isMountedDuringDelay = true,
  crossfade = false,
}) => {
  assertFakeTimers('expectDrawnSkeletonLifecycle');
  const rendered = renderLoading();
  const regionsBeforeText = getStatusRegions();

  expect(findAnnouncingRegion(loadingLabel)).toBeNull();
  expect(querySettled()).toBeNull();
  if (isMountedDuringDelay) {
    expect(queryBusyRegion()).toBeTruthy();
  }

  advancePastSkeletonDelay();

  const announcing = findAnnouncingRegion(loadingLabel);
  expect(announcing).toBeTruthy();
  if (isMountedDuringDelay) {
    expect(regionsBeforeText).toContain(announcing);
  }
  expect(queryBusyRegion()).toBeTruthy();

  settle(rendered);
  advanceSkeletonTime(SKELETON_MIN_DURATION_MS - 1);

  expect(querySettled()).toBeNull();
  expect(findAnnouncingRegion(loadingLabel)).toBeTruthy();
  expect(queryBusyRegion()).toBeTruthy();

  advanceSkeletonTime(1);

  expect(querySettled()).toBeTruthy();
  expect(findAnnouncingRegion(loadingLabel)).toBeNull();
  if (crossfade) {
    /*
     * With `crossfade` the leaving skeleton stays over the settled state for
     * the reveal, still busy, and only then goes.
     */
    expect(queryBusyRegion()).toBeTruthy();
    advanceSkeletonTime(SKELETON_REVEAL_DURATION_MS);
  }
  expect(queryBusyRegion()).toBeNull();
};

export const expectFastLoadWithoutSkeleton = ({
  renderLoading,
  settle,
  loadingLabel,
  querySettled,
}) => {
  assertFakeTimers('expectFastLoadWithoutSkeleton');
  const rendered = renderLoading();
  const regionsBefore = getStatusRegions();

  const halfDelay = Math.floor(SKELETON_DELAY_MS / 2);
  advanceSkeletonTime(halfDelay);
  expect(findAnnouncingRegion(loadingLabel)).toBeNull();

  settle(rendered);
  const expectSettledWithoutSkeleton = () => {
    expect(findAnnouncingRegion(loadingLabel)).toBeNull();
    expect(queryBusyRegion()).toBeNull();
    expect(querySettled()).toBeTruthy();
    for (const region of getStatusRegions()) {
      expect(regionsBefore).toContain(region);
    }
  };
  /*
   * Checked just past the moment a skeleton started at render would have been
   * drawn, and again once its minimum display time would have ended, so a
   * late flash from an uncancelled timer fails as well as a lasting one.
   */
  advanceSkeletonTime(SKELETON_DELAY_MS - halfDelay + 1);
  expectSettledWithoutSkeleton();
  advanceSkeletonTime(SKELETON_MIN_DURATION_MS);
  expectSettledWithoutSkeleton();
};

export const getSkeletonRevealClassName = () => {
  assertFakeTimers('getSkeletonRevealClassName');
  const view = renderHook(({ isLoading }) => useSkeletonTiming(isLoading), {
    initialProps: { isLoading: true },
  });
  advancePastSkeletonDelay();
  view.rerender({ isLoading: false });
  advancePastSkeletonMinDuration();
  const { contentClassName } = view.result.current;
  view.unmount();
  /* An empty class would make every `[class*="…"]` negative pass vacuously. */
  if (!contentClassName) {
    throw new Error(
      'getSkeletonRevealClassName: the kit handed out no reveal class after a drawn skeleton.',
    );
  }
  return contentClassName;
};
