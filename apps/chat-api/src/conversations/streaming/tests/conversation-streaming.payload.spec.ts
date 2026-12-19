import { describe, expect, it, beforeEach, vi } from 'vitest';
import type { DialClientService } from '../../../dial/dial-client.service';
import {
  ConversationMessageRole,
  StatusEvent,
} from '../../dto/conversation-message.dto';
import { CompletionMode } from '../../dto/send-completion.dto';
import { ConversationStreamingService } from '../conversation-streaming.service';
import {
  createRunStreamCompletion,
  makeMockRes,
  setupStreamingService,
} from './conversation-streaming.fixtures';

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

  const runStreamCompletion = createRunStreamCompletion(() => service);

  beforeEach(() => {
    ({ service, mockDialClient } = setupStreamingService());
  });

  describe('streamCompletion', () => {
    const baseConversation = {
      id: 'test-bucket/test-path',
      folderId: 'test-bucket',
      name: 'Test',
      model: { id: 'gpt-4o' },
      prompt: '',
      temperature: 1,
      selectedAddons: [],
      lastActivityDate: 0,
      updatedAt: 0,
    };

    const callStream = async (
      conversationData: object,
      message: string,
      model: string,
      customContent?: Record<string, unknown>,
      mode = CompletionMode.Append,
      streamChunks = [': keepalive\n\n'],
      clientChannelId?: string,
      timezone?: string,
      lang?: string,
      jobTitle?: string,
    ) => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: conversationData,
      } as never);
      const res = makeMockRes();
      const encoder = new TextEncoder();
      const mockStream = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const c of streamChunks) controller.enqueue(encoder.encode(c));
          controller.close();
        },
      });
      const sendSpy = vi
        .spyOn(mockDialClient.client, 'sendChatCompletionRequest')
        .mockResolvedValue({
          response: new Response(mockStream, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          }),
        } as never);
      await runStreamCompletion(
        'test-path',
        'test-token',
        'test-bucket',
        'test-gen-id',
        mode,
        message,
        undefined,
        model,
        customContent as never,
        'test-session-id',
        res as never,
        clientChannelId,
        timezone,
        lang,
        jobTitle,
      );
      return { sendSpy, res };
    };

    it('excludes ConversationMessageRole.Status messages from the DIAL Core payload', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
          {
            id: 's1',
            role: ConversationMessageRole.Status,
            content: '',
            timestamp: '2024-01-01T00:00:01.000Z',
            custom_content: {
              event_type: StatusEvent.ModelChanged,
              previous_deployment_id: null,
              new_deployment_id: 'gpt-4o',
            },
          },
          {
            id: 'a1',
            role: ConversationMessageRole.Assistant,
            content: 'Hi there',
            timestamp: '2024-01-01T00:00:02.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
      );
      const sentMessages: { role: string }[] =
        sendSpy.mock.calls[0][1].body.messages;
      expect(
        sentMessages.some((m) => m.role === ConversationMessageRole.Status),
      ).toBe(false);
      expect(
        sentMessages.some((m) => m.role === ConversationMessageRole.User),
      ).toBe(true);
      expect(
        sentMessages.some((m) => m.role === ConversationMessageRole.Assistant),
      ).toBe(true);
    });

    it('includes all non-status messages in the DIAL Core payload', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'First',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
          {
            id: 's1',
            role: ConversationMessageRole.Status,
            content: '',
            timestamp: '2024-01-01T00:00:01.000Z',
            custom_content: {
              event_type: StatusEvent.ModelChanged,
              previous_deployment_id: 'old-model',
              new_deployment_id: 'gpt-4o',
            },
          },
          {
            id: 'a1',
            role: ConversationMessageRole.Assistant,
            content: 'Response',
            timestamp: '2024-01-01T00:00:02.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(conversation, 'Follow-up', 'gpt-4o');
      const sentMessages = sendSpy.mock.calls[0][1].body.messages as {
        role: string;
        content: string;
      }[];
      expect(sentMessages).toHaveLength(3); // user + assistant + new user
      expect(sentMessages[0]).toMatchObject({
        role: ConversationMessageRole.User,
        content: 'First',
      });
      expect(sentMessages[1]).toMatchObject({
        role: ConversationMessageRole.Assistant,
        content: 'Response',
      });
      expect(sentMessages[2]).toMatchObject({
        role: ConversationMessageRole.User,
        content: 'Follow-up',
      });
    });

    it('moves current starter configuration to top-level custom_fields without clearing message content', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Pick a number',
            timestamp: '2024-01-01T00:00:00.000Z',
            custom_content: { configuration_value: { button: 1 } },
          },
        ],
      };

      // Conversation ends with user — use ContinueLastUser so history builder doesn't add another user msg
      const { sendSpy } = await callStream(
        conversation,
        '',
        'form-example',
        { configuration_value: { button: 1 } },
        CompletionMode.ContinueLastUser,
      );

      expect(sendSpy.mock.calls[0][1].body).toMatchObject({
        messages: [
          {
            role: ConversationMessageRole.User,
            content: 'Pick a number',
          },
        ],
        stream: true,
        custom_fields: { configuration: { button: 1 } },
      });
      expect(
        (sendSpy.mock.calls[0][1].body.messages[0] as Record<string, unknown>)
          .custom_content,
      ).toBeUndefined();
    });

    it('sends tool configuration_value as custom_fields.configuration', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Research this topic',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Research this topic',
        'gpt-4o',
        { configuration_value: { deep_research: true } },
      );

      expect(sendSpy.mock.calls[0][1].body).toMatchObject({
        messages: expect.arrayContaining([
          {
            role: ConversationMessageRole.User,
            content: 'Research this topic',
          },
        ]),
        custom_fields: { configuration: { deep_research: true } },
      });
    });

    it('does not reuse the previous user message configuration for a new message', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Earlier request',
            timestamp: '2024-01-01T00:00:00.000Z',
            custom_content: {
              configuration_value: { orchestrator_model: 'agent-a-model' },
            },
          },
          {
            id: 'a1',
            role: ConversationMessageRole.Assistant,
            content: 'Earlier answer',
            timestamp: '2024-01-01T00:00:01.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'New request',
        'agent-b',
      );

      expect(
        sendSpy.mock.calls[0][1].body.custom_fields?.configuration,
      ).toBeUndefined();
    });

    it('reuses the saved configuration only when continuing the pending user message', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Continue this request',
            timestamp: '2024-01-01T00:00:00.000Z',
            custom_content: {
              configuration_value: { orchestrator_model: 'agent-a-model' },
            },
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        '',
        'agent-a',
        undefined,
        CompletionMode.ContinueLastUser,
      );

      expect(
        sendSpy.mock.calls[0][1].body.custom_fields?.configuration,
      ).toEqual({ orchestrator_model: 'agent-a-model' });
    });

    it('does not reuse a previous form configuration on a new message', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Pick a number',
            timestamp: '2024-01-01T00:00:00.000Z',
            custom_content: { configuration_value: { button: 1 } },
          },
          {
            id: 'a1',
            role: ConversationMessageRole.Assistant,
            content: 'Pick a number',
            timestamp: '2024-01-01T00:00:01.000Z',
            custom_content: {
              stages: [
                {
                  index: 0,
                  name: 'User message',
                  status: 'completed',
                  content: 'Content',
                },
              ],
              form_schema: {
                type: 'object',
                properties: { button: { type: 'number' } },
              },
            },
          },
          {
            id: 's1',
            role: ConversationMessageRole.Status,
            content: '',
            timestamp: '2024-01-01T00:00:02.000Z',
            custom_content: {
              event_type: StatusEvent.ModelChanged,
              previous_deployment_id: 'gpt-4o',
              new_deployment_id: 'form-example',
            },
          },
        ],
      };

      const { sendSpy } = await callStream(conversation, '', 'form-example', {
        form_value: { button: 2 },
      });

      expect(sendSpy.mock.calls[0][1].body.messages).toEqual([
        {
          role: ConversationMessageRole.User,
          content: 'Pick a number',
        },
        {
          role: ConversationMessageRole.Assistant,
          content: 'Pick a number',
          custom_content: {
            form_schema: {
              type: 'object',
              properties: { button: { type: 'number' } },
            },
          },
        },
        {
          role: ConversationMessageRole.User,
          content: '',
          custom_content: { form_value: { button: 2 } },
        },
      ]);
      expect(sendSpy.mock.calls[0][1].body.custom_fields).toBeUndefined();
    });
  });
});
