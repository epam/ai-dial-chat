import { ApiProperty } from '@nestjs/swagger';
import { CatalogEntityType } from './catalog-entity-params.dto';
import { UnpublishOutcome } from './unpublish-outcome.enum';

/**
 * Response body for `POST /api/v1/catalog/{entityType}/{entityId}/unpublish`.
 *
 * The field names deliberately differ from {@link PublishResultDto}'s
 * `publishedAt`/`publishedBy`: the call files a removal request. Only
 * `outcome` says whether it was approved in the same call (`removed`) or still
 * awaits an administrator (`requested`); no other field may assert removal.
 */
export class UnpublishResultDto {
  @ApiProperty({ example: 'toolsets/bucket-123/tool-abc123__1.2.0' })
  entityId!: string;

  @ApiProperty({ enum: CatalogEntityType, example: CatalogEntityType.Toolset })
  entityType!: CatalogEntityType;

  @ApiProperty({ example: 'Organization/Data Science/Published models' })
  folderPath!: string;

  @ApiProperty({
    description: 'Empty for unversioned Prompt and Skill resources.',
    example: '1.2.0',
  })
  version!: string;

  @ApiProperty({ example: '2026-08-13T10:00:00.000Z' })
  requestedAt!: string;

  @ApiProperty({ example: 'user@example.com' })
  requestedBy!: string;

  @ApiProperty({
    description:
      '`removed` when the caller may approve and the removal was approved in the same call; `requested` when the request awaits an administrator.',
    enum: UnpublishOutcome,
    enumName: 'UnpublishOutcome',
    example: UnpublishOutcome.Requested,
  })
  outcome!: UnpublishOutcome;
}
