import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { redactStackForLog } from '../../common/utils/log-safe';
import type { EnvironmentVariables } from '../../config/environment.config';
import {
  GenerationGaugeState,
  type GenerationTracker,
  trackGeneration,
} from '../../telemetry/runtime-metrics';
import {
  ConversationMessageDto,
  ConversationMessageRole,
} from '../dto/conversation-message.dto';
import { FOREGROUND_SHUTDOWN_FLUSH_MS } from './foreground-generation';
import { GenerationExpiryScheduler } from './generation-expiry-scheduler';
import { GenerationLeaseStore } from './generation-lease-store';
import type { GenerationPreparationStep } from './generation.types';
import { GENERATION_PERSISTENCE_ERROR } from './persistence-error';

/* Enough digest to correlate one principal's entries across log lines. */
const OWNER_DIGEST_LENGTH = 12;

/**
 * Injection token overriding how long shutdown waits for foreground workers; defaults to
 * `FOREGROUND_SHUTDOWN_FLUSH_MS`. Tests whose entries have no worker provide `0`.
 */
export const GENERATION_SHUTDOWN_FLUSH_MS = Symbol(
  'GENERATION_SHUTDOWN_FLUSH_MS',
);

/** Default of `MAX_GENERATION_DURATION_MS`. */
export const DEFAULT_MAX_GENERATION_DURATION_MS = 1_800_000; // 30 minutes
/** Default of `GENERATION_FINALIZE_TIMEOUT_MS`. */
export const DEFAULT_GENERATION_FINALIZE_TIMEOUT_MS = 60_000; // 1 minute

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
  | { type: 'error'; message?: string; errorType?: string }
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

/*
 * Under header authentication the owner key contains the caller's OIDC
 * subject, so it must never reach a log line verbatim
 * (`generation-principal-ownership`). Operators keep the ability to correlate
 * a principal's entries through the digest; the subject itself does not leave
 * the process.
 */
const digestOwnerKey = (ownerKey: string): string =>
  createHash('sha256')
    .update(ownerKey)
    .digest('hex')
    .slice(0, OWNER_DIGEST_LENGTH);

const createPlaceholderMessage = (): ConversationMessageDto => ({
  role: ConversationMessageRole.Assistant,
  content: '',
  timestamp: new Date().toISOString(),
});

const toGaugeState = (state: GenerationLifecycleState): GenerationGaugeState =>
  state as unknown as GenerationGaugeState;

/** One registry entry: a generation's identity, control, timing, subscribers and settlement. */
interface GenerationEntry {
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
   * key. Written only by `GenerationExpiryScheduler`.
   */
  maxDurationTimer?: NodeJS.Timeout;
  /**
   * Armed when the entry enters `Finalizing`; bounds subscriber/resource
   * release, never ownership. See `requestFinalizationBound`. Written only by
   * `GenerationExpiryScheduler`.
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
 * In-memory registry of active generations, keyed by `` `${ownerKey}::${path}` ``.
 *
 * `ownerKey` is an **opaque principal key**, not a session id: the caller
 * resolves it through `resolvePrincipalKey`
 * (`apps/chat-api/src/auth/session/principal-key.ts`), which yields the cookie
 * session id for a cookie-authenticated caller and the verified
 * (`providerId`, `sub`) pair for a header-authenticated one. This service
 * never inspects the authentication mode and never derives the key itself —
 * it only uses it as a map key. See `generation-registry` and
 * `generation-principal-ownership`.
 *
 * Every entry present in the registry — in any lifecycle state other than
 * `Released` — is owned. `register` therefore never removes or replaces an
 * existing entry; the key is freed only by the owning worker's own single
 * settlement, once its one terminal save attempt — or, when none is made, the
 * preparation step that failed or was abandoned — has settled
 * (`generation-registry`, D2).
 */
@Injectable()
export class ConversationGenerationService implements OnModuleDestroy {
  private readonly logger = new Logger(ConversationGenerationService.name);
  private readonly leases = new GenerationLeaseStore<GenerationEntry>();
  private readonly expiry: GenerationExpiryScheduler;

  constructor(
    configService: ConfigService<EnvironmentVariables>,
    @Optional()
    @Inject(GENERATION_SHUTDOWN_FLUSH_MS)
    shutdownFlushMs: number = FOREGROUND_SHUTDOWN_FLUSH_MS,
  ) {
    this.expiry = new GenerationExpiryScheduler({
      shutdownFlushMs: shutdownFlushMs ?? FOREGROUND_SHUTDOWN_FLUSH_MS,
      maxGenerationDurationMs:
        configService.get('MAX_GENERATION_DURATION_MS', { infer: true }) ??
        DEFAULT_MAX_GENERATION_DURATION_MS,
      finalizeTimeoutMs:
        configService.get('GENERATION_FINALIZE_TIMEOUT_MS', { infer: true }) ??
        DEFAULT_GENERATION_FINALIZE_TIMEOUT_MS,
    });
  }

  private buildKey(ownerKey: string, path: string): string {
    return `${ownerKey}::${path}`;
  }

  /**
   * Delivers the terminal event, drops all listeners, clears both timers, and
   * releases runtime tracking — exactly once per entry, regardless of how
   * many overlapping cleanup paths (Stop, expiry, timeout, completion, error,
   * repeated calls, shutdown, finalize-timeout) invoke it. Never touches the
   * registry key: that is `releaseKey`'s job, kept separate so a never-
   * settling save can release resources while still retaining ownership
   * (`generation-registry`, D7).
   */
  private releaseResources(
    entry: GenerationEntry,
    outcome: GenerationTerminalEvent,
  ): void {
    if (entry.resourcesReleased) return;
    entry.resourcesReleased = true;
    this.expiry.clearTimers(entry);
    /*
     * Isolate subscribers so one throwing callback cannot prevent the others
     * from being notified or prevent the rest of this cleanup from running;
     * raw listeners preserve EventEmitter.once wrappers.
     */
    for (const listener of entry.emitter.rawListeners('terminal')) {
      try {
        listener.call(entry.emitter, outcome);
      } catch (error) {
        this.logger.error(
          'Failed to notify generation subscriber',
          redactStackForLog(error),
        );
      }
    }
    entry.emitter.removeAllListeners();
  }

  /**
   * Frees the registry key and the entry's gauge count. Only ever reached
   * once the owning worker's single settlement runs — a `Settling` entry
   * keeps contributing to the gauge until its pending write or abandoned
   * preparation step settles here.
   */
  private releaseKey(entry: GenerationEntry): void {
    this.leases.remove(entry);
    entry.lifecycleState = GenerationLifecycleState.Released;
    entry.metrics.finish();
    entry.resolveSettled();
  }

  /**
   * The one settlement path (`generation-registry`, D4): releases resources
   * and the registry key together. Used by every path that knows, at the
   * moment it runs, that the generation has truly ended — normal completion,
   * error, an abandoned generator's cleanup, and shutdown. The finalize-bound
   * path below deliberately does *not* call this: it releases resources only,
   * retaining the key until the real save settles.
   */
  private settle(
    entry: GenerationEntry,
    outcome: GenerationTerminalEvent,
  ): void {
    this.releaseResources(entry, outcome);
    this.releaseKey(entry);
  }

  async onModuleDestroy(): Promise<void> {
    /*
     * Shutdown has its own contract, verified separately from stale
     * cancellation and never reused as eviction (`generation-registry`, D5).
     * Every entry is aborted and its subscribers get `stopped` at once. A
     * background entry is settled directly: its job keeps running in DIAL Core.
     * A foreground entry keeps its key while its worker writes its stored
     * marker away (`foreground-generation-lock`); Nest runs this hook before it
     * closes the HTTP server, so that write can still reach DIAL Core. After
     * the flush bound every remaining entry is settled directly, with no claim
     * about a write still in flight.
     *
     * An `Active` entry is cancelled like any other, so it leaves the
     * cancellable state: a lost lock, stale sweep or max-duration timer during
     * the flush window cannot overwrite the shutdown reason. Only a user Stop
     * still can, because the user asked for that stop and the worker should
     * persist it as one (see `stopByUser`). An entry already cancelling or
     * finalizing keeps its state and any reason it already has.
     */
    const pending: Promise<void>[] = [];
    for (const entry of this.leases.snapshot()) {
      if (entry.lifecycleState === GenerationLifecycleState.Active) {
        this.requestCancellation(entry, GenerationCancelReason.Shutdown);
      } else {
        entry.cancelReason ??= GenerationCancelReason.Shutdown;
        entry.abortController.abort();
      }
      if (entry.isBackground) {
        this.settle(entry, { type: 'stopped' });
        continue;
      }
      this.releaseResources(entry, { type: 'stopped' });
      pending.push(entry.settled);
    }
    if (pending.length > 0) await this.expiry.awaitFlush(pending);
    for (const entry of this.leases.snapshot()) {
      this.settle(entry, { type: 'stopped' });
    }
  }

  /**
   * Stale handling requests cancellation; it never removes an entry. The
   * owning worker still performs its own single settlement — this only sets
   * the reason and aborts. Entries that are not `Active` already have
   * cancellation requested or are finalizing/retained, so re-requesting would
   * be a pointless second abort (`generation-registry`, D3).
   */
  private requestCancellationForExpired(): void {
    const cutoff = this.expiry.staleCutoff();
    for (const entry of this.leases.entries()) {
      if (
        entry.lifecycleState === GenerationLifecycleState.Active &&
        entry.startedAt < cutoff
      ) {
        this.logger.warn(`Expiring stale generation entry: ${entry.logLabel}`);
        this.requestCancellation(entry, GenerationCancelReason.StaleExpiry);
      }
    }
  }

  /**
   * Bounds subscriber/resource release when a dispatched terminal write never
   * settles. Ownership is deliberately not bounded: the key is retained so
   * `register` keeps rejecting the same principal+path
   * (`generation-registry`, D7). The scheduler clears the bound when the
   * entry's resources are released and never arms it afterwards, so it never
   * fires for a released entry.
   */
  private requestFinalizationBound(entry: GenerationEntry): void {
    this.expiry.armFinalizationBound(entry, () => this.retainUnsettled(entry));
  }

  /**
   * Moves an entry whose pending operation outlived its bound into
   * `Settling` and releases its subscribers and timers, keeping the key.
   * Only a user Stop is reported as `stopped`.
   */
  private retainUnsettled(entry: GenerationEntry): void {
    const outcome: GenerationTerminalEvent =
      entry.cancelReason === GenerationCancelReason.UserStop
        ? { type: 'stopped' }
        : { type: 'error' };
    entry.lifecycleState = GenerationLifecycleState.Settling;
    entry.metrics.setState(toGaugeState(entry.lifecycleState));
    this.releaseResources(entry, outcome);
  }

  /**
   * Registers a generation under `ownerKey`+`path`.
   * @param ownerKey - principal key of the caller
   * @param path - conversation path the client posted; the second half of the key
   * @param generationId - client-supplied generation id
   * @param resourcePath - bucket-qualified conversation path, which a storage-authorized
   * Stop matches (`abortByGeneration`); defaults to `path`
   */
  register(
    ownerKey: string,
    path: string,
    generationId: string,
    resourcePath: string = path,
  ): GenerationLease {
    this.requestCancellationForExpired();

    const key = this.buildKey(ownerKey, path);
    if (this.leases.findByKey(key) !== undefined) {
      throw new ConflictException(
        `A generation is already active for this conversation. Stop it before starting a new one.`,
      );
    }

    const operationId = this.leases.mintOperationId();
    const abortController = new AbortController();
    const emitter = new EventEmitter();
    /*
     * Multiple clients of the same principal can all attach to the same generation
     * (generation-live-replay) — unbounded on purpose, each subscriber
     * removes its own listener on terminal/disconnect.
     */
    emitter.setMaxListeners(0);

    let resolveSettled: () => void = () => undefined;
    const settled = new Promise<void>((resolve) => {
      resolveSettled = resolve;
    });
    const entry: GenerationEntry = {
      settled,
      resolveSettled,
      key,
      resourcePath,
      generationId,
      operationId,
      abortController,
      lifecycleState: GenerationLifecycleState.Active,
      startedAt: Date.now(),
      assembledMessage: createPlaceholderMessage(),
      emitter,
      resourcesReleased: false,
      isBackground: false,
      metrics: trackGeneration(GenerationGaugeState.Active),
      logLabel: `path=${path} owner=${digestOwnerKey(ownerKey)}`,
    };
    this.expiry.armMaxDuration(entry, () =>
      this.expireAtMaxDuration(operationId),
    );

    this.leases.insert(entry);
    return { abortController, operationId };
  }

  /** @returns the lease's own entry, or `undefined` once it was released */
  private resolveByLease(lease: GenerationLease): GenerationEntry | undefined {
    return this.leases.findByOperationId(lease.operationId);
  }

  /** The max-duration timer's callback; see `GenerationEntry.maxDurationTimer`. */
  private expireAtMaxDuration(operationId: number): void {
    const current = this.leases.findByOperationId(operationId);
    if (current?.lifecycleState !== GenerationLifecycleState.Active) return;
    this.logger.warn(
      `Aborting generation past MAX_GENERATION_DURATION_MS: ${current.logLabel}`,
    );
    this.requestCancellation(current, GenerationCancelReason.MaxDuration);
  }

  /**
   * Overwrites the registry's assembled-message snapshot with the real
   * start-state message once `ConversationStreamingService.streamCompletion`
   * builds it — narrows the window during which `attach` would only see the
   * generic placeholder from `register`. Not itself a chunk, so it emits
   * nothing. A no-op if the lease's entry has been replaced or released.
   */
  seedAssembledMessage(
    lease: GenerationLease,
    message: ConversationMessageDto,
  ): void {
    const entry = this.resolveByLease(lease);
    if (!entry) return;
    entry.assembledMessage = message;
  }

  /**
   * Called once per chunk applied to the in-flight assistant message.
   * Updates the retained snapshot and broadcasts the raw delta to every
   * currently-attached late subscriber. A no-op if the lease's entry has
   * been replaced or released.
   */
  applyChunk(
    lease: GenerationLease,
    rawChunk: unknown,
    message: ConversationMessageDto,
  ): void {
    const entry = this.resolveByLease(lease);
    if (!entry) return;
    entry.assembledMessage = message;
    entry.emitter.emit('chunk', rawChunk);
  }

  /**
   * Lease-scoped cancellation read, replacing the identity-free
   * `getStatus`/`attach` reads a finalizing worker used to perform by
   * owner+path. Returns `undefined` once the lease's entry has been replaced
   * or released, so a stale worker never sees a replacement's state.
   */
  getCancellation(lease: GenerationLease): GenerationCancellation | undefined {
    const entry = this.resolveByLease(lease);
    if (!entry) return undefined;
    return {
      requested: entry.cancelReason != null,
      reason: entry.cancelReason,
    };
  }

  /**
   * Lease-scoped assembled-message read. Returns `undefined` once the
   * lease's entry has been replaced or released — callers fall back to their
   * own locally-held assembled message in that case.
   */
  getAssembledMessage(
    lease: GenerationLease,
  ): ConversationMessageDto | undefined {
    return this.resolveByLease(lease)?.assembledMessage;
  }

  /**
   * Synchronously returns the current assembled-message snapshot and the
   * emitter to subscribe to, or `undefined` when there is no entry for this
   * ownerKey+path — including one that already finalized — or one whose
   * subscribers were already released while its key is retained
   * (`generation-registry`). Callers MUST attach their listener in the same
   * synchronous step as reading `assembledMessage` (no `await` in between),
   * so no chunk emitted concurrently can land in the gap between the two and
   * no release can run between this check and the subscription.
   */
  attach(ownerKey: string, path: string): GenerationAttachment | undefined {
    const entry = this.leases.findByKey(this.buildKey(ownerKey, path));
    if (!entry || entry.resourcesReleased) return undefined;
    return {
      assembledMessage: entry.assembledMessage,
      generationId: entry.generationId,
      emitter: entry.emitter,
    };
  }

  /**
   * Records whether the lease's generation runs as a DIAL Core background job. A no-op
   * if the lease's entry has been replaced or released.
   * @param lease - the generation's lease
   * @param isBackground - whether it runs on the background path
   */
  setBackground(lease: GenerationLease, isBackground: boolean): void {
    const entry = this.resolveByLease(lease);
    if (entry) entry.isBackground = isBackground;
  }

  /**
   * Whether this instance runs a non-background generation for the principal and path
   * (and, when given, with this generation id). Stop and attach serve such a
   * generation from the registry alone, without reading the conversation.
   * @param ownerKey - caller's principal key
   * @param path - conversation path
   * @param generationId - generation id to match, if any
   */
  hasLocalForegroundGeneration(
    ownerKey: string,
    path: string,
    generationId?: string,
  ): boolean {
    const entry = this.leases.findByKey(this.buildKey(ownerKey, path));
    return (
      entry != null &&
      !entry.isBackground &&
      (generationId == null || entry.generationId === generationId)
    );
  }

  /**
   * Records a user Stop on `entry`, for every Stop entry point. An `Active`
   * entry is cancelled as a user stop. An entry shutdown cancelled
   * (`CancelRequested` with the shutdown reason) is already aborted and counted
   * as cancelling, so only its reason becomes a user stop: the user asked for
   * this stop, and the worker persists it as one (`generation-registry`). Any
   * other entry — cancelling for another reason, finalizing or retained — is
   * left unchanged.
   * @returns whether the Stop was recorded
   */
  private stopByUser(entry: GenerationEntry): boolean {
    if (entry.lifecycleState === GenerationLifecycleState.Active) {
      this.requestCancellation(entry, GenerationCancelReason.UserStop);
      return true;
    }
    if (
      entry.lifecycleState !== GenerationLifecycleState.CancelRequested ||
      entry.cancelReason !== GenerationCancelReason.Shutdown
    ) {
      return false;
    }
    entry.cancelReason = GenerationCancelReason.UserStop;
    return true;
  }

  /**
   * Public, client-addressed Stop. Returns `true` when it records a user stop:
   * on an active entry, and on one shutdown cancelled (see `stopByUser`);
   * `false` otherwise.
   */
  abort(ownerKey: string, path: string, generationId: string): boolean {
    const key = this.buildKey(ownerKey, path);
    const entry = this.leases.findByKey(key);
    if (!entry || entry.generationId !== generationId) return false;
    return this.stopByUser(entry);
  }

  /**
   * Stops the foreground entry for the conversation resource `resourcePath`
   * carrying `generationId`, whatever principal owns it, as a user stop, exactly
   * as `abort` would. Called only after a Stop was stored on that generation's
   * marker with the stopping caller's own token, which is the authorization
   * (`generation-registry`). Leaves `register`, `abort` and `attach`
   * principal-scoped.
   * @param resourcePath - bucket-qualified conversation path, as passed to `register`
   * @param generationId - client-supplied generation id
   */
  abortByGeneration(resourcePath: string, generationId: string): boolean {
    for (const entry of this.leases.entries()) {
      if (
        entry.resourcePath === resourcePath &&
        entry.generationId === generationId &&
        !entry.isBackground &&
        this.stopByUser(entry)
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Lease-scoped user stop, for a Stop the worker found stored on its marker. A no-op
   * unless `stopByUser` records it.
   * @param lease - the generation's lease
   */
  requestUserStop(lease: GenerationLease): void {
    const entry = this.resolveByLease(lease);
    if (entry) this.stopByUser(entry);
  }

  /**
   * Lease-scoped cancellation with an explicit reason. A no-op unless the lease's entry
   * is still active.
   * @param lease - the generation's lease
   * @param reason - why the generation is cancelled
   */
  cancel(lease: GenerationLease, reason: GenerationCancelReason): void {
    const entry = this.resolveByLease(lease);
    if (entry?.lifecycleState !== GenerationLifecycleState.Active) return;
    this.requestCancellation(entry, reason);
  }

  private requestCancellation(
    entry: GenerationEntry,
    reason: GenerationCancelReason,
  ): void {
    entry.cancelReason = reason;
    entry.lifecycleState = GenerationLifecycleState.CancelRequested;
    entry.metrics.setState(toGaugeState(entry.lifecycleState));
    entry.abortController.abort();
  }

  /**
   * Diagnostic read of a principal+path's current status, preserved for
   * callers outside the finalizing worker (tests, cross-request assertions).
   * Reports `Stopped` only for a user-requested cancellation, matching the
   * persisted-marker table; every other owned state reports `Active` because
   * none of them are yet a persisted terminal outcome.
   */
  getStatus(ownerKey: string, path: string): GenerationStatus | undefined {
    const entry = this.leases.findByKey(this.buildKey(ownerKey, path));
    if (!entry) return undefined;
    return entry.cancelReason === GenerationCancelReason.UserStop
      ? GenerationStatus.Stopped
      : GenerationStatus.Active;
  }

  /**
   * Records that the terminal write has been dispatched, before the caller
   * awaits it (`generation-registry`, D5) — a cancellation arriving after
   * this point is recorded but never adds, replaces, or cancels the write.
   * Arms the finalization bound so a never-settling save still releases
   * subscribers and resources. The bound runs from the first call: a repeated
   * call finds the entry already `Finalizing` and dispatches no second write,
   * so it neither re-arms nor extends it. Once the entry's resources are
   * released — by shutdown, the finalization bound or an abandoned
   * preparation — there is nothing left to bound, so the call changes
   * nothing: no move from `Settling` back to `Finalizing` and no gauge update.
   * The scheduler would arm no bound for a released entry either.
   */
  beginFinalizing(lease: GenerationLease): void {
    const entry = this.resolveByLease(lease);
    if (
      !entry ||
      entry.resourcesReleased ||
      entry.lifecycleState === GenerationLifecycleState.Finalizing
    ) {
      return;
    }
    entry.lifecycleState = GenerationLifecycleState.Finalizing;
    entry.metrics.setState(toGaugeState(entry.lifecycleState));
    this.requestFinalizationBound(entry);
  }

  /**
   * Bounds subscriber and resource release when preparation outlives
   * `GENERATION_PREPARATION_TIMEOUT_MS` (`generation-registry`). Ownership is
   * retained exactly as for the finalization bound: the abandoned step may be
   * the unconditional start-state write, so the key stays owned until the
   * worker settles this lease once that step settles. A no-op if the lease's
   * entry has been replaced or released, or already released its resources.
   * @param lease - the preparing generation's lease
   * @param step - the preparation step still pending at the deadline
   */
  abandonPreparation(
    lease: GenerationLease,
    step: GenerationPreparationStep,
  ): void {
    const entry = this.resolveByLease(lease);
    if (!entry || entry.resourcesReleased) return;
    this.logger.warn(
      `Abandoning generation preparation past GENERATION_PREPARATION_TIMEOUT_MS at ${step}: ${entry.logLabel}`,
    );
    this.retainUnsettled(entry);
  }

  /** Thin lease-checked wrapper around `settle` for the success outcome. */
  complete(lease: GenerationLease): void {
    const entry = this.resolveByLease(lease);
    if (!entry) return;
    this.settle(entry, { type: 'done' });
  }

  /** Storage failure must be visible even when the model was stopped by the user. */
  persistenceFailed(lease: GenerationLease): void {
    const entry = this.resolveByLease(lease);
    if (!entry) return;
    this.settle(entry, {
      type: 'error',
      errorType: GENERATION_PERSISTENCE_ERROR.type,
      message: GENERATION_PERSISTENCE_ERROR.message,
    });
  }

  /**
   * Thin lease-checked wrapper around `settle` for the error/stopped outcome.
   * The terminal event and persisted marker are derived from the entry's
   * cancellation reason, never from a status field several sources can set —
   * only `UserStop` yields `stopped`.
   */
  error(lease: GenerationLease, message?: string): void {
    const entry = this.resolveByLease(lease);
    if (!entry) return;
    const outcome: GenerationTerminalEvent =
      entry.cancelReason === GenerationCancelReason.UserStop
        ? { type: 'stopped' }
        : { type: 'error', message };
    this.settle(entry, outcome);
  }
}
