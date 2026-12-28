import type {
  ConversationResponseDto,
  ConversationsApi,
  FilesApi,
} from '@epam/ai-dial-chat-api-client';
import {
  ConversationTransferErrorCode,
  type ConversationTransferJob,
  ConversationTransferSubjectKind,
  ConversationTransferUnitKind,
  generateUUID,
  Conversation,
} from '@epam/ai-dial-chat-shared';
import { useCallback } from 'react';
import { runWithConcurrency } from '../conversation-transfer/async';
import {
  createUploadPathAllocator,
  type UploadPathAllocator,
} from '../conversation-transfer/build-upload-path';
import { formatDateYM } from '../conversation-transfer/date';
import {
  dropForeignAttachmentRefs,
  getFolderBreadcrumb,
  parseImportEnvelope,
  planAttachmentUploads,
  rebaseConversationId,
  rewriteAttachmentUrls,
  UnsupportedImportFormatError,
  type RewrittenAttachmentTarget,
} from '../conversation-transfer/import-conversation';
import {
  buildTransferProgress,
  ConversationTransferKind,
  ConversationTransferPhase,
} from '../conversation-transfer/progress';
import { useConversationTransferQueue } from '../conversation-transfer/queue';
import {
  type ConversationTransferErrorEvent,
  type ConversationTransferSuccessEvent,
  ConversationTransferWarningCode,
  type ConversationTransferWarningEvent,
} from '../conversation-transfer/types';
import { parseDialArchive } from '../conversation-transfer/zip-import';

/** Maximum number of concurrent attachment upload requests during an archive import. */
const ATTACHMENT_CONCURRENCY = 5;
/**
 * Maximum number of ` (n)` re-allocation attempts after a create-only 409.
 * Lower than a typical backend retry budget because each retry here re-POSTs
 * the whole attachment body over the user's uplink. With the `listFiles`
 * pre-fill in place, a 409 means another tab/session won a race — losing
 * several in a row is already pathological.
 */
const ATTACHMENT_CONFLICT_RETRY_LIMIT = 5;

/** File-extension check for `.dial`/`.zip` archive imports (vs. plain `.json`). */
const isArchiveFile = (file: File): boolean => /\.(dial|zip)$/i.test(file.name);

/*
 * `File.text()` is unavailable in some test environments (jsdom); FileReader
 * works consistently across both browsers and tests.
 */
const readFileAsText = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });

interface ParsedImportFile {
  history: Conversation[];
  /** Attachment bytes keyed by bucket-relative path; empty for a plain `.json` import. */
  attachments: Map<string, Uint8Array>;
  /** Whether the source file was an archive (`.dial`/`.zip`) rather than plain `.json`. */
  isArchive: boolean;
}

const parseImportFile = async (file: File): Promise<ParsedImportFile> => {
  if (isArchiveFile(file)) {
    const { envelope, attachments } = await parseDialArchive(file);
    return {
      history: envelope.history,
      attachments,
      isArchive: true,
    };
  }
  const text = await readFileAsText(file);
  const envelope = parseImportEnvelope(text);
  return {
    history: envelope.history,
    attachments: new Map(),
    isArchive: false,
  };
};

type AttachmentUploadResult =
  | {
      kind: 'uploaded';
      oldFileId: string;
      newFileId: string;
      newTitle?: string;
    }
  | { kind: 'skipped'; name: string };

/** Parameters for {@link useConversationImport}. */
export interface UseConversationImportParams {
  /** Already-configured generated-client instance used to persist imported conversations. */
  conversationsApi: Pick<ConversationsApi, 'saveConversation'>;
  /** Already-configured generated-client instance used to list/upload attachments. */
  filesApi: Pick<FilesApi, 'listFiles' | 'uploadFile'>;
  /** The current user's DIAL Core storage bucket. Import fails with `MissingBucket` when `undefined`. */
  bucket: string | undefined;
  /** Called after at least one conversation in a job was imported successfully. */
  onImported?: () => Promise<void> | void;
  /** Classifies a thrown error as unauthorized. Host-owned error taxonomy; defaults to never. */
  classifyTransferError?: (error: unknown) => { isUnauthorized?: boolean };
  /** Resolves a trace id for a failing request, for display in an error notification. */
  resolveErrorTraceId?: (error: unknown) => Promise<string | undefined>;
  /** Called when a job completes with at least one successfully imported conversation. */
  onSuccess?: (event: ConversationTransferSuccessEvent) => void;
  /** Called when a job succeeds but had to skip an attachment. */
  onWarning?: (event: ConversationTransferWarningEvent) => void;
  /** Called when a job fails, or when some conversations within it failed. */
  onError?: (event: ConversationTransferErrorEvent) => void;
}

/**
 * Uploads every attachment a conversation references, retrying under a
 * ` (n)`-suffixed name (via `allocator`) when a create-only upload hits a
 * name conflict (409) — up to `ATTACHMENT_CONFLICT_RETRY_LIMIT` times, after
 * which the attachment is reported as skipped instead. References that
 * cannot be resolved or have no matching archive bytes are reported as
 * skipped by `planAttachmentUploads` without ever reaching the network.
 * Returns a map from the conversation's original file ids to their new
 * uploaded location (and, when renamed, new display name), ready for
 * `rewriteAttachmentUrls`.
 */
const uploadConversationAttachments = async (
  conversation: Conversation,
  attachmentBytes: Map<string, Uint8Array>,
  bucket: string,
  allocator: UploadPathAllocator,
  filesApi: Pick<FilesApi, 'uploadFile'>,
  isUnauthorizedError: (error: unknown) => boolean,
  onAttachmentSettled: () => void,
  signal: AbortSignal,
): Promise<{
  targetMap: Map<string, RewrittenAttachmentTarget>;
  skippedNames: string[];
  isUnauthorized: boolean;
}> => {
  const { plan, skippedNames: unplannedSkippedNames } = planAttachmentUploads(
    conversation,
    attachmentBytes,
    allocator,
  );
  let isUnauthorized = false;

  const results = await runWithConcurrency(
    plan,
    ATTACHMENT_CONCURRENCY,
    async (item): Promise<AttachmentUploadResult | undefined> => {
      if (signal.aborted || isUnauthorized) return undefined;

      let attempt = item.allocated;
      for (
        let retry = 0;
        retry <= ATTACHMENT_CONFLICT_RETRY_LIMIT;
        retry += 1
      ) {
        try {
          /*
           * fflate's Uint8Array (from unzipSync) is typed over ArrayBufferLike,
           * which BlobPart does not accept — re-copy into a plain ArrayBuffer-backed
           * Uint8Array first.
           */
          const file = new File([new Uint8Array(item.bytes)], attempt.fileName);
          const response = await filesApi.uploadFile(
            { bucket, path: attempt.path, file, uploadMode: 'create-only' },
            { signal },
          );
          onAttachmentSettled();
          return {
            kind: 'uploaded',
            oldFileId: item.fileId,
            newFileId: response.url,
            newTitle: attempt.isRenamed ? attempt.fileName : undefined,
          };
        } catch (error) {
          if (signal.aborted) return undefined;
          if (isUnauthorizedError(error)) {
            isUnauthorized = true;
            return undefined;
          }
          const isConflict =
            error != null &&
            typeof error === 'object' &&
            'response' in error &&
            (error as { response?: { status?: number } }).response?.status ===
              409;
          if (!isConflict || retry === ATTACHMENT_CONFLICT_RETRY_LIMIT) {
            onAttachmentSettled();
            return { kind: 'skipped', name: item.originalFileName };
          }
          allocator.markTaken(attempt.fileName);
          attempt = allocator.allocate(item.originalFileName);
        }
      }
      /*
       * Unreachable: the loop above always returns, either on success or once
       * retries are exhausted — kept only to satisfy TS control-flow analysis.
       */
      return { kind: 'skipped', name: item.originalFileName };
    },
  );

  const targetMap = new Map<string, RewrittenAttachmentTarget>();
  const skippedNames: string[] = [...unplannedSkippedNames];
  for (const result of results) {
    if (result.kind === 'uploaded') {
      targetMap.set(result.oldFileId, {
        url: result.newFileId,
        ...(result.newTitle != null ? { title: result.newTitle } : {}),
      });
    } else {
      skippedNames.push(result.name);
    }
  }

  return {
    targetMap,
    skippedNames: signal.aborted || isUnauthorized ? [] : skippedNames,
    isUnauthorized: !signal.aborted && isUnauthorized,
  };
};

/** Return value of {@link useConversationImport}. */
export interface UseConversationImportResult {
  /** Import jobs, most recently added last. Multiple jobs can be in progress concurrently. */
  jobs: ConversationTransferJob[];
  /** Parses the given file and starts importing it as a new job. */
  importConversations: (file: File) => Promise<void>;
  /** Aborts a job's underlying requests and marks it canceled, keeping it in `jobs`. */
  cancelJob: (jobId: string) => void;
  /** Removes a job from the queue. If still in progress, aborts its underlying requests. */
  dismissJob: (jobId: string) => void;
  /** Re-attempts a failed or canceled job in place (same job id, reusing the already-parsed file). */
  retryJob: (jobId: string) => void;
  /** Aborts all in-progress jobs and clears the entire queue. */
  dismissAll: () => void;
}

/**
 * Owns the import job queue: parses a selected export file (`.json` or
 * `.dial`/`.zip`, v5 envelope, old- or new-chat origin) once per file, then
 * re-uploads any archive attachments to `uploads/<YYYY-MM>/` —
 * disambiguating a name collision with a ` (n)` suffix instead of rejecting
 * it — rewrites attachment references (and renamed titles), drops any
 * reference still pointing into another user's bucket, regenerates each
 * conversation's id/path with a fresh UUID (collision-free save, no replace
 * dialog), and persists every conversation through the injected
 * `conversationsApi`. One job per imported file, not per conversation.
 */
export const useConversationImport = ({
  conversationsApi,
  filesApi,
  bucket,
  onImported,
  classifyTransferError = () => ({}),
  resolveErrorTraceId = async () => undefined,
  onSuccess,
  onWarning,
  onError,
}: UseConversationImportParams): UseConversationImportResult => {
  const queue = useConversationTransferQueue();

  const runImportJob = useCallback(
    async (
      jobId: string,
      parsed: ParsedImportFile,
      signal: AbortSignal,
    ): Promise<void> => {
      if (!bucket) {
        onError?.({
          jobId,
          code: ConversationTransferErrorCode.MissingBucket,
        });
        queue.failJob(jobId, ConversationTransferErrorCode.MissingBucket);
        return;
      }

      const kind = ConversationTransferKind.Import;
      const attachmentTotal = parsed.attachments.size;
      let attachmentsSettled = 0;
      const reportAttachmentSettled = (): void => {
        attachmentsSettled += 1;
        queue.setJobProgress(
          jobId,
          buildTransferProgress(
            {
              kind,
              phase: ConversationTransferPhase.Transfer,
              completed: attachmentsSettled,
              total: attachmentTotal,
            },
            {
              completed: Math.min(attachmentsSettled, attachmentTotal),
              total: attachmentTotal,
              kind: ConversationTransferUnitKind.Attachment,
            },
          ),
        );
      };
      const reportConversationSettled = (completed: number): void => {
        queue.setJobProgress(
          jobId,
          buildTransferProgress(
            {
              kind,
              phase: ConversationTransferPhase.Finalize,
              completed,
              total: parsed.history.length,
            },
            {
              completed,
              total: parsed.history.length,
              kind: ConversationTransferUnitKind.Conversation,
            },
          ),
        );
      };

      const successNames: string[] = [];
      const failedNames: string[] = [];
      /*
       * A set, not an array: the upload loop runs per conversation, so one
       * attachment referenced by several of them would otherwise be reported
       * once per referencing conversation.
       */
      const skippedAttachmentNames = new Set<string>();
      let isUnauthorized = false;
      /* Only the first failing conversation's trace ID is surfaced in the batch-failure event. */
      let firstFailureTraceId: string | undefined;
      const today = new Date();
      const isUnauthorizedError = (error: unknown): boolean =>
        !!classifyTransferError(error).isUnauthorized;

      /*
       * The allocator is created once for the whole job (not per conversation)
       * so a source path referenced by two different conversations in the same
       * archive still gets a distinct, deterministic ` (n)` suffix rather than
       * two competing uploads. It is pre-filled from the destination folder's
       * current contents so a name that already exists in the bucket — from an
       * earlier upload or a previous import — is suffixed immediately instead
       * of round-tripping through a 409 first.
       */
      let allocator: UploadPathAllocator | undefined;
      if (parsed.isArchive) {
        const uploadFolder = `uploads/${formatDateYM(today)}`;
        let existingNames: string[] = [];
        try {
          const listing = await filesApi.listFiles(
            { bucket, path: uploadFolder },
            { signal },
          );
          existingNames = listing.items.map((item) => item.name);
        } catch (error) {
          if (signal.aborted) return;
          if (isUnauthorizedError(error)) {
            onError?.({
              jobId,
              code: ConversationTransferErrorCode.Unauthorized,
            });
            queue.failJob(jobId, ConversationTransferErrorCode.Unauthorized);
            return;
          }
          /*
           * Listing is an optimization, not a correctness requirement — a
           * missing month folder (404, common on the first import of the
           * month), a permissions error, or a network failure just means the
           * allocator starts empty and relies on retry-on-409 instead.
           */
          console.error(
            'Failed to list the upload folder for attachment name disambiguation',
            error,
          );
        }
        allocator = createUploadPathAllocator({ date: today, existingNames });
      }
      queue.setJobProgress(
        jobId,
        buildTransferProgress({
          kind,
          phase: ConversationTransferPhase.Prepare,
        }),
      );
      if (attachmentTotal === 0) {
        /* Credits the upload phase in full for a plain `.json` import. */
        queue.setJobProgress(
          jobId,
          buildTransferProgress({
            kind,
            phase: ConversationTransferPhase.Transfer,
          }),
        );
      }

      for (const conversation of parsed.history) {
        if (signal.aborted) return;
        if (isUnauthorized) break;

        try {
          let targetMap = new Map<string, RewrittenAttachmentTarget>();
          if (parsed.isArchive && allocator) {
            const result = await uploadConversationAttachments(
              conversation,
              parsed.attachments,
              bucket,
              allocator,
              filesApi,
              isUnauthorizedError,
              reportAttachmentSettled,
              signal,
            );
            if (signal.aborted) return;
            if (result.isUnauthorized) {
              isUnauthorized = true;
              break;
            }
            for (const skippedName of result.skippedNames) {
              skippedAttachmentNames.add(skippedName);
            }
            targetMap = result.targetMap;
          }

          const { conversation: rewritten, droppedNames } =
            dropForeignAttachmentRefs(
              rewriteAttachmentUrls(conversation, targetMap),
              bucket,
            );
          for (const droppedName of droppedNames) {
            skippedAttachmentNames.add(droppedName);
          }
          const { conversation: regenerated, subPath } = rebaseConversationId(
            rewritten,
            bucket,
          );

          /*
           * `llmNamingDone` marks `name` as authoritative on the backend —
           * without it, the stored name is treated as provisional and can be
           * overwritten by the async LLM auto-naming hook. The imported
           * conversation already has its real (exported) name, so force this
           * true to keep it and skip the naming hook, regardless of what the
           * source file carried.
           */
          await conversationsApi.saveConversation(
            {
              path: subPath,
              saveConversationBodyDto: {
                conversation: {
                  ...regenerated,
                  llmNamingDone: true,
                } as unknown as ConversationResponseDto,
              },
            },
            { signal },
          );
          if (signal.aborted) return;
          /*
           * The stored name, not the source one — `rebaseConversationId`
           * sanitizes it, and the notification must name what the list shows.
           */
          successNames.push(regenerated.name);
        } catch (error) {
          if (signal.aborted) return;
          if (isUnauthorizedError(error)) {
            isUnauthorized = true;
            break;
          }
          failedNames.push(conversation.name);
          if (firstFailureTraceId === undefined) {
            firstFailureTraceId = await resolveErrorTraceId(error);
          }
          console.error('Failed to import a conversation', error);
        }
        reportConversationSettled(successNames.length + failedNames.length);
      }
      if (signal.aborted) return;

      if (isUnauthorized) {
        onError?.({ jobId, code: ConversationTransferErrorCode.Unauthorized });
        queue.failJob(jobId, ConversationTransferErrorCode.Unauthorized);
        return;
      }

      if (successNames.length > 0) {
        try {
          await onImported?.();
        } catch {
          /* The saves already succeeded; a refresh failure must not undo that success. */
        }
        onSuccess?.({ jobId, titles: successNames });
      }
      if (failedNames.length > 0) {
        onError?.({
          jobId,
          code: ConversationTransferErrorCode.Unknown,
          titles: failedNames,
          traceId: firstFailureTraceId,
        });
      }
      if (skippedAttachmentNames.size > 0) {
        onWarning?.({
          jobId,
          code: ConversationTransferWarningCode.AttachmentSkipped,
          names: [...skippedAttachmentNames],
        });
      }
      if (failedNames.length > 0) {
        queue.failJob(jobId, ConversationTransferErrorCode.Unknown);
      } else if (skippedAttachmentNames.size > 0) {
        /*
         * Every conversation imported, but some of their attachments did not
         * come across — delivered, yet not what the user asked for.
         */
        queue.warnJob(
          jobId,
          ConversationTransferWarningCode.AttachmentSkipped,
          [...skippedAttachmentNames],
        );
      } else {
        queue.succeedJob(jobId);
      }
    },
    [
      bucket,
      classifyTransferError,
      conversationsApi,
      filesApi,
      onError,
      onImported,
      onSuccess,
      onWarning,
      queue,
      resolveErrorTraceId,
    ],
  );

  const importConversations = useCallback(
    async (file: File): Promise<void> => {
      let parsed: ParsedImportFile;
      try {
        parsed = await parseImportFile(file);
      } catch (error) {
        /*
         * No job is added for a file that never parses — there is nothing to
         * queue, retry, or dismiss. `jobId` is a transient correlation id
         * only, not a member of `jobs`.
         */
        onError?.({
          jobId: generateUUID(),
          code: ConversationTransferErrorCode.UnsupportedFormat,
        });
        if (!(error instanceof UnsupportedImportFormatError)) {
          console.error('Failed to parse import file', error);
        }
        return;
      }

      const isMultiple = parsed.history.length > 1;
      const firstConversation = parsed.history[0];
      const subject = isMultiple
        ? { kind: ConversationTransferSubjectKind.All as const }
        : {
            kind: ConversationTransferSubjectKind.Single as const,
            title: firstConversation?.name ?? file.name,
            sourceBreadcrumb: firstConversation
              ? getFolderBreadcrumb(firstConversation)
              : undefined,
          };

      const jobId = queue.addJob(subject, file.name);
      return queue.startJob(jobId, (signal) =>
        runImportJob(jobId, parsed, signal),
      );
    },
    [onError, queue, runImportJob],
  );

  return {
    jobs: queue.jobs,
    importConversations,
    cancelJob: queue.cancelJob,
    dismissJob: queue.dismissJob,
    retryJob: queue.retryJob,
    dismissAll: queue.dismissAll,
  };
};
