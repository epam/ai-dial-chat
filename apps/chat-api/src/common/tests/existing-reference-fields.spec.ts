import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import {
  CommitApplicationVersionDto,
  ForkApplicationVersionDto,
} from '../../applications/dto/application-version.dto';
import { CreateApplicationBodyDto } from '../../applications/dto/create-application.dto';
import { GetApplicationDto } from '../../applications/dto/get-application.dto';
import { CreateConversationDto } from '../../conversations/dto/create-conversation.dto';
import { RequestSkillDto } from '../../conversations/dto/request-skill.dto';
import { GetDeploymentDto } from '../../deployments/dto/get-deployment.dto';
import { ListExternalServicesDto } from '../../external-services/dto/get-external-service.dto';
import { DeleteItemDto } from '../../files/dto/delete-files.dto';
import { DiscardSharedItemDto } from '../../files/dto/discard-shared.dto';
import { RevokeAccessItemDto } from '../../files/dto/revoke-access.dto';
import {
  CatalogEntityParamsDto,
  CatalogEntityType,
} from '../../publish/dto/catalog-entity-params.dto';
import { RateMessageDto } from '../../rate/dto/rate-message.dto';
import { CreateScheduledTaskBodyDto } from '../../scheduled-tasks/dto/create-scheduled-task.dto';
import {
  SkillFileListQueryDto,
  SkillListQueryDto,
} from '../../skills/dto/skill-list-query.dto';
import { MoveSkillDto } from '../../skills/dto/skill-mutation.dto';
import {
  SkillFileResourceQueryDto,
  SkillResourceQueryDto,
} from '../../skills/dto/skill-resource-query.dto';
import { GetToolsetDto } from '../../toolsets/dto/get-toolset.dto';
import { ListMcpAppToolsQueryDto } from '../../toolsets/dto/mcp-app.dto';
import {
  ToolsetLoginBodyDto,
  ToolsetLogoutBodyDto,
} from '../../toolsets/dto/toolset-auth.dto';
import { CreateToolsetBodyDto } from '../../toolsets/dto/toolset-body.dto';
import { UpdateInstalledSkillDto } from '../../user-config/dto/update-installed-skill.dto';
import {
  ListResourceFoldersQueryDto,
  MoveResourceDto,
} from '../dto/resource-folder.dto';

type DtoClass = new () => object;

/** What the field holds: a full resource id, or a folder / file path. */
enum ReferenceKind {
  /** Decoded by the framework or re-encoded by the service: `?`, `#` and `%` are name characters. */
  ResourceId = 'resource id',
  /** Embedded in a URL as it stands, the way Core emits it. */
  UrlResourceId = 'URL-form resource id',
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
  /** Shared refused values this field deliberately leaves to DIAL Core. */
  tolerates?: string[];
  /** Replaces the shared refused values when the field also demands a prefix. */
  rejected?: string[];
  /** Wraps the value for a field that holds a list. */
  wrap?: (value: unknown) => unknown;
}

/*
 * Every field that names a resource DIAL Core already holds. Each row must
 * accept what Core accepts (`&`, `:`, `;`, `,`, `=`, spaces, Unicode, a
 * literal `%2F` inside a name) and refuse what Core or the URL cannot carry
 * (a dot segment, a query or fragment, `{ } " \`, a control character, a
 * malformed `%`). A migrated DTO gets a row here, and a new field that
 * references an existing resource must be added to the table.
 */
const SKILL_URL_ACCEPTED = [
  'skills/bucket-1/team-a/docs-helper',
  'skills/bucket-1/R&D/AI & Data/helper',
  'skills/bucket-1/C# Expert',
  'skills/bucket-1/What? v2',
  'skills/bucket-1/100%',
  'skills/bucket-1/Hi... there',
];

const SKILL_URL_REFUSED = [
  'skills/../secret',
  'skills/bucket-1/../secret',
  'skills/bucket-1/%2e%2e/secret',
  'skills%2Fbucket-1%2F..%2Fsecret',
  'skills/bucket-1//x',
  'skills/bucket-1/{x}',
  'skills/bucket-1/"x"',
  'skills/bucket-1\\x',
];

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
    kind: ReferenceKind.UrlResourceId,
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
  {
    label: 'GetToolsetDto.toolsetName',
    dto: GetToolsetDto,
    field: 'toolsetName',
    kind: ReferenceKind.ResourceId,
    base: {},
  },
  {
    label: 'ToolsetLoginBodyDto.url',
    dto: ToolsetLoginBodyDto,
    field: 'url',
    kind: ReferenceKind.ResourceId,
    base: {},
  },
  {
    label: 'ToolsetLogoutBodyDto.url',
    dto: ToolsetLogoutBodyDto,
    field: 'url',
    kind: ReferenceKind.ResourceId,
    base: {},
  },
  {
    label: 'ListMcpAppToolsQueryDto.deploymentId',
    dto: ListMcpAppToolsQueryDto,
    field: 'deploymentId',
    kind: ReferenceKind.ResourceId,
    base: {},
  },
  {
    label: 'GetDeploymentDto.deployment',
    dto: GetDeploymentDto,
    field: 'deployment',
    kind: ReferenceKind.ResourceId,
    base: {},
  },
  {
    label: 'CreateToolsetBodyDto.folderPath',
    dto: CreateToolsetBodyDto,
    field: 'folderPath',
    kind: ReferenceKind.FolderPath,
    base: {},
  },
  {
    label: 'SkillResourceQueryDto.path',
    dto: SkillResourceQueryDto,
    field: 'path',
    kind: ReferenceKind.ResourceId,
    base: { bucket: 'bucket-1' },
  },
  {
    label: 'SkillFileResourceQueryDto.filePath',
    dto: SkillFileResourceQueryDto,
    field: 'filePath',
    kind: ReferenceKind.ResourceId,
    base: { bucket: 'bucket-1', path: 'team-a/docs-helper' },
  },
  {
    label: 'MoveSkillDto.path',
    dto: MoveSkillDto,
    field: 'path',
    kind: ReferenceKind.ResourceId,
    base: { folderPath: '' },
  },
  {
    label: 'SkillListQueryDto.path',
    dto: SkillListQueryDto,
    field: 'path',
    kind: ReferenceKind.FolderPath,
    base: { bucket: 'bucket-1' },
    tolerates: ['Design/', 'Design//x'],
  },
  {
    label: 'SkillFileListQueryDto.filePath',
    dto: SkillFileListQueryDto,
    field: 'filePath',
    kind: ReferenceKind.FolderPath,
    base: { bucket: 'bucket-1' },
    tolerates: ['Design/', 'Design//x'],
  },
  {
    label: 'CreateScheduledTaskBodyDto.skillUrls',
    dto: CreateScheduledTaskBodyDto,
    field: 'skillUrls',
    kind: ReferenceKind.ResourceId,
    base: {},
    wrap: (value) => [value],
    /* A malformed `%` is refused by the task's own path-length validator. */
    accepted: SKILL_URL_ACCEPTED.filter((url) => !url.endsWith('100%')),
    rejected: SKILL_URL_REFUSED,
  },
  {
    label: 'ListExternalServicesDto.appId',
    dto: ListExternalServicesDto,
    field: 'appId',
    kind: ReferenceKind.ResourceId,
    base: {},
  },
  {
    label: 'RateMessageDto.modelId',
    dto: RateMessageDto,
    field: 'modelId',
    kind: ReferenceKind.UrlResourceId,
    base: {},
  },
  {
    label: 'CreateConversationDto.deploymentId',
    dto: CreateConversationDto,
    field: 'deploymentId',
    kind: ReferenceKind.UrlResourceId,
    base: {},
  },
  {
    label: 'DeleteItemDto.path',
    dto: DeleteItemDto,
    field: 'path',
    kind: ReferenceKind.FolderPath,
    base: {},
    accepted: ['reports/', 'AI & Data/q1: plan, v=2.pdf', 'R&D/'],
    tolerates: ['Design/', 'Design//x'],
  },
  {
    label: 'DiscardSharedItemDto.path',
    dto: DiscardSharedItemDto,
    field: 'path',
    kind: ReferenceKind.FolderPath,
    base: {},
    accepted: ['reports/q1.pdf', 'AI & Data/q1: plan, v=2.pdf'],
    tolerates: ['Design/', 'Design//x'],
  },
  {
    label: 'RevokeAccessItemDto.path',
    dto: RevokeAccessItemDto,
    field: 'path',
    kind: ReferenceKind.FolderPath,
    base: {},
    accepted: ['reports/q1.pdf', 'AI & Data/q1: plan, v=2.pdf'],
    tolerates: ['Design/', 'Design//x'],
  },
  {
    label: 'UpdateInstalledSkillDto.id',
    dto: UpdateInstalledSkillDto,
    field: 'id',
    kind: ReferenceKind.ResourceId,
    base: {},
    accepted: SKILL_URL_ACCEPTED,
    rejected: SKILL_URL_REFUSED,
  },
  {
    label: 'RequestSkillDto.url',
    dto: RequestSkillDto,
    field: 'url',
    kind: ReferenceKind.ResourceId,
    base: {},
    accepted: SKILL_URL_ACCEPTED,
    rejected: SKILL_URL_REFUSED,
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
    'applications/bucket-1/C# Expert',
    'applications/bucket-1/What? v2',
    'applications/bucket-1/100%',
  ],
  [ReferenceKind.UrlResourceId]: [
    'applications/bucket-1/Demo/AI & Data/agent__1.0.0',
    'prompts/bucket-1/R&D/summary',
    'models/Q1: plan, v=2; draft',
    'applications/bucket-1/Ünï çödé/日本語',
    'files/bucket-1/a%2Fb',
    'applications/bucket-1/C%23 Expert',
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
    'applications/bucket-1/{x}',
    'applications/bucket-1/"x"',
    'applications/bucket-1\\x',
    'applications/bucket-1/a\u0000b',
  ],
  [ReferenceKind.UrlResourceId]: [
    '',
    '/applications/bucket-1/x',
    'applications/../secret',
    'applications/%2e%2e/secret',
    'applications%2F..%2Fsecret',
    'applications/bucket-1//x',
    'applications/bucket-1/{x}',
    'applications/bucket-1/"x"',
    'applications/bucket-1\\x',
    'applications/bucket-1/a\u0000b',
    'applications/bucket-1/x?y=1',
    'applications/bucket-1/x#y',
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
  { dto, field, base, wrap }: ReferenceField,
  value: unknown,
): Promise<number> => {
  const errors = await validate(
    plainToInstance(dto, {
      ...base,
      [field]: wrap ? wrap(value) : value,
    }) as object,
  );
  return errors.filter((error) => error.property === field).length;
};

describe.each(FIELDS)('$label (an existing $kind)', (row) => {
  it.each([...(row.accepted ?? ACCEPTED[row.kind]), ...(row.tolerates ?? [])])(
    'accepts %s',
    async (value) => {
      expect(await fieldErrors(row, value)).toBe(0);
    },
  );

  it.each(
    (row.rejected ?? REJECTED[row.kind]).filter(
      (value) => !row.tolerates?.includes(value),
    ),
  )('rejects %j', async (value) => {
    expect(await fieldErrors(row, value)).toBeGreaterThan(0);
  });

  it('rejects a value that is not a string', async () => {
    expect(await fieldErrors(row, 42)).toBeGreaterThan(0);
  });
});
