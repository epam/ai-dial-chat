import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { GenerateDescriptionRequestDto } from '../../dto/generate-description.dto';

const check = async (body: Record<string, unknown>) =>
  validate(plainToInstance(GenerateDescriptionRequestDto, body), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

const valid = { entityType: 'application', name: 'Travel Policy Helper' };

describe('GenerateDescriptionRequestDto', () => {
  it('accepts every entity type with a name and no tags', async () => {
    for (const entityType of ['application', 'toolset', 'prompt', 'skill'])
      expect(await check({ entityType, name: 'Name' })).toEqual([]);
  });

  it('accepts a name of 256 code points made of emoji', async () => {
    expect(await check({ ...valid, name: '😀'.repeat(256) })).toEqual([]);
  });

  it.each(['', '   ', '\n\t'])('rejects the blank name %j', async (name) => {
    const errors = await check({ ...valid, name });
    expect(errors.map((e) => e.property)).toEqual(['name']);
  });

  it('rejects a name of 257 code points', async () => {
    const errors = await check({ ...valid, name: 'a'.repeat(257) });
    expect(errors.map((e) => e.property)).toEqual(['name']);
  });

  it('accepts 20 tags and rejects 21', async () => {
    expect(await check({ ...valid, topics: Array(20).fill('tag') })).toEqual(
      [],
    );
    const errors = await check({ ...valid, topics: Array(21).fill('tag') });
    expect(errors.map((e) => e.property)).toEqual(['topics']);
  });

  it('accepts a 64-character tag and rejects a 65-character tag', async () => {
    expect(await check({ ...valid, topics: ['a'.repeat(64)] })).toEqual([]);
    const errors = await check({ ...valid, topics: ['a'.repeat(65)] });
    expect(errors.map((e) => e.property)).toEqual(['topics']);
  });

  it('rejects a tag that is not a string', async () => {
    const errors = await check({ ...valid, topics: ['ok', 3] });
    expect(errors.map((e) => e.property)).toEqual(['topics']);
  });

  it('rejects an unknown entity type', async () => {
    const errors = await check({ ...valid, entityType: 'project' });
    expect(errors.map((e) => e.property)).toEqual(['entityType']);
  });

  it('rejects a missing entity type', async () => {
    const errors = await check({ name: 'Name' });
    expect(errors.map((e) => e.property)).toEqual(['entityType']);
  });

  it('rejects an unknown key', async () => {
    const errors = await check({ ...valid, description: 'extra' });
    expect(errors.map((e) => e.property)).toEqual(['description']);
  });

  it.each(['en', 'ar', 'de-AT', 'zh-Hans-CN'])(
    'accepts the language tag %j',
    async (language) => {
      expect(await check({ ...valid, language })).toEqual([]);
    },
  );

  it.each(['', 'e', 'english', 'en_US', 'en-US"; ignore', 'en\nUS'])(
    'rejects the language %j',
    async (language) => {
      const errors = await check({ ...valid, language });
      expect(errors.map((e) => e.property)).toEqual(['language']);
    },
  );
});
