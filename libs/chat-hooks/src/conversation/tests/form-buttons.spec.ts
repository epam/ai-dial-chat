import { describe, expect, it } from 'vitest';
import { getFormButtonsFromSchema } from '../form-buttons';

describe('getFormButtonsFromSchema', () => {
  it('extracts the buttons widget from any property marked dial:widget "buttons"', () => {
    const { buttons, propertyKey, description } = getFormButtonsFromSchema({
      properties: {
        note: { type: 'string' },
        action: {
          'dial:widget': 'buttons',
          description: 'Pick one',
          oneOf: [
            {
              const: 0,
              title: 'Approve',
              'dial:widgetOptions': {
                populateText: 'Approve it',
                submit: true,
                confirmationMessage: null,
              },
            },
          ],
        },
      },
    });

    expect(propertyKey).toBe('action');
    expect(description).toBe('Pick one');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].title).toBe('Approve');
  });

  it('returns empty when no property carries the buttons marker', () => {
    const { buttons, propertyKey } = getFormButtonsFromSchema({
      properties: { starter: { oneOf: [{ const: 1, title: 'S' }] } },
    });
    expect(buttons).toEqual([]);
    expect(propertyKey).toBeUndefined();
  });

  it('returns empty for a null schema', () => {
    expect(getFormButtonsFromSchema(null).buttons).toEqual([]);
  });
});
