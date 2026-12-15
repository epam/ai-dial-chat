import type { components } from '@epam/ai-dial-typescript-sdk';
import { encodeDialResourcePath } from '../../common/utils/encode-dial-path';
import { safeDecodeURIComponent } from '../../common/utils/uri';
import {
  dedupeDependencies,
  isResourceInBucket,
  normalizeResourceUrl,
  toResourceDependency,
} from '../../publish/dependencies/publish-dependency.util';
import {
  ResourceDependencyDto,
  ResourceDependencyType,
} from '../../publish/dto/resource-dependency.dto';
import {
  ShareNotSharedDependencyDto,
  ShareNotSharedReason,
} from '../dto/share-dependencies.dto';

/** DIAL Core permission set of one resource of a share request. */
export type ShareResourcePermissions =
  components['schemas']['ResourceAccessType'][];

/** Kind of the shared item; only these two have dependencies in the sharing model. */
export enum ShareItemKind {
  Application = 'application',
  Conversation = 'conversation',
}

/** One resource to add to the DIAL Core share request after the item itself. */
export interface PlannedShareResource {
  /** Percent-encoded DIAL Core resource url, as DIAL Core expects it. */
  url: string;
  /** Permissions the resource is granted with. */
  permissions: ShareResourcePermissions;
}

/** What the plan builder needs to decide what a share link grants. */
export interface ShareDependencyPlanInput {
  /** Kind of the shared item. */
  itemKind: ShareItemKind;
  /** DIAL Core resource url of the shared item, which stays out of the added resources. */
  itemUrl: string;
  /** Bucket that owns the shared item; only resources in it can be granted. */
  ownerBucket: string;
  /** Permissions of the item, which its dependencies receive (a conversation's dependencies get `READ` only). */
  permissions: ShareResourcePermissions;
  /** First-level dependencies as found, in any encoding; files are listed but never sent. */
  dependencies: ResourceDependencyDto[];
  /** Attachment files of a conversation: granted and listed when in the owner's bucket. */
  attachmentFileUrls?: string[];
  /** Uploaded icon of an application: granted but not listed. */
  iconUrl?: string;
  /** `false` when the dependencies could not be fully read. */
  isComplete: boolean;
}

/** The resources to grant and the lists to show, produced from one set. */
export interface ShareDependencyPlan {
  /** Resources to add to the request after the item, in the encoding DIAL Core expects. */
  resources: PlannedShareResource[];
  /** Dependencies in the owner's bucket that the invitation covers. */
  shared: ResourceDependencyDto[];
  /** Dependencies that are not in the owner's bucket. */
  notShared: ShareNotSharedDependencyDto[];
  /** `false` when the dependencies could not be fully read. */
  isComplete: boolean;
}

interface PlannedEntry {
  url: string;
  dependency: ResourceDependencyDto;
  isSent: boolean;
  permissions: ShareResourcePermissions;
}

const READ_ONLY: ShareResourcePermissions = ['READ'];

const toRequestUrl = (resourceUrl: string): string =>
  encodeDialResourcePath(normalizeResourceUrl(resourceUrl));

const isSameResource = (first: string, second: string): boolean =>
  safeDecodeURIComponent(first) === safeDecodeURIComponent(second);

/**
 * Collapses dependencies named in different encodings, keeping the first one as it was found.
 * @param entries - dependencies in the order they were found, each with the flag of whether it is sent
 */
const dedupeEntries = (entries: PlannedEntry[]): PlannedEntry[] => {
  const unique = dedupeDependencies(
    entries.map((entry) => ({ ...entry.dependency, id: entry.url })),
  );
  const firstByUrl = new Map<string, PlannedEntry>();
  for (const entry of entries) {
    if (!firstByUrl.has(entry.url)) firstByUrl.set(entry.url, entry);
  }
  return unique.flatMap(({ id }) => firstByUrl.get(id) ?? []);
};

/**
 * Decides what a share link grants besides its item and what is reported as not shared.
 * Every url is encoded and deduplicated on the final urls, so DIAL Core never sees one resource twice.
 * @param input - the item, its owner, its permissions and what it refers to
 */
export const buildShareDependencyPlan = ({
  itemKind,
  itemUrl,
  ownerBucket,
  permissions,
  dependencies,
  attachmentFileUrls = [],
  iconUrl,
  isComplete,
}: ShareDependencyPlanInput): ShareDependencyPlan => {
  const dependencyPermissions =
    itemKind === ShareItemKind.Conversation ? READ_ONLY : permissions;

  const attachmentEntries = attachmentFileUrls.flatMap((fileUrl) => {
    const dependency = toResourceDependency(fileUrl);
    return dependency == null
      ? []
      : [{ url: toRequestUrl(fileUrl), dependency, isSent: true, permissions }];
  });
  const dependencyEntries = dependencies.map((dependency) => ({
    url: toRequestUrl(dependency.id),
    dependency,
    isSent: dependency.type !== ResourceDependencyType.File,
    permissions: dependencyPermissions,
  }));

  const itemRequestUrl = toRequestUrl(itemUrl);
  const entries = dedupeEntries([
    ...attachmentEntries,
    ...dependencyEntries,
  ]).filter((entry) => entry.url !== itemRequestUrl);

  const resources: PlannedShareResource[] = [];
  const shared: ResourceDependencyDto[] = [];
  const notShared: ShareNotSharedDependencyDto[] = [];
  for (const {
    url,
    dependency,
    isSent,
    permissions: entryPermissions,
  } of entries) {
    if (!isResourceInBucket(url, ownerBucket)) {
      notShared.push({ dependency, reason: ShareNotSharedReason.NotOwned });
      continue;
    }
    shared.push(dependency);
    if (isSent) {
      resources.push({ url, permissions: entryPermissions });
    }
  }

  if (iconUrl != null) {
    const iconRequestUrl = toRequestUrl(iconUrl);
    const isGrantedAlready = [
      itemRequestUrl,
      ...resources.map((resource) => resource.url),
    ].some((url) => isSameResource(url, iconRequestUrl));
    const isSchemaFile = dependencyEntries.some(
      (entry) => !entry.isSent && isSameResource(entry.url, iconRequestUrl),
    );
    if (
      !isGrantedAlready &&
      !isSchemaFile &&
      isResourceInBucket(iconRequestUrl, ownerBucket)
    ) {
      resources.push({ url: iconRequestUrl, permissions });
    }
  }

  return { resources, shared, notShared, isComplete };
};
