/*
 * Public option and result types of `useDialFileMutations`, kept apart from
 * the composer so its sub-hooks can `Pick` them without an import cycle.
 */
import type { CreateFolderResponseDto } from '@epam/ai-dial-chat-api-client';
import type { FileDownloadBatchState } from '@epam/ai-dial-chat-shared';
import type {
  DialCopiedItem,
  DialDeletedItem,
  DialFile,
  DialFileManagerTabs,
  DialUploadFileItem,
} from '@epam/ai-dial-react-file-manager';
import type { SharedRootMeta } from '../dial-file-manager.model';
import type {
  FileManagerNotification,
  FileNameValidationError,
  FileOperationSuccessEvent,
} from '../dial-file-manager.types';
import type { DialFilesApi } from '../dial-files-api';
import type { DownloadDestinationHandlers } from '../download-destination';

/** Options accepted by `useDialFileMutations`. */
export interface UseDialFileMutationsOptions {
  /** Injected operation port used for every mutation network call. */
  filesApi: DialFilesApi;
  /** DIAL Core bucket to browse (used only for the my_files tab). */
  bucket: string;
  /** Display name for the root folder node. */
  rootLabel: string;
  /** Active tab — drives owner-bucket resolution for the Shared tab. */
  activeTab: DialFileManagerTabs;
  /** Bucket-relative path of the currently browsed folder, owned by `useDialFileListing`. */
  folderPath: string;
  /** Currently browsed folder node, owned by `useDialFileListing`. */
  currentFolder: DialFile | undefined;
  /** Owner-bucket resolution metadata for the Shared tab, owned by `useDialFileListing`. */
  sharedRootMetaRef: React.RefObject<Map<string, SharedRootMeta>>;
  /** Read-only snapshot of `useDialFileListing`'s per-folder permissions cache. */
  listingPermissionsCache: Map<string, string[] | undefined>;
  /** Deletes the given API-path cache keys so the next fetch re-fetches them. */
  invalidateFolders: (apiPaths: string[]) => void;
  /** Forces `useDialFileListing`'s fetch effect to re-run. */
  bumpRetry: () => void;
  /** Merges a newly created folder into its parent's cache entry, owned by `useDialFileListing`. */
  mergeCreatedFolder: (
    parentApiPath: string,
    created: CreateFolderResponseDto,
    inheritedPermissions?: string[],
  ) => void;
  /** Imperatively navigates the current folder after a rename/delete of the browsed folder. */
  setFolderPath: React.Dispatch<React.SetStateAction<string>>;
  /** Called when a mutation should surface a toast notification. */
  onNotification?: (notification: FileManagerNotification) => void;
  /** Called when a mutation succeeds, instead of invoking an application notification service directly. */
  onOperationSuccess?: (event: FileOperationSuccessEvent) => void;
  /** Host-injected browser "Save As"/auto-download seam for `onDownloadFiles`. */
  downloadDestination: DownloadDestinationHandlers;
  /** Regexp of characters forbidden in file/folder names beyond the path separator. */
  forbiddenSymbolsRegExp?: RegExp;
}

/** Values returned by `useDialFileMutations`. */
export interface UseDialFileMutationsResult {
  isCreatingFolder: boolean;
  isDownloading: boolean;
  isDeleting: boolean;
  isRenaming: boolean;
  isCopying: boolean;
  isMoving: boolean;
  /** Resolves `true` once the folder exists; `false` when the name is invalid or the request failed (already notified). */
  onCreateFolder: (
    file: DialUploadFileItem,
    folderPath: string,
    fileId: string,
  ) => Promise<boolean>;
  onCreateFolderValidate: (
    name: string,
    parentFolder: DialFile,
  ) => FileNameValidationError | null;
  onDownloadFiles: (dialFiles: DialFile[]) => void;
  /** Every download since the batch was last cleared; `null` when idle. */
  downloadBatchState: FileDownloadBatchState | null;
  /** Aborts one in-flight download by its entry id. */
  cancelDownloadFile: (id: string) => void;
  /** Aborts every in-flight download. */
  cancelAllDownloads: () => void;
  /** Empties the download batch. */
  clearDownloadBatch: () => void;
  onDeleteFiles: (items: DialDeletedItem[], sourceFolder: string) => void;
  onRenameValidate: (
    value: string,
    item: DialFile,
  ) => FileNameValidationError | null;
  onMoveToFiles: (
    items: DialCopiedItem[],
    sourceFolder: string,
    destinationFolder: string,
  ) => void;
  onCopyFiles: (items: DialCopiedItem[], destinationFolder: string) => void;
  cancelCopyMove: () => void;
}
