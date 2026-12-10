/** Options shared by the skeleton lifecycle scenarios; `TRendered` is what `renderLoading` returns (usually the `render()` result). */
export interface SkeletonLifecycleOptions<TRendered = unknown> {
  /** Renders the component in its loading state and returns the render result, which `settle` receives. */
  renderLoading: () => TRendered;
  /** Re-renders the component with loading finished, e.g. `({ rerender }) => rerender(<List items={[]} />)`. */
  settle: (rendered: TRendered) => void;
  /** The exact text the component announces while the skeleton is drawn. */
  loadingLabel: string;
  /** Returns an element of the settled state (a loaded row, the empty state), or `null` when it is not shown. */
  querySettled: () => Element | null;
}

/** Options of `expectDrawnSkeletonLifecycle`. */
export interface DrawnSkeletonLifecycleOptions<
  TRendered = unknown,
> extends SkeletonLifecycleOptions<TRendered> {
  /** Whether the skeleton is mounted (invisible) during the show delay, via `showPlaceholder`. Defaults to `true`. */
  isMountedDuringDelay?: boolean;
  /** Whether the component passes `crossfade: true` to `useSkeletonTiming`, so the leaving skeleton stays busy over the settled state for the kit's `SKELETON_REVEAL_DURATION_MS`. Defaults to `false`. */
  crossfade?: boolean;
}

/** Advances the fake clock by `ms` inside `act`. */
export declare const advanceSkeletonTime: (ms: number) => void;

/** Advances the fake clock by the kit's `SKELETON_DELAY_MS`. */
export declare const advancePastSkeletonDelay: () => void;

/** Advances the fake clock by the kit's `SKELETON_MIN_DURATION_MS`. */
export declare const advancePastSkeletonMinDuration: () => void;

/** Returns the first `aria-busy="true"` element inside `container` (default `document.body`), or `null`. */
export declare const queryBusyRegion: (
  container?: ParentNode,
) => Element | null;

/** Returns every `role="status"` region on screen. */
export declare const getStatusRegions: () => HTMLElement[];

/** Asserts a load that outlasts the show delay: silent delay, announcement by a pre-mounted region, settled state held for the minimum display time, `aria-busy` cleared (after the reveal when `crossfade` is set). */
export declare const expectDrawnSkeletonLifecycle: <TRendered>(
  options: DrawnSkeletonLifecycleOptions<TRendered>,
) => void;

/** Asserts a load that ends within the show delay: no announcement, no `aria-busy`, settled state shown, no status region remounted — checked just past the show delay and again after the minimum display time, so a late flash fails too. It only proves absence, so pair it with an `expectDrawnSkeletonLifecycle` test using the same `loadingLabel`. */
export declare const expectFastLoadWithoutSkeleton: <TRendered>(
  options: SkeletonLifecycleOptions<TRendered>,
) => void;

/** Returns the reveal class the kit's `useSkeletonTiming` hands out after a drawn skeleton, so a spec names no kit class. Throws when the kit hands out none, so a `[class*=…]` negative cannot pass vacuously. */
export declare const getSkeletonRevealClassName: () => string;
