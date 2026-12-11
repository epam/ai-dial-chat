import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { PublishConversationDto } from '../../conversations/dto/publish-conversation.dto';
import { UnpublishConversationDto } from '../../conversations/dto/unpublish-conversation.dto';
import { PublishCatalogEntityDto } from '../dto/publish-catalog-entity.dto';
import { UnpublishCatalogEntityDto } from '../dto/unpublish-catalog-entity.dto';

const validateBody = async (
  dto: new () => object,
  plain: Record<string, unknown>,
) =>
  validate(plainToInstance(dto, plain), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

const RULE = { source: 'roles', function: 'CONTAIN', targets: ['engineering'] };

/* Both publish bodies forward `rules` through the same `PublishRuleDto` list. */
describe.each([
  {
    dto: PublishCatalogEntityDto,
    base: { folderPath: 'Organization/Data Science', version: '1.2.0' },
  },
  {
    dto: PublishConversationDto,
    base: { folderPath: 'Organization/Data Science/Shared chats' },
  },
])('$dto.name — rules', ({ dto, base }) => {
  const rulesErrors = async (rules: unknown) =>
    (await validateBody(dto, { ...base, rules })).filter(
      (error) => error.property === 'rules',
    );

  it('passes when rules is omitted', async () => {
    expect(await validateBody(dto, base)).toHaveLength(0);
  });

  it('passes when rules is an empty array', async () => {
    expect(await validateBody(dto, { ...base, rules: [] })).toHaveLength(0);
  });

  it('passes with a valid nested rule', async () => {
    expect(await validateBody(dto, { ...base, rules: [RULE] })).toHaveLength(0);
  });

  it('rejects more than 20 rules', async () => {
    expect(
      await rulesErrors(Array.from({ length: 21 }, () => RULE)),
    ).not.toHaveLength(0);
  });

  it('rejects a malformed nested rule object', async () => {
    expect(
      await rulesErrors([
        { source: 123, function: 'CONTAIN', targets: 'engineering' },
      ]),
    ).not.toHaveLength(0);
  });

  it('rejects a rule with an invalid function enum value', async () => {
    expect(
      await rulesErrors([{ ...RULE, function: 'MATCHES' }]),
    ).not.toHaveLength(0);
  });

  it('rejects an empty targets array on a nested rule', async () => {
    expect(await rulesErrors([{ ...RULE, targets: [] }])).not.toHaveLength(0);
  });
});

/* Neither unpublish body grants access, so both share the folder checks and refuse `rules`. */
describe.each([
  { dto: UnpublishCatalogEntityDto },
  { dto: UnpublishConversationDto },
])('$dto.name — shared unpublish contract', ({ dto }) => {
  it('accepts an empty folderPath, which targets the public root', async () => {
    expect(await validateBody(dto, { folderPath: '' })).toHaveLength(0);
  });

  it('rejects a folderPath containing a path traversal segment', async () => {
    const errors = await validateBody(dto, {
      folderPath: '../../etc/passwd',
    });
    expect(errors.some((error) => error.property === 'folderPath')).toBe(true);
  });

  it('rejects a rules array, which unpublish must never forward', async () => {
    const errors = await validateBody(dto, {
      folderPath: 'Organization',
      rules: [],
    });
    expect(errors.some((error) => error.property === 'rules')).toBe(true);
  });
});
