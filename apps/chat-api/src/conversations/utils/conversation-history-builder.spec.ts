import { BadRequestException } from '@nestjs/common';
import { ConversationResponseDto } from '../../openapi/openapi-response.dto';
import { ConversationMessageRole } from '../dto/conversation-message.dto';
import { CompletionMode } from '../dto/send-completion.dto';
import { buildConversationHistory } from './conversation-history-builder';

const makeConversation = (
  messages: { role: ConversationMessageRole; content: string }[] = [],
): ConversationResponseDto =>
  ({
    id: 'bucket/gpt-4o__test__uuid',
    folderId: 'bucket',
    name: 'test',
    model: { id: 'gpt-4o' },
    prompt: '',
    temperature: 1,
    messages: messages.map((m, i) => ({
      id: `msg-${i}`,
      role: m.role,
      content: m.content,
      timestamp: '2026-01-01T00:00:00.000Z',
    })),
    lastActivityDate: 0,
    updatedAt: 0,
    selectedAddons: [],
    assistantModelId: 'gpt-4o',
  }) as ConversationResponseDto;

describe('buildConversationHistory', () => {
  describe('Append mode', () => {
    it('appends user message + assistant placeholder', () => {
      const conv = makeConversation([]);
      const { conversation, assistantMessageIndex } = buildConversationHistory(
        CompletionMode.Append,
        conv,
        'Hello',
        undefined,
        undefined,
        'gpt-4o',
      );
      expect(conversation.messages).toHaveLength(2);
      expect(conversation.messages[0].role).toBe(ConversationMessageRole.User);
      expect(conversation.messages[0].content).toBe('Hello');
      expect(conversation.messages[1].role).toBe(
        ConversationMessageRole.Assistant,
      );
      expect(conversation.messages[1].content).toBe('');
      expect(assistantMessageIndex).toBe(1);
    });

    it('appends after existing messages', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'prev' },
        { role: ConversationMessageRole.Assistant, content: 'ans' },
      ]);
      const { conversation, assistantMessageIndex } = buildConversationHistory(
        CompletionMode.Append,
        conv,
        'new',
        undefined,
        undefined,
        'gpt-4o',
      );
      expect(conversation.messages).toHaveLength(4);
      expect(assistantMessageIndex).toBe(3);
    });

    it('persists configuration_value on the appended user message', () => {
      const conv = makeConversation([]);
      const { conversation } = buildConversationHistory(
        CompletionMode.Append,
        conv,
        'Use deep research',
        undefined,
        {
          configuration_value: { deep_research: true },
          form_value: { topic: 'testing' },
        },
        'gpt-4o',
      );

      expect(conversation.messages[0].custom_content).toEqual({
        attachments: undefined,
        configuration_value: { deep_research: true },
        form_value: { topic: 'testing' },
        state: undefined,
      });
    });

    it('persists state on the appended user message', () => {
      const conv = makeConversation([]);
      const { conversation } = buildConversationHistory(
        CompletionMode.Append,
        conv,
        'continue the workflow',
        undefined,
        { state: { step: 2 } },
        'gpt-4o',
      );

      expect(conversation.messages[0].custom_content?.state).toEqual({
        step: 2,
      });
    });
  });

  describe('ContinueLastUser mode', () => {
    it('only appends assistant placeholder when last message is user', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'question' },
      ]);
      const { conversation, assistantMessageIndex } = buildConversationHistory(
        CompletionMode.ContinueLastUser,
        conv,
        undefined,
        undefined,
        undefined,
        'gpt-4o',
      );
      expect(conversation.messages).toHaveLength(2);
      expect(conversation.messages[0].content).toBe('question');
      expect(conversation.messages[1].role).toBe(
        ConversationMessageRole.Assistant,
      );
      expect(assistantMessageIndex).toBe(1);
    });

    it('appends user message + assistant when last message is not user', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'prev' },
        { role: ConversationMessageRole.Assistant, content: 'ans' },
      ]);
      const { conversation, assistantMessageIndex } = buildConversationHistory(
        CompletionMode.ContinueLastUser,
        conv,
        'new question',
        undefined,
        undefined,
        'gpt-4o',
      );
      expect(conversation.messages).toHaveLength(4);
      expect(conversation.messages[2].role).toBe(ConversationMessageRole.User);
      expect(conversation.messages[3].role).toBe(
        ConversationMessageRole.Assistant,
      );
      expect(assistantMessageIndex).toBe(3);
    });
  });

  describe('Regenerate mode', () => {
    it('truncates at messageIndex and appends assistant placeholder', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'q' },
        { role: ConversationMessageRole.Assistant, content: 'old answer' },
      ]);
      // Regenerate the assistant at index 1 — keep user at index 0
      const { conversation, assistantMessageIndex } = buildConversationHistory(
        CompletionMode.Regenerate,
        conv,
        undefined,
        1,
        undefined,
        'gpt-4o',
      );
      expect(conversation.messages).toHaveLength(2);
      expect(conversation.messages[0].content).toBe('q');
      expect(conversation.messages[1].role).toBe(
        ConversationMessageRole.Assistant,
      );
      expect(conversation.messages[1].content).toBe('');
      expect(assistantMessageIndex).toBe(1);
    });

    it('preserves custom_content.state across history when regenerating with the same model', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'q' },
        { role: ConversationMessageRole.Assistant, content: 'old answer' },
      ]);
      conv.messages[0].custom_content = { state: { step: 1 } };

      const { conversation } = buildConversationHistory(
        CompletionMode.Regenerate,
        conv,
        undefined,
        1,
        undefined,
        'gpt-4o',
      );

      expect(conversation.messages[0].custom_content?.state).toEqual({
        step: 1,
      });
    });

    it('clears custom_content.state from the whole history when regenerating with a different model', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'q1' },
        { role: ConversationMessageRole.Assistant, content: 'a1' },
        { role: ConversationMessageRole.User, content: 'q2' },
        { role: ConversationMessageRole.Assistant, content: 'a2' },
      ]);
      conv.messages[0].custom_content = { state: { step: 1 } };
      conv.messages[2].custom_content = { state: { step: 2 } };

      const { conversation } = buildConversationHistory(
        CompletionMode.Regenerate,
        conv,
        undefined,
        3,
        undefined,
        'claude-3',
      );

      expect(conversation.messages[0].custom_content?.state).toBeUndefined();
      expect(conversation.messages[2].custom_content?.state).toBeUndefined();
    });

    it('persists the new configuration_value on the regenerated user message', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'q' },
        { role: ConversationMessageRole.Assistant, content: 'old answer' },
      ]);
      conv.messages[0].custom_content = {
        configuration_value: { deep_research: false },
        state: { step: 1 },
      };

      const { conversation } = buildConversationHistory(
        CompletionMode.Regenerate,
        conv,
        undefined,
        1,
        { configuration_value: { deep_research: true } },
        'gpt-4o',
      );

      expect(conversation.messages[0].custom_content).toEqual({
        configuration_value: { deep_research: true },
        state: { step: 1 },
      });
    });

    it('keeps the stored configuration_value when none is sent', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'q' },
        { role: ConversationMessageRole.Assistant, content: 'old answer' },
      ]);
      conv.messages[0].custom_content = {
        configuration_value: { deep_research: true },
      };

      const { conversation } = buildConversationHistory(
        CompletionMode.Regenerate,
        conv,
        undefined,
        1,
        undefined,
        'gpt-4o',
      );

      expect(
        conversation.messages[0].custom_content?.configuration_value,
      ).toEqual({ deep_research: true });
    });

    it('keeps stored custom_fields on the user message when regenerating', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'q' },
        { role: ConversationMessageRole.Assistant, content: 'old answer' },
      ]);
      const customFields = { annotations: [{ index: 0 }] };
      conv.messages[0].custom_fields = customFields;

      const { conversation } = buildConversationHistory(
        CompletionMode.Regenerate,
        conv,
        undefined,
        1,
        { configuration_value: { deep_research: true } },
        'gpt-4o',
      );

      expect(conversation.messages[0].custom_fields).toEqual(customFields);
      expect(
        conversation.messages[0].custom_content?.configuration_value,
      ).toEqual({ deep_research: true });
    });

    it('throws BadRequestException when messageIndex is missing', () => {
      const conv = makeConversation([]);
      expect(() =>
        buildConversationHistory(
          CompletionMode.Regenerate,
          conv,
          undefined,
          undefined,
          undefined,
          'gpt-4o',
        ),
      ).toThrow(BadRequestException);
    });

    it('throws BadRequestException when messageIndex is out of range', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'q' },
        { role: ConversationMessageRole.Assistant, content: 'old answer' },
      ]);

      expect(() =>
        buildConversationHistory(
          CompletionMode.Regenerate,
          conv,
          undefined,
          2,
          undefined,
          'gpt-4o',
        ),
      ).toThrow(BadRequestException);
    });

    it('throws BadRequestException when messageIndex does not point to an assistant message', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'q' },
        { role: ConversationMessageRole.Assistant, content: 'old answer' },
      ]);

      expect(() =>
        buildConversationHistory(
          CompletionMode.Regenerate,
          conv,
          undefined,
          0,
          undefined,
          'gpt-4o',
        ),
      ).toThrow(BadRequestException);
    });
  });

  describe('Edit mode', () => {
    it('truncates at messageIndex, appends new user + assistant', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'old question' },
        { role: ConversationMessageRole.Assistant, content: 'old answer' },
      ]);
      // Edit user message at index 0
      const { conversation, assistantMessageIndex } = buildConversationHistory(
        CompletionMode.Edit,
        conv,
        'new question',
        0,
        undefined,
        'gpt-4o',
      );
      expect(conversation.messages).toHaveLength(2);
      expect(conversation.messages[0].role).toBe(ConversationMessageRole.User);
      expect(conversation.messages[0].content).toBe('new question');
      expect(conversation.messages[1].role).toBe(
        ConversationMessageRole.Assistant,
      );
      expect(assistantMessageIndex).toBe(1);
    });

    /* GitHub #10080: the earlier chat stored it; resent content still carries it. */
    it('does not copy a legacy configuration_schema onto the new user message', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'old question' },
        { role: ConversationMessageRole.Assistant, content: 'old answer' },
      ]);
      const { conversation } = buildConversationHistory(
        CompletionMode.Edit,
        conv,
        'new question',
        0,
        {
          configuration_value: { starter: 1 },
          configuration_schema: { type: 'object' },
        },
        'gpt-4o',
      );
      expect(conversation.messages[0].custom_content).not.toHaveProperty(
        'configuration_schema',
      );
      expect(
        conversation.messages[0].custom_content?.configuration_value,
      ).toEqual({ starter: 1 });
    });

    it('does not carry custom_fields onto the edited user message', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'old question' },
        { role: ConversationMessageRole.Assistant, content: 'old answer' },
      ]);
      const { conversation } = buildConversationHistory(
        CompletionMode.Edit,
        conv,
        'new question',
        0,
        undefined,
        'gpt-4o',
      );
      /* A freshly built user message never carries custom_fields. */
      expect(conversation.messages[0]).not.toHaveProperty('custom_fields');
    });

    it('keeps the original timestamp of the first message it replaces', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'old question' },
        { role: ConversationMessageRole.Assistant, content: 'old answer' },
      ]);

      const { conversation } = buildConversationHistory(
        CompletionMode.Edit,
        conv,
        'new question',
        0,
        undefined,
        'gpt-4o',
      );

      expect(conversation.messages[0].timestamp).toBe(
        '2026-01-01T00:00:00.000Z',
      );
      expect(conversation.messages[0].content).toBe('new question');
      expect(conversation.messages[1].timestamp).not.toBe(
        '2026-01-01T00:00:00.000Z',
      );
    });

    it('keeps the original timestamp of a later user message it replaces', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'q1' },
        { role: ConversationMessageRole.Assistant, content: 'a1' },
        { role: ConversationMessageRole.User, content: 'q2' },
        { role: ConversationMessageRole.Assistant, content: 'a2' },
      ]);
      conv.messages[2].timestamp = '2026-01-02T00:00:00.000Z';

      const { conversation } = buildConversationHistory(
        CompletionMode.Edit,
        conv,
        'q2 edited',
        2,
        undefined,
        'gpt-4o',
      );

      expect(conversation.messages[0]).toEqual(conv.messages[0]);
      expect(conversation.messages[1]).toEqual(conv.messages[1]);
      expect(conversation.messages[2].timestamp).toBe(
        '2026-01-02T00:00:00.000Z',
      );
      expect(conversation.messages[2].content).toBe('q2 edited');
    });

    it('throws BadRequestException when messageIndex is missing', () => {
      const conv = makeConversation([]);
      expect(() =>
        buildConversationHistory(
          CompletionMode.Edit,
          conv,
          'q',
          undefined,
          undefined,
          'gpt-4o',
        ),
      ).toThrow(BadRequestException);
    });

    it('throws BadRequestException when messageIndex is out of range', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'old question' },
        { role: ConversationMessageRole.Assistant, content: 'old answer' },
      ]);

      expect(() =>
        buildConversationHistory(
          CompletionMode.Edit,
          conv,
          'new question',
          2,
          undefined,
          'gpt-4o',
        ),
      ).toThrow(BadRequestException);
    });

    it('throws BadRequestException when messageIndex does not point to a user message', () => {
      const conv = makeConversation([
        { role: ConversationMessageRole.User, content: 'old question' },
        { role: ConversationMessageRole.Assistant, content: 'old answer' },
      ]);

      expect(() =>
        buildConversationHistory(
          CompletionMode.Edit,
          conv,
          'new question',
          1,
          undefined,
          'gpt-4o',
        ),
      ).toThrow(BadRequestException);
    });
  });

  it('throws BadRequestException for unknown mode', () => {
    const conv = makeConversation([]);
    expect(() =>
      buildConversationHistory(
        'unknown' as CompletionMode,
        conv,
        'q',
        undefined,
        undefined,
        'gpt-4o',
      ),
    ).toThrow(BadRequestException);
  });
});
