import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { BackgroundGenerationStatus } from '../../dto/background-generation.dto';
import { type ConversationMessageDto } from '../../dto/conversation-message.dto';
import { BackgroundStopResult } from '../background-generation.service';
import { CoreResponseResultKind } from '../core-responses.client';
import {
  GEN,
  RESPONSE_ID,
  makeStore,
  makeCore,
  makeService,
  pendingMessage,
} from './background-generation.fixtures';

describe('BackgroundGenerationService.stop', () => {
  const context = { conversationPath: 'conv', token: 'tok', bucket: 'bucket' };
  const running = (): ConversationMessageDto => ({
    ...pendingMessage(),
    responseId: RESPONSE_ID,
  });

  it('saves the text the client has shown as stopped, then cancels the job', async () => {
    const store = makeStore([running()]);
    const order: string[] = [];
    const core = makeCore({
      cancelResponse: vi.fn(async () => {
        order.push(`cancel:${store.messages[0].backgroundGeneration?.status}`);
        return {
          kind: CoreResponseResultKind.Ok,
          response: { id: RESPONSE_ID, status: 'cancelled' },
        };
      }),
    });
    const { service } = makeService({ store, core });

    const result = await service.stop(context, GEN, 'Hello wor');

    expect(result).toBe(BackgroundStopResult.Handled);
    expect(store.messages[0]).toMatchObject({
      content: 'Hello wor',
      wasStoppedByUser: true,
      responseId: RESPONSE_ID,
      backgroundGeneration: { status: BackgroundGenerationStatus.Stopped },
    });
    await vi.waitFor(() =>
      expect(order).toEqual([`cancel:${BackgroundGenerationStatus.Stopped}`]),
    );
    expect(core.replayResponse).not.toHaveBeenCalled();
  });

  it('cancels the job with the token alone, sending no budget', async () => {
    const store = makeStore([running()]);
    const core = makeCore();
    const { service } = makeService({ store, core });

    await service.stop(context, GEN, 'Hi');

    await vi.waitFor(() =>
      expect(core.cancelResponse).toHaveBeenCalledWith(RESPONSE_ID, 'tok'),
    );
  });

  it('responds without waiting for the Core cancel', async () => {
    const store = makeStore([running()]);
    const core = makeCore({
      cancelResponse: vi.fn(() => new Promise(() => undefined)),
    });
    const { service } = makeService({ store, core });

    expect(await service.stop(context, GEN, 'Hi')).toBe(
      BackgroundStopResult.Handled,
    );
    expect(core.cancelResponse).toHaveBeenCalled();
  });

  it('keeps the stored text when the client sends none', async () => {
    const store = makeStore([{ ...running(), content: 'stored' }]);
    const { service } = makeService({ store });

    await service.stop(context, GEN);

    expect(store.messages[0]).toMatchObject({
      content: 'stored',
      backgroundGeneration: { status: BackgroundGenerationStatus.Stopped },
    });
  });

  it('deletes the Core response only after the cancel reports the job finished', async () => {
    const store = makeStore([running()]);
    const order: string[] = [];
    const core = makeCore({
      cancelResponse: vi.fn(async () => {
        order.push('cancel');
        return {
          kind: CoreResponseResultKind.Ok,
          response: { id: RESPONSE_ID, status: 'cancelled' },
        };
      }),
      deleteResponse: vi.fn(async () => {
        order.push('delete');
        return CoreResponseResultKind.Ok;
      }),
    });
    const { service } = makeService({ store, core });

    await service.stop(context, GEN, 'Hi');
    await vi.waitFor(() => expect(order).toEqual(['cancel', 'delete']));
  });

  it('leaves a job that keeps running after the cancel to Core expiry', async () => {
    const store = makeStore([running()]);
    const core = makeCore({
      cancelResponse: vi.fn(async () => ({
        kind: CoreResponseResultKind.Ok,
        response: { id: RESPONSE_ID, status: 'in_progress' },
      })),
    });
    const { service } = makeService({ store, core });

    await service.stop(context, GEN, 'Hi');
    await vi.waitFor(() => expect(core.cancelResponse).toHaveBeenCalled());

    expect(core.deleteResponse).not.toHaveBeenCalled();
  });

  it('fails the Stop and leaves the job running when the stopped state cannot be saved', async () => {
    const store = makeStore([running()]);
    store.failures.save = 3;
    const core = makeCore();
    const { service } = makeService({ store, core });

    await expect(service.stop(context, GEN, 'Hi')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(core.cancelResponse).not.toHaveBeenCalled();
  });

  it('uses the registry path when the conversation cannot be read', async () => {
    const store = makeStore([running()]);
    store.mocks.readConversationWithEtag.mockRejectedValueOnce(
      new Error('storage down'),
    );
    const { service } = makeService({ store });

    expect(await service.stop(context, GEN)).toBe(
      BackgroundStopResult.NotBackground,
    );
  });

  it('keeps the message stopped when Core refuses the cancel', async () => {
    const store = makeStore([running()]);
    const core = makeCore({
      cancelResponse: vi.fn(async () => ({
        kind: CoreResponseResultKind.Error,
      })),
    });
    const { service } = makeService({ store, core });

    expect(await service.stop(context, GEN, 'partial')).toBe(
      BackgroundStopResult.Handled,
    );
    expect(store.messages[0]).toMatchObject({
      content: 'partial',
      backgroundGeneration: { status: BackgroundGenerationStatus.Stopped },
    });
  });

  it('stops a message that has no responseId yet without calling Core', async () => {
    const store = makeStore([{ ...pendingMessage(), responseId: undefined }]);
    const core = makeCore();
    const { service } = makeService({ store, core });

    expect(await service.stop(context, GEN)).toBe(
      BackgroundStopResult.StoppedBeforeJob,
    );
    expect(store.messages[0]).toMatchObject({
      content: '',
      wasStoppedByUser: true,
      backgroundGeneration: { status: BackgroundGenerationStatus.Stopped },
    });
    expect(core.cancelResponse).not.toHaveBeenCalled();
  });

  it('does nothing for a message that already finished', async () => {
    const finished = {
      ...running(),
      backgroundGeneration: {
        generationId: GEN,
        status: BackgroundGenerationStatus.Completed,
        startedAt: 1,
      },
    };
    const store = makeStore([finished]);
    const core = makeCore();
    const { service } = makeService({ store, core });

    expect(await service.stop(context, GEN, 'Hi')).toBe(
      BackgroundStopResult.AlreadyFinished,
    );
    expect(store.mocks.saveConversationIfMatch).not.toHaveBeenCalled();
    expect(core.cancelResponse).not.toHaveBeenCalled();
  });

  it('cancels the job whose id the relay saved between the first read and the write', async () => {
    const store = makeStore([running()]);
    store.mocks.readConversationWithEtag.mockResolvedValueOnce({
      conversation: {
        id: 'bucket/conv',
        messages: [{ ...pendingMessage(), responseId: undefined }],
      },
      etag: '"v0"',
    } as never);
    const core = makeCore();
    const { service } = makeService({ store, core });

    expect(await service.stop(context, GEN, 'Hi')).toBe(
      BackgroundStopResult.Handled,
    );
    await vi.waitFor(() =>
      expect(core.cancelResponse).toHaveBeenCalledWith(RESPONSE_ID, 'tok'),
    );
  });

  it('never lets a failing cancel escape the Stop', async () => {
    const store = makeStore([running()]);
    const core = makeCore({
      cancelResponse: vi.fn(async () => ({
        kind: CoreResponseResultKind.Ok,
        response: undefined,
      })),
    });
    const { service } = makeService({ store, core });

    expect(await service.stop(context, GEN, 'Hi')).toBe(
      BackgroundStopResult.Handled,
    );
    await vi.waitFor(() => expect(core.cancelResponse).toHaveBeenCalled());
    expect(core.deleteResponse).not.toHaveBeenCalled();
  });

  it('reports a generation id that no background message carries', async () => {
    const store = makeStore([running()]);
    const { service } = makeService({ store });

    expect(await service.stop(context, 'unknown-gen')).toBe(
      BackgroundStopResult.NotBackground,
    );
  });
});
