import {
  ENTITY_DESCRIPTION_MAX_LENGTH,
  ENTITY_INSTRUCTIONS_MAX_LENGTH,
  ENTITY_NAME_MAX_LENGTH,
  PROHIBITED_CONVERSATION_NAME_CHARS_RE,
} from '@epam/ai-dial-chat-shared';
import { validateProjectName } from '@epam/ai-dial-projects';
import { describe, expect, it } from 'vitest';
import {
  PROMPT_CONTENT_MAX_LENGTH,
  PROMPT_DESCRIPTION_MAX_LENGTH,
  PROMPT_FIELD_VALIDATORS,
  PROMPT_NAME_MAX_BYTES,
  PROMPT_NAME_MAX_LENGTH,
  PromptFieldError,
  buildPromptPath,
  getRemainingCharacters,
  isUnchangedPromptName,
  validatePromptContent,
  validatePromptDescription,
  validatePromptName,
} from '../prompt';

describe('prompt length limits', () => {
  it('match the shared entity limits every other editor uses', () => {
    expect(PROMPT_NAME_MAX_LENGTH).toBe(ENTITY_NAME_MAX_LENGTH);
    expect(PROMPT_DESCRIPTION_MAX_LENGTH).toBe(ENTITY_DESCRIPTION_MAX_LENGTH);
    expect(PROMPT_CONTENT_MAX_LENGTH).toBe(ENTITY_INSTRUCTIONS_MAX_LENGTH);
  });
});

describe('validatePromptName', () => {
  it.each([
    'My Prompt_v1.2-final',
    'мой промт',
    'idea 🙂',
    'v',
    'files',
    '.dial-resource',
    'ж'.repeat(127),
  ])('accepts %s', (name) => {
    expect(validatePromptName(name)).toBeNull();
  });

  it('trims the name before checking it, as the editor does before sending', () => {
    expect(validatePromptName('  мой промт  ')).toBeNull();
  });

  it('rejects an empty or whitespace-only name', () => {
    expect(validatePromptName('')).toBe(PromptFieldError.Required);
    expect(validatePromptName('   ')).toBe(PromptFieldError.Required);
  });

  it.each([
    ['a slash', 'Work/summarize'],
    ['a backslash', 'a\\b'],
    ['a percent sign', '50%'],
    ['an ampersand', 'a&b'],
    ['a colon', 'a:b'],
    ['a semicolon', 'a;b'],
    ['a comma', 'a,b'],
    ['an equals sign', 'a=b'],
    ['a brace', 'a{b}'],
    ['a double quote', 'a"b'],
    ['a question mark', 'Why?'],
    ['a hash', 'C# tips'],
    ['a tab', 'a\tb'],
    ['a control character', 'a\nb'],
    ['a NUL byte', 'a\u0000b'],
    ['a bidi override', 'a\u202Eb'],
    ['a single dot', '.'],
    ['a double dot', '..'],
  ])('rejects %s', (_label, name) => {
    expect(validatePromptName(name)).toBe(PromptFieldError.InvalidName);
  });

  it('measures the length limit in UTF-8 bytes', () => {
    expect(PROMPT_NAME_MAX_BYTES).toBe(255);
    expect(validatePromptName('a'.repeat(255))).toBeNull();
    expect(validatePromptName('a'.repeat(256))).toBe(PromptFieldError.TooLong);
    expect(validatePromptName('ж'.repeat(127))).toBeNull();
    expect(validatePromptName('ж'.repeat(128))).toBe(PromptFieldError.TooLong);
  });

  it('reports a long non-Latin name as too long, not as invalid characters', () => {
    expect(validatePromptName('ж'.repeat(130))).toBe(PromptFieldError.TooLong);
  });

  it('forbids the printable ASCII characters conversation names forbid, plus ? and #', () => {
    const forbidden = new RegExp(PROHIBITED_CONVERSATION_NAME_CHARS_RE.source);

    for (let code = 0x20; code <= 0x7e; code += 1) {
      const char = String.fromCharCode(code);
      const isRejected =
        validatePromptName(`a${char}b`) === PromptFieldError.InvalidName;

      expect(isRejected, `character ${JSON.stringify(char)}`).toBe(
        forbidden.test(char) || char === '?' || char === '#',
      );
    }
  });

  it('gives the same verdict as the project name check, apart from the names Core reserves for projects', () => {
    const samples = [
      'Handbook',
      'мой промт',
      'idea 🙂',
      'a/b',
      'a\\b',
      '50%',
      'a:b',
      'a\u202Eb',
      '.',
      '..',
      'ж'.repeat(127),
      'ж'.repeat(128),
      'a'.repeat(256),
      '   ',
    ];

    for (const sample of samples) {
      expect(validatePromptName(sample) === null, JSON.stringify(sample)).toBe(
        validateProjectName(sample) === null,
      );
    }
    expect(validateProjectName('files')).not.toBeNull();
    expect(validatePromptName('files')).toBeNull();
  });
});

describe('isUnchangedPromptName', () => {
  it('is true for the stored name, even one the rule for new names rejects', () => {
    expect(isUnchangedPromptName('Q&A, v1', 'Q&A, v1')).toBe(true);
  });

  it('ignores surrounding whitespace on both sides, as the editor trims before sending', () => {
    expect(isUnchangedPromptName('  мой промт ', 'мой промт  ')).toBe(true);
  });

  it('is false for a changed name', () => {
    expect(isUnchangedPromptName('Q&A, v2', 'Q&A, v1')).toBe(false);
  });

  it('is false when there is no stored name, as when creating a prompt', () => {
    expect(isUnchangedPromptName('summarize', undefined)).toBe(false);
  });
});

describe('validatePromptDescription', () => {
  it('accepts an empty description', () => {
    expect(validatePromptDescription('')).toBeNull();
  });

  it('rejects a description over the backend length limit', () => {
    expect(
      validatePromptDescription('a'.repeat(PROMPT_DESCRIPTION_MAX_LENGTH)),
    ).toBeNull();
    expect(
      validatePromptDescription('a'.repeat(PROMPT_DESCRIPTION_MAX_LENGTH + 1)),
    ).toBe(PromptFieldError.TooLong);
  });
});

describe('validatePromptContent', () => {
  it('requires a non-empty body', () => {
    expect(validatePromptContent('   ')).toBe(PromptFieldError.Required);
  });

  it('rejects a body over the backend length limit', () => {
    expect(
      validatePromptContent('a'.repeat(PROMPT_CONTENT_MAX_LENGTH)),
    ).toBeNull();
    expect(
      validatePromptContent('a'.repeat(PROMPT_CONTENT_MAX_LENGTH + 1)),
    ).toBe(PromptFieldError.TooLong);
  });
});

describe('getRemainingCharacters', () => {
  it('returns null while far from the limit, so nothing is announced', () => {
    expect(getRemainingCharacters('a'.repeat(100), 50000)).toBeNull();
  });

  it('returns the remaining count within the announce threshold', () => {
    expect(getRemainingCharacters('a'.repeat(49995), 50000)).toBe(5);
    expect(getRemainingCharacters('a'.repeat(50000), 50000)).toBe(0);
  });
});

describe('buildPromptPath', () => {
  it('returns the bare name for a root-level prompt', () => {
    expect(buildPromptPath('', 'summarize')).toBe('summarize');
  });

  it('joins the folder path and the name', () => {
    expect(buildPromptPath('Work/AI', 'summarize')).toBe('Work/AI/summarize');
  });
});

describe('PROMPT_FIELD_VALIDATORS', () => {
  it('validates each field with its own rule', () => {
    expect(PROMPT_FIELD_VALIDATORS.name('')).toBe(PromptFieldError.Required);
    expect(PROMPT_FIELD_VALIDATORS.content(' ')).toBe(
      PromptFieldError.Required,
    );
    expect(
      PROMPT_FIELD_VALIDATORS.description(
        'x'.repeat(PROMPT_DESCRIPTION_MAX_LENGTH + 1),
      ),
    ).toBe(PromptFieldError.TooLong);
  });
});
