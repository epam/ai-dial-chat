import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { UpdateApplicationBodyDto } from '../../applications/dto/update-application.dto';
import { PublishCatalogEntityDto } from '../../publish/dto/publish-catalog-entity.dto';
import {
  ToolsetAuthType,
  ToolsetBodyDto,
  ToolsetTransport,
} from '../../toolsets/dto/toolset-body.dto';
import {
  ACCEPTED_STORED_RESOURCE_VERSIONS,
  REJECTED_STORED_RESOURCE_VERSIONS,
} from './resource-version.corpus';

interface VersionedBody {
  dto: new () => object;
  base: Record<string, unknown>;
}

/* Every body that carries a stored resource's `version` validates it with the same rule, so one corpus runs against each. */
const VERSIONED_BODIES: VersionedBody[] = [
  { dto: UpdateApplicationBodyDto, base: { name: 'My App' } },
  {
    dto: PublishCatalogEntityDto,
    base: { folderPath: 'Organization/Data Science' },
  },
  {
    dto: ToolsetBodyDto,
    base: {
      name: 'My toolset',
      endpoint: 'https://my-toolset.example.com/mcp',
      transport: ToolsetTransport.Http,
      authSettings: { authenticationType: ToolsetAuthType.None },
    },
  },
];

describe.each(VERSIONED_BODIES)('$dto.name — version', ({ dto, base }) => {
  const versionErrors = async (version: string) => {
    const instance = plainToInstance(dto, { ...base, version });
    const errors = await validate(instance, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    return errors.filter((error) => error.property === 'version');
  };

  it.each(ACCEPTED_STORED_RESOURCE_VERSIONS)(
    'accepts version %s',
    async (version) => {
      expect(await versionErrors(version)).toHaveLength(0);
    },
  );

  it.each(REJECTED_STORED_RESOURCE_VERSIONS)(
    'rejects version "%s"',
    async (version) => {
      expect(await versionErrors(version)).not.toHaveLength(0);
    },
  );
});
