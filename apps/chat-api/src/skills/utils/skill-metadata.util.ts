import type { components } from '@epam/ai-dial-typescript-sdk';
import { StringUtils } from '../../common/utils/string-utils';
import type { SkillMetadataItemDto } from '../dto/skill-metadata.dto';
import { SkillNodeType } from '../dto/skill-node-type';

export type DialMetadataBase = components['schemas']['MetadataBase'];

const joinMetadataPath = (
  parentPath: string | null | undefined,
  name: string,
): string => {
  if (parentPath == null || parentPath === '') return name;
  return `${StringUtils.stripTrailingSlashes(parentPath)}/${name}`;
};

/**
 * Maps DIAL Core's `MetadataBase` (`ResourceFolderMetadata |
 * ResourceItemMetadata`, discriminated by `nodeType: 'FOLDER' | 'ITEM'`)
 * into a normalized `SkillMetadataItemDto`, lowercasing `nodeType` to match
 * `ListFilesItemDto`'s existing normalization convention. Malformed
 * upstream metadata with no recognizable `nodeType` is skipped rather than
 * throwing, since a single bad entry should not fail the whole listing.
 * Shared by `SkillsListingService` and `SkillsLookupService`.
 */
const toSkillNodeType = (
  nodeType: DialMetadataBase['nodeType'],
): SkillNodeType | null => {
  if (nodeType === 'FOLDER') return SkillNodeType.Folder;
  if (nodeType === 'ITEM') return SkillNodeType.Item;
  return null;
};

export const mapToSkillMetadataItem = (
  item: DialMetadataBase,
): SkillMetadataItemDto | null => {
  const nodeType = toSkillNodeType(item.nodeType);
  if (nodeType == null || item.bucket == null || item.name == null) {
    return null;
  }

  const path = joinMetadataPath(item.parentPath, item.name);
  const url =
    nodeType === SkillNodeType.Item
      ? `skills/${item.bucket}/${path}`
      : (item.url ?? `skills/${item.bucket}/${path}`);

  const attributes =
    'attributes' in item
      ? (item.attributes as Record<string, unknown> | undefined)
      : undefined;
  const description =
    nodeType === SkillNodeType.Item &&
    typeof attributes?.description === 'string'
      ? attributes.description
      : undefined;

  return {
    name: item.name,
    path: nodeType === SkillNodeType.Folder ? `${path}/` : path,
    /*
     * Core may expose a complex skill resource with a folder-shaped URL
     * ending in `/`. Downloading that URL addresses the grouping folder and
     * returns 400. Item identity is authoritative in bucket/parentPath/name,
     * so rebuild the item URL without a trailing folder separator.
     */
    url,
    bucket: item.bucket,
    nodeType,
    parentPath: item.parentPath ?? undefined,
    permissions: item.permissions,
    etag: 'etag' in item ? item.etag : undefined,
    author: 'author' in item ? item.author : undefined,
    createdAt: 'createdAt' in item ? item.createdAt : undefined,
    updatedAt: 'updatedAt' in item ? item.updatedAt : undefined,
    description,
  };
};
