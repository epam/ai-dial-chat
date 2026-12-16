import { ShareDependencyErrorCode } from '@epam/ai-dial-chat-api-client';
import type { ShareDependencyError } from '@epam/ai-dial-chat-hooks/sharing';
import { safeDecodeURIComponent } from '@epam/ai-dial-chat-hooks/utils';
import {
  PublishDependenciesAppearance,
  type PublishDependenciesLabels,
} from '@epam/ai-dial-publish-panel';
import { ShareLinkAccess, type ShareLinkData } from '@epam/ai-dial-share';
import type { TFunction } from 'i18next';
import { ShareI18nKeys } from '../constants/translation-keys';
import {
  getPublishDependenciesLabels,
  type PublishDependenciesEntityKey,
} from './publish';

const HOURS_PER_DAY = 24;

const APPLICATION_ITEM_PREFIX = 'applications/';

/**
 * Whether the share popover of this catalog item lists what its link grants besides the item. Only applications do here;
 * the popover container is shared with toolsets, skills, prompts, models and projects, which have no dependencies in the sharing model.
 * @param itemId - DIAL Core id of the item being shared
 */
export const hasShareDependencies = (itemId: string): boolean =>
  itemId.startsWith(APPLICATION_ITEM_PREFIX);

/**
 * Builds the share popover's expiry sentence from the link's remaining
 * lifetime. A TTL shorter than a day is described in hours, because whole
 * days round it up to "1 day"; anything longer stays in days. Returns
 * `undefined` when the expiry is unknown, so the popover renders no note.
 */
export const formatShareExpiryNote = (
  data: Pick<ShareLinkData, 'expiresInDays' | 'expiresInHours'> | undefined,
  t: TFunction,
): string | undefined => {
  const hours = data?.expiresInHours;
  if (hours != null && hours < HOURS_PER_DAY) {
    return t(ShareI18nKeys.ExpiryNoteHours, { count: hours });
  }

  const days = data?.expiresInDays;
  if (days == null) return undefined;
  return t(ShareI18nKeys.ExpiryNote, { count: days });
};

/** Labels of the two dependency lists of the share popover. */
export interface ShareDependenciesLabels {
  /** The "Included in the link" list. */
  included: PublishDependenciesLabels;
  /** The "Not shared" list. */
  notShared: PublishDependenciesLabels;
}

/**
 * Builds the translated labels of the share popover's dependency lists.
 * @param t - translation function
 * @param entityKey - key of the lowercase noun naming what is being shared, spliced into the descriptions
 * @param access - the access level the sharer has selected, which decides the "Included in the link" description
 * @param hasUnexpandedApplications - whether the included list holds an application whose own dependencies are not included
 */
export const getShareDependenciesLabels = (
  t: TFunction,
  entityKey: PublishDependenciesEntityKey,
  access: ShareLinkAccess[],
  hasUnexpandedApplications: boolean,
): ShareDependenciesLabels => {
  const entity = t(entityKey);
  const typeLabels = getPublishDependenciesLabels(t, entityKey).typeLabels;
  const includedDescription = t(
    access.includes(ShareLinkAccess.Edit)
      ? ShareI18nKeys.DependenciesIncludedDescriptionEdit
      : ShareI18nKeys.DependenciesIncludedDescription,
    { entity },
  );

  return {
    included: {
      title: t(ShareI18nKeys.DependenciesIncludedTitle),
      description: hasUnexpandedApplications
        ? `${includedDescription} ${t(ShareI18nKeys.DependenciesIncludedNestedNote, { entity })}`
        : includedDescription,
      appearance: PublishDependenciesAppearance.Published,
      typeLabels,
      getAnnouncement: (count) =>
        t(ShareI18nKeys.DependenciesIncludedAnnouncement, { count }),
      loadingLabel: t(ShareI18nKeys.DependenciesLoading),
    },
    notShared: {
      title: t(ShareI18nKeys.DependenciesNotSharedTitle),
      description: t(ShareI18nKeys.DependenciesNotSharedDescription, {
        entity,
      }),
      appearance: PublishDependenciesAppearance.Warning,
      typeLabels,
      getAnnouncement: (count) =>
        t(ShareI18nKeys.DependenciesNotSharedAnnouncement, { count }),
    },
  };
};

/**
 * Display name of the resource a dependency error names: the last path segment of its url, decoded and without the `__version` suffix.
 * @param resourceUrl - DIAL Core resource url from the `422` answer
 */
const getDependencyDisplayName = (resourceUrl: string): string => {
  const lastSegment = resourceUrl.split('/').pop() ?? '';
  const decoded = safeDecodeURIComponent(lastSegment);
  const versionIndex = decoded.lastIndexOf('__');
  return versionIndex > 0 ? decoded.slice(0, versionIndex) : decoded;
};

/**
 * Builds the sentence that replaces the share link when an application blocks it: a dependency application that is missing or refused, or a file of the shared application that is public or belongs to someone else.
 * @param t - translation function
 * @param entityKey - key of the lowercase noun naming what is being shared
 * @param dependencyError - the typed `422` answer, or `undefined` for any other failure
 * @returns the sentence, or `undefined` when the failure is not one of these
 */
export const getShareDependencyErrorText = (
  t: TFunction,
  entityKey: PublishDependenciesEntityKey,
  dependencyError: ShareDependencyError | undefined,
): string | undefined => {
  if (dependencyError == null) return undefined;
  const entity = t(entityKey);
  if (
    dependencyError.code ===
    ShareDependencyErrorCode.ShareApplicationFileRejected
  ) {
    return t(ShareI18nKeys.ErrorApplicationFileRejected, { entity });
  }
  const name =
    dependencyError.resourceUrl == null
      ? ''
      : getDependencyDisplayName(dependencyError.resourceUrl);
  const isNotFound =
    dependencyError.code === ShareDependencyErrorCode.ShareDependencyNotFound;

  if (name === '') {
    return t(
      isNotFound
        ? ShareI18nKeys.ErrorDependencyNotFoundUnnamed
        : ShareI18nKeys.ErrorDependencyRejectedUnnamed,
      { entity },
    );
  }
  return t(
    isNotFound
      ? ShareI18nKeys.ErrorDependencyNotFound
      : ShareI18nKeys.ErrorDependencyRejected,
    { entity, name },
  );
};
