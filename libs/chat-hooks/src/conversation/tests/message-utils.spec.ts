import {
  type Message,
  MessageRole,
  StageStatus,
  StatusEvent,
} from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import {
  getEffectiveDeploymentIds,
  getLastDeploymentId,
  getCustomFieldsToolSyncKey,
  getLastUserMessageToolConfiguration,
  getLatestOrchestratorModelSelection,
  getLatestToolConfiguration,
  getToolConfigurationFromCustomFields,
  isChatMessageInputDisabledByFormSchema,
  isChatMessageInputDisabledByLastMessage,
  isMessageStreaming,
  messageHasStages,
} from '../message-utils';

/*
 * ---------------------------------------------------------------------------
 * Helpers
 * ---------------------------------------------------------------------------
 */

const userMessage = (content = 'hello'): Message => ({
  role: MessageRole.User,
  content,
  timestamp: '2024-01-01T00:00:00.000Z',
});

const assistantMessage = (content = 'hi', deploymentId?: string): Message => ({
  role: MessageRole.Assistant,
  content,
  timestamp: '2024-01-01T00:00:00.000Z',
  ...(deploymentId != null ? { deploymentId } : {}),
});

const statusModelChanged = (newId: string): Message =>
  ({
    role: MessageRole.Status,
    content: '',
    custom_content: {
      event_type: StatusEvent.ModelChanged,
      new_deployment_id: newId,
    },
  }) as unknown as Message;

/*
 * ---------------------------------------------------------------------------
 * isMessageStreaming
 * ---------------------------------------------------------------------------
 */

describe('isMessageStreaming', () => {
  it('returns true for the last assistant message while streaming', () => {
    const msg = assistantMessage();
    expect(isMessageStreaming(msg, 2, 3, true)).toBe(true);
  });

  it('returns false when isAssistantTyping is false', () => {
    const msg = assistantMessage();
    expect(isMessageStreaming(msg, 2, 3, false)).toBe(false);
  });

  it('returns false when the message is not the last one', () => {
    const msg = assistantMessage();
    expect(isMessageStreaming(msg, 1, 3, true)).toBe(false);
  });

  it('returns false for a user message even if it is last and typing is true', () => {
    const msg = userMessage();
    expect(isMessageStreaming(msg, 2, 3, true)).toBe(false);
  });
});

describe('getLatestOrchestratorModelSelection', () => {
  it('returns undefined when the last user message has no configuration_value', () => {
    expect(
      getLatestOrchestratorModelSelection([userMessage(), assistantMessage()]),
    ).toBeUndefined();
  });

  it('returns the orchestrator_model key from the last user message', () => {
    const withConfig: Message = {
      ...userMessage('second'),
      custom_content: {
        configuration_value: { orchestrator_model: 'claude-sonnet-5-5' },
      },
    };
    expect(
      getLatestOrchestratorModelSelection([assistantMessage(), withConfig]),
    ).toEqual({ orchestrator_model: 'claude-sonnet-5-5' });
  });
});

/*
 * ---------------------------------------------------------------------------
 * getLastDeploymentId
 * ---------------------------------------------------------------------------
 */

describe('getLastDeploymentId', () => {
  it('returns null for an empty list', () => {
    expect(getLastDeploymentId([])).toBeNull();
  });

  it('returns null when no message records a deployment', () => {
    expect(getLastDeploymentId([userMessage(), assistantMessage()])).toBeNull();
  });

  it("returns an assistant message's own deploymentId", () => {
    expect(
      getLastDeploymentId([userMessage(), assistantMessage('hi', 'model-a')]),
    ).toBe('model-a');
  });

  it('prefers a later assistant deploymentId over an earlier model_changed event', () => {
    /*
     * The regenerate-after-switch timeline once the truncation dropped the
     * status marker that used to sit at the end ([#8712](https://github.com/epam/ai-dial-chat/issues/8712)): the regenerated
     * answer is the only record of the model the user picked.
     */
    const messages: Message[] = [
      userMessage(),
      statusModelChanged('model-a'),
      userMessage(),
      assistantMessage('hi', 'model-b'),
    ];
    expect(getLastDeploymentId(messages)).toBe('model-b');
  });

  it('prefers a later model_changed event over an earlier assistant deploymentId', () => {
    const messages: Message[] = [
      userMessage(),
      assistantMessage('hi', 'model-a'),
      statusModelChanged('model-b'),
    ];
    expect(getLastDeploymentId(messages)).toBe('model-b');
  });

  it('skips messages that carry no deployment on the way back', () => {
    const messages: Message[] = [
      userMessage(),
      assistantMessage('hi', 'model-a'),
      userMessage(),
    ];
    expect(getLastDeploymentId(messages)).toBe('model-a');
  });

  it('returns the deployment id from the last model_changed event', () => {
    const messages: Message[] = [
      userMessage(),
      statusModelChanged('model-a'),
      userMessage(),
      statusModelChanged('model-b'),
      assistantMessage(),
    ];
    expect(getLastDeploymentId(messages)).toBe('model-b');
  });

  it('returns the only deployment id when there is one model_changed event', () => {
    expect(
      getLastDeploymentId([userMessage(), statusModelChanged('model-x')]),
    ).toBe('model-x');
  });
});

/*
 * ---------------------------------------------------------------------------
 * getLastUserMessageToolConfiguration
 * ---------------------------------------------------------------------------
 */

describe('getLastUserMessageToolConfiguration', () => {
  it('returns undefined for an empty list', () => {
    expect(getLastUserMessageToolConfiguration([])).toBeUndefined();
  });

  it('returns undefined when the last user message has no configuration_value', () => {
    expect(
      getLastUserMessageToolConfiguration([userMessage(), assistantMessage()]),
    ).toBeUndefined();
  });

  it('returns the configuration_value from the last user message', () => {
    const withConfig: Message = {
      ...userMessage('second'),
      custom_content: { configuration_value: { deep_research: true } },
    };
    const messages: Message[] = [
      { ...userMessage('first'), custom_content: {} },
      assistantMessage(),
      withConfig,
      assistantMessage(),
    ];
    expect(getLastUserMessageToolConfiguration(messages)).toEqual({
      deep_research: true,
    });
  });

  it('reads the configuration from the last user message while awaiting a reply', () => {
    const withConfig: Message = {
      ...userMessage('awaiting reply'),
      custom_content: { configuration_value: { deep_research: true } },
    };
    expect(getLastUserMessageToolConfiguration([withConfig])).toEqual({
      deep_research: true,
    });
  });
});

/*
 * ---------------------------------------------------------------------------
 * isChatMessageInputDisabledByFormSchema / isChatMessageInputDisabledByLastMessage
 * ---------------------------------------------------------------------------
 */

const assistantWithFormSchema = (formSchema: unknown): Message => ({
  ...assistantMessage(),
  custom_content: { form_schema: formSchema as never },
});

describe('isChatMessageInputDisabledByFormSchema', () => {
  it('returns true only when the schema top-level flag is true', () => {
    expect(
      isChatMessageInputDisabledByFormSchema({
        'dial:chatMessageInputDisabled': true,
        properties: {},
      }),
    ).toBe(true);
    expect(
      isChatMessageInputDisabledByFormSchema({
        'dial:chatMessageInputDisabled': false,
        properties: {},
      }),
    ).toBe(false);
    expect(isChatMessageInputDisabledByFormSchema({ properties: {} })).toBe(
      false,
    );
    expect(isChatMessageInputDisabledByFormSchema(undefined)).toBe(false);
  });
});

describe('isChatMessageInputDisabledByLastMessage', () => {
  it('returns false for an empty conversation', () => {
    expect(isChatMessageInputDisabledByLastMessage([])).toBe(false);
  });

  it('returns false when the last message is a user message, even after a flagged assistant reply', () => {
    const messages: Message[] = [
      assistantWithFormSchema({ 'dial:chatMessageInputDisabled': true }),
      userMessage(),
    ];
    expect(isChatMessageInputDisabledByLastMessage(messages)).toBe(false);
  });

  it('returns true when the last assistant message carries the flag', () => {
    const messages: Message[] = [
      userMessage(),
      assistantWithFormSchema({ 'dial:chatMessageInputDisabled': true }),
    ];
    expect(isChatMessageInputDisabledByLastMessage(messages)).toBe(true);
  });

  it('returns false when a later assistant reply has no flag (re-enables input)', () => {
    const messages: Message[] = [
      assistantWithFormSchema({ 'dial:chatMessageInputDisabled': true }),
      assistantMessage('plain reply'),
    ];
    expect(isChatMessageInputDisabledByLastMessage(messages)).toBe(false);
  });
});

const withCustomFieldsConfiguration = (
  message: Message,
  configuration: Record<string, unknown>,
): Message => ({
  ...message,
  custom_fields: { configuration },
});

const userWithConfig = (value: Record<string, unknown>): Message => ({
  ...userMessage(),
  custom_content: { configuration_value: value },
});

/*
 * ---------------------------------------------------------------------------
 * custom_fields.configuration-driven tool configuration
 * ---------------------------------------------------------------------------
 */
describe('getToolConfigurationFromCustomFields', () => {
  it('returns undefined when there is no configuration dictionary', () => {
    expect(getToolConfigurationFromCustomFields(undefined)).toBeUndefined();
  });

  it('returns all boolean values keyed by property name', () => {
    expect(
      getToolConfigurationFromCustomFields({
        deep_research: true,
        web_search: false,
      }),
    ).toEqual({ deep_research: true, web_search: false });
  });

  it('keeps unknown keys — filtering by declared tool ids happens at the application site', () => {
    expect(
      getToolConfigurationFromCustomFields({
        unknown_tool: true,
        deep_research: true,
      }),
    ).toEqual({ unknown_tool: true, deep_research: true });
  });

  it('ignores non-boolean values', () => {
    expect(
      getToolConfigurationFromCustomFields({
        deep_research: 'yes',
        temperature: 0.5,
      }),
    ).toBeUndefined();
  });
});

describe('getLatestToolConfiguration', () => {
  it('returns the last user configuration when no assistant message follows it', () => {
    expect(
      getLatestToolConfiguration([userWithConfig({ deep_research: true })]),
    ).toEqual({ deep_research: true });
  });

  it('lets a later assistant custom_fields.configuration override the user configuration', () => {
    const messages = [
      userWithConfig({ deep_research: true, web_search: true }),
      withCustomFieldsConfiguration(assistantMessage(), {
        deep_research: false,
      }),
    ];
    expect(getLatestToolConfiguration(messages)).toEqual({
      deep_research: false,
      web_search: true,
    });
  });

  it('ignores an assistant custom_fields.configuration that precedes the last user message', () => {
    const messages = [
      userWithConfig({ deep_research: false }),
      withCustomFieldsConfiguration(assistantMessage(), {
        deep_research: true,
      }),
      userWithConfig({ deep_research: false }),
      assistantMessage(),
    ];
    expect(getLatestToolConfiguration(messages)).toEqual({
      deep_research: false,
    });
  });

  it('keeps unknown assistant keys — the host filters by declared tool ids when applying', () => {
    const messages = [
      userMessage(),
      withCustomFieldsConfiguration(assistantMessage(), { unknown: true }),
    ];
    expect(getLatestToolConfiguration(messages)).toEqual({ unknown: true });
  });

  it('keeps assistant values regardless of the loading schema — the host filters by tool id', () => {
    const messages = [
      userWithConfig({ deep_research: true }),
      withCustomFieldsConfiguration(assistantMessage(), {
        deep_research: false,
      }),
    ];
    expect(getLatestToolConfiguration(messages)).toEqual({
      deep_research: false,
    });
  });

  it('uses assistant values when the conversation has no user configuration', () => {
    const messages = [
      userMessage(),
      withCustomFieldsConfiguration(assistantMessage(), {
        deep_research: true,
      }),
    ];
    expect(getLatestToolConfiguration(messages)).toEqual({
      deep_research: true,
    });
  });

  it('returns undefined for an empty list', () => {
    expect(getLatestToolConfiguration([])).toBeUndefined();
  });
});

describe('getCustomFieldsToolSyncKey', () => {
  it('returns the known tool values of the last assistant message', () => {
    const result = getCustomFieldsToolSyncKey(
      'c1',
      [
        userMessage(),
        withCustomFieldsConfiguration(assistantMessage(), {
          deep_research: true,
          web_search: true,
        }),
      ],
      ['deep_research'],
    );
    expect(result?.values).toEqual({ deep_research: true });
  });

  it('returns undefined when the last message is a user message', () => {
    expect(
      getCustomFieldsToolSyncKey(
        'c1',
        [
          withCustomFieldsConfiguration(assistantMessage(), {
            deep_research: true,
          }),
          userMessage(),
        ],
        ['deep_research'],
      ),
    ).toBeUndefined();
  });

  it('returns undefined when no value matches a current tool', () => {
    expect(
      getCustomFieldsToolSyncKey(
        'c1',
        [
          userMessage(),
          withCustomFieldsConfiguration(assistantMessage(), {
            deep_research: true,
          }),
        ],
        [],
      ),
    ).toBeUndefined();
  });

  it('keeps the same key for an identical dictionary re-created by a later chunk', () => {
    const first = getCustomFieldsToolSyncKey(
      'c1',
      [
        userMessage(),
        withCustomFieldsConfiguration(assistantMessage('a'), {
          deep_research: true,
        }),
      ],
      ['deep_research'],
    );
    const second = getCustomFieldsToolSyncKey(
      'c1',
      [
        userMessage(),
        withCustomFieldsConfiguration(assistantMessage('ab'), {
          deep_research: true,
        }),
      ],
      ['deep_research'],
    );
    expect(second?.key).toBe(first?.key);
  });

  it('keeps the same key when the tool ids arrive in a different order', () => {
    const messages = [
      userMessage(),
      withCustomFieldsConfiguration(assistantMessage(), {
        deep_research: true,
        web_search: false,
      }),
    ];
    expect(
      getCustomFieldsToolSyncKey('c1', messages, [
        'web_search',
        'deep_research',
      ])?.key,
    ).toBe(
      getCustomFieldsToolSyncKey('c1', messages, [
        'deep_research',
        'web_search',
      ])?.key,
    );
  });

  it('changes the key when the app sends a different value', () => {
    const on = getCustomFieldsToolSyncKey(
      'c1',
      [
        userMessage(),
        withCustomFieldsConfiguration(assistantMessage(), {
          deep_research: true,
        }),
      ],
      ['deep_research'],
    );
    const off = getCustomFieldsToolSyncKey(
      'c1',
      [
        userMessage(),
        withCustomFieldsConfiguration(assistantMessage(), {
          deep_research: false,
        }),
      ],
      ['deep_research'],
    );
    expect(off?.key).not.toBe(on?.key);
  });
});

/*
 * ---------------------------------------------------------------------------
 * messageHasStages
 * ---------------------------------------------------------------------------
 */

describe('messageHasStages', () => {
  it('returns false for a user message', () => {
    expect(messageHasStages(userMessage())).toBe(false);
  });

  it('returns false for an assistant message with no stages', () => {
    expect(messageHasStages(assistantMessage())).toBe(false);
  });

  it('returns false for an assistant message with an empty stages array', () => {
    const msg: Message = {
      role: MessageRole.Assistant,
      content: '',
      timestamp: '2024-01-01T00:00:00.000Z',
      custom_content: { stages: [] },
    };
    expect(messageHasStages(msg)).toBe(false);
  });

  it('returns true for an assistant message with at least one stage', () => {
    const msg: Message = {
      role: MessageRole.Assistant,
      content: '',
      timestamp: '2024-01-01T00:00:00.000Z',
      custom_content: {
        stages: [
          {
            index: 0,
            name: 'step-1',
            status: StageStatus.Completed,
            content: '',
          },
        ],
      },
    };
    expect(messageHasStages(msg)).toBe(true);
  });
});

describe('getEffectiveDeploymentIds', () => {
  it('falls back to the initial model until a model_changed status switches it', () => {
    const messages: Message[] = [
      userMessage(),
      assistantMessage(),
      statusModelChanged('model-b'),
      userMessage(),
    ];

    expect(getEffectiveDeploymentIds(messages, 'model-a')).toEqual([
      'model-a',
      'model-a',
      'model-b',
      'model-b',
    ]);
  });

  it("prefers a message's own deploymentId without changing the running model", () => {
    const messages: Message[] = [
      assistantMessage('hi', 'model-x'),
      userMessage(),
    ];

    expect(getEffectiveDeploymentIds(messages, 'model-a')).toEqual([
      'model-x',
      'model-a',
    ]);
  });

  it('returns undefined entries when nothing names a deployment', () => {
    expect(getEffectiveDeploymentIds([userMessage()])).toEqual([undefined]);
  });
});
