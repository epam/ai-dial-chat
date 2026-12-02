import type { ArchiveItemDto } from '@epam/ai-dial-chat-api-client';
import { ArchiveItemDtoNodeTypeEnum } from '@epam/ai-dial-chat-api-client';
import {
  type FileDownloadBatchState,
  type FileDownloadEntry,
  FileDownloadStatus,
  isDownloadInProgress,
} from '@epam/ai-dial-chat-shared';
import type { DialFile } from '@epam/ai-dial-react-file-manager';
import { DialFileNodeType } from '@epam/ai-dial-react-file-manager';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { useCallback, useEffect, useRef, useState } from 'react';
import { resolveTransferFailureReason } from '../dial-file-manager-mapping.util';
import {
  FileManagerNotificationReason,
  FileOperationKind,
} from '../dial-file-manager.types';
import { DownloadDestinationType } from '../download-destination';
import {
  createDownloadResponseError,
  estimateArchiveSize,
  getContentLength,
  getDownloadPercent,
  withDownloadProgress,
} from '../download-progress';
import { resolveDialFileApiPath } from '../resolve-dial-file-api-path';
import type {
  UseDialFileMutationsOptions,
  UseDialFileMutationsResult,
} from './dial-file-mutations.types';

type UseDialFileDownloadsParams = Pick<
  UseDialFileMutationsOptions,
  | 'filesApi'
  | 'bucket'
  | 'rootLabel'
  | 'onNotification'
  | 'onOperationSuccess'
  | 'downloadDestination'
>;

type UseDialFileDownloadsResult = Pick<
  UseDialFileMutationsResult,
  | 'isDownloading'
  | 'onDownloadFiles'
  | 'downloadBatchState'
  | 'cancelDownloadFile'
  | 'cancelAllDownloads'
  | 'clearDownloadBatch'
>;

let downloadEntryIdCounter = 0;

/* Unique across batches, since new downloads are appended to rows still on screen. */
const createDownloadEntryId = (): string => {
  downloadEntryIdCounter += 1;
  return `download-${Date.now()}-${downloadEntryIdCounter}`;
};

/**
 * Download transfer queue for `useDialFileMutations`: each download becomes a
 * row of `downloadBatchState` with its own abort controller, and byte progress
 * is coalesced into one state update per animation frame.
 */
export const useDialFileDownloads = ({
  filesApi,
  bucket,
  rootLabel,
  onNotification,
  onOperationSuccess,
  downloadDestination,
}: UseDialFileDownloadsParams): UseDialFileDownloadsResult => {
  const [downloadBatchState, setDownloadBatchState] =
    useState<FileDownloadBatchState | null>(null);
  const downloadControllersRef = useRef(new Map<string, AbortController>());
  const pendingDownloadPercentRef = useRef(
    new Map<string, number | undefined>(),
  );
  const downloadPercentFrameRef = useRef<number | null>(null);

  const patchDownload = useCallback(
    (id: string, patch: Partial<FileDownloadEntry>) => {
      pendingDownloadPercentRef.current.delete(id);
      setDownloadBatchState((prev) =>
        prev
          ? {
              ...prev,
              files: prev.files.map((file) =>
                file.id === id ? { ...file, ...patch } : file,
              ),
            }
          : prev,
      );
    },
    [],
  );

  /*
   * A large download reports bytes many times a frame; coalesce the percent
   * updates of every running download into one state update per frame.
   */
  const scheduleDownloadPercent = useCallback(
    (id: string, percent: number | undefined) => {
      pendingDownloadPercentRef.current.set(id, percent);
      if (downloadPercentFrameRef.current != null) return;
      downloadPercentFrameRef.current = requestAnimationFrame(() => {
        downloadPercentFrameRef.current = null;
        const pending = new Map(pendingDownloadPercentRef.current);
        pendingDownloadPercentRef.current.clear();
        setDownloadBatchState((prev) =>
          prev
            ? {
                ...prev,
                files: prev.files.map((file) =>
                  pending.has(file.id) &&
                  file.status === FileDownloadStatus.Downloading
                    ? { ...file, percent: pending.get(file.id) }
                    : file,
                ),
              }
            : prev,
        );
      });
    },
    [],
  );

  useEffect(
    () => () => {
      if (downloadPercentFrameRef.current != null) {
        cancelAnimationFrame(downloadPercentFrameRef.current);
      }
    },
    [],
  );

  const onDownloadFiles = useCallback(
    (dialFiles: DialFile[]) => {
      const run = async () => {
        const isSingleFile =
          dialFiles.length === 1 &&
          dialFiles[0].nodeType === DialFileNodeType.ITEM;
        let filename = 'files.zip';
        if (isSingleFile) {
          filename = dialFiles[0].name;
        } else if (dialFiles.length === 1) {
          filename = `${dialFiles[0].name}.zip`;
        }
        const failedReason =
          dialFiles.length === 1
            ? FileManagerNotificationReason.DownloadFileFailed
            : FileManagerNotificationReason.DownloadFilesFailed;

        let destination;
        try {
          destination = await downloadDestination.resolveDestination(
            filename,
            isSingleFile
              ? (dialFiles[0].contentType ?? 'application/octet-stream')
              : 'application/zip',
          );
        } catch {
          onNotification?.({
            variant: NotificationVariant.Error,
            reason: failedReason,
          });
          return;
        }
        if (destination.type === DownloadDestinationType.Cancelled) return;

        /*
         * The download is a row of the transfer queue from here on: the caller
         * is never blocked, and several downloads can run side by side.
         */
        const id = createDownloadEntryId();
        const controller = new AbortController();
        downloadControllersRef.current.set(id, controller);
        setDownloadBatchState((prev) => ({
          isOpen: true,
          files: [
            ...(prev?.files ?? []),
            { id, name: filename, status: FileDownloadStatus.Downloading },
          ],
        }));

        try {
          let response: Response;
          let total: number | undefined;
          let isEstimate = false;
          if (isSingleFile) {
            const file = dialFiles[0];
            if (!file.bucket) {
              throw new Error('File is missing bucket');
            }
            const filePath = resolveDialFileApiPath(
              file,
              file.bucket,
              rootLabel,
            );
            response = await filesApi.downloadFile(
              file.bucket,
              filePath,
              controller.signal,
            );
            if (!response.ok) throw createDownloadResponseError(response);
            total = getContentLength(response);
          } else {
            const archiveItems: ArchiveItemDto[] = dialFiles.map((f) => ({
              bucket: f.bucket ?? bucket,
              path: resolveDialFileApiPath(f, f.bucket ?? bucket, rootLabel),
              name: f.name,
              nodeType:
                f.nodeType === DialFileNodeType.FOLDER
                  ? ArchiveItemDtoNodeTypeEnum.Folder
                  : ArchiveItemDtoNodeTypeEnum.Item,
            }));
            response = await filesApi.downloadArchive(
              archiveItems,
              controller.signal,
            );
            if (!response.ok) throw createDownloadResponseError(response);
            /* The zip is streamed without Content-Length: estimate it. */
            total = estimateArchiveSize(
              dialFiles.map((f) => ({
                isFolder: f.nodeType === DialFileNodeType.FOLDER,
                contentLength: f.contentLength,
              })),
            );
            isEstimate = true;
          }

          const tracked = withDownloadProgress(response, (received) =>
            scheduleDownloadPercent(
              id,
              getDownloadPercent(received, total, isEstimate),
            ),
          );
          const savedName = await downloadDestination.triggerDownload(
            tracked,
            filename,
            destination,
          );
          patchDownload(id, {
            status: FileDownloadStatus.Completed,
            percent: 100,
          });

          /*
           * A lone file or folder is reported by name; a multi-item selection
           * by count only, since the archive itself is not an entity the user
           * picked.
           */
          if (isSingleFile) {
            onOperationSuccess?.({
              kind: FileOperationKind.FileDownloaded,
              name: savedName,
              count: 1,
            });
          } else if (dialFiles.length === 1) {
            onOperationSuccess?.({
              kind: FileOperationKind.FileDownloaded,
              name: savedName,
            });
          } else {
            onOperationSuccess?.({
              kind: FileOperationKind.FilesDownloaded,
              count: dialFiles.length,
            });
          }
        } catch (error) {
          if (controller.signal.aborted) {
            patchDownload(id, { status: FileDownloadStatus.Cancelled });
            return;
          }
          const failureReason = await resolveTransferFailureReason(error);
          patchDownload(id, {
            status: FileDownloadStatus.Failed,
            failureReason,
          });
          onNotification?.({
            variant: NotificationVariant.Error,
            reason: failedReason,
          });
        } finally {
          downloadControllersRef.current.delete(id);
        }
      };
      void run();
    },
    [
      bucket,
      rootLabel,
      onOperationSuccess,
      onNotification,
      filesApi,
      downloadDestination,
      patchDownload,
      scheduleDownloadPercent,
    ],
  );

  const cancelDownloadFile = useCallback((id: string) => {
    downloadControllersRef.current.get(id)?.abort();
  }, []);

  const cancelAllDownloads = useCallback(() => {
    for (const controller of downloadControllersRef.current.values()) {
      controller.abort();
    }
  }, []);

  const clearDownloadBatch = useCallback(() => {
    pendingDownloadPercentRef.current.clear();
    setDownloadBatchState(null);
  }, []);

  const isDownloading = isDownloadInProgress(downloadBatchState);

  return {
    isDownloading,
    onDownloadFiles,
    downloadBatchState,
    cancelDownloadFile,
    cancelAllDownloads,
    clearDownloadBatch,
  };
};
