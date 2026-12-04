import { ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import type { FeatureFlagsService } from '../../../app-config/feature-flags/feature-flags.service';
import { FeatureKey } from '../../../app-config/feature-flags/feature-key.enum';
import type { DeploymentsService } from '../../../deployments/deployments.service';
import { DeploymentItemType } from '../../../deployments/dto/deployment-item.dto';
import type { DialClientService } from '../../../dial/dial-client.service';
import { ConversationMessageRole } from '../../dto/conversation-message.dto';
import { CompletionMode } from '../../dto/send-completion.dto';
import { ChatCompletionsAdapter } from '../../generation/chat-completions.adapter';
import { ConversationGenerationService } from '../../generation/conversation-generation.service';
import { generationRequestsTotal } from '../../generation/generation-metrics';
import { ConversationErrorCode } from '../../types/conversation-error-code.enum';
import { ConversationStreamingService } from '../conversation-streaming.service';
import {
  createRunStreamCompletion,
  makeMockRes,
  textToStream,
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
  let chatCompletionsAdapter: ChatCompletionsAdapter;
  let mockDialClient: DialClientService;
  let mockGenerationService: ConversationGenerationService;
  let mockDeploymentsService: DeploymentsService;
  let mockFeatureFlagsService: FeatureFlagsService;

  const runStreamCompletion = createRunStreamCompletion(() => service);

  beforeEach(() => {
    ({
      service,
      chatCompletionsAdapter,
      mockDialClient,
      mockGenerationService,
      mockDeploymentsService,
      mockFeatureFlagsService,
    } = setupStreamingService());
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
      budget?: string,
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
        budget,
      );
      return { sendSpy, res };
    };

    it('refuses with conversationModelHidden and sends nothing when the requested model is hidden', async () => {
      vi.mocked(mockDeploymentsService.resolveDeploymentItem).mockResolvedValue(
        { id: 'gpt-4o', isHidden: true } as never,
      );

      const error = await callStream(baseConversation, 'Hello', 'gpt-4o').catch(
        (err: unknown) => err,
      );

      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        code: ConversationErrorCode.ModelHidden,
      });
      expect(
        mockDialClient.client.sendChatCompletionRequest,
      ).not.toHaveBeenCalled();
    });

    it('streams normally once the conversation is switched to a visible model', async () => {
      vi.mocked(mockDeploymentsService.resolveDeploymentItem).mockResolvedValue(
        { id: 'gpt-4o-mini', isHidden: false } as never,
      );

      const { sendSpy } = await callStream(
        { ...baseConversation, messages: [] },
        'Hello',
        'gpt-4o-mini',
      );

      expect(sendSpy).toHaveBeenCalled();
    });

    it('forwards the client channel id as X-DIAL-CLIENT-CHANNEL-ID when provided', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
        undefined,
        CompletionMode.Append,
        [': keepalive\n\n'],
        'channel-123',
      );

      expect(sendSpy.mock.calls[0][1].headers).toMatchObject({
        'X-DIAL-CLIENT-CHANNEL-ID': 'channel-123',
      });
    });

    it('forwards the stable conversation id as X-CONVERSATION-ID for Chat Completions', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
      );

      expect(sendSpy.mock.calls[0][1].headers).toMatchObject({
        'X-CONVERSATION-ID': baseConversation.id,
      });
    });

    it('forwards the job title as X-JOB-TITLE for Chat Completions', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
        undefined,
        CompletionMode.Append,
        [': keepalive\n\n'],
        undefined,
        undefined,
        undefined,
        'Lead Software Engineer',
      );

      expect(sendSpy.mock.calls[0][1].headers).toMatchObject({
        'X-JOB-TITLE': 'Lead Software Engineer',
      });
    });

    it.each([
      [
        'omits X-JOB-TITLE for Chat Completions when no job title is provided',
        { header: 'X-JOB-TITLE' },
      ],
      [
        'omits X-DIAL-CLIENT-CHANNEL-ID when no channel id is provided',
        { header: 'X-DIAL-CLIENT-CHANNEL-ID' },
      ],
      [
        'omits X-Timezone when no request timezone is provided',
        { header: 'X-Timezone' },
      ],
      [
        'omits X-Lang when no request language is provided',
        { header: 'X-Lang' },
      ],
      [
        'omits X-DIAL-BUDGET when no budget is provided',
        { header: 'X-DIAL-BUDGET' },
      ],
    ])('%s', async (_name, { header }) => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
      );

      expect(sendSpy.mock.calls[0][1].headers).not.toHaveProperty(header);
    });

    it('percent-encodes non-Latin-1 characters in X-CONVERSATION-ID so the request reaches DIAL Core', async () => {
      /*
       * A new conversation's id embeds the user-authored title, so a prompt
       * containing an em dash / Cyrillic / an emoji used to make every
       * completion request for it throw a ByteString conversion TypeError.
       */
      const conversation = {
        ...baseConversation,
        id: 'test-bucket/gpt-4o__Привет — 🙂__11111111-1111-1111-1111-111111111111',
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
      );

      const headerValue = (
        sendSpy.mock.calls[0][1].headers as Record<string, string>
      )['X-CONVERSATION-ID'];
      expect(headerValue).toBe(
        'test-bucket/gpt-4o__%D0%9F%D1%80%D0%B8%D0%B2%D0%B5%D1%82 %E2%80%94 %F0%9F%99%82__11111111-1111-1111-1111-111111111111',
      );
      expect(decodeURIComponent(headerValue)).toBe(conversation.id);
      expect(() =>
        new Headers().set('X-CONVERSATION-ID', headerValue),
      ).not.toThrow();
    });

    it('forwards the request timezone as X-Timezone when provided', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
        undefined,
        CompletionMode.Append,
        [': keepalive\n\n'],
        undefined,
        'Asia/Tokyo',
      );

      expect(sendSpy.mock.calls[0][1].headers).toMatchObject({
        'X-Timezone': 'Asia/Tokyo',
      });
    });

    it('forwards the request language as X-Lang when provided', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
        undefined,
        CompletionMode.Append,
        [': keepalive\n\n'],
        undefined,
        undefined,
        'uk',
      );

      expect(sendSpy.mock.calls[0][1].headers).toMatchObject({
        'X-Lang': 'uk',
      });
    });

    it('keeps timezone values isolated across concurrent completion requests', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: conversation,
      } as never);
      const sendSpy = vi
        .spyOn(mockDialClient.client, 'sendChatCompletionRequest')
        .mockImplementation(async () => ({
          data: {},
          response: new Response(textToStream(['data: [DONE]\n\n']), {
            status: 200,
          }),
        })) as ReturnType<typeof vi.fn>;

      await Promise.all([
        runStreamCompletion(
          'test-path-a',
          'test-token',
          'test-bucket',
          'test-gen-id-a',
          CompletionMode.Append,
          'First',
          undefined,
          'gpt-4o',
          undefined,
          'test-session-id',
          makeMockRes(),
          undefined,
          'Europe/Warsaw',
        ),
        runStreamCompletion(
          'test-path-b',
          'test-token',
          'test-bucket',
          'test-gen-id-b',
          CompletionMode.Append,
          'Second',
          undefined,
          'gpt-4o',
          undefined,
          'test-session-id',
          makeMockRes(),
          undefined,
          'Asia/Tokyo',
        ),
      ]);

      const timezones = sendSpy.mock.calls.map(
        (call) => (call[1].headers as Record<string, string>)['X-Timezone'],
      );
      expect(timezones).toEqual(
        expect.arrayContaining(['Europe/Warsaw', 'Asia/Tokyo']),
      );
    });

    it('does not include the request timezone in service logs', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };
      const debugSpy = vi.spyOn(service['logger'], 'debug');
      const logSpy = vi.spyOn(service['logger'], 'log');
      const warnSpy = vi.spyOn(service['logger'], 'warn');
      const errorSpy = vi.spyOn(service['logger'], 'error');
      const adapterSpies = (['debug', 'log', 'warn', 'error'] as const).map(
        (level) => vi.spyOn(chatCompletionsAdapter['logger'], level),
      );

      await callStream(
        conversation,
        'Next message',
        'gpt-4o',
        undefined,
        CompletionMode.Append,
        [': keepalive\n\n'],
        undefined,
        'Pacific/Auckland',
      );

      const loggedValues = [
        debugSpy,
        logSpy,
        warnSpy,
        errorSpy,
        ...adapterSpies,
      ]
        .flatMap((spy) => spy.mock.calls)
        .flat()
        .join(' ');
      expect(loggedValues).not.toContain('Pacific/Auckland');
    });

    it('uses Responses API when the server-resolved deployment supports it', async () => {
      vi.mocked(mockDeploymentsService.getDeploymentDetails).mockResolvedValue({
        id: 'gpt-4o',
        type: DeploymentItemType.Model,
        modelDetails: {
          features: { responsesApi: true, temperature: true },
        },
      });
      const createResponseSpy = vi
        .spyOn(mockDialClient.client, 'createResponse')
        .mockResolvedValue({
          response: new Response(
            textToStream([
              'data: {"type":"response.output_text.delta","delta":"Hello"}\n\n',
              'data: {"type":"response.completed","response":{"id":"resp-1","status":"completed"}}\n\n',
            ]),
            { status: 200 },
          ),
        } as never);

      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy, res } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
        undefined,
        CompletionMode.Append,
        [': keepalive\n\n'],
        undefined,
        'Europe/Warsaw',
      );

      expect(createResponseSpy).toHaveBeenCalledOnce();
      expect(createResponseSpy.mock.calls[0][0].body).toMatchObject({
        model: 'gpt-4o',
        stream: true,
        store: false,
        temperature: 1,
      });
      expect(createResponseSpy.mock.calls[0][0].headers).toMatchObject({
        'X-Timezone': 'Europe/Warsaw',
        'X-CONVERSATION-ID': baseConversation.id,
      });
      expect(sendSpy).not.toHaveBeenCalled();
      expect(res.getWritten()).toContain('Hello');
      expect(res.getWritten()).toContain('data: [DONE]');
    });

    it('forwards the picked budget as X-DIAL-BUDGET for Chat Completions', async () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
        undefined,
        CompletionMode.Append,
        [': keepalive\n\n'],
        undefined,
        undefined,
        undefined,
        undefined,
        'PRJ/team-a',
      );

      expect(sendSpy.mock.calls[0][1].headers).toMatchObject({
        'X-DIAL-BUDGET': 'PRJ/team-a',
      });
    });

    it('forwards the picked budget as X-DIAL-BUDGET for the Responses API, and omits it without one', async () => {
      vi.mocked(mockDeploymentsService.getDeploymentDetails).mockResolvedValue({
        id: 'gpt-4o',
        type: DeploymentItemType.Model,
        modelDetails: { features: { responsesApi: true } },
      });
      const createResponseSpy = vi
        .spyOn(mockDialClient.client, 'createResponse')
        .mockImplementation(
          async () =>
            ({
              response: new Response(
                textToStream([
                  'data: {"type":"response.completed","response":{"id":"resp-1","status":"completed"}}\n\n',
                ]),
                { status: 200 },
              ),
            }) as never,
        );
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      await callStream(
        conversation,
        'Next message',
        'gpt-4o',
        undefined,
        CompletionMode.Append,
        [': keepalive\n\n'],
        undefined,
        undefined,
        undefined,
        undefined,
        'PRJ/team-a',
      );
      expect(createResponseSpy.mock.calls[0][0].headers).toMatchObject({
        'X-DIAL-BUDGET': 'PRJ/team-a',
      });

      await callStream(conversation, 'Next message', 'gpt-4o');
      expect(createResponseSpy.mock.calls[1][0].headers).not.toHaveProperty(
        'X-DIAL-BUDGET',
      );
    });

    it('forwards the job title as X-JOB-TITLE for the Responses API', async () => {
      vi.mocked(mockDeploymentsService.getDeploymentDetails).mockResolvedValue({
        id: 'gpt-4o',
        type: DeploymentItemType.Model,
        modelDetails: { features: { responsesApi: true } },
      });
      const createResponseSpy = vi
        .spyOn(mockDialClient.client, 'createResponse')
        .mockResolvedValue({
          response: new Response(
            textToStream([
              'data: {"type":"response.completed","response":{"id":"resp-1","status":"completed"}}\n\n',
            ]),
            { status: 200 },
          ),
        } as never);

      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      await callStream(
        conversation,
        'Next message',
        'gpt-4o',
        undefined,
        CompletionMode.Append,
        [': keepalive\n\n'],
        undefined,
        undefined,
        undefined,
        'Lead Software Engineer',
      );

      expect(createResponseSpy.mock.calls[0][0].headers).toMatchObject({
        'X-JOB-TITLE': 'Lead Software Engineer',
      });
    });

    it('resolves the feature flag via FeatureFlagsService.isEnabled with the fixed server context', async () => {
      vi.mocked(mockDeploymentsService.getDeploymentDetails).mockResolvedValue({
        id: 'gpt-4o',
        type: DeploymentItemType.Model,
        modelDetails: { features: { responsesApi: true } },
      });

      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      await callStream(conversation, 'Next message', 'gpt-4o');

      expect(mockFeatureFlagsService.isEnabled).toHaveBeenCalledWith(
        FeatureKey.ResponsesApiEnabled,
        { appId: 'chat-api' },
      );
    });

    it('falls back to Chat Completions when the feature flag is disabled, even though the deployment supports Responses', async () => {
      vi.mocked(mockFeatureFlagsService.isEnabled).mockResolvedValue(false);
      vi.mocked(mockDeploymentsService.getDeploymentDetails).mockResolvedValue({
        id: 'gpt-4o',
        type: DeploymentItemType.Model,
        modelDetails: { features: { responsesApi: true, temperature: true } },
      });
      const createResponseSpy = vi.spyOn(
        mockDialClient.client,
        'createResponse',
      );

      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
      );

      expect(sendSpy).toHaveBeenCalledOnce();
      expect(createResponseSpy).not.toHaveBeenCalled();
    });

    describe('background start', () => {
      const userMessage = {
        id: 'u1',
        role: ConversationMessageRole.User,
        content: 'Hello',
        timestamp: '2024-01-01T00:00:00.000Z',
      };
      const pendingAssistant = {
        role: ConversationMessageRole.Assistant,
        content: '',
        timestamp: '2024-01-01T00:00:01.000Z',
        responseId: 'dial_r0',
        backgroundGeneration: {
          generationId: 'other-gen',
          status: 'pending',
          startedAt: 1,
        },
      };

      it.each([
        [CompletionMode.Append],
        [CompletionMode.Regenerate],
        [CompletionMode.Edit],
      ])(
        'rejects a %s request with 409 while a background message is pending, whatever the flags',
        async (mode) => {
          vi.mocked(mockFeatureFlagsService.isEnabled).mockResolvedValue(false);
          vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
            data: {
              ...baseConversation,
              messages: [userMessage, pendingAssistant],
            },
          } as never);
          const sendSpy = vi.spyOn(
            mockDialClient.client,
            'sendChatCompletionRequest',
          );
          const createResponseSpy = vi.spyOn(
            mockDialClient.client,
            'createResponse',
          );

          await expect(
            runStreamCompletion(
              'test-path',
              'test-token',
              'test-bucket',
              'test-gen-id',
              mode,
              'Next message',
              mode === CompletionMode.Append ? undefined : 1,
              'gpt-4o',
              undefined,
              'test-session-id',
              makeMockRes() as never,
            ),
          ).rejects.toBeInstanceOf(ConflictException);
          expect(sendSpy).not.toHaveBeenCalled();
          expect(createResponseSpy).not.toHaveBeenCalled();
          expect(mockGenerationService.error).toHaveBeenCalled();
        },
      );

      it('starts an eligible deployment as a background job', async () => {
        vi.mocked(mockFeatureFlagsService.isEnabled).mockResolvedValue(true);
        vi.mocked(
          mockDeploymentsService.getDeploymentDetails,
        ).mockResolvedValue({
          id: 'gpt-4o',
          type: DeploymentItemType.Model,
          modelDetails: { features: { responsesApi: true } },
        });
        vi.mocked(
          mockDeploymentsService.getDeploymentInterfaces,
        ).mockResolvedValue(['chat', 'openaiResponses']);
        vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
          data: { ...baseConversation, messages: [userMessage] },
          response: new Response(null, {
            status: 200,
            headers: { ETag: '"v1"' },
          }),
        } as never);
        vi.spyOn(mockDialClient.client, 'saveConversation').mockResolvedValue({
          data: {},
          response: new Response(null, { status: 200 }),
        } as never);
        const createResponseSpy = vi
          .spyOn(mockDialClient.client, 'createResponse')
          .mockResolvedValue({
            response: new Response(
              new ReadableStream<Uint8Array>({
                start(controller) {
                  controller.close();
                },
              }),
              { status: 200 },
            ),
          } as never);

        await runStreamCompletion(
          'test-path',
          'test-token',
          'test-bucket',
          'test-gen-id',
          CompletionMode.Append,
          'Next message',
          undefined,
          'gpt-4o',
          undefined,
          'test-session-id',
          makeMockRes() as never,
        );

        const body = createResponseSpy.mock.calls[0][0].body as Record<
          string,
          unknown
        >;
        expect(body).toMatchObject({
          store: true,
          background: true,
          stream: true,
        });
        const [, , saveInit] = vi.mocked(mockDialClient.client.saveConversation)
          .mock.calls[0] as unknown as [
          string,
          string,
          { headers: Record<string, string>; body: { messages: unknown[] } },
        ];
        expect(saveInit.headers['If-Match']).toBe('"v1"');
        expect(saveInit.body.messages.at(-1)).toMatchObject({
          backgroundGeneration: {
            generationId: 'test-gen-id',
            status: 'pending',
          },
        });
      });
    });

    describe('background start — preparation bound', () => {
      it('clears the preparation timer before the background placeholder save', async () => {
        vi.mocked(mockFeatureFlagsService.isEnabled).mockResolvedValue(true);
        vi.mocked(
          mockDeploymentsService.getDeploymentDetails,
        ).mockResolvedValue({
          id: 'gpt-4o',
          type: DeploymentItemType.Model,
          modelDetails: { features: { responsesApi: true } },
        });
        vi.mocked(
          mockDeploymentsService.getDeploymentInterfaces,
        ).mockResolvedValue(['chat', 'openaiResponses']);
        vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
          data: { ...baseConversation, messages: [] },
          response: new Response(null, {
            status: 200,
            headers: { ETag: '"v1"' },
          }),
        } as never);
        let resolvePlaceholder: (value: unknown) => void = () => undefined;
        const saveSpy = vi
          .spyOn(mockDialClient.client, 'saveConversation')
          .mockResolvedValue({
            data: {},
            response: new Response(null, { status: 200 }),
          } as never)
          .mockImplementationOnce(
            () =>
              new Promise((resolve) => {
                resolvePlaceholder = resolve;
              }) as never,
          );
        vi.spyOn(mockDialClient.client, 'createResponse').mockResolvedValue({
          response: new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                controller.close();
              },
            }),
            { status: 200 },
          ),
        } as never);

        vi.useFakeTimers();
        try {
          const run = runStreamCompletion(
            'test-path',
            'test-token',
            'test-bucket',
            'test-gen-id',
            CompletionMode.Append,
            'Next message',
            undefined,
            'gpt-4o',
            undefined,
            'test-session-id',
            makeMockRes() as never,
          );
          await vi.advanceTimersByTimeAsync(30_000);

          expect(saveSpy).toHaveBeenCalledOnce();
          expect(vi.getTimerCount()).toBe(0);
          expect(
            mockGenerationService.abandonPreparation,
          ).not.toHaveBeenCalled();

          resolvePlaceholder({
            data: {},
            response: new Response(null, { status: 200 }),
          });
          await run;
        } finally {
          vi.useRealTimers();
        }
      });
    });

    describe('background eligibility', () => {
      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };
      const responsesStream = () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(
                new TextEncoder().encode(
                  'data: {"type":"response.completed","response":{"id":"r1","status":"completed"}}\n\n',
                ),
              );
              controller.close();
            },
          }),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        );
      const flags = (enabled: Partial<Record<FeatureKey, boolean>>) =>
        vi
          .mocked(mockFeatureFlagsService.isEnabled)
          .mockImplementation(async (key) => enabled[key] === true);

      it('makes no interfaces lookup and sends a stateless request when the background flag is off', async () => {
        flags({ [FeatureKey.ResponsesApiEnabled]: true });
        vi.mocked(
          mockDeploymentsService.getDeploymentDetails,
        ).mockResolvedValue({
          id: 'gpt-4o',
          type: DeploymentItemType.Model,
          modelDetails: { features: { responsesApi: true } },
        });
        vi.mocked(
          mockDeploymentsService.getDeploymentInterfaces,
        ).mockResolvedValue(['openaiResponses']);
        const createResponseSpy = vi
          .spyOn(mockDialClient.client, 'createResponse')
          .mockResolvedValue({ response: responsesStream() } as never);

        await callStream(conversation, 'Next message', 'gpt-4o');

        expect(
          mockDeploymentsService.getDeploymentInterfaces,
        ).not.toHaveBeenCalled();
        const body = createResponseSpy.mock.calls[0][0].body as Record<
          string,
          unknown
        >;
        expect(body.store).toBe(false);
        expect(body).not.toHaveProperty('background');
      });

      it('uses Chat Completions without an interfaces lookup when the deployment lacks the Responses capability', async () => {
        flags({
          [FeatureKey.ResponsesApiEnabled]: true,
          [FeatureKey.ResponsesBackgroundEnabled]: true,
        });
        vi.mocked(
          mockDeploymentsService.getDeploymentDetails,
        ).mockResolvedValue({
          id: 'gpt-4o',
          type: DeploymentItemType.Model,
          modelDetails: { features: { responsesApi: false } },
        });
        vi.mocked(
          mockDeploymentsService.getDeploymentInterfaces,
        ).mockResolvedValue(['openaiResponses']);
        const createResponseSpy = vi.spyOn(
          mockDialClient.client,
          'createResponse',
        );

        const { sendSpy } = await callStream(
          conversation,
          'Next message',
          'gpt-4o',
        );

        expect(sendSpy).toHaveBeenCalledOnce();
        expect(createResponseSpy).not.toHaveBeenCalled();
        expect(
          mockDeploymentsService.getDeploymentInterfaces,
        ).not.toHaveBeenCalled();
      });

      it.each([
        ['does not list openaiResponses', async () => ['chat']],
        [
          'lookup fails',
          async () => {
            throw new Error('Core down');
          },
        ],
      ])(
        'sends a stateless Responses request when the interfaces %s',
        async (_label, interfaces) => {
          flags({
            [FeatureKey.ResponsesApiEnabled]: true,
            [FeatureKey.ResponsesBackgroundEnabled]: true,
          });
          vi.mocked(
            mockDeploymentsService.getDeploymentDetails,
          ).mockResolvedValue({
            id: 'gpt-4o',
            type: DeploymentItemType.Model,
            modelDetails: { features: { responsesApi: true } },
          });
          vi.mocked(
            mockDeploymentsService.getDeploymentInterfaces,
          ).mockImplementation(interfaces as never);
          const createResponseSpy = vi
            .spyOn(mockDialClient.client, 'createResponse')
            .mockResolvedValue({ response: responsesStream() } as never);

          await callStream(conversation, 'Next message', 'gpt-4o');

          expect(
            mockDeploymentsService.getDeploymentInterfaces,
          ).toHaveBeenCalledWith('user1', 'gpt-4o', 'test-token');
          const body = createResponseSpy.mock.calls[0][0].body as Record<
            string,
            unknown
          >;
          expect(body.store).toBe(false);
          expect(body).not.toHaveProperty('background');
        },
      );
    });

    it('uses Chat Completions when the flag is enabled but the deployment does not support Responses', async () => {
      vi.mocked(mockFeatureFlagsService.isEnabled).mockResolvedValue(true);
      vi.mocked(mockDeploymentsService.getDeploymentDetails).mockResolvedValue({
        id: 'gpt-4o',
        type: DeploymentItemType.Model,
        modelDetails: { features: { responsesApi: false } },
      });
      const createResponseSpy = vi.spyOn(
        mockDialClient.client,
        'createResponse',
      );

      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
      );

      expect(sendSpy).toHaveBeenCalledOnce();
      expect(createResponseSpy).not.toHaveBeenCalled();
    });

    it('falls back to Chat Completions when feature-flag resolution has already failed closed', async () => {
      /*
       * FeatureFlagsService.isEnabled never rejects — it catches internally
       * and resolves `false` on any resolution failure (see
       * feature-flags.service.ts). ConversationStreamingService relies on
       * that contract rather than adding its own catch, so this test mocks
       * the already-fail-closed outcome rather than a rejected promise.
       */
      vi.mocked(mockFeatureFlagsService.isEnabled).mockResolvedValue(false);
      vi.mocked(mockDeploymentsService.getDeploymentDetails).mockResolvedValue({
        id: 'gpt-4o',
        type: DeploymentItemType.Model,
        modelDetails: { features: { responsesApi: true } },
      });
      const createResponseSpy = vi.spyOn(
        mockDialClient.client,
        'createResponse',
      );

      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy, res } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
      );

      expect(sendSpy).toHaveBeenCalledOnce();
      expect(createResponseSpy).not.toHaveBeenCalled();
      expect(mockGenerationService.error).not.toHaveBeenCalled();
      expect(res.getWritten()).not.toBe('');
    });

    it('omits temperature from the Chat Completions request when the deployment does not support it', async () => {
      vi.mocked(mockDeploymentsService.getDeploymentDetails).mockResolvedValue({
        id: 'gpt-4o',
        type: DeploymentItemType.Model,
        modelDetails: { features: { temperature: false } },
      });

      const conversation = {
        ...baseConversation,
        temperature: 1,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
      );

      expect(sendSpy.mock.calls[0][1].body).not.toHaveProperty('temperature');
    });

    it('includes temperature in the Chat Completions request when the deployment supports it', async () => {
      vi.mocked(mockDeploymentsService.getDeploymentDetails).mockResolvedValue({
        id: 'gpt-4o',
        type: DeploymentItemType.Model,
        modelDetails: { features: { temperature: true } },
      });

      const conversation = {
        ...baseConversation,
        temperature: 1,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
      );

      expect(sendSpy.mock.calls[0][1].body).toMatchObject({ temperature: 1 });
    });

    it('still rejects a toolset target with 400 regardless of the feature flag state', async () => {
      for (const flagEnabled of [true, false]) {
        vi.mocked(mockFeatureFlagsService.isEnabled).mockResolvedValue(
          flagEnabled,
        );
        vi.mocked(
          mockDeploymentsService.getDeploymentDetails,
        ).mockResolvedValue({
          id: 'my-toolset',
          type: 'toolset',
        } as never);

        const res = makeMockRes();
        await expect(
          runStreamCompletion(
            'test-path',
            'test-token',
            'test-bucket',
            'test-gen-id',
            CompletionMode.Append,
            'Hello',
            undefined,
            'my-toolset',
            undefined,
            'test-session-id',
            res as never,
          ),
        ).rejects.toThrow(/toolset and cannot be used for generation/);
      }
    });

    it('records generation.requests with generation.api=chat_completions when the flag suppresses an otherwise-eligible Responses selection', async () => {
      vi.mocked(mockFeatureFlagsService.isEnabled).mockResolvedValue(false);
      vi.mocked(mockDeploymentsService.getDeploymentDetails).mockResolvedValue({
        id: 'gpt-4o',
        type: DeploymentItemType.Model,
        modelDetails: { features: { responsesApi: true } },
      });
      const addSpy = vi.spyOn(generationRequestsTotal, 'add');

      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      await callStream(conversation, 'Next message', 'gpt-4o');

      expect(addSpy).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ 'generation.api': 'chat_completions' }),
      );
    });

    it('does not retry through Chat Completions when a Responses request fails after it has started (flag enabled)', async () => {
      vi.mocked(mockFeatureFlagsService.isEnabled).mockResolvedValue(true);
      vi.mocked(mockDeploymentsService.getDeploymentDetails).mockResolvedValue({
        id: 'gpt-4o',
        type: DeploymentItemType.Model,
        modelDetails: { features: { responsesApi: true } },
      });
      const createResponseSpy = vi
        .spyOn(mockDialClient.client, 'createResponse')
        .mockResolvedValue({
          response: new Response(null, {
            status: 502,
            statusText: 'Bad Gateway',
          }),
        } as never);

      const conversation = {
        ...baseConversation,
        messages: [
          {
            id: 'u1',
            role: ConversationMessageRole.User,
            content: 'Hello',
            timestamp: '2024-01-01T00:00:00.000Z',
          },
        ],
      };

      const { sendSpy } = await callStream(
        conversation,
        'Next message',
        'gpt-4o',
      );

      expect(createResponseSpy).toHaveBeenCalledOnce();
      expect(sendSpy).not.toHaveBeenCalled();
    });
  });
});
