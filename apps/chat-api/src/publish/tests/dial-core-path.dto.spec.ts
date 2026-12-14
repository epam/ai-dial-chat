import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { PublishConversationDto } from '../../conversations/dto/publish-conversation.dto';
import { UnpublishConversationDto } from '../../conversations/dto/unpublish-conversation.dto';
import { CopyCatalogEntityToOrgUnitDto } from '../dto/copy-catalog-entity-to-org-unit.dto';
import { GetPublishRulesQueryDto } from '../dto/get-publish-rules-query.dto';
import { PublishCatalogEntityDto } from '../dto/publish-catalog-entity.dto';
import { PublishTargetCheckQueryDto } from '../dto/publish-target-check.dto';
import { UnpublishCatalogEntityDto } from '../dto/unpublish-catalog-entity.dto';

type DtoClass = new () => object;

const DTOS: [string, DtoClass, Record<string, unknown>][] = [
  ['PublishCatalogEntityDto', PublishCatalogEntityDto, {}],
  ['PublishTargetCheckQueryDto', PublishTargetCheckQueryDto, {}],
  ['GetPublishRulesQueryDto', GetPublishRulesQueryDto, {}],
  ['UnpublishCatalogEntityDto', UnpublishCatalogEntityDto, {}],
  ['CopyCatalogEntityToOrgUnitDto', CopyCatalogEntityToOrgUnitDto, {}],
  [
    'PublishConversationDto',
    PublishConversationDto,
    { path: 'gpt-4o__Chat__id' },
  ],
  [
    'UnpublishConversationDto',
    UnpublishConversationDto,
    { path: 'gpt-4o__Chat__id' },
  ],
];

const folderPathErrors = async (
  dto: DtoClass,
  extra: Record<string, unknown>,
  folderPath: unknown,
) => {
  const errors = await validate(
    plainToInstance(dto, { ...extra, folderPath }) as object,
  );
  return errors.filter((error) => error.property === 'folderPath');
};

describe.each(DTOS)('%s folderPath', (_name, dto, extra) => {
  it.each([
    'Organization/Demo Folder/Operations/AI & Data',
    'Organization/R&D',
    'Organization/Q1: plan, v=2; draft',
    'Organization/v1..2',
  ])('accepts the folder Core accepts: %s', async (folderPath) => {
    expect(await folderPathErrors(dto, extra, folderPath)).toHaveLength(0);
  });

  it.each([
    '/Organization',
    'Organization/../secret',
    'Organization/./secret',
    'Organization/%2e%2e/secret',
    'Organization%2F..%2Fsecret',
    'Organization/{x}',
    'Organization/"x"',
    'Organization\\secret',
    'Organization/a\u0000b',
  ])('rejects %s', async (folderPath) => {
    expect(await folderPathErrors(dto, extra, folderPath)).not.toHaveLength(0);
  });

  it('rejects a non-string value', async () => {
    expect(await folderPathErrors(dto, extra, 42)).not.toHaveLength(0);
  });
});

describe('doubled slash in folderPath', () => {
  it.each(DTOS)(
    '%s leaves it to Core, except the org-unit copy',
    async (name, dto, extra) => {
      const errors = await folderPathErrors(dto, extra, 'Organization//x');
      expect(errors.length > 0).toBe(name === 'CopyCatalogEntityToOrgUnitDto');
    },
  );
});
