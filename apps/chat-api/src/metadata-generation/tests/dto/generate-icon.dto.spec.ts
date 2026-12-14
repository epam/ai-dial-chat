import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { GenerateIconRequestDto } from '../../dto/generate-icon.dto';

const check = async (body: Record<string, unknown>) =>
  validate(plainToInstance(GenerateIconRequestDto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
const properties = (errors: { property: string }[]) =>
  errors.map((error) => error.property);

const valid = { entityType: 'toolset', name: 'GitHub Tools' };

describe('GenerateIconRequestDto', () => {
  it.each(['application', 'toolset'])(
    'accepts the %s entity type',
    async (entityType) => {
      expect(await check({ ...valid, entityType })).toEqual([]);
    },
  );

  it.each(['prompt', 'skill', 'project', ''])(
    'rejects the entity type %j',
    async (entityType) => {
      expect(properties(await check({ ...valid, entityType }))).toEqual([
        'entityType',
      ]);
    },
  );

  it('accepts a description, tags and every bound at its limit', async () => {
    expect(
      await check({
        ...valid,
        name: '😀'.repeat(256),
        description: '😀'.repeat(2000),
        topics: Array(20).fill('a'.repeat(64)),
      }),
    ).toEqual([]);
  });

  it.each(['', '   ', '\n'])('rejects the blank name %j', async (name) => {
    expect(properties(await check({ ...valid, name }))).toEqual(['name']);
  });

  it('rejects a name of 257 code points', async () => {
    expect(
      properties(await check({ ...valid, name: 'a'.repeat(257) })),
    ).toEqual(['name']);
  });

  it('rejects a description of 2001 code points', async () => {
    expect(
      properties(await check({ ...valid, description: 'a'.repeat(2001) })),
    ).toEqual(['description']);
  });

  it('rejects 21 tags and a 65-character tag', async () => {
    expect(
      properties(await check({ ...valid, topics: Array(21).fill('t') })),
    ).toEqual(['topics']);
    expect(
      properties(await check({ ...valid, topics: ['a'.repeat(65)] })),
    ).toEqual(['topics']);
  });

  it('rejects an unknown key', async () => {
    expect(properties(await check({ ...valid, iconUrl: 'x' }))).toEqual([
      'iconUrl',
    ]);
  });
});
