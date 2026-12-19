import type { StarterOption } from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import {
  getStarterPopulateText,
  getStartersFromSchema,
  resolveNewConversationStarters,
} from '../starter-option';

const createStarter = (
  populateText: string | null,
  submit = true,
): StarterOption => ({
  const: 1,
  title: 'Pick a number',
  'dial:widgetOptions': {
    populateText,
    submit,
    confirmationMessage: null,
  },
});

describe('getStarterPopulateText', () => {
  it('returns populateText when provided', () => {
    expect(getStarterPopulateText(createStarter('Scan this image'))).toBe(
      'Scan this image',
    );
  });

  it('falls back to the title when populateText is empty', () => {
    expect(getStarterPopulateText(createStarter(''))).toBe('Pick a number');
  });

  it('falls back to the title when populateText is null', () => {
    expect(getStarterPopulateText(createStarter(null))).toBe('Pick a number');
  });
});

describe('getStartersFromSchema', () => {
  it('offers no buttons for a form_schema that only switches a tool toggle', () => {
    const { starters, propertyKey } = getStartersFromSchema({
      properties: {
        deep_research: {
          type: 'boolean',
          default: false,
          oneOf: [{ const: false, title: 'Off' }],
        },
      },
    });

    expect(starters).toEqual([]);
    expect(propertyKey).toBeUndefined();
  });
});

describe('resolveNewConversationStarters', () => {
  const schemaStarter = createStarter('Scan this image');
  const schema = {
    properties: {
      starter: { description: 'What should I do?', oneOf: [schemaStarter] },
    },
    isChatMessageInputDisabled: true,
  };

  it('returns the schema starters and disables the input when the schema says so', () => {
    expect(resolveNewConversationStarters(schema, undefined)).toEqual({
      starters: [schemaStarter],
      propertyKey: 'starter',
      description: 'What should I do?',
      introText: 'What should I do?',
      isChatMessageInputDisabled: true,
    });
  });

  it('prefers Quick App starters and their own input setting over the schema', () => {
    const result = resolveNewConversationStarters(schema, {
      introText: 'Pick one',
      starters: [{ title: 'Start', text: 'Begin' }],
    });

    expect(result.starters.map(({ title }) => title)).toEqual(['Start']);
    expect(result.propertyKey).toBeUndefined();
    expect(result.description).toBeUndefined();
    expect(result.introText).toBe('Pick one');
    expect(result.isChatMessageInputDisabled).toBe(false);
  });

  it('keeps the input enabled when neither source disables it', () => {
    expect(
      resolveNewConversationStarters(null, undefined)
        .isChatMessageInputDisabled,
    ).toBe(false);
  });
});
