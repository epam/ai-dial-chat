import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { encodeDialResourcePath } from '../../common/utils/encode-dial-path';
import { UpdateInstalledPromptDto } from '../../user-config/dto/update-installed-prompt.dto';
import { CreatePromptFolderDto } from '../dto/create-prompt-folder.dto';
import { CreatePromptDto } from '../dto/create-prompt.dto';
import { GetPromptQueryDto } from '../dto/get-prompt-query.dto';
import { buildPromptId, parsePromptId } from '../utils/prompt-mapper.util';

const validIds: Array<[string, string]> = [
  ['a Latin name', 'prompts/my-bucket/Work/AI/summarize'],
  ['a Cyrillic name with a space', 'prompts/my-bucket/мой промт'],
  [
    'a percent-encoded Cyrillic name',
    'prompts/my-bucket/%D0%BC%D0%BE%D0%B9%20%D0%BF%D1%80%D0%BE%D0%BC%D1%82',
  ],
  ['an emoji', 'prompts/my-bucket/idea 🙂'],
  [
    'parentheses, a comma and an ampersand',
    'prompts/my-bucket/Work/tone (v2), a & b',
  ],
  ['a bidi-override character stored by an older client', 'prompts/b/a‮b'],
  ['a name Core reserves for complex resources', 'prompts/b/files'],
];

const invalidIds: Array<[string, string]> = [
  ['another resource type', 'applications/my-bucket/x'],
  ['a missing bucket', 'prompts//x'],
  ['a missing path', 'prompts/my-bucket'],
  ['an empty path', 'prompts/my-bucket/'],
  ['a leading slash', '/prompts/my-bucket/x'],
  ['a dot bucket', 'prompts/./x'],
  ['a double-dot bucket', 'prompts/../x'],
  ['a bucket with a space', 'prompts/my bucket/x'],
  ['a traversal segment', 'prompts/my-bucket/../other'],
  ['an empty segment', 'prompts/my-bucket/a//b'],
  ['a backslash', 'prompts/my-bucket/a\\b'],
  ['an encoded traversal segment', 'prompts/my-bucket/%2e%2e/x'],
  ['an encoded slash hiding traversal', 'prompts/my-bucket/..%2Fx'],
  ['a control character', 'prompts/my-bucket/a\nb'],
  ['a malformed percent escape', 'prompts/my-bucket/a%zz'],
  ['a brace', 'prompts/my-bucket/{x}'],
  ['a double quote', 'prompts/my-bucket/a"b'],
  ['a query marker', 'prompts/my-bucket/a?x'],
  ['a fragment marker', 'prompts/my-bucket/a#x'],
  ['more than 2048 characters', `prompts/my-bucket/${'a'.repeat(2048)}`],
];

describe.each([
  ['GetPromptQueryDto', GetPromptQueryDto, {}],
  ['UpdateInstalledPromptDto', UpdateInstalledPromptDto, { isInstalled: true }],
] as const)('%s id', (_name, Dto, extra) => {
  const errorsFor = (id: unknown) =>
    validateSync(plainToInstance(Dto, { ...extra, id }));

  it.each(validIds)('accepts %s', (_label, id) => {
    expect(errorsFor(id)).toHaveLength(0);
  });

  it.each(invalidIds)('rejects %s', (_label, id) => {
    expect(errorsFor(id)).not.toHaveLength(0);
  });
});

describe('an id carrying an encoded slash', () => {
  it('stays one path segment in its own bucket', () => {
    const id = 'prompts/my-bucket/a%2Fb';

    expect(parsePromptId(id)).toEqual({ bucket: 'my-bucket', path: 'a%2Fb' });
    expect(encodeDialResourcePath('a%2Fb')).toBe('a%2Fb');
  });
});

describe('a name the create DTOs accept', () => {
  const nameAccepted = (
    Dto: typeof CreatePromptDto | typeof CreatePromptFolderDto,
    name: string,
  ) =>
    validateSync(plainToInstance(Dto, { content: 'text', name })).length === 0;
  const idAccepted = (id: string) =>
    validateSync(plainToInstance(GetPromptQueryDto, { id })).length === 0;

  it.each([
    ['CreatePromptDto', CreatePromptDto],
    ['CreatePromptFolderDto', CreatePromptFolderDto],
  ] as const)(
    '%s: every printable ASCII character it allows keeps the id addressable',
    (_label, Dto) => {
      for (let code = 0x20; code <= 0x7e; code += 1) {
        const name = `a${String.fromCharCode(code)}b`;

        if (!nameAccepted(Dto, name)) continue;

        expect(
          idAccepted(buildPromptId('my-bucket', name)),
          JSON.stringify(name),
        ).toBe(true);
        expect(
          idAccepted(buildPromptId('my-bucket', `Work/${name}`)),
          JSON.stringify(name),
        ).toBe(true);
      }
    },
  );

  it.each(['Handbook', 'мой промт', 'idea 🙂', 'tone (v2) a'])(
    'keeps %s addressable',
    (name) => {
      expect(nameAccepted(CreatePromptDto, name)).toBe(true);
      expect(idAccepted(buildPromptId('my-bucket', name))).toBe(true);
    },
  );
});
