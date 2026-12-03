import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreatePromptFolderDto } from '../dto/create-prompt-folder.dto';
import { CreatePromptDto } from '../dto/create-prompt.dto';
import { RenamePromptFolderDto } from '../dto/rename-prompt-folder.dto';
import { UpdatePromptDto } from '../dto/update-prompt.dto';

const validNames: Array<[string, string]> = [
  ['a Latin name', 'My Prompt'],
  ['a Cyrillic name with a space', 'мой промт'],
  ['an emoji', 'idea 🙂'],
  ['a name Core reserves for complex resources', 'files'],
  ['the single letter v', 'v'],
  ['a 254-byte Cyrillic name', 'ж'.repeat(127)],
];

const invalidNames: Array<[string, string]> = [
  ['a slash', 'Work/summarize'],
  ['a backslash', 'a\\b'],
  ['a percent sign', '50%'],
  ['an ampersand', 'a&b'],
  ['a colon', 'a:b'],
  ['a question mark', 'Why?'],
  ['a hash', 'C# tips'],
  ['a control character', 'a\nb'],
  ['a bidi-override character', 'a‮b'],
  ['a dot', '.'],
  ['a double dot', '..'],
  ['leading whitespace', ' name'],
  ['trailing whitespace', 'name '],
  ['a 130-letter Cyrillic name (260 bytes)', 'ж'.repeat(130)],
  ['an empty name', ''],
];

const create = {
  content: 'text',
};

describe.each([
  ['CreatePromptDto', CreatePromptDto, create],
  ['UpdatePromptDto', UpdatePromptDto, {}],
  ['CreatePromptFolderDto', CreatePromptFolderDto, {}],
  ['RenamePromptFolderDto', RenamePromptFolderDto, {}],
] as const)('%s name', (_dto, Dto, extra) => {
  const errorsFor = (name: unknown) =>
    validateSync(plainToInstance(Dto, { ...extra, name }));

  it.each(validNames)('accepts %s', (_label, name) => {
    expect(errorsFor(name)).toHaveLength(0);
  });

  it.each(invalidNames)('rejects %s', (_label, name) => {
    expect(errorsFor(name)).not.toHaveLength(0);
  });
});

describe('UpdatePromptDto name', () => {
  it('stays optional', () => {
    expect(
      validateSync(plainToInstance(UpdatePromptDto, { content: 'text' })),
    ).toHaveLength(0);
  });
});
