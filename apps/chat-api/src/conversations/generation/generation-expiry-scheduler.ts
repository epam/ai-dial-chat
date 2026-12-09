export const STALE_ENTRY_FLOOR_MS = 30 * 60 * 1000; // 30 minutes
export const STALE_GRACE_MS = 60 * 1000; // 1 minute

/** Resolved timing of one generation registry instance. */
export interface GenerationExpiryTiming {
  /** `MAX_GENERATION_DURATION_MS`, or its default. */
  maxGenerationDurationMs: number;
  /** `GENERATION_FINALIZE_TIMEOUT_MS`, or its default. */
  finalizeTimeoutMs: number;
  /** How long shutdown waits for foreground workers to settle their own entries. */
  shutdownFlushMs: number;
}

/**
 * The per-entry timer slots `GenerationExpiryScheduler` owns. A registry entry
 * satisfies it; only the scheduler writes the two handles.
 */
export interface GenerationTimerSlots {
  /** The pending max-duration timer, until it is cleared. */
  maxDurationTimer?: NodeJS.Timeout;
  /** The pending finalization-bound timer, until it is cleared. */
  finalizeTimer?: NodeJS.Timeout;
  /** Once set, the entry's resources are released and no slot is armed again. */
  readonly resourcesReleased: boolean;
}

/*
 * Derived so the sweep can never pre-empt the max-duration timer
 * (`generation-registry`, D8): `MAX_GENERATION_DURATION_MS` has no
 * configured upper bound, so a deployment above 30 minutes must still see
 * its own timer fire first.
 */
export const deriveStaleThresholdMs = (
  maxGenerationDurationMs: number,
): number =>
  Math.max(STALE_ENTRY_FLOOR_MS, maxGenerationDurationMs) + STALE_GRACE_MS;

/* `clearTimeout` is read here, at call time, like every scheduler timer call. */
const clearHandle = (handle: NodeJS.Timeout | undefined): void => {
  if (handle !== undefined) clearTimeout(handle);
};

/**
 * Decides when a generation registry entry expires: owns the per-entry
 * max-duration and finalization-bound timer slots, computes the stale cutoff,
 * and bounds the shutdown flush. Each slot holds at most one handle: arming
 * clears the handle already there, and once the entry's resources are released
 * arms nothing, so no timer outlives the release that should have cleared it.
 * It never changes an entry's lifecycle state, logs, or touches the gauge —
 * `ConversationGenerationService` does all of that in the callbacks it passes
 * here.
 *
 * Every timer goes through the global `setTimeout`/`clearTimeout` read at call
 * time, so fake timers installed after construction still apply, and every
 * timer keeps the event loop alive until it fires or is cleared.
 */
export class GenerationExpiryScheduler {
  readonly maxGenerationDurationMs: number;
  readonly finalizeTimeoutMs: number;
  readonly shutdownFlushMs: number;
  readonly staleThresholdMs: number;

  constructor(timing: GenerationExpiryTiming) {
    this.maxGenerationDurationMs = timing.maxGenerationDurationMs;
    this.finalizeTimeoutMs = timing.finalizeTimeoutMs;
    this.shutdownFlushMs = timing.shutdownFlushMs;
    this.staleThresholdMs = deriveStaleThresholdMs(
      timing.maxGenerationDurationMs,
    );
  }

  /**
   * Arms the server-owned max-duration bound of one entry into its
   * `maxDurationTimer` slot, replacing any handle already there. Arms nothing
   * once the entry's resources are released.
   * @param slots - the entry's timer slots
   * @param onElapsed - runs once `maxGenerationDurationMs` has elapsed
   */
  armMaxDuration(slots: GenerationTimerSlots, onElapsed: () => void): void {
    clearHandle(slots.maxDurationTimer);
    slots.maxDurationTimer = slots.resourcesReleased
      ? undefined
      : setTimeout(onElapsed, this.maxGenerationDurationMs);
  }

  /**
   * Arms the bound on subscriber and resource release of an entry whose
   * terminal write was dispatched. The timer goes into the entry's
   * `finalizeTimer` slot, replacing any handle already there; nothing is armed
   * once the entry's resources are released.
   * @param slots - the entry's timer slots
   * @param onElapsed - runs once `finalizeTimeoutMs` has elapsed
   */
  armFinalizationBound(
    slots: GenerationTimerSlots,
    onElapsed: () => void,
  ): void {
    clearHandle(slots.finalizeTimer);
    slots.finalizeTimer = slots.resourcesReleased
      ? undefined
      : setTimeout(onElapsed, this.finalizeTimeoutMs);
  }

  /**
   * Clears an entry's max-duration timer, then its finalization bound, and
   * empties both slots.
   * @param slots - the entry's timer slots
   */
  clearTimers(slots: GenerationTimerSlots): void {
    clearHandle(slots.maxDurationTimer);
    slots.maxDurationTimer = undefined;
    clearHandle(slots.finalizeTimer);
    slots.finalizeTimer = undefined;
  }

  /** @returns the start time before which an entry counts as stale, read from `Date.now()` once */
  staleCutoff(): number {
    return Date.now() - this.staleThresholdMs;
  }

  /**
   * Waits until every pending settlement resolves or `shutdownFlushMs`
   * elapses, whichever comes first, then clears the flush timer.
   * @param pending - the settlements shutdown waits for
   */
  async awaitFlush(pending: Promise<void>[]): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      Promise.all(pending),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, this.shutdownFlushMs);
      }),
    ]);
    clearTimeout(timer);
  }
}
