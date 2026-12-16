import type { components } from '@epam/ai-dial-typescript-sdk';
import { encodeDialResourcePathLikeCore } from '../../common/utils/encode-dial-path';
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
import { hasDotPathSegment } from '../utils/share-resource.util';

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
  /** Permissions the request names: the item and a conversation's attachment files receive them. Every dependency, whatever the kind of the item, gets `READ` only. */
  permissions: ShareResourcePermissions;
  /** First-level dependencies as found, in any encoding; files are listed but never sent. */
  dependencies: ResourceDependencyDto[];
  /** Attachment files of a conversation: granted and listed when in the owner's bucket. */
  attachmentFileUrls?: string[];
  /** What the applications among `dependencies` refer to, read one level further for a conversation; the same rules as `dependencies`, listed after them. Never read further. */
  nestedDependencies?: ResourceDependencyDto[];
  /** Uploaded icons of the applications read (the shared application, or the dependency applications of a conversation): granted but not listed. */
  iconUrls?: string[];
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
  /** `true` when `shared` holds an application whose own dependencies were not read, so they are not granted. */
  hasUnexpandedApplications: boolean;
}

interface PlannedEntry {
  url: string;
  dependency: ResourceDependencyDto;
  isSent: boolean;
  permissions: ShareResourcePermissions;
  isNested: boolean;
}

/**
 * What every dependency is granted. DIAL Core's `WRITE` includes deleting and a revoke does not cascade, so a dependency that other items of the sharer use is never writable through a link.
 */
const DEPENDENCY_PERMISSIONS: ShareResourcePermissions = ['READ'];

/**
 * The url of a resource as DIAL Core expects it in a share request: query, fragment and legacy prefix dropped, each segment percent-encoded once, in the form Core writes its own urls.
 * Core compares the request urls with its own as plain strings, so a file it adds itself (a schema file of an application in the request) is told apart from one already in the request only when both are spelled alike.
 * @param resourceUrl - a resource url as stored, in any encoding
 */
const toRequestUrl = (resourceUrl: string): string =>
  encodeDialResourcePathLikeCore(normalizeResourceUrl(resourceUrl));

/**
 * Whether two resource urls name the same resource, compared percent-decoded.
 * @param first - a resource url in any encoding
 * @param second - a resource url in any encoding
 */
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
 * Dependencies are granted `READ` only; the item and a conversation's attachment files keep the permissions of the request.
 * Every url is encoded and deduplicated on the final urls, so DIAL Core never sees one resource twice.
 * A url with a `.` or `..` segment is dropped wherever it comes from: it is not listed, not reported and not sent.
 * @param input - the item, its owner, its permissions and what it refers to
 */
export const buildShareDependencyPlan = ({
  itemKind,
  itemUrl,
  ownerBucket,
  permissions,
  dependencies,
  attachmentFileUrls = [],
  nestedDependencies = [],
  iconUrls = [],
  isComplete,
}: ShareDependencyPlanInput): ShareDependencyPlan => {
  const isSafeUrl = (resourceUrl: string): boolean =>
    !hasDotPathSegment(resourceUrl);

  const attachmentEntries = attachmentFileUrls
    .filter(isSafeUrl)
    .flatMap((fileUrl) => {
      const dependency = toResourceDependency(fileUrl);
      return dependency == null
        ? []
        : [
            {
              url: toRequestUrl(fileUrl),
              dependency,
              isSent: true,
              permissions,
              isNested: false,
            },
          ];
    });
  const toDependencyEntry = (
    dependency: ResourceDependencyDto,
    isNested: boolean,
  ): PlannedEntry => ({
    url: toRequestUrl(dependency.id),
    dependency,
    isSent: dependency.type !== ResourceDependencyType.File,
    permissions: DEPENDENCY_PERMISSIONS,
    isNested,
  });
  const dependencyEntries = [
    ...dependencies
      .filter(({ id }) => isSafeUrl(id))
      .map((dependency) => toDependencyEntry(dependency, false)),
    ...nestedDependencies
      .filter(({ id }) => isSafeUrl(id))
      .map((dependency) => toDependencyEntry(dependency, true)),
  ];

  const itemRequestUrl = toRequestUrl(itemUrl);
  const entries = dedupeEntries([
    ...attachmentEntries,
    ...dependencyEntries,
  ]).filter((entry) => entry.url !== itemRequestUrl);

  const resources: PlannedShareResource[] = [];
  const shared: ResourceDependencyDto[] = [];
  const notShared: ShareNotSharedDependencyDto[] = [];
  let hasNestedApplication = false;
  for (const {
    url,
    dependency,
    isSent,
    permissions: entryPermissions,
    isNested,
  } of entries) {
    if (!isResourceInBucket(url, ownerBucket)) {
      notShared.push({ dependency, reason: ShareNotSharedReason.NotOwned });
      continue;
    }
    shared.push(dependency);
    if (isSent) {
      resources.push({ url, permissions: entryPermissions });
    }
    if (isNested && dependency.type === ResourceDependencyType.Application) {
      hasNestedApplication = true;
    }
  }

  for (const iconUrl of iconUrls.filter(isSafeUrl)) {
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
      resources.push({
        url: iconRequestUrl,
        permissions: DEPENDENCY_PERMISSIONS,
      });
    }
  }

  const hasUnexpandedApplications =
    itemKind === ShareItemKind.Application
      ? shared.some(({ type }) => type === ResourceDependencyType.Application)
      : hasNestedApplication;

  return {
    resources,
    shared,
    notShared,
    isComplete,
    hasUnexpandedApplications,
  };
};
