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

/**
 * Decides when a generation registry entry expires: arms and clears the
 * per-entry max-duration and finalization-bound timers, computes the stale
 * cutoff, and bounds the shutdown flush. It never changes an entry's state,
 * logs, or touches the gauge — `ConversationGenerationService` does all of
 * that in the callbacks it passes here and keeps the returned handles on the
 * entry.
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
   * Arms the server-owned max-duration bound of one entry.
   * @param onElapsed - runs once `maxGenerationDurationMs` has elapsed
   * @returns the handle the entry keeps as `maxDurationTimer`
   */
  armMaxDuration(onElapsed: () => void): NodeJS.Timeout {
    return setTimeout(onElapsed, this.maxGenerationDurationMs);
  }

  /**
   * Arms the bound on subscriber and resource release for an entry whose
   * terminal write was dispatched.
   * @param onElapsed - runs once `finalizeTimeoutMs` has elapsed
   * @returns the handle the entry keeps as `finalizeTimer`
   */
  armFinalizationBound(onElapsed: () => void): NodeJS.Timeout {
    return setTimeout(onElapsed, this.finalizeTimeoutMs);
  }

  /**
   * Clears an entry's max-duration timer, then its finalization bound if one
   * was armed.
   * @param timers - the entry's timer handles
   */
  clearTimers(timers: {
    maxDurationTimer: NodeJS.Timeout;
    finalizeTimer?: NodeJS.Timeout;
  }): void {
    clearTimeout(timers.maxDurationTimer);
    if (timers.finalizeTimer) clearTimeout(timers.finalizeTimer);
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
