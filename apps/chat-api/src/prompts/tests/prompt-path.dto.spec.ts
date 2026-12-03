import { ClassConstructor, plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreatePromptFolderDto } from '../dto/create-prompt-folder.dto';
import { CreatePromptDto } from '../dto/create-prompt.dto';
import { MovePromptDto } from '../dto/move-prompt.dto';
import { RequiredPromptPathDto } from '../dto/required-prompt-path.dto';

const validPaths: Array<[string, string]> = [
  ['a nested Latin path', 'Work/AI'],
  ['a Cyrillic path', 'Работа/AI'],
  ['a Cyrillic path with a space', 'Работа/мой промт'],
  ['punctuation stored by an older client', 'Tone (v2), a & b'],
  ['a bidi-override character stored by an older client', 'a‮b/c'],
  [
    'a percent-encoded Cyrillic segment',
    '%D0%A0%D0%B0%D0%B1%D0%BE%D1%82%D0%B0',
  ],
];

const invalidPaths: Array<[string, string]> = [
  ['a traversal segment', 'Work/../x'],
  ['a single-dot segment', './x'],
  ['an empty segment', 'Work//AI'],
  ['a backslash', 'Work\\AI'],
  ['an encoded traversal segment', '%2e%2e/x'],
  ['an encoded slash hiding traversal', '..%2Fx'],
  ['a leading slash', '/Work'],
  ['a trailing slash', 'Work/'],
  ['a malformed percent escape', 'a%zz'],
  ['a control character', 'a\nb'],
  ['a brace', '{x}'],
];

describe.each([
  [
    'CreatePromptDto.folderId',
    CreatePromptDto,
    'folderId',
    { name: 'x', content: 'c' },
  ],
  [
    'CreatePromptFolderDto.parentId',
    CreatePromptFolderDto,
    'parentId',
    { name: 'x' },
  ],
  ['MovePromptDto.targetFolderId', MovePromptDto, 'targetFolderId', {}],
] as const)('%s', (_label, Dto, field, extra) => {
  const errorsFor = (value: unknown) =>
    validateSync(
      plainToInstance(Dto as ClassConstructor<object>, {
        ...extra,
        [field]: value,
      }),
    );

  it('treats the empty string as the root', () => {
    expect(errorsFor('')).toHaveLength(0);
  });

  it.each(validPaths)('accepts %s', (_name, value) => {
    expect(errorsFor(value)).toHaveLength(0);
  });

  it.each(invalidPaths)('rejects %s', (_name, value) => {
    expect(errorsFor(value)).not.toHaveLength(0);
  });
});

describe('optional folder fields', () => {
  it('accept an omitted value', () => {
    expect(
      validateSync(
        plainToInstance(CreatePromptDto, { name: 'x', content: 'c' }),
      ),
    ).toHaveLength(0);
    expect(
      validateSync(plainToInstance(CreatePromptFolderDto, { name: 'x' })),
    ).toHaveLength(0);
  });

  it('keep targetFolderId required', () => {
    expect(validateSync(plainToInstance(MovePromptDto, {}))).not.toHaveLength(
      0,
    );
  });
});

describe('RequiredPromptPathDto.path', () => {
  const errorsFor = (path: unknown) =>
    validateSync(plainToInstance(RequiredPromptPathDto, { path }));

  it('rejects the empty string', () => {
    expect(errorsFor('')).not.toHaveLength(0);
  });

  it.each(validPaths)('accepts %s', (_name, value) => {
    expect(errorsFor(value)).toHaveLength(0);
  });

  it.each(invalidPaths)('rejects %s', (_name, value) => {
    expect(errorsFor(value)).not.toHaveLength(0);
  });

  it('rejects a path over 2048 characters', () => {
    expect(errorsFor('a'.repeat(2049))).not.toHaveLength(0);
  });
});
