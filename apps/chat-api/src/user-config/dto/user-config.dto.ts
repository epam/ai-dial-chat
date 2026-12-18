import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export interface ConversationsConfig {
  pinnedIds: string[];
}

export interface ProjectsConfig {
  pinnedIds: string[];
}

export interface ToolsetsConfig {
  installed: string[];
}

export interface DeploymentsConfig {
  installed: string[];
  selectedId: string | null;
}

export interface PromptsConfig {
  installed: string[];
}

export interface SkillsConfig {
  installed: string[];
}

export interface BudgetsConfig {
  scheduledTasksDefault: string | null;
  scheduledTasksSyncPending: boolean;
}

export interface UserConfig {
  version: number;
  conversations: ConversationsConfig;
  projects: ProjectsConfig;
  toolsets: ToolsetsConfig;
  deployments: DeploymentsConfig;
  prompts: PromptsConfig;
  skills: SkillsConfig;
  budgets: BudgetsConfig;
  /** Internal flag: set after legacy installation files have been consolidated once. */
  legacyMigrationDone?: boolean;
}

export class ConversationsConfigDto implements ConversationsConfig {
  @ApiProperty({
    description: 'Pinned conversation identifiers.',
    example: ['conversations/default-bucket/gpt-4__My chat__uuid'],
    type: [String],
  })
  pinnedIds!: string[];
}

export class ProjectsConfigDto implements ProjectsConfig {
  @ApiProperty({
    description: 'Pinned project identifiers (`projects/{bucket}/{path}`).',
    example: ['projects/default-bucket/q4-launch'],
    type: [String],
  })
  pinnedIds!: string[];
}

export class ToolsetsConfigDto implements ToolsetsConfig {
  @ApiProperty({
    description: 'Installed toolset identifiers.',
    example: ['toolset-abc'],
    type: [String],
  })
  installed!: string[];
}

export class DeploymentsConfigDto implements DeploymentsConfig {
  @ApiProperty({
    description: 'Installed deployment identifiers.',
    example: ['deployment-xyz'],
    type: [String],
  })
  installed!: string[];

  @ApiPropertyOptional({ nullable: true, type: String })
  @IsOptional()
  @IsString()
  selectedId!: string | null;
}

export class PromptsConfigDto implements PromptsConfig {
  @ApiProperty({
    description: 'Favorited prompt resource ids (`prompts/{bucket}/{path}`).',
    example: ['prompts/my-bucket/Work/AI/summarize'],
    type: [String],
  })
  installed!: string[];
}

export class SkillsConfigDto implements SkillsConfig {
  @ApiProperty({
    description: 'Favorited skill resource URLs.',
    example: ['skills/my-bucket/analysis/revenue-skill'],
    type: [String],
  })
  installed!: string[];
}

export class BudgetsConfigDto implements BudgetsConfig {
  @ApiProperty({
    description:
      'Budget id the user chose as the default for scheduled tasks, or `null` when none was chosen. May name a budget the user no longer holds; readers resolve it against DIAL Core.',
    example: 'PRJ/team-a',
    type: String,
    nullable: true,
  })
  scheduledTasksDefault!: string | null;

  @ApiProperty({
    description:
      'True while scheduled tasks that follow Default could not be moved to the current effective default because DIAL Scheduler could not be written.',
    example: false,
  })
  scheduledTasksSyncPending!: boolean;
}

export class UserConfigDto implements UserConfig {
  @ApiProperty({
    description: 'User configuration schema version.',
    example: 2,
  })
  version!: number;

  @ApiProperty({ type: ConversationsConfigDto })
  conversations!: ConversationsConfigDto;

  @ApiProperty({ type: ProjectsConfigDto })
  projects!: ProjectsConfigDto;

  @ApiProperty({ type: ToolsetsConfigDto })
  toolsets!: ToolsetsConfigDto;

  @ApiProperty({ type: DeploymentsConfigDto })
  deployments!: DeploymentsConfigDto;

  @ApiProperty({ type: PromptsConfigDto })
  prompts!: PromptsConfigDto;

  @ApiProperty({ type: SkillsConfigDto })
  skills!: SkillsConfigDto;

  @ApiProperty({ type: BudgetsConfigDto })
  budgets!: BudgetsConfigDto;
}

export const CURRENT_CONFIG_VERSION = 7;

export const DEFAULT_USER_CONFIG: UserConfig = {
  version: CURRENT_CONFIG_VERSION,
  conversations: { pinnedIds: [] },
  projects: { pinnedIds: [] },
  toolsets: { installed: [] },
  deployments: { installed: [], selectedId: null },
  prompts: { installed: [] },
  skills: { installed: [] },
  budgets: { scheduledTasksDefault: null, scheduledTasksSyncPending: false },
};

/*
 * `DEFAULT_USER_CONFIG` must never be handed out directly: the service mutates
 * the installed/pinned arrays in place, which would leak between requests.
 */
export const createDefaultUserConfig = (): UserConfig => ({
  version: CURRENT_CONFIG_VERSION,
  conversations: { pinnedIds: [] },
  projects: { pinnedIds: [] },
  toolsets: { installed: [] },
  deployments: { installed: [], selectedId: null },
  prompts: { installed: [] },
  skills: { installed: [] },
  budgets: { scheduledTasksDefault: null, scheduledTasksSyncPending: false },
});

/** Returns the string entries of a stored `installed` array, dropping anything else. */
const readInstalledIds = (
  section: Record<string, unknown> | undefined,
): string[] => {
  const raw = section?.['installed'];
  if (!Array.isArray(raw)) return [];
  return (raw as unknown[]).filter(
    (id): id is string => typeof id === 'string',
  );
};

/**
 * Reads the stored `budgets` section, replacing a missing or invalid value
 * with its default so an old file migrates without being rewritten.
 * @param section - raw `budgets` value of a stored config
 */
const readBudgets = (section: unknown): BudgetsConfig => {
  const obj =
    section != null && typeof section === 'object'
      ? (section as Record<string, unknown>)
      : {};
  const scheduledTasksDefault = obj['scheduledTasksDefault'];
  return {
    scheduledTasksDefault:
      typeof scheduledTasksDefault === 'string' ? scheduledTasksDefault : null,
    scheduledTasksSyncPending: obj['scheduledTasksSyncPending'] === true,
  };
};

const PROMPT_RESOURCE_PREFIX = 'prompts/';

/*
 * v5→v6: `prompts.installed` becomes full `prompts/{bucket}/{path}` ids,
 * the same shape `CatalogItem.id` already carries end to end (see
 * `unify-prompt-resource-id`). A stored entry from any earlier version can
 * only be a bare, bucket-relative path — a shared prompt was already stored
 * qualified with its owner's bucket under the old scheme (see
 * `map-prompt-to-catalog-item.ts`'s pre-change split) — so a bare entry is
 * unambiguously a personal prompt and is qualified with the caller's own
 * bucket. An already-qualified entry is left untouched.
 */
const qualifyInstalledPrompts = (
  installed: string[],
  userBucket: string,
): string[] =>
  installed.map((id) =>
    id.startsWith(PROMPT_RESOURCE_PREFIX)
      ? id
      : `${PROMPT_RESOURCE_PREFIX}${userBucket}/${id}`,
  );

/**
 * Normalizes a stored config of any version to the current shape. In the v2+
 * shape every top-level key this version does not know is carried through
 * unchanged, so a config a newer BFF wrote survives a rollback: this
 * version's next write-back keeps the newer sections instead of dropping
 * them.
 */
export const migrateConfig = (raw: unknown, userBucket: string): UserConfig => {
  if (raw == null || typeof raw !== 'object') {
    return createDefaultUserConfig();
  }
  const obj = raw as Record<string, unknown>;

  // v1 shape: has pinnedConversationIds at root, no nested conversations
  if ('pinnedConversationIds' in obj && !('conversations' in obj)) {
    const pinnedIds = Array.isArray(obj['pinnedConversationIds'])
      ? (obj['pinnedConversationIds'] as unknown[]).filter(
          (id): id is string => typeof id === 'string',
        )
      : [];
    return { ...createDefaultUserConfig(), conversations: { pinnedIds } };
  }

  // v2+ shape
  const convObj = obj['conversations'] as Record<string, unknown> | undefined;
  const convPinnedIds = convObj?.['pinnedIds'];
  const pinnedIds = Array.isArray(convPinnedIds)
    ? (convPinnedIds as unknown[]).filter(
        (id): id is string => typeof id === 'string',
      )
    : [];

  const toolsetsObj = obj['toolsets'] as Record<string, unknown> | undefined;
  const toolsetsInstalled = readInstalledIds(toolsetsObj);

  const deploymentsObj = obj['deployments'] as
    Record<string, unknown> | undefined;
  const deploymentsInstalled = readInstalledIds(deploymentsObj);

  /* v3→v4: prompts favorites. Absent in every earlier shape. */
  const promptsObj = obj['prompts'] as Record<string, unknown> | undefined;
  const promptsInstalled = qualifyInstalledPrompts(
    readInstalledIds(promptsObj),
    userBucket,
  );

  /* v6→v7: project pins. Absent in every earlier shape. */
  const projectsObj = obj['projects'] as Record<string, unknown> | undefined;
  const projectsPinnedRaw = projectsObj?.['pinnedIds'];
  const projectsPinnedIds = Array.isArray(projectsPinnedRaw)
    ? (projectsPinnedRaw as unknown[]).filter(
        (id): id is string => typeof id === 'string',
      )
    : [];

  /* v4→v5: skill favorites. Absent in every earlier shape. */
  const skillsObj = obj['skills'] as Record<string, unknown> | undefined;
  const skillsInstalled = readInstalledIds(skillsObj);

  // v2→v3: extract selectedId if present, default to null
  const deploymentsSelectedIdRaw = deploymentsObj?.['selectedId'];
  const deploymentsSelectedId =
    typeof deploymentsSelectedIdRaw === 'string'
      ? deploymentsSelectedIdRaw
      : null;

  const legacyMigrationDone =
    obj['legacyMigrationDone'] === true ? true : undefined;

  return {
    ...obj,
    version: CURRENT_CONFIG_VERSION,
    conversations: { pinnedIds },
    projects: { pinnedIds: projectsPinnedIds },
    toolsets: { installed: toolsetsInstalled },
    deployments: {
      installed: deploymentsInstalled,
      selectedId: deploymentsSelectedId,
    },
    prompts: { installed: promptsInstalled },
    skills: { installed: skillsInstalled },
    budgets: readBudgets(obj['budgets']),
    legacyMigrationDone,
  };
};
