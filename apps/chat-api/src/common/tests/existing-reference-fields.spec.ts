import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import {
  CommitApplicationVersionDto,
  ForkApplicationVersionDto,
} from '../../applications/dto/application-version.dto';
import { CreateApplicationBodyDto } from '../../applications/dto/create-application.dto';
import { GetApplicationDto } from '../../applications/dto/get-application.dto';
import {
  CatalogEntityParamsDto,
  CatalogEntityType,
} from '../../publish/dto/catalog-entity-params.dto';
import {
  ListResourceFoldersQueryDto,
  MoveResourceDto,
} from '../dto/resource-folder.dto';

type DtoClass = new () => object;

/** What the field holds: a full resource id, or a folder / file path. */
enum ReferenceKind {
  ResourceId = 'resource id',
  FolderPath = 'folder path',
}

interface ReferenceField {
  label: string;
  dto: DtoClass;
  field: string;
  kind: ReferenceKind;
  /** Plain values for the other, required fields of the DTO. */
  base: Record<string, unknown>;
  /** Replaces the shared accepted values when the field also demands a prefix. */
  accepted?: string[];
}

/*
 * Every field that names a resource DIAL Core already holds. Each row must
 * accept what Core accepts (`&`, `:`, `;`, `,`, `=`, spaces, Unicode, a
 * literal `%2F` inside a name) and refuse what Core or the URL cannot carry
 * (a dot segment, a query or fragment, `{ } " \`, a control character, a
 * malformed `%`). A migrated DTO gets a row here, and a new field that
 * references an existing resource must be added to the table.
 */
const FIELDS: ReferenceField[] = [
  {
    label: 'CatalogEntityParamsDto.entityId',
    dto: CatalogEntityParamsDto,
    field: 'entityId',
    kind: ReferenceKind.ResourceId,
    base: { entityType: CatalogEntityType.Application },
  },
  {
    label: 'GetApplicationDto.applicationName',
    dto: GetApplicationDto,
    field: 'applicationName',
    kind: ReferenceKind.ResourceId,
    base: {},
  },
  {
    label: 'CommitApplicationVersionDto.snapshotId',
    dto: CommitApplicationVersionDto,
    field: 'snapshotId',
    kind: ReferenceKind.ResourceId,
    base: {},
    accepted: [
      'applications/bucket-1/Demo/AI & Data/agent__1.1.0',
      'applications/bucket-1/R&D/agent__1.1.0',
    ],
  },
  {
    label: 'ForkApplicationVersionDto.folderPath',
    dto: ForkApplicationVersionDto,
    field: 'folderPath',
    kind: ReferenceKind.FolderPath,
    base: { version: '1.1.0' },
  },
  {
    label: 'CreateApplicationBodyDto.folderPath',
    dto: CreateApplicationBodyDto,
    field: 'folderPath',
    kind: ReferenceKind.FolderPath,
    base: {},
  },
  {
    label: 'ListResourceFoldersQueryDto.path',
    dto: ListResourceFoldersQueryDto,
    field: 'path',
    kind: ReferenceKind.FolderPath,
    base: {},
  },
  {
    label: 'MoveResourceDto.folderPath',
    dto: MoveResourceDto,
    field: 'folderPath',
    kind: ReferenceKind.FolderPath,
    base: {},
  },
];

const ACCEPTED: Record<ReferenceKind, string[]> = {
  [ReferenceKind.ResourceId]: [
    'applications/bucket-1/Demo/AI & Data/agent__1.0.0',
    'prompts/bucket-1/R&D/summary',
    'models/Q1: plan, v=2; draft',
    'applications/bucket-1/Ünï çödé/日本語',
    'files/bucket-1/a%2Fb',
    'tool-abc123',
  ],
  [ReferenceKind.FolderPath]: [
    '',
    'Design',
    'Demo Folder/Operations/AI & Data',
    'R&D',
    'Q1: plan, v=2; draft',
    'v1..2',
    'Ünï çödé/日本語',
    'a%5cb',
    '100%',
  ],
};

const REJECTED: Record<ReferenceKind, string[]> = {
  [ReferenceKind.ResourceId]: [
    '',
    '/applications/bucket-1/x',
    'applications/../secret',
    'applications/./secret',
    'applications/%2e%2e/secret',
    'applications%2F..%2Fsecret',
    'applications/bucket-1//x',
    'applications/bucket-1/x?y=1',
    'applications/bucket-1/x#y',
    'applications/bucket-1/{x}',
    'applications/bucket-1/"x"',
    'applications/bucket-1\\x',
    'applications/bucket-1/a\u0000b',
    'applications/bucket-1/100%',
  ],
  [ReferenceKind.FolderPath]: [
    '/Design',
    '..',
    'Design/../secret',
    'Design/./secret',
    'Design/%2e%2e/secret',
    'Design%2F..%2Fsecret',
    'Design//x',
    'Design/',
    'Design/{x}',
    'Design/"x"',
    'Design\\secret',
    'Design/a\u0000b',
  ],
};

const fieldErrors = async (
  { dto, field, base }: ReferenceField,
  value: unknown,
): Promise<number> => {
  const errors = await validate(
    plainToInstance(dto, { ...base, [field]: value }) as object,
  );
  return errors.filter((error) => error.property === field).length;
};

describe.each(FIELDS)('$label (an existing $kind)', (row) => {
  it.each(row.accepted ?? ACCEPTED[row.kind])('accepts %s', async (value) => {
    expect(await fieldErrors(row, value)).toBe(0);
  });

  it.each(REJECTED[row.kind])('rejects %j', async (value) => {
    expect(await fieldErrors(row, value)).toBeGreaterThan(0);
  });

  it('rejects a value that is not a string', async () => {
    expect(await fieldErrors(row, 42)).toBeGreaterThan(0);
  });
});
