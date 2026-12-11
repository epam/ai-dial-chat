import { describe, expect, it } from 'vitest';
import { readDescriptionReply } from '../description/read-description-reply';

describe('readDescriptionReply', () => {
  it('reads a plain JSON object', () => {
    expect(readDescriptionReply('{"description": "Helps with travel."}')).toBe(
      'Helps with travel.',
    );
  });

  it('reads fenced JSON', () => {
    expect(
      readDescriptionReply('```json\n{"description": "Fenced text."}\n```'),
    ).toBe('Fenced text.');
  });

  it('reads JSON surrounded by prose', () => {
    expect(
      readDescriptionReply(
        'Sure! Here you go: {"description": "Prose text."} Hope it helps.',
      ),
    ).toBe('Prose text.');
  });

  it('turns line breaks and a right-to-left override into single spaces', () => {
    const reply = JSON.stringify({
      description: 'First line\n\nsecond‮line​end',
    });
    expect(readDescriptionReply(reply)).toBe('First line second line end');
  });

  it('caps the text at 500 characters counted in code points', () => {
    const reply = JSON.stringify({ description: '😀'.repeat(800) });
    expect([...(readDescriptionReply(reply) ?? '')]).toHaveLength(500);
  });

  it.each([
    ['a missing key', '{"text": "Nope"}'],
    ['an empty string', '{"description": ""}'],
    ['a blank string', '{"description": " \\n\\u202E "}'],
    ['a non-string value', '{"description": 5}'],
    ['prose without JSON', 'I cannot do that.'],
    ['an empty reply', ''],
    ['a JSON array', '["description"]'],
  ])('rejects %s', (_label, reply) => {
    expect(readDescriptionReply(reply)).toBeUndefined();
  });

  it('rejects a reply that is not text', () => {
    expect(readDescriptionReply(undefined)).toBeUndefined();
    expect(readDescriptionReply({ description: 'x' })).toBeUndefined();
  });
});
