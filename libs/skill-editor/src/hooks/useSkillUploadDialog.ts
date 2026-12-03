import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useMemo,
  useState,
} from 'react';
import type {
  SkillEditorFileActions,
  SkillFileTreeNode,
  SkillFileUploadCandidate,
} from '../models/skill-editor-props';
import type { UploadRequest } from '../models/skill-upload-request';
import { SkillFileNodeKind } from '../types/skill-file-node-kind';
import { SkillFileUploadMode } from '../types/skill-file-upload-mode';
import {
  type SkillFileDropZoneState,
  useSkillFileDropZone,
} from './useSkillFileDropZone';

const DEFAULT_UPLOAD_REQUEST: UploadRequest = {
  mode: SkillFileUploadMode.Files,
  targetFolderPath: '',
};

/** Options accepted by `useSkillUploadDialog`. */
export interface UseSkillUploadDialogOptions {
  /** The editor's current supporting files and folders. */
  files: SkillFileTreeNode[];
  /** Host file actions; the dialog commits through a wrapped `commitBatch`. */
  fileActions: SkillEditorFileActions;
  /** Expands a folder in the tree, from `useSkillFileTreeState`. */
  revealFolder: (path: string) => void;
}

/** Return value of `useSkillUploadDialog`. */
export interface UseSkillUploadDialogResult {
  /** Whether the upload dialog is open. */
  isUploadDialogOpen: boolean;
  /** Opens or closes the upload dialog. */
  setIsUploadDialogOpen: Dispatch<SetStateAction<boolean>>;
  /** What the dialog was last opened for. */
  uploadRequest: UploadRequest;
  /** Opens the dialog for `request`. */
  openUploadDialog: (request: UploadRequest) => void;
  /** Whether a file drag is over the editor surface. */
  isSurfaceDragActive: boolean;
  /** Drag handlers to spread onto the editor root. */
  surfaceDropZoneHandlers: SkillFileDropZoneState['dropZoneHandlers'];
  /** Host file actions whose `commitBatch` reveals a non-root target folder after a successful commit. */
  uploadDialogFileActions: SkillEditorFileActions;
  /** Paths of the existing supporting files. */
  existingFilePaths: string[];
  /** Picks files from the host file system and opens the dialog with them into `targetFolderPath`. */
  handlePickFromFileSystem: (targetFolderPath: string) => Promise<void>;
}

/** The skill file upload dialog's state, its editor-surface drop zone and the host file-system pick. */
export const useSkillUploadDialog = ({
  files,
  fileActions,
  revealFolder,
}: UseSkillUploadDialogOptions): UseSkillUploadDialogResult => {
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [uploadRequest, setUploadRequest] = useState<UploadRequest>(
    DEFAULT_UPLOAD_REQUEST,
  );
  const openUploadDialog = useCallback((request: UploadRequest) => {
    setUploadRequest(request);
    setIsUploadDialogOpen(true);
  }, []);

  /*
   * Files dropped anywhere on the editor surface (not just inside the
   * already-open dialog's own drop zone) open the upload dialog and stage
   * them immediately — dragging in from the OS shouldn't first require
   * clicking "Upload from device".
   */
  const handleSurfaceFilesDropped = useCallback(
    (droppedFileList: File[]) => {
      if (isUploadDialogOpen) return;
      openUploadDialog({
        ...DEFAULT_UPLOAD_REQUEST,
        initialFiles: droppedFileList,
      });
    },
    [isUploadDialogOpen, openUploadDialog],
  );
  const {
    isDragActive: isSurfaceDragActive,
    dropZoneHandlers: surfaceDropZoneHandlers,
  } = useSkillFileDropZone(handleSurfaceFilesDropped);

  const uploadTargetFolderPath = uploadRequest.targetFolderPath;
  /* Reveal the target folder once its upload lands, so the new files are visible without expanding it by hand. */
  const uploadDialogFileActions = useMemo(
    () => ({
      ...fileActions,
      commitBatch: async (candidates: SkillFileUploadCandidate[]) => {
        const result = await fileActions.commitBatch(candidates);
        if (!result.error && uploadTargetFolderPath !== '') {
          revealFolder(uploadTargetFolderPath);
        }
        return result;
      },
    }),
    [fileActions, uploadTargetFolderPath, revealFolder],
  );

  const { pickFromFileSystem } = fileActions;
  const existingFilePaths = useMemo(
    () =>
      files
        .filter((node) => node.kind === SkillFileNodeKind.File)
        .map((node) => node.path),
    [files],
  );

  const handlePickFromFileSystem = useCallback(
    async (targetFolderPath: string) => {
      if (!pickFromFileSystem) return;
      const entries = await pickFromFileSystem();
      if (!entries?.length) return;
      openUploadDialog({
        mode: SkillFileUploadMode.Files,
        targetFolderPath,
        initialEntries: entries,
      });
    },
    [pickFromFileSystem, openUploadDialog],
  );

  return {
    isUploadDialogOpen,
    setIsUploadDialogOpen,
    uploadRequest,
    openUploadDialog,
    isSurfaceDragActive,
    surfaceDropZoneHandlers,
    uploadDialogFileActions,
    existingFilePaths,
    handlePickFromFileSystem,
  };
};
