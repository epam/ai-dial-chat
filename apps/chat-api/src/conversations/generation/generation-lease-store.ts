import type { EventEmitter } from 'node:events';
import type { GenerationTracker } from '../../telemetry/runtime-metrics';
import type { ConversationMessageDto } from '../dto/conversation-message.dto';
import type {
  GenerationCancelReason,
  GenerationLease,
  GenerationLifecycleState,
} from './conversation-generation.service';

/** One registry entry: a generation's identity, control, timing, subscribers and settlement. */
export interface GenerationEntry {
  key: string;
  generationId: string;
  operationId: number;
  abortController: AbortController;
  lifecycleState: GenerationLifecycleState;
  cancelReason?: GenerationCancelReason;
  startedAt: number;
  /**
   * The assistant message as currently assembled. Seeded with an empty
   * placeholder at `register`, overwritten once with the real start-state
   * message via `seedAssembledMessage`, then kept current by `applyChunk` as
   * the generation streams — so a late `attach` always has something valid
   * to snapshot.
   */
  assembledMessage: ConversationMessageDto;
  /** Per-generation event bus for `generation-live-replay` attach subscribers. */
  emitter: EventEmitter;
  /**
   * Server-owned bound, independent of the client connection: requests
   * cancellation if the entry is still `Active` after
   * `MAX_GENERATION_DURATION_MS`. Cleared by settlement, so a normal-speed
   * generation never triggers it. Resolves its target by `operationId`, so a
   * timer armed for one generation can never abort a later one on the same
   * key.
   */
  maxDurationTimer: NodeJS.Timeout;
  /**
   * Armed once, when the entry enters `Finalizing`; bounds subscriber/resource
   * release, never ownership. Its presence marks that the bound was already
   * armed, so a repeated `beginFinalizing` is ignored. See
   * `requestFinalizationBound`.
   */
  finalizeTimer?: NodeJS.Timeout;
  /**
   * Guards `releaseResources` so it runs at most once per entry, and gates
   * `attach`: once set, no later terminal notification will run for this
   * emitter, so a retained entry must not hand it to a new subscriber.
   */
  resourcesReleased: boolean;
  /**
   * The generation runs as a DIAL Core background job, so its state lives in the
   * stored message; Stop and attach must consult storage instead of this entry.
   */
  isBackground: boolean;
  /** Reports this entry's lifecycle state on the generations gauge. */
  metrics: GenerationTracker;
  /**
   * Pre-rendered, subject-free identification of this entry for log lines:
   * the conversation path plus a truncated digest of the owner key. The
   * registry key itself must never be logged — under header authentication
   * its owner half is the caller's OIDC subject
   * (`generation-principal-ownership`) — and it is never parsed back into its
   * components, so the label is built once at `register` from the values the
   * caller supplied.
   */
  logLabel: string;
  /**
   * Bucket-qualified conversation path. A personal path in the key is bucket-relative,
   * so two users' conversations can share it; a cross-principal Stop must match this
   * instead (`foreground-generation-lock`).
   */
  resourcePath: string;
  /** Resolves once the entry's key is released, by its worker or by shutdown. */
  settled: Promise<void>;
  resolveSettled: () => void;
}

/**
 * Lease bookkeeping of one generation registry: the entries by
 * `${ownerKey}::${path}` key and by lease operation id, and operation-id
 * minting. It makes no lifecycle decision, writes no entry state, and never
 * logs — `ConversationGenerationService` does all of that.
 */
export class GenerationLeaseStore {
  private readonly registry = new Map<string, GenerationEntry>();
  private readonly entriesByOperationId = new Map<number, GenerationEntry>();
  private nextOperationId = 1;

  /** @returns whether an entry holds `key`, in any lifecycle state */
  has(key: string): boolean {
    return this.registry.has(key);
  }

  /** @returns the entry holding `key`, if any */
  findByKey(key: string): GenerationEntry | undefined {
    return this.registry.get(key);
  }

  /** @returns the entry admitted with `operationId`, until it is removed */
  findByOperationId(operationId: number): GenerationEntry | undefined {
    return this.entriesByOperationId.get(operationId);
  }

  /** @returns the lease's own entry, or `undefined` once it was removed */
  findByLease(lease: GenerationLease): GenerationEntry | undefined {
    return this.findByOperationId(lease.operationId);
  }

  /** @returns the next operation id: 1 first, then one more on every call */
  mintOperationId(): number {
    return this.nextOperationId++;
  }

  /**
   * Adds an admitted entry under its key, then under its operation id.
   * @param entry - the entry to add
   */
  insert(entry: GenerationEntry): void {
    this.registry.set(entry.key, entry);
    this.entriesByOperationId.set(entry.operationId, entry);
  }

  /**
   * Frees the entry's key only while the key still holds this very entry, and
   * always drops its operation-id index.
   * @param entry - the entry to remove
   */
  remove(entry: GenerationEntry): void {
    if (this.registry.get(entry.key) === entry) {
      this.registry.delete(entry.key);
    }
    this.entriesByOperationId.delete(entry.operationId);
  }

  /** @returns a live iterator over the entries in insertion order */
  entries(): IterableIterator<GenerationEntry> {
    return this.registry.values();
  }

  /** @returns a copy of the entries in insertion order, safe to mutate the store while iterating */
  snapshot(): GenerationEntry[] {
    return [...this.registry.values()];
  }
}
