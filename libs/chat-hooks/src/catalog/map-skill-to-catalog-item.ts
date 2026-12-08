import {
  CatalogContentNodeType,
  type CatalogContentFolderNode,
  type CatalogContentTreeNode,
  type CatalogItem,
  type CatalogItemOverview,
  type OverviewSpec,
} from '@epam/ai-dial-catalog';
import {
  SkillMetadataItemDtoNodeTypeEnum,
  type SkillMetadataItemDto,
} from '@epam/ai-dial-chat-api-client';
import { CatalogEntityType, formatLastUsed } from '@epam/ai-dial-chat-shared';
import { formatCalendarDate } from '../shared/formatting';
import {
  safeDecodeURIComponent,
  stripSurroundingSlashes,
} from '../shared/string-utils';
import { SKILL_FOLDER_MARKER, SKILL_MANIFEST_FILE } from '../skill/skill';
import type { SkillAboutDetails } from '../skill/skill-manifest';
import { SKILL_MANIFEST_MAX_BYTES, SkillSource } from '../skill/skill-types';
import type { DeploymentFolderLabels } from './map-deployment-to-catalog-item';

const SOURCE_FOLDER_LABEL: Record<SkillSource, keyof DeploymentFolderLabels> = {
  [SkillSource.Personal]: 'personal',
  [SkillSource.SharedWithMe]: 'shared',
  [SkillSource.Public]: 'public',
};

/*
 * Folder segments come from `url`, not `parentPath`. DIAL Core always
 * percent-encodes `url` (`skills/{bucket}/{...folders}/{name}`), so decoding
 * its folder segments yields the real name either way: a published folder
 * whose `parentPath` arrived encoded (`test%20folder` → `test folder`,
 * [#8882](https://github.com/epam/ai-dial-chat/issues/8882)) and a folder literally named `test%20folder`, whose `url`
 * carries `test%2520folder` ([#8974](https://github.com/epam/ai-dial-chat/issues/8974)). Decoding `parentPath` itself could
 * not tell those two apart. When the `url` shape does not line up with
 * `parentPath`, `parentPath` is shown verbatim.
 */
const resolveSkillFolderSegments = (
  url: string,
  parentPath: string | undefined,
): string[] => {
  const parentSegments = (parentPath ?? '').split('/').filter(Boolean);
  const urlFolderSegments = url.split('/').filter(Boolean).slice(2, -1);

  return urlFolderSegments.length === parentSegments.length
    ? urlFolderSegments.map(safeDecodeURIComponent)
    : parentSegments;
};

const resolveSkillFolder = (
  skill: SkillMetadataItemDto,
  source: SkillSource,
  folderLabels: DeploymentFolderLabels,
): string[] => [
  folderLabels[SOURCE_FOLDER_LABEL[source]],
  ...resolveSkillFolderSegments(skill.url, skill.parentPath),
];

/** Parameters for {@link mapSkillToCatalogItem}. */
export interface MapSkillToCatalogItemOptions {
  /** Personal/Shared/Public folder labels; i18n stays at the app edge. */
  folderLabels: DeploymentFolderLabels;
  /** Namespace the skill came from; drives ownership flags and the folder prefix. */
  source: SkillSource;
  /** Favorited resource ids from the user config, keyed by skill resource URL. */
  favoriteIds: ReadonlySet<string>;
  /** The host's answer for a skill of the `Public` source: `true` makes it editable. The lib reads no flag, unit or URL, so the host resolves the right. Omitted, a public skill is never editable. */
  canEditPublicSkill?: (skill: SkillMetadataItemDto) => boolean;
}

/**
 * Maps a skill's DIAL Core metadata into a catalog item. The full
 * `skills/{bucket}/{path}` resource URL is used as `CatalogItem.id` rather
 * than the bucket-relative path: the catalog lists two buckets, and the same
 * relative path can exist in both.
 */
export const mapSkillToCatalogItem = (
  skill: SkillMetadataItemDto,
  {
    folderLabels,
    source,
    favoriteIds,
    canEditPublicSkill,
  }: MapSkillToCatalogItemOptions,
): CatalogItem => {
  const isFavorite = favoriteIds.has(skill.url);
  const isPublic = source === SkillSource.Public;
  const isPersonal = source === SkillSource.Personal;

  return {
    id: skill.url,
    type: CatalogEntityType.Skill,
    name: skill.name,
    /*
     * Listing-sourced description ([ai-dial-core#1970](https://github.com/epam/ai-dial-core/pull/1970)); folders and older Cores
     * carry none, and the details fetch's manifest frontmatter stays
     * authoritative once it lands.
     */
    description: skill.description ?? '',
    /* Skills are unversioned — the metadata exposes no version field. */
    version: '',
    lastUsed: formatLastUsed(skill.updatedAt),
    createdAt: skill.createdAt,
    updatedAt: skill.updatedAt,
    isFeatured: false,
    isHidden: false,
    /* The skills API exposes no topics, so there is nothing to filter on. */
    topics: [],
    isUserFavorite: isFavorite,
    isStarred: isFavorite,
    /* Only the personal namespace can confer ownership; public/shared metadata is untrusted. */
    isMyApp: isPersonal && (skill.isMy ?? true),
    sharedWithMe: skill.sharedWithMe ?? source === SkillSource.SharedWithMe,
    isEditable: isPublic
      ? canEditPublicSkill?.(skill) === true
      : (skill.canEdit ?? isPersonal),
    folder: resolveSkillFolder(skill, source, folderLabels),
  };
};

/** Joins a frontmatter list into one spec value, matching the deployment mappers. */
const joinSpecList = (values: string[]): string => values.join(' · ');

/** Translated labels for the skill Overview tab's Specification section. */
export interface SkillOverviewLabels {
  whenToUseLabel: string;
  allowedToolsLabel: string;
  bundledResourcesLabel: string;
  specificationSectionTitle: string;
  authorLabel: string;
  updatedLabel: string;
  fileCountLabel: string;
}

const buildFrontmatterSpecs = (
  about: SkillAboutDetails | undefined,
  labels: SkillOverviewLabels,
): OverviewSpec[] => {
  if (about == null) return [];

  const specs: OverviewSpec[] = [];

  if (about.whenToUse != null) {
    specs.push({ label: labels.whenToUseLabel, value: about.whenToUse });
  }
  if (about.allowedTools?.length) {
    specs.push({
      label: labels.allowedToolsLabel,
      value: joinSpecList(about.allowedTools),
    });
  }
  if (about.bundledResources?.length) {
    specs.push({
      label: labels.bundledResourcesLabel,
      value: joinSpecList(about.bundledResources),
    });
  }

  /*
   * `about.skillPrompt` is deliberately not rendered: it repeats the manifest
   * body the Content tab already shows in full.
   */
  return specs;
};

/** Keeps only real files — grouping folders are not part of a skill's inventory. */
const selectFileItems = (
  files: SkillMetadataItemDto[],
): SkillMetadataItemDto[] =>
  files.filter(
    (file) => file.nodeType === SkillMetadataItemDtoNodeTypeEnum.Item,
  );

/**
 * Resolves the manifest file's opaque listing id across DIAL Core versions.
 * Some return file-relative paths (`SKILL.md`), while others prefix the
 * skill's path and its internal `files` directory. The returned id is kept
 * verbatim so it matches the corresponding tree node exactly.
 */
export const resolveSkillManifestFileId = (
  files: SkillMetadataItemDto[],
  skillPath: string,
): string => {
  const normalizedSkillPath = stripSurroundingSlashes(skillPath);
  const filesRoot = normalizedSkillPath
    ? `${normalizedSkillPath}/files`
    : 'files';
  const manifest = selectFileItems(files).find((file) => {
    const path = stripSurroundingSlashes(file.path);
    return (
      path === SKILL_MANIFEST_FILE ||
      path === `files/${SKILL_MANIFEST_FILE}` ||
      path === `${filesRoot}/${SKILL_MANIFEST_FILE}`
    );
  });

  return manifest?.path ?? SKILL_MANIFEST_FILE;
};

/**
 * Strips a skill's own path prefix and its internal `files` storage
 * directory from a raw listing path, leaving the author-relative path
 * (`SKILL.md`, `agents/analyzer.md`, ...). Core may prefix listing paths
 * with either or both. Returns `null` for a path that resolves to the skill
 * root or the bare `files` directory itself — a grouping node with no
 * author-meaningful name to show.
 */
const stripSkillPathPrefix = (
  rawPath: string,
  skillPath: string,
): string | null => {
  const normalizedPath = stripSurroundingSlashes(rawPath);
  const normalizedSkillPath = stripSurroundingSlashes(skillPath);
  const filesRoot = normalizedSkillPath
    ? `${normalizedSkillPath}/files`
    : 'files';

  if (
    normalizedPath === '' ||
    normalizedPath === 'files' ||
    normalizedPath === filesRoot
  ) {
    return null;
  }

  if (normalizedPath.startsWith(`${filesRoot}/`)) {
    return normalizedPath.slice(filesRoot.length + 1);
  }

  if (normalizedPath.startsWith('files/')) {
    return normalizedPath.slice('files/'.length);
  }

  return normalizedPath;
};

/**
 * Converts an opaque file-listing id into the path expected by the single-file
 * download endpoint. Core may prefix listing paths with the skill path and its
 * internal `files` directory, while the endpoint accepts a path relative to
 * that directory. File-relative ids are returned unchanged.
 */
export const resolveSkillFileDownloadPath = (
  fileId: string,
  skillPath: string,
): string | null => stripSkillPathPrefix(fileId, skillPath);

/**
 * Builds the Overview tab data for a skill: a single Specification section
 * listing its parsed manifest frontmatter, followed by who authored it, when
 * it last changed, and its file inventory. Grouping folders
 * in the file listing are excluded from both the count and the rows. Sizes are
 * not shown — the skill metadata carries no content-length field.
 *
 * `skill` is the authoritative `getSkillMetadata` response when that request
 * fulfilled; the caller falls back to the catalog listing entry only when it
 * rejected (`useSkillItemDetails`'s `onFetchSkillDetails`). Either way, this
 * function never fills a gap in one source from the other — an absent
 * `author` omits the row and an absent `updatedAt` leaves the updated row's
 * value empty, exactly as `skill` carries it.
 */
export const buildSkillOverview = (
  skill: SkillMetadataItemDto | undefined,
  files: SkillMetadataItemDto[],
  about: SkillAboutDetails | undefined,
  labels: SkillOverviewLabels,
): CatalogItemOverview => {
  const specs = buildFrontmatterSpecs(about, labels);

  /* DIAL Core omits the author on resources written before it tracked one. */
  if (skill?.author) {
    specs.push({ label: labels.authorLabel, value: skill.author });
  }
  specs.push({
    label: labels.updatedLabel,
    value: skill?.updatedAt ? formatCalendarDate(skill.updatedAt) : '',
  });

  specs.push({
    label: labels.fileCountLabel,
    value: String(selectFileItems(files).length),
  });

  return { sections: [{ title: labels.specificationSectionTitle, specs }] };
};

/**
 * Returns the child-node array a node at `folderPath` should be attached to,
 * creating that folder node — and any missing ancestor between it and the
 * root — the first time a path reaches it. Returns `roots` itself for the
 * empty path (the tree's own root).
 */
const getOrCreateFolderChain = (
  folderPath: string,
  folderNodesByPath: Map<string, CatalogContentFolderNode>,
  roots: CatalogContentTreeNode[],
): CatalogContentTreeNode[] => {
  if (folderPath === '') return roots;

  const existing = folderNodesByPath.get(folderPath);
  if (existing != null) return existing.items;

  const segments = folderPath.split('/');
  const parentPath = segments.slice(0, -1).join('/');
  const parentItems = getOrCreateFolderChain(
    parentPath,
    folderNodesByPath,
    roots,
  );

  const node: CatalogContentFolderNode = {
    type: CatalogContentNodeType.Folder,
    id: folderPath,
    name: segments[segments.length - 1],
    items: [],
  };
  folderNodesByPath.set(folderPath, node);
  parentItems.push(node);
  return node.items;
};

/**
 * Orders a folder's children case-insensitively by name, folders and files
 * interleaved, recursing into every folder. At the root only, the manifest
 * sorts first regardless of name — it is the file the panel opens on.
 */
const sortContentTree = (
  nodes: CatalogContentTreeNode[],
  isRoot: boolean,
): void => {
  nodes.sort((a, b) => {
    if (isRoot) {
      if (a.name === SKILL_MANIFEST_FILE) return -1;
      if (b.name === SKILL_MANIFEST_FILE) return 1;
    }
    return a.name.localeCompare(b.name);
  });
  for (const node of nodes) {
    if (node.type === CatalogContentNodeType.Folder) {
      sortContentTree(node.items, false);
    }
  }
};

/**
 * Builds the Content tab's hierarchical file tree for a skill from
 * `listSkillFiles({ recursive: true })`'s flat listing. Every entry's path is
 * first stripped of the skill's own path prefix and its internal `files`
 * storage directory (see `stripSkillPathPrefix`) — the skill's own root
 * folder and that `files` directory are Core storage implementation details,
 * not authored structure, so neither appears as a wrapping node. An entry
 * that strips to nothing (the skill root, or the bare `files` directory
 * itself) contributes no node. Every folder entry is attached under its own
 * stripped path so an empty grouping folder still appears; every file entry
 * attaches under the folder chain its stripped path implies, synthesizing
 * any intermediate folder the listing never enumerated on its own. An
 * empty-folder marker (`.dial_folder`) only proves its folder exists and
 * never becomes a file node. A file
 * node's `id` is the listing entry's own (unstripped) path, so it round-trips
 * back to `downloadSkillFile` without being re-derived; a folder node's `id`
 * is the stripped path and only keys client-side expand/collapse state.
 */
export const buildSkillContentTree = (
  files: SkillMetadataItemDto[],
  skillPath: string,
): CatalogContentTreeNode[] => {
  const folderNodesByPath = new Map<string, CatalogContentFolderNode>();
  const roots: CatalogContentTreeNode[] = [];

  for (const entry of files) {
    const displayPath = stripSkillPathPrefix(entry.path, skillPath);
    if (displayPath == null) continue;

    if (entry.nodeType === SkillMetadataItemDtoNodeTypeEnum.Folder) {
      getOrCreateFolderChain(displayPath, folderNodesByPath, roots);
      continue;
    }

    const lastSlash = displayPath.lastIndexOf('/');
    const parentPath = lastSlash === -1 ? '' : displayPath.slice(0, lastSlash);
    if (entry.name === SKILL_FOLDER_MARKER) {
      getOrCreateFolderChain(parentPath, folderNodesByPath, roots);
      continue;
    }
    const parentItems = getOrCreateFolderChain(
      parentPath,
      folderNodesByPath,
      roots,
    );
    parentItems.push({
      type: CatalogContentNodeType.File,
      id: entry.path,
      name: entry.name,
    });
  }

  sortContentTree(roots, true);
  return roots;
};

/**
 * Reads a skill file response as raw bytes, or `null` when the body is
 * larger than `SKILL_MANIFEST_MAX_BYTES`. The declared `content-length` is
 * checked first so an oversized body is never read into memory at all; the
 * actual byte length is checked again after reading, for a response with no
 * (or an inaccurate) declared length. Applies identically to every skill
 * file, text or binary — not only `SKILL.md`.
 */
export const readSkillFileBytes = async (
  response: Response,
): Promise<Uint8Array | null> => {
  const declaredLength = Number(response.headers.get('content-length'));
  if (
    Number.isFinite(declaredLength) &&
    declaredLength > SKILL_MANIFEST_MAX_BYTES
  ) {
    return null;
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > SKILL_MANIFEST_MAX_BYTES) return null;

  return new Uint8Array(buffer);
};

/**
 * Reads a skill file response as raw bytes with no size ceiling, for the
 * supporting-file **preview** path.
 *
 * Previews are user-initiated, one file at a time, and a realistic binary
 * (a PDF, an image) routinely exceeds `SKILL_MANIFEST_MAX_BYTES` — a cap
 * sized for `SKILL.md` frontmatter, not for binaries — so applying that cap
 * here rejected virtually every real PDF before it was ever decoded. This
 * reader therefore never returns `null`: file size is not a failure class on
 * the preview path.
 *
 * `readSkillFileBytes` and `readSkillManifest` keep their
 * `SKILL_MANIFEST_MAX_BYTES` ceiling, because they feed the manifest parse
 * and the textual Content-tab read, where an oversized body must never be
 * decoded into a string.
 */
export const readSkillFilePreviewBytes = async (
  response: Response,
): Promise<Uint8Array> => new Uint8Array(await response.arrayBuffer());

/**
 * Reads a skill manifest response as text, or `null` when the body is larger
 * than `SKILL_MANIFEST_MAX_BYTES`. The size is checked before decoding, so an
 * oversized manifest is never turned into a string.
 */
export const readSkillManifest = async (
  response: Response,
): Promise<string | null> => {
  const bytes = await readSkillFileBytes(response);
  if (bytes == null) return null;

  return new TextDecoder().decode(bytes);
};
