import { describe, expect, it, vi } from 'vitest';
import { ConversationMessageRole } from '../../dto/conversation-message.dto';
import { textToStream, makeAdapter } from './responses-adapter.fixtures';

describe('ResponsesAdapter', () => {
  describe('buildRequest', () => {
    it('maps the full turn history to input in order with no previous_response_id/conversation keys', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: {
          prompt: 'You are helpful.',
        } as never,
        messagesForCompletion: [
          { role: ConversationMessageRole.User, content: 'Hi' } as never,
          {
            role: ConversationMessageRole.Assistant,
            content: 'Hello!',
          } as never,
          {
            role: ConversationMessageRole.User,
            content: 'How are you?',
          } as never,
        ],
        temperatureSupported: false,
      });

      expect(request.input).toEqual([
        { role: 'system', content: 'You are helpful.' },
        { role: ConversationMessageRole.User, content: 'Hi' },
        { role: ConversationMessageRole.Assistant, content: 'Hello!' },
        { role: ConversationMessageRole.User, content: 'How are you?' },
      ]);
      expect(request).not.toHaveProperty('previous_response_id');
      expect(request).not.toHaveProperty('conversation');
    });

    it('omits the system input item when the conversation has no prompt', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [
          { role: ConversationMessageRole.User, content: 'Hi' } as never,
        ],
        temperatureSupported: false,
      });

      expect(request.input).toEqual([
        { role: ConversationMessageRole.User, content: 'Hi' },
      ]);
    });

    it('excludes ConversationMessageRole.Status messages from the input array', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [
          { role: ConversationMessageRole.User, content: 'Hi' } as never,
          {
            role: ConversationMessageRole.Status,
            content: 'Model changed to gpt-4o',
          } as never,
          {
            role: ConversationMessageRole.Assistant,
            content: 'Hello!',
          } as never,
        ],
        temperatureSupported: false,
      });

      expect(request.input).toEqual([
        { role: ConversationMessageRole.User, content: 'Hi' },
        { role: ConversationMessageRole.Assistant, content: 'Hello!' },
      ]);
    });

    it('always sets store: false', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [],
        temperatureSupported: false,
      });

      expect(request.store).toBe(false);
      expect(request.stream).toBe(true);
    });

    it('sets store: true and background: true on the background path, with the same input', () => {
      const { adapter } = makeAdapter();
      const params = {
        model: 'gpt-4o',
        startConversation: { prompt: 'Be brief.' } as never,
        messagesForCompletion: [
          { role: ConversationMessageRole.User, content: 'Hi' } as never,
        ],
        temperatureSupported: false,
      };

      const stateless = adapter.buildRequest(params);
      const background = adapter.buildRequest({
        ...params,
        isBackground: true,
      });

      expect(background.store).toBe(true);
      expect(background.background).toBe(true);
      expect(background.stream).toBe(true);
      expect(background.input).toEqual(stateless.input);
      expect(stateless).not.toHaveProperty('background');
    });

    it('forwards temperature 0 exactly when the deployment supports it', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '', temperature: 0 } as never,
        messagesForCompletion: [],
        temperatureSupported: true,
      });

      expect(request.temperature).toBe(0);
    });

    it('forwards a non-zero temperature exactly when the deployment supports it', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '', temperature: 0.7 } as never,
        messagesForCompletion: [],
        temperatureSupported: true,
      });

      expect(request.temperature).toBe(0.7);
    });

    it('omits temperature when the deployment does not support it', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '', temperature: 0.7 } as never,
        messagesForCompletion: [],
        temperatureSupported: false,
      });

      expect(request).not.toHaveProperty('temperature');
    });

    it.each([
      [
        'preserves the minimum valid maxOutputTokens value',
        { maxOutputTokens: 1 },
      ],
      [
        'preserves a representative larger maxOutputTokens value',
        { maxOutputTokens: 4096 },
      ],
      /*
       * max_output_tokens mapping is not gated by any Chat-Completions-scoped
       * capability flag — this row documents that omission of
       * maxTokensSupported/maxCompletionTokensSupported has no bearing on it.
       */
      [
        'never maps max_output_tokens when Chat Completions capability flags are false',
        { maxOutputTokens: 2048 },
      ],
    ])('%s', (_name, { maxOutputTokens }) => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '', maxOutputTokens } as never,
        messagesForCompletion: [],
        temperatureSupported: false,
      });

      expect(request.max_output_tokens).toBe(maxOutputTokens);
    });

    it.each([
      [
        'omits max_output_tokens when maxOutputTokens is absent',
        { property: 'max_output_tokens' },
      ],
      [
        'omits reasoning when reasoningEfforts is absent',
        { property: 'reasoning' },
      ],
      [
        'omits custom_fields when configuration is absent',
        { property: 'custom_fields' },
      ],
    ])('%s', (_name, { property }) => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [],
        temperatureSupported: false,
      });

      expect(request).not.toHaveProperty(property);
    });

    it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
      'omits max_output_tokens for the invalid value %s',
      (invalidValue) => {
        const { adapter } = makeAdapter();
        const request = adapter.buildRequest({
          model: 'gpt-4o',
          startConversation: {
            prompt: '',
            maxOutputTokens: invalidValue,
          } as never,
          messagesForCompletion: [],
          temperatureSupported: false,
        });

        expect(request).not.toHaveProperty('max_output_tokens');
      },
    );

    it('includes both temperature and max_output_tokens alongside the unchanged base body', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: {
          prompt: '',
          temperature: 0.4,
          maxOutputTokens: 2048,
        } as never,
        messagesForCompletion: [
          { role: ConversationMessageRole.User, content: 'Hi' } as never,
        ],
        temperatureSupported: true,
      });

      expect(request).toMatchObject({
        model: 'gpt-4o',
        stream: true,
        store: false,
        temperature: 0.4,
        max_output_tokens: 2048,
      });
      expect(request).not.toHaveProperty('previous_response_id');
      expect(request).not.toHaveProperty('conversation');
      expect(request).not.toHaveProperty('max_tokens');
      expect(request).not.toHaveProperty('max_completion_tokens');
    });

    it('forwards reasoning.effort as the first entry of reasoningEfforts when the list is non-empty', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [],
        temperatureSupported: false,
        reasoningEfforts: ['low', 'medium', 'high'],
      });

      expect(request.reasoning).toEqual({ effort: 'low' });
    });

    it('omits reasoning when reasoningEfforts is an empty array', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [],
        temperatureSupported: false,
        reasoningEfforts: [],
      });

      expect(request).not.toHaveProperty('reasoning');
    });

    it('includes custom_fields.configuration when configuration is provided', () => {
      const { adapter } = makeAdapter();
      const configuration = { mode: 'deep-research', sources: 5 };
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [],
        temperatureSupported: false,
        configuration,
      });

      expect(request.custom_fields).toEqual({ configuration });
    });
  });

  describe('project id header', () => {
    it('adds the extra headers to createResponse', async () => {
      const { adapter, mockDialClient } = makeAdapter();
      const createResponse = vi
        .spyOn(mockDialClient.client, 'createResponse')
        .mockResolvedValue({
          response: new Response(
            textToStream([
              'data: {"type":"response.completed","response":{"id":"r","status":"completed"}}\n\n',
            ]),
            { status: 200 },
          ),
        } as never);

      const iterator = adapter.stream(
        { model: 'gpt-4o', input: [], stream: true, store: false },
        'test-token',
        new AbortController().signal,
        { role: ConversationMessageRole.Assistant, content: '' } as never,
        undefined,
        undefined,
        undefined,
        undefined,
        { extraHeaders: { 'x-project-id': 'projects/a1b2c3/q4' } },
      );
      let next = await iterator.next();
      while (!next.done) next = await iterator.next();

      const [init] = createResponse.mock.calls[0] as unknown as [
        { headers: Record<string, string> },
      ];
      expect(init.headers['x-project-id']).toBe('projects/a1b2c3/q4');
    });
  });
});
