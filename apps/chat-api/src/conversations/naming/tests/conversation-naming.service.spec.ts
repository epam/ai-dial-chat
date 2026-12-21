import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi, type Mocked } from 'vitest';
import type { AppConfigService } from '../../../app-config/app-config.service';
import { FeatureKey } from '../../../app-config/feature-flags/feature-key.enum';
import type { EnvironmentVariables } from '../../../config/environment.config';
import type { DialClientService } from '../../../dial/dial-client.service';
import type { ConversationResponseDto } from '../../../openapi/openapi-response.dto';
import type { ConversationPersistencePort } from '../../conversation-persistence.port';
import { ConversationMessageRole } from '../../dto/conversation-message.dto';
import { runConditionalUpdate } from '../../persistence/conversation-persistence.service';
import { CONVERSATION_NAMING_SYSTEM_PROMPT } from '../../prompts/conversation-naming.prompt';
import { ConversationNamingService } from '../conversation-naming.service';

const makeConversation = (
  overrides: Partial<ConversationResponseDto> = {},
): ConversationResponseDto => ({
  id: 'test-bucket/gpt-4o__Hello',
  folderId: 'test-bucket',
  name: 'Hello',
  model: { id: 'gpt-4o' },
  prompt: '',
  temperature: 1,
  messages: [
    {
      id: 'user-1',
      role: ConversationMessageRole.User,
      content: 'How does Docker networking work?',
      timestamp: new Date().toISOString(),
    },
    {
      id: 'assistant-1',
      role: ConversationMessageRole.Assistant,
      content: 'Docker uses bridge networks by default.',
      timestamp: new Date().toISOString(),
    },
  ],
  lastActivityDate: Date.now(),
  updatedAt: Date.now(),
  selectedAddons: [],
  assistantModelId: 'gpt-4o',
  ...overrides,
});

describe('ConversationNamingService', () => {
  let service: ConversationNamingService;
  let mockAppConfigService: { isEnabled: ReturnType<typeof vi.fn> };
  let mockConversationPersistence: Mocked<ConversationPersistencePort>;
  let mockConfigService: Pick<ConfigService<EnvironmentVariables>, 'get'>;
  let mockDialClient: DialClientService;
  let namingPrompt: string | undefined;
  let mockReadState: {
    carryProjectConversationViewed: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    namingPrompt = undefined;
    mockReadState = {
      carryProjectConversationViewed: vi.fn().mockResolvedValue(undefined),
    };
    mockAppConfigService = {
      isEnabled: vi.fn().mockResolvedValue(true),
    };
    mockConversationPersistence = {
      getConversation: vi
        .fn()
        .mockResolvedValue(
          makeConversation({ name: 'Docker networking basics' }),
        ),
      saveConversation: vi.fn().mockResolvedValue(makeConversation()),
      readConversationWithEtag: vi.fn().mockResolvedValue({
        conversation: makeConversation({ name: 'Docker networking basics' }),
        etag: '"v1"',
      }),
      saveConversationIfMatch: vi
        .fn()
        .mockResolvedValue({ isSaved: true, conversation: makeConversation() }),
      updateConversation: vi.fn(
        (
          ...args: Parameters<ConversationPersistencePort['updateConversation']>
        ) =>
          runConditionalUpdate(mockConversationPersistence as never, ...args),
      ),
    };
    mockConfigService = {
      get: vi.fn((key: string) => {
        if (key === 'CONVERSATION_NAMING_SYSTEM_PROMPT') return namingPrompt;
        if (key === 'DIAL_CORE_URL') return 'http://localhost:3000';
        if (key === 'UTILITY_MODEL') return 'utility-model';
        if (key === 'DIAL_API_KEY') return 'dial-api-key';
        if (key === 'UTILITY_NAMING_TIMEOUT_MS') return 10_000;
        return undefined;
      }),
    };
    mockDialClient = {
      client: { sendChatCompletionRequest: vi.fn() },
      baseUrl: 'http://localhost:3000',
      dialApiVersion: '2024-10-21',
    } as unknown as DialClientService;

    service = new ConversationNamingService(
      mockDialClient,
      mockConfigService as ConfigService<EnvironmentVariables>,
      mockAppConfigService as unknown as AppConfigService,
      mockConversationPersistence,
      mockReadState as never,
    );

    vi.spyOn(
      mockDialClient.client,
      'sendChatCompletionRequest',
    ).mockResolvedValue({
      response: { ok: true },
      data: {
        choices: [{ message: { content: 'Docker networking basics' } }],
      },
    } as never);
  });

  it.each([
    undefined,
    '',
    ' \t\n ',
    '  Return only a title.\nPreserve العربية.\n',
  ])(
    'uses the configured prompt or default in both naming flows (%j)',
    async (prompt) => {
      namingPrompt = prompt;
      await service['runMaybeRenameAfterFirstReply'](
        'gpt-4o__Hello',
        'test-token',
        'test-bucket',
        makeConversation(),
      );
      await service.generateTitle('gpt-4o__Hello', 'test-token', 'test-bucket');
      const send = vi.mocked(mockDialClient.client.sendChatCompletionRequest);
      expect(send).toHaveBeenCalledTimes(2);
      for (const [index, headers] of [
        { 'Api-Key': 'dial-api-key' },
        { Authorization: 'Bearer test-token' },
      ].entries()) {
        expect(send).toHaveBeenNthCalledWith(
          index + 1,
          'utility-model',
          expect.objectContaining({
            body: {
              messages: [
                {
                  role: 'system',
                  content: prompt?.trim()
                    ? prompt
                    : CONVERSATION_NAMING_SYSTEM_PROMPT,
                },
                {
                  role: 'user',
                  content: expect.stringContaining(
                    'How does Docker networking work?',
                  ),
                },
              ],
              stream: false,
            },
            headers,
          }),
        );
      }
    },
  );

  it('renames the conversation after a successful LLM response', async () => {
    await service['runMaybeRenameAfterFirstReply'](
      'gpt-4o__Hello',
      'test-token',
      'test-bucket',
      makeConversation(),
    );

    expect(mockAppConfigService.isEnabled).toHaveBeenCalledWith(
      FeatureKey.LlmConversationNaming,
      expect.any(Object),
    );
    expect(
      mockDialClient.client.sendChatCompletionRequest,
    ).toHaveBeenCalledWith(
      'utility-model',
      expect.objectContaining({
        body: expect.objectContaining({
          stream: false,
          messages: expect.arrayContaining([
            expect.objectContaining({
              role: 'system',
              content: CONVERSATION_NAMING_SYSTEM_PROMPT,
            }),
            expect.objectContaining({
              role: 'user',
              content: expect.stringContaining(
                'How does Docker networking work?',
              ),
            }),
          ]),
        }),
        headers: { 'Api-Key': 'dial-api-key' },
      }),
    );
    expect(
      mockConversationPersistence.readConversationWithEtag,
    ).toHaveBeenCalledWith('gpt-4o__Hello', 'test-token', 'test-bucket');
    expect(
      mockConversationPersistence.saveConversationIfMatch,
    ).toHaveBeenCalledWith(
      'gpt-4o__Hello',
      'test-token',
      'test-bucket',
      expect.objectContaining({
        name: 'Docker networking basics',
        llmNamingDone: true,
      }),
      '"v1"',
    );
  });

  it("carries the caller's viewed version of a project chat over its display-name write", async () => {
    const locator = 'projects/a1b2c3/q4/.conversations/gpt-4o__Hello__1';
    mockConversationPersistence.readConversationWithEtag
      .mockResolvedValueOnce({
        conversation: makeConversation({ name: 'Hello' }),
        etag: '"v1"',
      })
      .mockResolvedValueOnce({
        conversation: makeConversation({ name: 'Docker networking basics' }),
        etag: '"v2"',
      });

    await service['runMaybeRenameAfterFirstReply'](
      locator,
      'test-token',
      'a1b2c3',
      makeConversation(),
    );

    expect(mockReadState.carryProjectConversationViewed).toHaveBeenCalledWith(
      'projects/a1b2c3/q4',
      locator,
      '"v1"',
      '"v2"',
      'test-token',
      'a1b2c3',
    );
  });

  it('leaves the read state of a top-level chat alone', async () => {
    await service['runMaybeRenameAfterFirstReply'](
      'gpt-4o__Hello',
      'test-token',
      'test-bucket',
      makeConversation(),
    );

    expect(mockReadState.carryProjectConversationViewed).not.toHaveBeenCalled();
  });

  it('re-reads and writes the newer version when the conversation changed concurrently', async () => {
    mockConversationPersistence.readConversationWithEtag
      .mockResolvedValueOnce({
        conversation: makeConversation({ name: 'stale' }),
        etag: '"v1"',
      })
      .mockResolvedValueOnce({
        conversation: makeConversation({ name: 'fresh' }),
        etag: '"v2"',
      });
    mockConversationPersistence.saveConversationIfMatch
      .mockResolvedValueOnce({ isSaved: false })
      .mockResolvedValueOnce({
        isSaved: true,
        conversation: makeConversation(),
      });

    await service['runMaybeRenameAfterFirstReply'](
      'gpt-4o__Hello',
      'test-token',
      'test-bucket',
      makeConversation(),
    );

    const calls =
      mockConversationPersistence.saveConversationIfMatch.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1][4]).toBe('"v2"');
    expect(mockConversationPersistence.saveConversation).not.toHaveBeenCalled();
  });

  it('gives up after three concurrent changes instead of overwriting', async () => {
    mockConversationPersistence.saveConversationIfMatch.mockResolvedValue({
      isSaved: false,
    });

    await service['runMaybeRenameAfterFirstReply'](
      'gpt-4o__Hello',
      'test-token',
      'test-bucket',
      makeConversation(),
    );

    expect(
      mockConversationPersistence.saveConversationIfMatch,
    ).toHaveBeenCalledTimes(3);
    expect(mockConversationPersistence.saveConversation).not.toHaveBeenCalled();
  });

  it('qualifies an application conversation path with the session bucket before reading it back', async () => {
    await service['runMaybeRenameAfterFirstReply'](
      'applications/public/demo/demo-agent__1.0.0__hello__6df498f6-df3c-446c-a651-5ad321f1e53c',
      'test-token',
      'test-bucket',
      makeConversation({
        id: 'test-bucket/applications/public/demo/demo-agent__1.0.0__hello__6df498f6-df3c-446c-a651-5ad321f1e53c',
      }),
    );

    expect(
      mockConversationPersistence.readConversationWithEtag,
    ).toHaveBeenCalledWith(
      'applications/public/demo/demo-agent__1.0.0__hello__6df498f6-df3c-446c-a651-5ad321f1e53c',
      'test-token',
      'test-bucket',
    );
    expect(
      mockConversationPersistence.saveConversationIfMatch,
    ).toHaveBeenCalledWith(
      'applications/public/demo/demo-agent__1.0.0__hello__6df498f6-df3c-446c-a651-5ad321f1e53c',
      'test-token',
      'test-bucket',
      expect.objectContaining({ llmNamingDone: true }),
      '"v1"',
    );
  });

  it('skips naming when DIAL_API_KEY is not configured', async () => {
    vi.mocked(mockConfigService.get).mockImplementation((key: string) => {
      if (key === 'DIAL_CORE_URL') return 'http://localhost:3000';
      if (key === 'UTILITY_MODEL') return 'utility-model';
      if (key === 'UTILITY_NAMING_TIMEOUT_MS') return 10_000;
      return undefined;
    });

    await service['runMaybeRenameAfterFirstReply'](
      'gpt-4o__Hello',
      'test-token',
      'test-bucket',
      makeConversation(),
    );

    expect(
      mockDialClient.client.sendChatCompletionRequest,
    ).not.toHaveBeenCalled();
  });

  it('skips naming when the feature flag is off', async () => {
    mockAppConfigService.isEnabled.mockResolvedValue(false);

    await service['runMaybeRenameAfterFirstReply'](
      'gpt-4o__Hello',
      'test-token',
      'test-bucket',
      makeConversation(),
    );

    expect(
      mockDialClient.client.sendChatCompletionRequest,
    ).not.toHaveBeenCalled();
  });

  it('skips naming when llmNamingDone is already true', async () => {
    await service['runMaybeRenameAfterFirstReply'](
      'gpt-4o__Hello',
      'test-token',
      'test-bucket',
      makeConversation({ llmNamingDone: true }),
    );

    expect(
      mockDialClient.client.sendChatCompletionRequest,
    ).not.toHaveBeenCalled();
  });

  it('skips naming when there are more than two non-status messages', async () => {
    const conversation = makeConversation({
      messages: [
        {
          id: 'user-1',
          role: ConversationMessageRole.User,
          content: 'Hello',
          timestamp: new Date().toISOString(),
        },
        {
          id: 'assistant-1',
          role: ConversationMessageRole.Assistant,
          content: 'Hi',
          timestamp: new Date().toISOString(),
        },
        {
          id: 'user-2',
          role: ConversationMessageRole.User,
          content: 'Follow up',
          timestamp: new Date().toISOString(),
        },
      ],
    });

    await service['runMaybeRenameAfterFirstReply'](
      'gpt-4o__Hello',
      'test-token',
      'test-bucket',
      conversation,
    );

    expect(
      mockDialClient.client.sendChatCompletionRequest,
    ).not.toHaveBeenCalled();
  });

  it('keeps the original name when the LLM call times out', async () => {
    vi.useFakeTimers();
    vi.spyOn(
      mockDialClient.client,
      'sendChatCompletionRequest',
    ).mockImplementation(
      (_modelId, options) =>
        new Promise((_resolve, reject) => {
          const signal = options?.signal;
          if (!(signal instanceof AbortSignal)) {
            reject(new Error('Expected an AbortSignal'));
            return;
          }
          signal.addEventListener('abort', () => {
            const error = new Error('The operation was aborted');
            error.name = 'AbortError';
            reject(error);
          });
        }) as never,
    );

    const promise = service['runMaybeRenameAfterFirstReply'](
      'gpt-4o__Hello',
      'test-token',
      'test-bucket',
      makeConversation(),
    );

    await vi.advanceTimersByTimeAsync(10_000);
    await promise;

    expect(mockConversationPersistence.saveConversation).not.toHaveBeenCalled();
    expect(
      mockConversationPersistence.saveConversationIfMatch,
    ).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('keeps the original name when the LLM response is empty', async () => {
    vi.spyOn(
      mockDialClient.client,
      'sendChatCompletionRequest',
    ).mockResolvedValue({
      response: { ok: true },
      data: { choices: [{ message: { content: '   ' } }] },
    } as never);

    await service['runMaybeRenameAfterFirstReply'](
      'gpt-4o__Hello',
      'test-token',
      'test-bucket',
      makeConversation(),
    );

    expect(mockConversationPersistence.saveConversation).not.toHaveBeenCalled();
    expect(
      mockConversationPersistence.saveConversationIfMatch,
    ).not.toHaveBeenCalled();
  });

  it('skips save when llmNamingDone is already true after refresh', async () => {
    mockConversationPersistence.readConversationWithEtag.mockResolvedValue({
      conversation: makeConversation({ llmNamingDone: true }),
      etag: '"v1"',
    });

    await service['runMaybeRenameAfterFirstReply'](
      'gpt-4o__Hello',
      'test-token',
      'test-bucket',
      makeConversation(),
    );

    expect(mockConversationPersistence.saveConversation).not.toHaveBeenCalled();
  });

  it('skips concurrent rename attempts for the same conversation id', async () => {
    let releaseCompletion: () => void = () => undefined;
    const completionGate = new Promise<void>((resolve) => {
      releaseCompletion = resolve;
    });

    vi.spyOn(
      mockDialClient.client,
      'sendChatCompletionRequest',
    ).mockImplementation(
      () =>
        completionGate.then(() => ({
          response: { ok: true },
          data: {
            choices: [{ message: { content: 'Docker networking basics' } }],
          },
        })) as never,
    );

    const conversation = makeConversation();
    const first = service['runMaybeRenameAfterFirstReply'](
      'gpt-4o__Hello',
      'test-token',
      'test-bucket',
      conversation,
    );
    await Promise.resolve();
    const second = service['runMaybeRenameAfterFirstReply'](
      'gpt-4o__Hello',
      'test-token',
      'test-bucket',
      conversation,
    );

    releaseCompletion();
    await Promise.all([first, second]);

    expect(
      mockDialClient.client.sendChatCompletionRequest,
    ).toHaveBeenCalledTimes(1);
  });

  describe('generateTitle', () => {
    it('returns a sanitised name without persisting or setting llmNamingDone', async () => {
      const name = await service.generateTitle(
        'gpt-4o__Hello',
        'test-token',
        'test-bucket',
      );

      expect(name).toBe('Docker networking basics');
      expect(mockConversationPersistence.getConversation).toHaveBeenCalledWith(
        'gpt-4o__Hello',
        'test-token',
        'test-bucket',
      );
      expect(
        mockConversationPersistence.saveConversation,
      ).not.toHaveBeenCalled();
    });

    it("authenticates the completion call as the calling user, not the operator's DIAL_API_KEY", async () => {
      await service.generateTitle('gpt-4o__Hello', 'test-token', 'test-bucket');

      expect(
        mockDialClient.client.sendChatCompletionRequest,
      ).toHaveBeenCalledWith(
        'utility-model',
        expect.objectContaining({
          headers: { Authorization: 'Bearer test-token' },
        }),
      );
    });

    it('sends X-DIAL-BUDGET only when a budget is given', async () => {
      await service.generateTitle(
        'gpt-4o__Hello',
        'test-token',
        'test-bucket',
        'PRJ/team-a',
      );
      await service.generateTitle('gpt-4o__Hello', 'test-token', 'test-bucket');

      const calls = vi.mocked(mockDialClient.client.sendChatCompletionRequest)
        .mock.calls as unknown as Array<
        [string, { headers: Record<string, string> }]
      >;
      expect(calls[0][1].headers).toEqual({
        Authorization: 'Bearer test-token',
        'X-DIAL-BUDGET': 'PRJ/team-a',
      });
      expect(calls[1][1].headers).toEqual({
        Authorization: 'Bearer test-token',
      });
    });

    it('keeps the background rename free of X-DIAL-BUDGET', async () => {
      await service['runMaybeRenameAfterFirstReply'](
        'gpt-4o__Hello',
        'test-token',
        'test-bucket',
        makeConversation(),
      );

      const [, init] = vi.mocked(
        mockDialClient.client.sendChatCompletionRequest,
      ).mock.calls[0] as unknown as [
        string,
        { headers: Record<string, string> },
      ];
      expect(init.headers).toEqual({ 'Api-Key': 'dial-api-key' });
    });

    it('does not require DIAL_API_KEY to be configured', async () => {
      vi.mocked(mockConfigService.get).mockImplementation((key: string) => {
        if (key === 'DIAL_CORE_URL') return 'http://localhost:3000';
        if (key === 'UTILITY_MODEL') return 'utility-model';
        if (key === 'UTILITY_NAMING_TIMEOUT_MS') return 10_000;
        return undefined;
      });

      const name = await service.generateTitle(
        'gpt-4o__Hello',
        'test-token',
        'test-bucket',
      );

      expect(name).toBe('Docker networking basics');
    });

    it('generates a name even when llmNamingDone is already true and leaves it unchanged', async () => {
      mockConversationPersistence.getConversation.mockResolvedValue(
        makeConversation({ llmNamingDone: true, name: 'Stale name' }),
      );

      const name = await service.generateTitle(
        'gpt-4o__Hello',
        'test-token',
        'test-bucket',
      );

      expect(name).toBe('Docker networking basics');
      expect(
        mockConversationPersistence.saveConversation,
      ).not.toHaveBeenCalled();
    });

    it('builds the prompt from the most recent messages beyond the first exchange', async () => {
      mockConversationPersistence.getConversation.mockResolvedValue(
        makeConversation({
          messages: [
            {
              id: 'user-1',
              role: ConversationMessageRole.User,
              content: 'How does Docker networking work?',
              timestamp: new Date().toISOString(),
            },
            {
              id: 'assistant-1',
              role: ConversationMessageRole.Assistant,
              content: 'Docker uses bridge networks by default.',
              timestamp: new Date().toISOString(),
            },
            {
              id: 'user-2',
              role: ConversationMessageRole.User,
              content: 'Now switch the topic to Kubernetes ingress.',
              timestamp: new Date().toISOString(),
            },
          ],
        }),
      );

      await service.generateTitle('gpt-4o__Hello', 'test-token', 'test-bucket');

      expect(
        mockDialClient.client.sendChatCompletionRequest,
      ).toHaveBeenCalledWith(
        'utility-model',
        expect.objectContaining({
          body: expect.objectContaining({
            messages: expect.arrayContaining([
              expect.objectContaining({
                role: 'user',
                content: expect.stringContaining(
                  'Now switch the topic to Kubernetes ingress.',
                ),
              }),
            ]),
          }),
        }),
      );
    });

    it('throws ServiceUnavailableException when the utility model is not configured', async () => {
      vi.mocked(mockConfigService.get).mockImplementation((key: string) => {
        if (key === 'DIAL_CORE_URL') return 'http://localhost:3000';
        if (key === 'UTILITY_NAMING_TIMEOUT_MS') return 10_000;
        return undefined;
      });

      await expect(
        service.generateTitle('gpt-4o__Hello', 'test-token', 'test-bucket'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(
        mockDialClient.client.sendChatCompletionRequest,
      ).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when the conversation has no content', async () => {
      mockConversationPersistence.getConversation.mockResolvedValue(
        makeConversation({ messages: [] }),
      );

      await expect(
        service.generateTitle('gpt-4o__Hello', 'test-token', 'test-bucket'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(
        mockDialClient.client.sendChatCompletionRequest,
      ).not.toHaveBeenCalled();
    });

    it('throws BadGatewayException when the LLM returns an empty title', async () => {
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: { ok: true },
        data: { choices: [{ message: { content: '   ' } }] },
      } as never);

      await expect(
        service.generateTitle('gpt-4o__Hello', 'test-token', 'test-bucket'),
      ).rejects.toBeInstanceOf(BadGatewayException);
    });

    it('throws BadGatewayException when the upstream request fails', async () => {
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: { ok: false, status: 500 },
        error: { message: 'upstream error' },
      } as never);

      await expect(
        service.generateTitle('gpt-4o__Hello', 'test-token', 'test-bucket'),
      ).rejects.toBeInstanceOf(BadGatewayException);
    });

    it('surfaces the upstream display_message when DIAL Core rejects with 429', async () => {
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: { ok: false, status: 429 },
        error: {
          error: {
            message: 'Hit token rate limit.',
            display_message: "You've exceeded your monthly token limit",
            code: '429',
          },
        },
      } as never);

      await expect(
        service.generateTitle('gpt-4o__Hello', 'test-token', 'test-bucket'),
      ).rejects.toMatchObject({
        status: 429,
        response: "You've exceeded your monthly token limit",
      });
    });

    it('throws ForbiddenException when the upstream request is rejected with 403', async () => {
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: { ok: false, status: 403 },
        error: { message: 'forbidden' },
      } as never);

      await expect(
        service.generateTitle('gpt-4o__Hello', 'test-token', 'test-bucket'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('throws UnauthorizedException when the upstream request is rejected with 401', async () => {
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockResolvedValue({
        response: { ok: false, status: 401 },
        error: { message: 'unauthorized' },
      } as never);

      await expect(
        service.generateTitle('gpt-4o__Hello', 'test-token', 'test-bucket'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('throws ServiceUnavailableException when the LLM call times out', async () => {
      vi.useFakeTimers();
      vi.spyOn(
        mockDialClient.client,
        'sendChatCompletionRequest',
      ).mockImplementation(
        (_modelId, options) =>
          new Promise((_resolve, reject) => {
            const signal = options?.signal;
            if (!(signal instanceof AbortSignal)) {
              reject(new Error('Expected an AbortSignal'));
              return;
            }
            signal.addEventListener('abort', () => {
              const error = new Error('The operation was aborted');
              error.name = 'AbortError';
              reject(error);
            });
          }) as never,
      );

      const promise = service.generateTitle(
        'gpt-4o__Hello',
        'test-token',
        'test-bucket',
      );
      const assertion = expect(promise).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );

      await vi.advanceTimersByTimeAsync(10_000);
      await assertion;
      vi.useRealTimers();
    });
  });
});
