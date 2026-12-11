import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { IsValidSkillPathLength } from '../dto/skill-path-length.validator';

class SkillReference {
  @IsValidSkillPathLength()
  skillUrls!: unknown;
}

describe('scheduled skill path length', () => {
  it.each(['a', '\u044f', '\u062a', '\u{1F4DA}', ' '])(
    'uses the same length limit for raw and encoded %s',
    (character) => {
      for (const encode of [(path: string) => path, encodeURIComponent]) {
        const reference = new SkillReference();
        reference.skillUrls = `skills/public/${encode(character.repeat(1024))}`;
        expect(validateSync(reference)).toEqual([]);
        reference.skillUrls = `skills/public/${encode(character.repeat(1025))}`;
        expect(validateSync(reference)).toHaveLength(1);
      }
    },
  );

  it.each([42, null])(
    'rejects the non-string reference %j without throwing',
    (skillUrls) => {
      const reference = new SkillReference();
      reference.skillUrls = skillUrls;
      expect(validateSync(reference)).toHaveLength(1);
    },
  );

  it.each(['skills/public/%', 'skills/public/%FF', 'skills/b/100% done'])(
    'measures %s as written, because a lone percent sign is a name character',
    (skillUrls) => {
      const reference = new SkillReference();
      reference.skillUrls = skillUrls;
      expect(validateSync(reference)).toEqual([]);
    },
  );

  it('still refuses a path that is too long when it is not valid percent-encoding', () => {
    const reference = new SkillReference();
    reference.skillUrls = `skills/public/${'%'.repeat(1025)}`;
    expect(validateSync(reference)).toHaveLength(1);
  });
});
