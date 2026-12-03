import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useMemo,
  useState,
} from 'react';
import type {
  SkillEditorFileActions,
  SkillEditorLabels,
  SkillFileTreeNode,
} from '../models/skill-editor-props';
import { SkillFilesPane } from '../types/skill-files-pane';
import { type UseDraftFolderResult, useDraftFolder } from './useDraftFolder';

/** Options accepted by `useSkillFolderCreation`. */
export interface UseSkillFolderCreationOptions {
  /** The editor's current supporting files and folders. */
  files: SkillFileTreeNode[];
  /** Host file actions; `onCreateFolder` and `validateFolderPath` are read. */
  fileActions: SkillEditorFileActions;
  /** Host labels; each falls back to its English default. */
  labels: SkillEditorLabels;
  /** Expands a folder in the tree, from `useSkillFileTreeState`. */
  revealFolder: (path: string) => void;
  /** Selects a path, from `useSkillFileTreeState`; a created folder is selected. */
  handleSelectedPathChange: (path: string) => void;
}

/** Return value of `useSkillFolderCreation`. */
export interface UseSkillFolderCreationResult {
  /** The inline draft folder of the desktop tree. */
  draftFolder: UseDraftFolderResult;
  /** Parent of the folder the mobile Create folder dialog is naming; `null` while it is closed. */
  createFolderParentPath: string | null;
  /** Opens (with a parent path) or closes (with `null`) the mobile Create folder dialog. */
  setCreateFolderParentPath: Dispatch<SetStateAction<string | null>>;
  /** Starts creating a folder inside `parentPath` in `pane`: an inline draft on desktop, a dialog on mobile. */
  handleCreateFolderClick: (parentPath: string, pane: SkillFilesPane) => void;
}

/** "Create folder" in the skill file tree: the inline desktop draft and the mobile dialog's parent path. */
export const useSkillFolderCreation = ({
  files,
  fileActions,
  labels: t,
  revealFolder,
  handleSelectedPathChange,
}: UseSkillFolderCreationOptions): UseSkillFolderCreationResult => {
  const folderNameMessages = useMemo(
    () => ({
      required: t.folderNameRequiredError ?? 'Enter a folder name',
      invalid:
        t.folderNameInvalidError ??
        "Folder name can't contain / or \\, or be . or ..",
      duplicate:
        t.folderNameDuplicateError ??
        'An item with this name already exists here',
    }),
    [
      t.folderNameRequiredError,
      t.folderNameInvalidError,
      t.folderNameDuplicateError,
    ],
  );
  const draftFolder = useDraftFolder({
    files,
    fileActions,
    defaultName: t.newFolderDefaultName ?? 'New folder',
    messages: folderNameMessages,
    onRevealFolder: revealFolder,
    onCreated: handleSelectedPathChange,
  });

  const { startDraft } = draftFolder;
  /* Parent of the folder the mobile Create folder dialog is naming; `null` while it is closed. */
  const [createFolderParentPath, setCreateFolderParentPath] = useState<
    string | null
  >(null);
  /* Desktop names a new folder inline in the tree; the narrow layout asks in a dialog instead. */
  const handleCreateFolderClick = useCallback(
    (parentPath: string, pane: SkillFilesPane) => {
      if (pane === SkillFilesPane.Mobile) {
        setCreateFolderParentPath(parentPath);
        return;
      }
      startDraft(parentPath, pane);
    },
    [startDraft],
  );

  return {
    draftFolder,
    createFolderParentPath,
    setCreateFolderParentPath,
    handleCreateFolderClick,
  };
};
