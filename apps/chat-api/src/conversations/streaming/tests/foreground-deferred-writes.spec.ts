import { Logger, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GenerationCredentialsService } from '../../../auth/credentials/generation-credentials.service';
import { createGenerationCredentialsService } from '../../../auth/credentials/tests/generation-credentials.fixtures';
import type { SessionPayload } from '../../../auth/session/session.types';
import type { ConversationResponseDto } from '../../../openapi/openapi-response.dto';
import {
  ConditionalUpdateStatus,
  type VersionedConversation,
} from '../../conversation-persistence.port';
import { ConversationMessageRole } from '../../dto/conversation-message.dto';
import {
  ForegroundGenerationOutcome,
  foregroundGenerationOutcomesTotal,
} from '../../generation/generation-metrics';
import type { ConversationPersistenceService } from '../../persistence/conversation-persistence.service';
import {
  FOREGROUND_DEFERRED_WRITE_LIMIT,
  ForegroundDeferredWrites,
  type DeferredTerminalWrite,
} from '../foreground-deferred-writes';

const GEN = '4b2c8f1e-7d3a-4c5b-9e2f-0a1b2c3d4e5f';
const PRINCIPAL = 'c:sid-1';
const nowSeconds = () => Math.floor(Date.now() / 1000);

describe('ForegroundDeferredWrites', () => {
  let stored: VersionedConversation | null;
  let tokens: string[];
  let outcomes: ReturnType<typeof vi.spyOn>;
  let credentialsService: GenerationCredentialsService;

  const placeholder = () => ({
    id: 'bucket/conv',
    messages: [
      {
        role: ConversationMessageRole.User,
        content: 'question',
        timestamp: 't0',
      },
      {
        role: ConversationMessageRole.Assistant,
        content: '',
        timestamp: 't1',
        foregroundGeneration: {
          generationId: GEN,
          startedAt: 1,
          expiresAt: Date.now() + 3_600_000,
        },
      },
    ],
  });

  /* Storage that refuses the token `rejected` with 401, as DIAL Core refuses an expired one. */
  const persistence = {
    updateConversation: vi.fn(
      async (
        _path: string,
        token: string,
        _bucket: string,
        update: (
          current: VersionedConversation | null,
        ) => ConversationResponseDto | null,
      ) => {
        tokens.push(token);
        if (token === 'rejected') throw new UnauthorizedException();
        const body = update(stored);
        if (!body) return { status: ConditionalUpdateStatus.Skipped };
        stored = { conversation: body, etag: '"v2"' };
        return { status: ConditionalUpdateStatus.Saved, conversation: body };
      },
    ),
  };

  const credentials = () => {
    const req = { user: { at: 'rejected' } } as unknown as Request;
    credentialsService.bind(req, {
      sid: 'sid-1',
      at: 'rejected',
      at_exp: nowSeconds() + 1,
    } as SessionPayload);
    return credentialsService.acquire(req);
  };

  const deferredWrite = (
    overrides: Partial<DeferredTerminalWrite> = {},
  ): DeferredTerminalWrite => ({
    conversationPath: 'conv',
    bucket: 'bucket',
    generationId: GEN,
    credentials: credentials(),
    rejectedToken: 'rejected',
    expiresAt: Date.now() + 60_000,
    mutate: () => ({ content: 'Final answer' }),
    ...overrides,
  });

  const store = () =>
    new ForegroundDeferredWrites(
      persistence as unknown as ConversationPersistenceService,
    );

  const recorded = (outcome: ForegroundGenerationOutcome) =>
    outcomes.mock.calls.filter(
      (call: unknown[]) =>
        (call[1] as { outcome?: string } | undefined)?.outcome === outcome,
    ).length;

  beforeEach(() => {
    stored = { conversation: placeholder() as never, etag: '"v1"' };
    tokens = [];
    credentialsService = createGenerationCredentialsService();
    outcomes = vi.spyOn(foregroundGenerationOutcomesTotal, 'add');
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    persistence.updateConversation.mockClear();
  });

  it('stores the answer once with the first fresh token the session presents', async () => {
    const writes = store();
    writes.defer(deferredWrite());

    credentialsService.offer(PRINCIPAL, 'fresh', nowSeconds() + 300);

    await vi.waitFor(() =>
      expect(
        recorded(ForegroundGenerationOutcome.TerminalDeferredApplied),
      ).toBe(1),
    );
    expect(tokens).toEqual(['fresh']);
    const answer = stored?.conversation.messages?.at(-1);
    expect(answer).toMatchObject({ content: 'Final answer' });
    expect(answer).not.toHaveProperty('foregroundGeneration');
    expect(recorded(ForegroundGenerationOutcome.TerminalDeferred)).toBe(1);
  });

  it('writes nothing when the marker is already gone', async () => {
    stored = {
      conversation: {
        ...placeholder(),
        messages: [placeholder().messages[0]],
      } as never,
      etag: '"v1"',
    };
    const writes = store();
    writes.defer(deferredWrite());

    credentialsService.offer(PRINCIPAL, 'fresh', nowSeconds() + 300);

    await vi.waitFor(() =>
      expect(
        recorded(ForegroundGenerationOutcome.TerminalDeferredSkipped),
      ).toBe(1),
    );
    expect(stored?.conversation.messages).toHaveLength(1);
  });

  it('drops the write when the marker expires before a fresh token arrives', async () => {
    vi.useFakeTimers();
    const writes = store();
    writes.defer(deferredWrite({ expiresAt: Date.now() + 1_000 }));

    await vi.advanceTimersByTimeAsync(1_000);

    expect(recorded(ForegroundGenerationOutcome.TerminalDeferredDropped)).toBe(
      1,
    );
    expect(persistence.updateConversation).not.toHaveBeenCalled();
  });

  it('drops the write when the fresh token is rejected again', async () => {
    const writes = store();
    writes.defer(deferredWrite({ rejectedToken: 'older' }));

    credentialsService.offer(PRINCIPAL, 'rejected', nowSeconds() + 300);

    await vi.waitFor(() =>
      expect(
        recorded(ForegroundGenerationOutcome.TerminalDeferredDropped),
      ).toBe(1),
    );
    expect(tokens).toEqual(['rejected']);
  });

  it('drops a write beyond the per-instance limit without waiting', () => {
    const writes = store();
    for (let i = 0; i < FOREGROUND_DEFERRED_WRITE_LIMIT; i++) {
      writes.defer(deferredWrite());
    }

    writes.defer(deferredWrite());

    expect(recorded(ForegroundGenerationOutcome.TerminalDeferred)).toBe(
      FOREGROUND_DEFERRED_WRITE_LIMIT,
    );
    expect(recorded(ForegroundGenerationOutcome.TerminalDeferredDropped)).toBe(
      1,
    );
    writes.onModuleDestroy();
  });

  it('drops every waiting write on shutdown and keeps no new one', async () => {
    const writes = store();
    writes.defer(deferredWrite());

    writes.onModuleDestroy();
    writes.defer(deferredWrite());

    await vi.waitFor(() =>
      expect(
        recorded(ForegroundGenerationOutcome.TerminalDeferredDropped),
      ).toBe(2),
    );
    credentialsService.offer(PRINCIPAL, 'fresh', nowSeconds() + 300);
    expect(persistence.updateConversation).not.toHaveBeenCalled();
  });

  it('releases the credentials it was handed in every outcome', async () => {
    const writes = store();
    const handle = credentials();
    const release = vi.spyOn(handle, 'release');
    writes.defer(deferredWrite({ credentials: handle }));

    credentialsService.offer(PRINCIPAL, 'fresh', nowSeconds() + 300);

    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
  });
});
