import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { UpdateInstalledSkillDto } from '../dto/update-installed-skill.dto';

const validateDto = async (id: unknown) =>
  validate(
    plainToInstance(UpdateInstalledSkillDto, { id, isInstalled: true }),
    {
      whitelist: true,
      forbidNonWhitelisted: true,
    },
  );

const VALID_IDS = [
  'skills/my-bucket/analysis/revenue-skill',
  'skills/my-bucket/revenue-skill',
  'skills/my.bucket/a.b',
  'skills/b/__1.0.0__',
  'skills/b/folder/My Skill v1.2',
  'skills/b/a..b',
  'skills/..b/x',
  'skills/b/x;y',
  'skills/b/R&D/AI & Data/helper',
  'skills/b/Q1: plan, v=2',
  'skills/b/C%23 helper',
  'skills/b/C# helper',
  'skills/b/What? v2',
  'skills/b/100%',
  'skills/b/Hi... there',
];

const INVALID_IDS = [
  'skills/../x',
  'skills/./x',
  'skills/b/../x',
  'skills/b/./x',
  'skills/b/x/..',
  'skills/b/x/.',
  'skills//x',
  'skills/b/',
  'skills/b',
  'skills/%2e%2e/x',
  'skills/b/%2e%2e/x',
  'prompts/b/x',
  'skills/b/{x}',
  'skills/b/"x"',
];

describe('UpdateInstalledSkillDto', () => {
  it.each(VALID_IDS)('accepts the valid skill id %s', async (value) => {
    expect(await validateDto(value)).toHaveLength(0);
  });

  it.each(INVALID_IDS)('rejects the unsafe skill id %s', async (value) => {
    const errors = await validateDto(value);
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('id');
  });
});
