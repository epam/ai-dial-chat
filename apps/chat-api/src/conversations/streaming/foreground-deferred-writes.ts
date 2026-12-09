import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { GenerationCredentials } from '../../auth/credentials/generation-credentials.types';
import type { ConversationResponseDto } from '../../openapi/openapi-response.dto';
import {
  BackgroundWriteResult,
  type ServerOwnedMessageFields,
  type StoredMessage,
} from '../generation/background-message';
import { updateForegroundMessage } from '../generation/foreground-message';
import {
  ForegroundGenerationOutcome,
  foregroundGenerationOutcomesTotal,
} from '../generation/generation-metrics';
import { ConversationPersistenceService } from '../persistence/conversation-persistence.service';

/** The most deferred terminal writes one instance keeps; a further one is dropped. */
export const FOREGROUND_DEFERRED_WRITE_LIMIT = 100;

/** A terminal write DIAL Core rejected with `401`, kept until the session presents a fresh token. */
export interface DeferredTerminalWrite {
  conversationPath: string;
  bucket: string;
  generationId: string;
  /** A handle of the generation's credentials, released by the store when the write ends. */
  credentials: GenerationCredentials;
  /** The token the terminal write was last rejected with. */
  rejectedToken: string;
  /** The marker's `expiresAt` (epoch ms); the write is dropped once it passes. */
  expiresAt: number;
  /** The server-owned fields the terminal write would have stored. */
  mutate: (stored: StoredMessage) => ServerOwnedMessageFields;
  /** The conversation-level change the terminal write would have made. */
  mutateConversation?: (
    conversation: ConversationResponseDto,
  ) => ConversationResponseDto;
}

/**
 * Keeps, per instance and in memory only, the terminal writes of foreground generations
 * whose credentials DIAL Core rejected, and runs each once — as the same conditional
 * update — with the first fresh token its session presents to this instance, until its
 * marker expires (`foreground-generation-lock`). Lost on restart, like any in-memory
 * generation state.
 */
@Injectable()
export class ForegroundDeferredWrites implements OnModuleDestroy {
  private readonly logger = new Logger(ForegroundDeferredWrites.name);
  private readonly waiting = new Set<AbortController>();
  private isDestroyed = false;

  constructor(
    private readonly persistenceService: ConversationPersistenceService,
  ) {}

  /**
   * Keeps one deferred terminal write. At capacity, after shutdown began, or past the
   * marker's expiry it is dropped at once. The store always releases `write.credentials`.
   * @param write - the rejected write and the credentials to wait on
   */
  defer(write: DeferredTerminalWrite): void {
    if (
      this.isDestroyed ||
      this.waiting.size >= FOREGROUND_DEFERRED_WRITE_LIMIT ||
      Date.now() >= write.expiresAt
    ) {
      this.drop(write, 'not kept');
      write.credentials.release();
      return;
    }
    const controller = new AbortController();
    this.waiting.add(controller);
    foregroundGenerationOutcomesTotal.add(1, {
      outcome: ForegroundGenerationOutcome.TerminalDeferred,
    });
    this.logger.log(
      `Deferred a credentials-rejected terminal write — generationId: ${write.generationId}`,
    );
    void this.run(write, controller.signal).finally(() => {
      this.waiting.delete(controller);
    });
  }

  /** Drops every waiting write; their markers stop holding the conversation at `expiresAt`. */
  onModuleDestroy(): void {
    this.isDestroyed = true;
    for (const controller of this.waiting) controller.abort();
  }

  private async run(
    write: DeferredTerminalWrite,
    signal: AbortSignal,
  ): Promise<void> {
    try {
      const token = await write.credentials.waitForFresh(
        write.rejectedToken,
        write.expiresAt,
        signal,
      );
      if (token == null) {
        this.drop(write, signal.aborted ? 'shutdown' : 'expired');
        return;
      }
      const outcome = await updateForegroundMessage({
        persistence: this.persistenceService,
        conversationPath: write.conversationPath,
        token,
        bucket: write.bucket,
        generationId: write.generationId,
        mutate: write.mutate,
        mutateConversation: write.mutateConversation,
      });
      if (outcome.result === BackgroundWriteResult.Applied) {
        foregroundGenerationOutcomesTotal.add(1, {
          outcome: ForegroundGenerationOutcome.TerminalDeferredApplied,
        });
        this.logger.log(
          `Stored a deferred terminal write — generationId: ${write.generationId}`,
        );
      } else if (outcome.result === BackgroundWriteResult.Skipped) {
        foregroundGenerationOutcomesTotal.add(1, {
          outcome: ForegroundGenerationOutcome.TerminalDeferredSkipped,
        });
      } else {
        this.drop(write, 'not applied');
      }
    } catch (err) {
      this.drop(
        write,
        `rejected: ${err instanceof Error ? err.name : 'unknown'}`,
      );
    } finally {
      write.credentials.release();
    }
  }

  private drop(write: DeferredTerminalWrite, reason: string): void {
    foregroundGenerationOutcomesTotal.add(1, {
      outcome: ForegroundGenerationOutcome.TerminalDeferredDropped,
    });
    this.logger.warn(
      `Dropped a deferred terminal write (${reason}) — generationId: ${write.generationId}`,
    );
  }
}
