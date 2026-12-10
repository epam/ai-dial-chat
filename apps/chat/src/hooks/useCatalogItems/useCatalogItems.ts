import {
  ALL_ENTITIES_FOLDER_SELECTION,
  buildCatalogFolderTree,
  CATALOG_TAB_ORDER,
  type CatalogFolderRoot,
  type CatalogFolderSelection,
  type CatalogItem,
  isFolderSelectionValid,
} from '@epam/ai-dial-catalog';
import type {
  ApplicationSchemaSummaryDto,
  DeploymentItemDto,
  DialToolsetDto,
  PromptResponseDto,
  SkillMetadataItemDto,
} from '@epam/ai-dial-chat-api-client';
import {
  type CatalogDetailsApi,
  type DeploymentLimitsLabels,
  type DeploymentConnectLabels,
  deriveAvailableTabIds,
  deriveFavoriteItems,
  filterCatalogItemsBySelector,
  filterHiddenOwnedItems,
  mapPromptToCatalogItem,
  mapSkillToCatalogItem,
  type PromptOverviewLabels,
  reconcileFilterTopics,
  SkillSource,
  useCatalogItemDetails,
} from '@epam/ai-dial-chat-hooks/catalog';
import { formatUsageResetTime } from '@epam/ai-dial-chat-hooks/usage-limits';
import {
  getRunnerSchemas,
  isQuickAppSchema,
  PromptSource,
} from '@epam/ai-dial-chat-hooks/utils';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import type { TFunction } from 'i18next';
import { useMemo } from 'react';
import {
  CatalogI18nKeys,
  UsageI18nKeys,
} from '../../constants/translation-keys';
import { getDeploymentLimits } from '../../server-api/deployment-limits';
import { getDeploymentDetails } from '../../server-api/deployments';
import { getPrompt, getPublicPrompt } from '../../server-api/prompts.api';
import {
  downloadSkillFile,
  getSkillMetadata,
  listSkillFiles,
} from '../../server-api/skills.api';
import { buildSkillOverviewLabels } from '../../utils/catalog';
import { PRIMARY_LOCALE } from '../../utils/locale';
import {
  buildDeploymentFolderLabels,
  buildEntityDetailsLabels,
  mapDeploymentToCatalogItem,
  mapToolsetToCatalogItem,
} from '../../utils/map-deployment-to-catalog-item';

interface UseCatalogItemsParams {
  schemas: ApplicationSchemaSummaryDto[];
  deployments: DeploymentItemDto[];
  favoriteIds: ReadonlySet<string>;
  t: TFunction;
  language: string;
  toolsets: DialToolsetDto[];
  /** The host's answer for a public application: `true` makes it editable. Omitted, public applications keep the owner and schema rules. */
  canEditPublicApplication?: (deployment: DeploymentItemDto) => boolean;
  /** The host's answer for a public toolset: `true` makes it editable. Omitted, public toolsets keep `isMy`/`canEdit`. */
  canEditPublicToolset?: (toolset: DialToolsetDto) => boolean;
  isAdmin: boolean;
  dialCoreExternalUrl: string | null;
  /** Base URL of the themes service, from the client config. */
  themesBaseUrl?: string | null;
  isToolsetsEnabled: boolean;
  isCustomAppsEnabled: boolean;
  isPromptsEnabled: boolean;
  isSkillsEnabled: boolean;
  prompts: PromptResponseDto[];
  sharedPrompts: PromptResponseDto[];
  publicPrompts: PromptResponseDto[];
  /** The host's answer for a public prompt: `true` makes it editable. Omitted, public prompts are read-only. */
  canEditPublicPrompt?: (prompt: PromptResponseDto) => boolean;
  /** The host's answer for a public skill: `true` makes it editable. Omitted, public skills are read-only. */
  canEditPublicSkill?: (skill: SkillMetadataItemDto) => boolean;
  skills: SkillMetadataItemDto[];
  sharedSkills: SkillMetadataItemDto[];
  publicSkills: SkillMetadataItemDto[];
  isSelectorMode: boolean;
  visibleTypes: ReadonlySet<CatalogEntityType>;
  isCatalogHideMyAppsEnabled: boolean;
  persistedFilterTopics: Set<string>;
  /** Folder selection read from storage; reconciled against the loaded items. */
  persistedFolderSelection: CatalogFolderSelection;
  /** Roots the folder tree is built from. */
  folderRoots: CatalogFolderRoot[];
  /** Whether the items are still loading; the folder is not reconciled meanwhile. */
  isLoading: boolean;
}

interface UseCatalogItemsResult {
  quickAppSchemaId: string | undefined;
  quickAppDeploymentIds: Set<string>;
  catalogItems: CatalogItem[];
  visibleCatalogItems: CatalogItem[];
  reconciledFilterTopics: Set<string>;
  reconciledFolderSelection: CatalogFolderSelection;
  availableTabIds: CatalogEntityType[];
  favorites: CatalogItem[];
  onFetchDetails: ReturnType<typeof useCatalogItemDetails>['onFetchDetails'];
  onLoadContentFile: ReturnType<
    typeof useCatalogItemDetails
  >['onLoadContentFile'];
  onLoadSkillDetailsFile: ReturnType<
    typeof useCatalogItemDetails
  >['onLoadSkillDetailsFile'];
}

/**
 * Derives the catalog's item list and its dependent views (visible items,
 * reconciled filter topics, available tabs, favorites) from the raw
 * deployment/toolset/prompt/skill sources, and wires up
 * `useCatalogItemDetails` for the details panel.
 */
export const useCatalogItems = ({
  schemas,
  deployments,
  favoriteIds,
  t,
  language,
  toolsets,
  canEditPublicToolset,
  canEditPublicApplication,
  isAdmin,
  dialCoreExternalUrl,
  themesBaseUrl,
  isToolsetsEnabled,
  isCustomAppsEnabled,
  isPromptsEnabled,
  isSkillsEnabled,
  prompts,
  sharedPrompts,
  publicPrompts,
  canEditPublicPrompt,
  canEditPublicSkill,
  skills,
  sharedSkills,
  publicSkills,
  isSelectorMode,
  visibleTypes,
  isCatalogHideMyAppsEnabled,
  persistedFilterTopics,
  persistedFolderSelection,
  folderRoots,
  isLoading,
}: UseCatalogItemsParams): UseCatalogItemsResult => {
  const quickAppSchemaId = useMemo(
    () => schemas.find((s) => isQuickAppSchema(s))?.id,
    [schemas],
  );

  const runnerSchemaIds = useMemo(
    () => getRunnerSchemas(schemas).map((schema) => schema.id),
    [schemas],
  );

  const quickAppDeploymentIds = useMemo(
    () =>
      new Set(
        quickAppSchemaId
          ? deployments
              .filter((d) => d.applicationTypeSchemaId === quickAppSchemaId)
              .map((d) => d.id)
          : [],
      ),
    [deployments, quickAppSchemaId],
  );

  const promptOverviewLabels: PromptOverviewLabels = useMemo(
    () => ({
      authorLabel: t(CatalogI18nKeys.DetailsPromptAuthor),
      updatedLabel: t(CatalogI18nKeys.DetailsPromptUpdated),
      sectionTitle: t(CatalogI18nKeys.DetailsSpecificationSection),
    }),
    [t],
  );

  const skillOverviewLabels = useMemo(() => buildSkillOverviewLabels(t), [t]);
  const entityDetailsLabels = useMemo(() => buildEntityDetailsLabels(t), [t]);
  const deploymentConnectLabels: DeploymentConnectLabels = useMemo(
    () => ({
      chatCompletions: t(CatalogI18nKeys.DetailsApiChatCompletions),
      responses: t(CatalogI18nKeys.DetailsApiResponses),
      anthropicMessages: t(CatalogI18nKeys.DetailsApiAnthropicMessages),
    }),
    [t],
  );

  const deploymentLimitsLabels: DeploymentLimitsLabels = useMemo(
    () => ({
      tokenGroup: t(CatalogI18nKeys.DetailsLimitsTokenGroupLabel),
      tokensPerDay: t(UsageI18nKeys.TodayTitle),
      tokensPerWeek: t(UsageI18nKeys.ThisWeekTitle),
      tokensPerMonth: t(UsageI18nKeys.ThisMonthTitle),
      followsCostLimit: t(CatalogI18nKeys.DetailsLimitsFollowsCostLimitLabel),
      formatValueLabel: (used, total) =>
        t(CatalogI18nKeys.DetailsLimitsValue, { used, total }),
      formatProgressAriaLabel: ({ label, used, total }) =>
        t(CatalogI18nKeys.DetailsLimitsProgressAriaLabel, {
          label,
          used,
          total,
        }),
      formatFollowsCostLimitAriaLabel: ({ label, used }) =>
        t(CatalogI18nKeys.DetailsLimitsFollowsCostLimitAriaLabel, {
          label,
          used,
        }),
      formatResetTime: (resetsAt) =>
        /* Widened to the plain key/params signature, as in `UsageTab`. */
        formatUsageResetTime(
          resetsAt,
          language,
          t as (key: string, options?: Record<string, unknown>) => string,
        ),
    }),
    [t, language],
  );

  const catalogDetailsApi: CatalogDetailsApi = useMemo(
    () => ({
      getDeploymentDetails,
      getDeploymentLimits,
      getPrompt,
      getPublicPrompt,
      downloadSkillFile,
      listSkillFiles,
      getSkillMetadata,
    }),
    [],
  );

  const combinedSkills = useMemo(
    () => [...skills, ...sharedSkills, ...publicSkills],
    [skills, sharedSkills, publicSkills],
  );

  const { onFetchDetails, onLoadContentFile, onLoadSkillDetailsFile } =
    useCatalogItemDetails({
      api: catalogDetailsApi,
      skills: combinedSkills,
      isAdmin,
      dialCoreExternalUrl,
      skillOverviewLabels,
      promptOverviewLabels,
      deploymentLimitsLabels,
      entityDetailsLabels,
      deploymentConnectLabels,
      activeLocale: language,
      primaryLocale: PRIMARY_LOCALE,
    });

  const catalogItems = useMemo(() => {
    const folderLabels = buildDeploymentFolderLabels(t);
    return [
      ...deployments.map((d) =>
        mapDeploymentToCatalogItem(d, {
          favoriteIds,
          t,
          editableSchemaIds: runnerSchemaIds,
          isCustomAppsEditable: isCustomAppsEnabled,
          activeLocale: language,
          isToolsetTabEnabled: isToolsetsEnabled,
          themesBaseUrl,
          canEditPublicApplication,
        }),
      ),
      ...(isToolsetsEnabled
        ? toolsets.map((toolset) =>
            mapToolsetToCatalogItem(toolset, {
              favoriteIds,
              isAdmin,
              t,
              activeLocale: language,
              themesBaseUrl,
              canEditPublicToolset,
            }),
          )
        : []),
      ...(isPromptsEnabled
        ? [
            ...prompts.map((prompt) =>
              mapPromptToCatalogItem(prompt, {
                folderLabels,
                overviewLabels: promptOverviewLabels,
                source: PromptSource.Personal,
                favoriteIds,
              }),
            ),
            ...sharedPrompts.map((prompt) =>
              mapPromptToCatalogItem(prompt, {
                folderLabels,
                overviewLabels: promptOverviewLabels,
                source: PromptSource.SharedWithMe,
                favoriteIds,
              }),
            ),
            ...publicPrompts.map((prompt) =>
              mapPromptToCatalogItem(prompt, {
                folderLabels,
                overviewLabels: promptOverviewLabels,
                source: PromptSource.Public,
                favoriteIds,
                canEditPublicPrompt,
              }),
            ),
          ]
        : []),
      ...(isSkillsEnabled
        ? [
            ...skills.map((skill) =>
              mapSkillToCatalogItem(skill, {
                folderLabels,
                source: SkillSource.Personal,
                favoriteIds,
              }),
            ),
            ...sharedSkills.map((skill) =>
              mapSkillToCatalogItem(skill, {
                folderLabels,
                source: SkillSource.SharedWithMe,
                favoriteIds,
              }),
            ),
            ...publicSkills.map((skill) =>
              mapSkillToCatalogItem(skill, {
                folderLabels,
                source: SkillSource.Public,
                favoriteIds,
                canEditPublicSkill,
              }),
            ),
          ]
        : []),
    ];
  }, [
    deployments,
    favoriteIds,
    t,
    language,
    toolsets,
    canEditPublicToolset,
    canEditPublicApplication,
    themesBaseUrl,
    runnerSchemaIds,
    isAdmin,
    isToolsetsEnabled,
    isCustomAppsEnabled,
    isPromptsEnabled,
    prompts,
    sharedPrompts,
    publicPrompts,
    canEditPublicPrompt,
    canEditPublicSkill,
    promptOverviewLabels,
    isSkillsEnabled,
    skills,
    sharedSkills,
    publicSkills,
  ]);

  const visibleCatalogItems = useMemo(() => {
    const selectorFiltered = isSelectorMode
      ? filterCatalogItemsBySelector(catalogItems, visibleTypes)
      : catalogItems;
    return filterHiddenOwnedItems(selectorFiltered, isCatalogHideMyAppsEnabled);
  }, [catalogItems, isSelectorMode, isCatalogHideMyAppsEnabled, visibleTypes]);

  const reconciledFilterTopics = useMemo(
    () => reconcileFilterTopics(persistedFilterTopics, visibleCatalogItems),
    [visibleCatalogItems, persistedFilterTopics],
  );

  /* A stale stored folder falls back to All entities; while loading the items
     are incomplete, so the stored folder is kept as it is. */
  const reconciledFolderSelection = useMemo<CatalogFolderSelection>(() => {
    if (isLoading) return persistedFolderSelection;
    const tree = buildCatalogFolderTree(visibleCatalogItems, folderRoots);
    return isFolderSelectionValid(persistedFolderSelection, tree)
      ? persistedFolderSelection
      : ALL_ENTITIES_FOLDER_SELECTION;
  }, [isLoading, persistedFolderSelection, visibleCatalogItems, folderRoots]);

  const availableTabIds = useMemo(
    () => deriveAvailableTabIds(visibleCatalogItems, CATALOG_TAB_ORDER),
    [visibleCatalogItems],
  );

  const favorites = useMemo(
    () => deriveFavoriteItems(visibleCatalogItems),
    [visibleCatalogItems],
  );

  return {
    quickAppSchemaId,
    quickAppDeploymentIds,
    catalogItems,
    visibleCatalogItems,
    reconciledFilterTopics,
    reconciledFolderSelection,
    availableTabIds,
    favorites,
    onFetchDetails,
    onLoadContentFile,
    onLoadSkillDetailsFile,
  };
};
