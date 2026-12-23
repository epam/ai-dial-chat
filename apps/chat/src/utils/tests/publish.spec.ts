import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import {
  PublishDependenciesAppearance,
  PublishDependencyType,
} from '@epam/ai-dial-publish-panel';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import {
  BasicI18nKeys,
  CatalogI18nKeys,
  PublishAccessRulesI18nKeys,
  PublishI18nKeys,
} from '../../constants/translation-keys';
import {
  getAccessRulesLabels,
  getApplicationPublishDependenciesLabels,
  getPublishApprovalLabels,
  getPublishDependenciesEntityKey,
  getPublishDependenciesLabels,
  getPublishFolderLabel,
  getPublishPanelCommonLabels,
  getUnpublishedNotification,
} from '../publish';

const t = ((key: string) => key) as unknown as TFunction;

describe('getPublishApprovalLabels', () => {
  it('translates the title and splices the entity noun into the message', () => {
    const tWithOptions = ((key: string, options?: { entity?: string }) =>
      options?.entity
        ? `${key}:${options.entity}`
        : key) as unknown as TFunction;

    expect(
      getPublishApprovalLabels(
        tWithOptions,
        PublishI18nKeys.DependenciesEntityApplication,
      ),
    ).toEqual({
      adminApprovalTitle: PublishI18nKeys.AdminApprovalTitle,
      adminApprovalMessage: `${PublishI18nKeys.AdminApprovalMessage}:${PublishI18nKeys.DependenciesEntityApplication}`,
    });
  });
});

describe('getUnpublishedNotification', () => {
  it('names the unpublished entity and folder under the Unpublished title', () => {
    const tWithValues = ((key: string, values?: object) =>
      values
        ? `${key}:${JSON.stringify(values)}`
        : key) as unknown as TFunction;

    expect(
      getUnpublishedNotification(tWithValues, 'Revenue bot', 'Data'),
    ).toEqual({
      title: PublishI18nKeys.UnpublishedTitle,
      message: `${PublishI18nKeys.UnpublishedMessage}:{"name":"Revenue bot","folder":"Data"}`,
    });
  });
});

describe('getPublishFolderLabel', () => {
  it('names the leaf segment of a nested folder path', () => {
    expect(getPublishFolderLabel(['Organization', 'Data Science'], t)).toBe(
      'Data Science',
    );
  });

  it('names the leaf segment of a joined folder path', () => {
    expect(getPublishFolderLabel('Organization/Data Science', t)).toBe(
      'Data Science',
    );
  });

  /*
   * The Organization root has no path segments, so its leaf is the empty
   * string — [#8704](https://github.com/epam/ai-dial-chat/issues/8704), where the confirmation read `folder ""`.
   */
  it('falls back to the root label for the segment-less public root', () => {
    expect(getPublishFolderLabel([], t)).toBe(BasicI18nKeys.Organization);
  });

  it('falls back to the root label for an empty joined path', () => {
    expect(getPublishFolderLabel('', t)).toBe(BasicI18nKeys.Organization);
  });
});

describe('getPublishPanelCommonLabels', () => {
  it('translates the folder search and its empty state', () => {
    const labels = getPublishPanelCommonLabels(t);

    expect(labels.searchPlaceholder).toBe(
      CatalogI18nKeys.PublishFolderSearchPlaceholder,
    );
    expect(labels.folderEmptyStateLabel).toBe(
      CatalogI18nKeys.PublishFolderEmptyState,
    );
  });
});

describe('getPublishDependenciesLabels', () => {
  const ENTITY_NOUNS: Record<string, string> = {
    [PublishI18nKeys.DependenciesEntityConversation]: 'conversation',
    [PublishI18nKeys.DependenciesEntityApplication]: 'application',
  };

  const echo = (
    key: string,
    options?: { count?: number; entity?: string },
  ): string => {
    if (options?.entity != null) {
      return `${key}:${options.entity}`;
    }
    if (options?.count != null) {
      return `${key}:${options.count}`;
    }
    return ENTITY_NOUNS[key] ?? key;
  };
  const echoT = echo as unknown as TFunction;

  it('translates the title and splices the entity into the description', () => {
    const labels = getPublishDependenciesLabels(
      echoT,
      PublishI18nKeys.DependenciesEntityConversation,
    );

    expect(labels.title).toBe(PublishI18nKeys.DependenciesTitle);
    expect(labels.description).toBe(
      `${PublishI18nKeys.DependenciesDescription}:conversation`,
    );
  });

  it('translates the loading announcement', () => {
    const labels = getPublishDependenciesLabels(
      echoT,
      PublishI18nKeys.DependenciesEntityConversation,
    );

    expect(labels.loadingLabel).toBe(PublishI18nKeys.DependenciesLoading);
  });

  it('translates a label for every kind of dependency', () => {
    const { typeLabels } = getPublishDependenciesLabels(
      echoT,
      PublishI18nKeys.DependenciesEntityApplication,
    );

    expect(typeLabels).toEqual({
      [PublishDependencyType.Application]:
        PublishI18nKeys.DependenciesTypeApplication,
      [PublishDependencyType.Toolset]: PublishI18nKeys.DependenciesTypeToolset,
      [PublishDependencyType.Prompt]: PublishI18nKeys.DependenciesTypePrompt,
      [PublishDependencyType.Skill]: PublishI18nKeys.DependenciesTypeSkill,
      [PublishDependencyType.File]: PublishI18nKeys.DependenciesTypeFile,
    });
  });

  it('passes the count to the announcement so the language can pluralise it', () => {
    const { getAnnouncement } = getPublishDependenciesLabels(
      echoT,
      PublishI18nKeys.DependenciesEntityApplication,
    );

    expect(getAnnouncement?.(3)).toBe(
      `${PublishI18nKeys.DependenciesAnnouncement}:3`,
    );
  });
});

describe('getApplicationPublishDependenciesLabels', () => {
  const echoT = ((
    key: string,
    options?: { count?: number; entity?: string },
  ): string => {
    if (options?.entity != null) return `${key}:${options.entity}`;
    if (options?.count != null) return `${key}:${options.count}`;
    return key;
  }) as unknown as TFunction;

  it('uses the application keys and an informational notice', () => {
    const labels = getApplicationPublishDependenciesLabels(echoT);

    expect(labels.title).toBe(PublishI18nKeys.DependenciesPublishedTitle);
    expect(labels.description).toBe(
      `${PublishI18nKeys.DependenciesPublishedDescription}:${PublishI18nKeys.DependenciesEntityApplication}`,
    );
    expect(labels.appearance).toBe(PublishDependenciesAppearance.Published);
    expect(labels.getAnnouncement?.(2)).toBe(
      `${PublishI18nKeys.DependenciesPublishedAnnouncement}:2`,
    );
  });

  it('keeps the type labels of the shared section', () => {
    const { typeLabels } = getApplicationPublishDependenciesLabels(echoT);

    expect(typeLabels?.[PublishDependencyType.Skill]).toBe(
      PublishI18nKeys.DependenciesTypeSkill,
    );
  });

  it('leaves the conversation and project labels a warning with their own keys', () => {
    for (const entity of [
      PublishI18nKeys.DependenciesEntityConversation,
      PublishI18nKeys.DependenciesEntityProject,
    ] as const) {
      const labels = getPublishDependenciesLabels(echoT, entity);

      expect(labels.title).toBe(PublishI18nKeys.DependenciesTitle);
      expect(labels.appearance).toBeUndefined();
      expect(labels.getAnnouncement?.(1)).toBe(
        `${PublishI18nKeys.DependenciesAnnouncement}:1`,
      );
    }
  });
});

describe('getPublishDependenciesEntityKey', () => {
  it.each([
    [CatalogEntityType.Agent, PublishI18nKeys.DependenciesEntityApplication],
    [CatalogEntityType.Toolset, PublishI18nKeys.DependenciesEntityToolset],
    [CatalogEntityType.Prompt, PublishI18nKeys.DependenciesEntityPrompt],
    [CatalogEntityType.Skill, PublishI18nKeys.DependenciesEntitySkill],
    [CatalogEntityType.Model, PublishI18nKeys.DependenciesEntityItem],
  ])('names a %s item with its own noun', (type, key) => {
    expect(getPublishDependenciesEntityKey(type)).toBe(key);
  });
});

describe('getAccessRulesLabels', () => {
  it('fills every rules label and editor label from a translation key', () => {
    const { editorLabels, ...labels } = getAccessRulesLabels(t);
    const keys = new Set<string>(Object.values(PublishAccessRulesI18nKeys));

    for (const value of Object.values(labels)) {
      expect(keys.has(value as string)).toBe(true);
    }
    expect(editorLabels?.sourceLabel).toBe(
      PublishAccessRulesI18nKeys.SourceLabel,
    );
    expect(editorLabels?.invalidRegexError).toBe(
      PublishAccessRulesI18nKeys.InvalidRegexError,
    );
  });

  it('translates every key it uses', () => {
    const used = new Set<string>();
    const recordingT = ((key: string) => {
      used.add(key);
      return key;
    }) as unknown as TFunction;

    getAccessRulesLabels(recordingT);

    for (const key of Object.values(PublishAccessRulesI18nKeys)) {
      expect(used.has(key)).toBe(true);
    }
  });
});
