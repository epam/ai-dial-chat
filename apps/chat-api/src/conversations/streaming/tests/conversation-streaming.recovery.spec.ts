import { describe, expect, it, beforeEach, vi } from 'vitest';
import type { FeatureFlagsService } from '../../../app-config/feature-flags/feature-flags.service';
import type { DialClientService } from '../../../dial/dial-client.service';
import { ConversationMessageRole } from '../../dto/conversation-message.dto';
import { ConversationStreamingService } from '../conversation-streaming.service';
import { setupStreamingService } from './conversation-streaming.fixtures';

vi.mock(
  '../../utils/conversation-view-state.server',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../utils/conversation-view-state.server')
      >();
    return {
      ...actual,
      mergeHtmlTagAnnotationsIntoViewState: vi.fn(
        actual.mergeHtmlTagAnnotationsIntoViewState,
      ),
    };
  },
);

describe('ConversationStreamingService', () => {
  let service: ConversationStreamingService;
  let mockDialClient: DialClientService;
  let mockFeatureFlagsService: FeatureFlagsService;

  beforeEach(() => {
    ({ service, mockDialClient, mockFeatureFlagsService } =
      setupStreamingService());
  });

  describe('background recovery with the background flag off', () => {
    const pendingConversation = {
      id: 'bucket/conv',
      name: 'conv',
      messages: [
        {
          role: ConversationMessageRole.Assistant,
          content: '',
          timestamp: 't',
          responseId: 'dial_r1',
          backgroundGeneration: {
            generationId: 'gen-1',
            status: 'pending',
            startedAt: 1,
          },
        },
      ],
    };
    const sdk = () =>
      mockDialClient.client as unknown as Record<string, unknown>;

    beforeEach(() => {
      vi.mocked(mockFeatureFlagsService.isEnabled).mockResolvedValue(false);
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: pendingConversation,
        response: new Response(null, {
          status: 200,
          headers: { ETag: '"v1"' },
        }),
      } as never);
      vi.spyOn(mockDialClient.client, 'saveConversation').mockResolvedValue({
        data: {},
        response: new Response(null, { status: 200 }),
      } as never);
      Object.assign(sdk(), {
        deleteResponseItem: vi.fn().mockResolvedValue({
          response: new Response(null, { status: 200 }),
        }),
        cancelResponseItem: vi.fn().mockResolvedValue({
          data: { id: 'dial_r1', status: 'cancelled' },
          response: new Response(null, { status: 200 }),
        }),
      });
    });

    it('still finalizes a pending background message on attach', async () => {
      Object.assign(sdk(), {
        getResponseItem: vi.fn().mockResolvedValue({
          data: {
            id: 'dial_r1',
            status: 'completed',
            output: [{ content: [{ type: 'output_text', text: 'answer' }] }],
          },
          response: new Response(null, { status: 200 }),
        }),
      });

      const plan = await service.resolveBackgroundAttach(
        'conv',
        'tok',
        'bucket',
        new AbortController().signal,
      );

      expect(plan?.kind).toBe('stream');
      expect(mockFeatureFlagsService.isEnabled).not.toHaveBeenCalled();
    });

    it('still stops a pending background message', async () => {
      Object.assign(sdk(), {
        getResponseItem: vi.fn().mockResolvedValue({
          response: new Response(
            new ReadableStream({
              start(controller) {
                controller.close();
              },
            }),
            { status: 200 },
          ),
        }),
      });

      const result = await service.stopBackgroundGeneration(
        'conv',
        'tok',
        'bucket',
        'gen-1',
      );

      expect(result).toBe('handled');
      expect(sdk().cancelResponseItem).toHaveBeenCalled();
      expect(mockFeatureFlagsService.isEnabled).not.toHaveBeenCalled();
    });
  });

  describe('saveClientConversation', () => {
    it('saves a client body that carries a foreign pending marker with that marker failed', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        error: { status: 404 },
        response: new Response(null, { status: 404 }),
      } as never);
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({
          data: {},
          response: new Response(null, { status: 200 }),
        } as never);

      await service.saveClientConversation('imported', 'tok', 'bucket', {
        id: 'bucket/imported',
        name: 'imported',
        messages: [
          {
            role: ConversationMessageRole.Assistant,
            content: '',
            timestamp: 't',
            responseId: 'dial_r1',
            backgroundGeneration: {
              generationId: 'gen-1',
              status: 'pending',
              startedAt: 1,
            },
          },
        ],
      } as never);

      const body = (
        saveSpy.mock.calls.at(-1)?.[2] as unknown as {
          body: { messages: Array<Record<string, unknown>> };
        }
      ).body;
      expect(body.messages[0]).toMatchObject({
        streamErrorMessage: '',
        backgroundGeneration: { status: 'failed' },
      });
    });
  });
});
