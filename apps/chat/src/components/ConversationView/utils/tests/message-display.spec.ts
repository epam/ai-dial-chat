import { MessageRole, type Message } from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import { getMessageStarterProps } from '../message-display';

const assistantWith = (oneOf: unknown[]): Message =>
  ({
    role: MessageRole.Assistant,
    content: '',
    custom_content: {
      form_schema: { properties: { starter: { oneOf } } },
    },
  }) as unknown as Message;

const widget = (isErrorAction?: boolean) => ({
  populateText: 'Retry',
  submit: true,
  confirmationMessage: null,
  ...(isErrorAction === undefined ? {} : { isErrorAction }),
});

describe('getMessageStarterProps', () => {
  it('splits isErrorAction entries into errorActions and keeps the rest as starters', () => {
    const msg = assistantWith([
      { const: 1, title: 'Yes', 'dial:widgetOptions': widget() },
      { const: 2, title: 'Retry', 'dial:widgetOptions': widget(true) },
      { const: 3, title: 'No', 'dial:widgetOptions': widget(false) },
    ]);

    const props = getMessageStarterProps(msg, 0, 1, false, () => undefined);

    expect(props.starters?.map((s) => s.title)).toEqual(['Yes', 'No']);
    expect(props.errorActions?.map((s) => s.title)).toEqual(['Retry']);
  });

  it('treats an entry without dial:widgetOptions as a quick reply instead of throwing', () => {
    const msg = assistantWith([{ const: 1, title: 'Yes' }]);

    const props = getMessageStarterProps(msg, 0, 1, false, () => undefined);

    expect(props.starters?.map((s) => s.title)).toEqual(['Yes']);
    expect(props.errorActions).toBeUndefined();
  });
});
