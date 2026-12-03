import type { DialFile } from '@epam/ai-dial-react-file-manager';
import { DialFileNodeType } from '@epam/ai-dial-react-file-manager';
import {
  DIAL_ICON_SIZE,
  ElementSize,
  GhostIconButton,
  type DropdownItem,
} from '@epam/ai-dial-ui-kit';
import {
  IconDatabase,
  IconFileZip,
  IconFolderPlus,
  IconTrashX,
  IconUpload,
  type TablerIcon,
} from '@tabler/icons-react';
import {
  type CSSProperties,
  type ReactElement,
  useCallback,
  useMemo,
} from 'react';
import type {
  SkillEditorFileActions,
  SkillEditorLabels,
  SkillFileTreeNode,
} from '../models/skill-editor-props';
import type { UploadRequest } from '../models/skill-upload-request';
import { SkillAddSource } from '../types/skill-add-source';
import { SKILL_MANIFEST_PATH } from '../types/skill-editor-defaults';
import { SkillFileNodeKind } from '../types/skill-file-node-kind';
import { SkillFileUploadMode } from '../types/skill-file-upload-mode';
import { SkillFilesPane } from '../types/skill-files-pane';
import { resolveAddTarget } from '../utils/file-tree';
import { renderIcon } from '../utils/icon';

/** Options accepted by `useSkillFileMenus`. */
export interface UseSkillFileMenusOptions {
  /** The editor's current supporting files and folders. */
  files: SkillFileTreeNode[];
  /** The selected path, from `useSkillFileTreeState`. */
  selectedPath: string;
  /** Path of the inline draft folder node; it gets no menu. */
  draftPath: string | undefined;
  /** Host file actions; the optional capabilities decide which Add entries exist. */
  fileActions: SkillEditorFileActions;
  /** Host labels; each falls back to its English default. */
  labels: SkillEditorLabels;
  /** Class of the Add-menu entry icons, from `SkillEditor`'s CSS module. */
  menuIconClassName: string | undefined;
  /** The `--se-menu-icon` variable for the Add-menu entry icons. */
  menuIconCssVars: CSSProperties;
  /** Color class of the Delete icons; unset by default. */
  removeIconClassName: string | undefined;
  /** Starts creating a folder, from `useSkillFolderCreation`. */
  handleCreateFolderClick: (parentPath: string, pane: SkillFilesPane) => void;
  /** Opens the upload dialog, from `useSkillUploadDialog`. */
  openUploadDialog: (request: UploadRequest) => void;
  /** Picks files from the host file system, from `useSkillUploadDialog`. */
  handlePickFromFileSystem: (targetFolderPath: string) => Promise<void>;
  /** Removes a node, from `useSkillFileTreeItems`. */
  handleRemoveNode: (path: string) => void;
}

/** Return value of `useSkillFileMenus`. */
export interface UseSkillFileMenusResult {
  /** Header Add entries per Files pane, targeting the selected folder or the root. */
  headerAddItems: Record<SkillFilesPane, DropdownItem[]>;
  /** `DialFoldersTree` `getContextMenuItems` per Files pane: a folder's Add entries then Delete; nothing for files and the draft. */
  getContextMenuItems: Record<
    SkillFilesPane,
    (item: DialFile) => DropdownItem[]
  >;
  /** `DialFoldersTree` `renderItemActions`: an inline Delete button for a supporting file, nothing otherwise. */
  renderItemActions: (item: DialFile) => ReactElement | null;
}

/** The skill file tree's header Add menu, per-folder context menu and inline file Delete action. */
export const useSkillFileMenus = ({
  files,
  selectedPath,
  draftPath,
  fileActions,
  labels: t,
  menuIconClassName,
  menuIconCssVars,
  removeIconClassName,
  handleCreateFolderClick,
  openUploadDialog,
  handlePickFromFileSystem,
  handleRemoveNode,
}: UseSkillFileMenusOptions): UseSkillFileMenusResult => {
  const { onCreateFolder, extractArchive, pickFromFileSystem } = fileActions;

  const buildAddMenuItems = useCallback(
    (targetFolderPath: string, pane: SkillFilesPane): DropdownItem[] => {
      const menuIcon = (Icon: TablerIcon) =>
        renderIcon(Icon, menuIconClassName, undefined, menuIconCssVars);
      const items: DropdownItem[] = [];
      if (onCreateFolder) {
        items.push({
          key: 'create-folder',
          label: t.createFolderLabel ?? 'Create folder',
          icon: menuIcon(IconFolderPlus),
          onClick: () => handleCreateFolderClick(targetFolderPath, pane),
        });
      }
      items.push({
        key: 'upload-files',
        label: t.uploadFilesLabel ?? 'Upload files from device',
        icon: menuIcon(IconUpload),
        onClick: () =>
          openUploadDialog({
            mode: SkillFileUploadMode.Files,
            targetFolderPath,
          }),
      });
      if (extractArchive) {
        items.push({
          key: 'upload-archive',
          label: t.uploadArchiveLabel ?? 'Upload archive from device',
          icon: menuIcon(IconFileZip),
          onClick: () =>
            openUploadDialog({
              mode: SkillFileUploadMode.Archive,
              targetFolderPath,
            }),
        });
      }
      if (pickFromFileSystem) {
        items.push({
          key: 'open-file-system',
          label: t.openFileSystemLabel ?? 'Open DIAL file system',
          icon: menuIcon(IconDatabase),
          onClick: () => void handlePickFromFileSystem(targetFolderPath),
        });
      }
      return items;
    },
    [
      menuIconClassName,
      menuIconCssVars,
      onCreateFolder,
      extractArchive,
      pickFromFileSystem,
      t.createFolderLabel,
      t.uploadFilesLabel,
      t.uploadArchiveLabel,
      t.openFileSystemLabel,
      handleCreateFolderClick,
      openUploadDialog,
      handlePickFromFileSystem,
    ],
  );

  const headerAddItems = useMemo(() => {
    const target = resolveAddTarget(
      SkillAddSource.Header,
      files.find((node) => node.path === selectedPath),
    );
    return {
      [SkillFilesPane.Mobile]: buildAddMenuItems(target, SkillFilesPane.Mobile),
      [SkillFilesPane.Desktop]: buildAddMenuItems(
        target,
        SkillFilesPane.Desktop,
      ),
    };
  }, [buildAddMenuItems, files, selectedPath]);

  const buildContextMenuItems = useCallback(
    (item: DialFile, pane: SkillFilesPane): DropdownItem[] => {
      /* A file has no menu: its only action is the inline delete button. */
      if (
        item.path === draftPath ||
        item.nodeType !== DialFileNodeType.FOLDER
      ) {
        return [];
      }
      const node: SkillFileTreeNode = {
        path: item.path,
        name: item.name,
        kind: SkillFileNodeKind.Folder,
      };
      /* A folder lists its add entries directly, so uploading into it takes
         one click instead of an extra "Add child" submenu. There is no "Add
         sibling": the parent folder's own menu and the header Add already
         cover it (issue #9301). */
      const items = buildAddMenuItems(
        resolveAddTarget(SkillAddSource.Child, node),
        pane,
      );
      items.push({
        key: 'delete',
        label: t.deleteLabel ?? 'Delete',
        danger: true,
        icon: renderIcon(IconTrashX, removeIconClassName),
        onClick: () => handleRemoveNode(item.path),
      });
      return items;
    },
    [
      draftPath,
      t.deleteLabel,
      removeIconClassName,
      buildAddMenuItems,
      handleRemoveNode,
    ],
  );
  const getContextMenuItems = useMemo(
    () => ({
      [SkillFilesPane.Mobile]: (item: DialFile) =>
        buildContextMenuItems(item, SkillFilesPane.Mobile),
      [SkillFilesPane.Desktop]: (item: DialFile) =>
        buildContextMenuItems(item, SkillFilesPane.Desktop),
    }),
    [buildContextMenuItems],
  );

  const renderItemActions = useCallback(
    (item: DialFile) => {
      if (
        item.nodeType === DialFileNodeType.FOLDER ||
        item.path === SKILL_MANIFEST_PATH
      ) {
        return null;
      }
      return (
        <GhostIconButton
          size={ElementSize.Small}
          icon={renderIcon(IconTrashX, removeIconClassName, DIAL_ICON_SIZE.SM)}
          aria-label={t.deleteLabel ?? 'Delete'}
          onClick={() => handleRemoveNode(item.path)}
        />
      );
    },
    [t.deleteLabel, removeIconClassName, handleRemoveNode],
  );

  return { headerAddItems, getContextMenuItems, renderItemActions };
};
