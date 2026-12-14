import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import {
  CreateSkillGroupingFolderDto,
  SkillGroupingFolderDto,
} from '../dto/skill-mutation.dto';

type DtoClass = new () => object;

const pathErrors = async (dto: DtoClass, path: string): Promise<number> => {
  const errors = await validate(
    plainToInstance(dto, { bucket: 'bucket-1', path }) as object,
  );
  return errors.filter((error) => error.property === 'path').length;
};

describe('CreateSkillGroupingFolderDto path (a folder the app creates)', () => {
  it.each(['team-a/', 'team-a/Q1 plan', 'Ünï çödé/'])(
    'accepts %s',
    async (path) => {
      expect(await pathErrors(CreateSkillGroupingFolderDto, path)).toBe(0);
    },
  );

  it.each(['team/R&D;x=1', 'team/a:b', 'team/a,b', 'team/a=b', 'team/../x'])(
    'keeps the rule for new names and refuses %s',
    async (path) => {
      expect(
        await pathErrors(CreateSkillGroupingFolderDto, path),
      ).toBeGreaterThan(0);
    },
  );
});

describe('SkillGroupingFolderDto path (an existing folder)', () => {
  it.each(['team-a/', 'team/R&D', 'team/Q1: plan, v=2'])(
    'accepts %s',
    async (path) => {
      expect(await pathErrors(SkillGroupingFolderDto, path)).toBe(0);
    },
  );

  it.each(['/team', 'team/../x', 'team/%2e%2e/x', 'team/{x}'])(
    'refuses %s',
    async (path) => {
      expect(await pathErrors(SkillGroupingFolderDto, path)).toBeGreaterThan(0);
    },
  );
});
