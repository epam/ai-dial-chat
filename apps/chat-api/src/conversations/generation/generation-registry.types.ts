import type { EventEmitter } from 'node:events';
import type { ConversationMessageDto } from '../dto/conversation-message.dto';

/**
 * Persisted-marker status, preserved unchanged in meaning — mapped by
 * `backend-owned-generation-persistence` onto the four persisted outcomes
 * (success, user stop, provider error, non-user abort). Superseded, for
 * internal bookkeeping, by `GenerationLifecycleState` and
 * `GenerationCancelReason`; kept only as the public read `getStatus` exposes.
 */
export enum GenerationStatus {
  Active = 'active',
  Stopped = 'stopped',
  Done = 'done',
  Error = 'error',
}

/** Internal lifecycle of a registry entry — see `generation-registry`. */
export enum GenerationLifecycleState {
  Active = 'active',
  CancelRequested = 'cancel_requested',
  Finalizing = 'finalizing',
  Settling = 'settling',
  Released = 'released',
}

/** Why a generation's cancellation was requested — never inferred from status. */
export enum GenerationCancelReason {
  UserStop = 'user_stop',
  StaleExpiry = 'stale_expiry',
  MaxDuration = 'max_duration',
  Shutdown = 'shutdown',
  /** The generation's stored `foregroundGeneration` marker is gone (`foreground-generation-lock`). */
  LockLost = 'lock_lost',
}

/**
 * Opaque handle a worker uses to address its own registry entry. Minted by
 * `register` and never derived from the client-supplied `generationId`, so a
 * later replacement that reuses the same `generationId` can never be
 * inspected, mutated, notified, or tracking-decremented by an older worker's
 * callback (`generation-registry`).
 */
export interface GenerationLease {
  readonly abortController: AbortController;
  readonly operationId: number;
}

export interface GenerationCancellation {
  readonly requested: boolean;
  readonly reason?: GenerationCancelReason;
}

/**
 * Terminal event delivered to attach subscribers (`generation-live-replay`)
 * when a generation finishes, in any outcome. Mirrors the three ways
 * `ConversationStreamingService.finalize` already distinguishes an ended
 * generation for persistence purposes.
 */
export type GenerationTerminalEvent =
  | { type: 'done' }
  | {
      type: 'error';
      message?: string;
      errorType?: string;
      /** HTTP status of a rejected terminal write, when it raised one. */
      status?: number;
      /** Error text the rejected write of a failed answer carried. */
      streamErrorMessage?: string;
      /** Set when the rejected write recorded a user stop. */
      wasStoppedByUser?: boolean;
    }
  | { type: 'stopped' };

/** Snapshot-then-live-subscription handle returned by `attach`. */
export interface GenerationAttachment {
  /** The assistant message as assembled at the moment of attaching. */
  assembledMessage: ConversationMessageDto;
  /**
   * The client-supplied id the generation was registered with — the id Stop
   * accepts for this principal and path, so a client that only attached by
   * path can still stop it.
   */
  generationId: string;
  /**
   * Emits `'chunk'` with the raw parsed delta chunk for every chunk applied
   * after the snapshot was taken, and exactly one `'terminal'` event (see
   * `GenerationTerminalEvent`) when the generation ends.
   */
  emitter: EventEmitter;
}
