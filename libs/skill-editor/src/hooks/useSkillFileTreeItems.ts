import type { DialFile } from '@epam/ai-dial-react-file-manager';
import { useCallback, useMemo } from 'react';
import type {
  SkillEditorFileActions,
  SkillFileTreeNode,
} from '../models/skill-editor-props';
import { SKILL_MANIFEST_PATH } from '../types/skill-editor-defaults';
import { SkillFileNodeKind } from '../types/skill-file-node-kind';
import {
  buildDialFileTree,
  listFolderEntries,
  type SkillFolderEntry,
} from '../utils/file-tree';

/** Options accepted by `useSkillFileTreeItems`. */
export interface UseSkillFileTreeItemsOptions {
  /** The editor's current supporting files and folders. */
  files: SkillFileTreeNode[];
  /** The selected path, from `useSkillFileTreeState`. */
  selectedPath: string;
  /** The inline draft folder node, or `undefined` when no folder is being named. */
  draftNode: SkillFileTreeNode | undefined;
  /** Path of the inline draft folder node. */
  draftPath: string | undefined;
  /** Host file actions; `onRemoveNode` is called. */
  fileActions: SkillEditorFileActions;
  /** Selects a path, from `useSkillFileTreeState`. */
  handleSelectedPathChange: (path: string) => void;
}

/** Return value of `useSkillFileTreeItems`. */
export interface UseSkillFileTreeItemsResult {
  /** The tree: `SKILL.md` first, then the supporting files and folders. */
  treeItems: DialFile[];
  /** The tree with the draft folder; `treeItems` itself when there is no draft. */
  treeItemsWithDraft: DialFile[];
  /** The node at the selected path, if one exists. */
  selectedNode: SkillFileTreeNode | undefined;
  /** Direct children of the selected path when it is a folder. */
  selectedFolderEntries: SkillFolderEntry[];
  /** Whether the selected path is a folder: a folder node, or a path with entries below it. */
  isFolderSelected: boolean;
  /** `DialFoldersTree` `onItemClick`; the draft row is ignored. */
  handleTreeItemClick: (item: DialFile) => void;
  /** Removes a node through the host and resets the selection to `SKILL.md` when it was the node or inside it. */
  handleRemoveNode: (path: string) => void;
}

/** The skill file tree's items, its selected node and folder entries, and the click and remove handlers. */
export const useSkillFileTreeItems = ({
  files,
  selectedPath,
  draftNode,
  draftPath,
  fileActions,
  handleSelectedPathChange,
}: UseSkillFileTreeItemsOptions): UseSkillFileTreeItemsResult => {
  /*
   * The Files pane renders once per breakpoint, so the draft (and its inline
   * rename field) lives only in the rendering the user started it from —
   * two live rename fields would both save on the same outside click.
   */
  const treeItems: DialFile[] = useMemo(
    () =>
      buildDialFileTree([
        {
          path: SKILL_MANIFEST_PATH,
          name: SKILL_MANIFEST_PATH,
          kind: SkillFileNodeKind.File,
        },
        ...files,
      ]),
    [files],
  );
  const treeItemsWithDraft: DialFile[] = useMemo(
    () =>
      draftNode
        ? buildDialFileTree([
            {
              path: SKILL_MANIFEST_PATH,
              name: SKILL_MANIFEST_PATH,
              kind: SkillFileNodeKind.File,
            },
            ...files,
            draftNode,
          ])
        : treeItems,
    [files, draftNode, treeItems],
  );

  const selectedNode = useMemo(
    () => files.find((node) => node.path === selectedPath),
    [files, selectedPath],
  );

  const selectedFolderEntries = useMemo(
    () => listFolderEntries(files, selectedPath),
    [files, selectedPath],
  );
  /* A folder is real when it has a node or any path below it; a stale path (its folder was removed) is neither. */
  const isFolderSelected =
    selectedNode?.kind === SkillFileNodeKind.Folder ||
    selectedFolderEntries.length > 0;

  const handleTreeItemClick = useCallback(
    (item: DialFile) => {
      if (item.path === draftPath) return;
      handleSelectedPathChange(item.path);
    },
    [handleSelectedPathChange, draftPath],
  );

  const handleRemoveNode = useCallback(
    (path: string) => {
      fileActions.onRemoveNode(path);
      if (selectedPath === path || selectedPath.startsWith(`${path}/`)) {
        handleSelectedPathChange(SKILL_MANIFEST_PATH);
      }
    },
    [fileActions, selectedPath, handleSelectedPathChange],
  );

  return {
    treeItems,
    treeItemsWithDraft,
    selectedNode,
    selectedFolderEntries,
    isFolderSelected,
    handleTreeItemClick,
    handleRemoveNode,
  };
};
