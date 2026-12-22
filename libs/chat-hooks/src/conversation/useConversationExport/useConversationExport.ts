import {
  ResponseError,
  type ConversationListItemDto,
  type ConversationsApi,
  type FilesApi,
} from '@epam/ai-dial-chat-api-client';
import {
  type Conversation,
  ConversationTransferErrorCode,
  type ConversationTransferJob,
  ConversationTransferSubjectKind,
  ConversationTransferUnitKind,
  triggerBlobDownload,
} from '@epam/ai-dial-chat-shared';
import { useCallback } from 'react';
import { sleep } from '../../shared/sleep';
import { runWithConcurrency } from '../conversation-transfer/async';
import {
  collectAttachmentRefs,
  type AttachmentRef,
} from '../conversation-transfer/attachment-refs';
import { resolveDialFileBucketAndPath } from '../conversation-transfer/dial-file-resolve';
import {
  EXPORT_APP_NAME,
  buildExportEnvelope,
  buildExportFileName,
  serializeExportEnvelope,
  stripConversationAttachments,
} from '../conversation-transfer/export-conversation';
import {
  buildTransferProgress,
  ConversationTransferKind,
  ConversationTransferPhase,
} from '../conversation-transfer/progress';
import { useConversationTransferQueue } from '../conversation-transfer/queue';
import {
  ConversationExportMode,
  type ConversationTransferErrorEvent,
  type ConversationTransferSuccessEvent,
  ConversationTransferWarningCode,
  type ConversationTransferWarningEvent,
  ExportFileNameKind,
} from '../conversation-transfer/types';
import {
  buildDialArchive,
  type ZipAttachmentEntry,
} from '../conversation-transfer/zip-export';

/** Maximum number of concurrent attachment download requests during a ZIP export. */
const ATTACHMENT_CONCURRENCY = 5;

/**
 * Default ceiling on the summed byte length of an export's attachments.
 *
 * The bound is on *input* bytes even though what it protects is peak heap:
 * the archive pipeline holds roughly three copies at once — every attachment
 * in memory, `zipSync`'s output buffer (already-compressed media barely
 * shrinks), and the copy `buildDialArchive` makes before handing it to `Blob`.
 * 512 MiB of input therefore peaks near 1.5 GiB, which fits a 64-bit desktop
 * tab. Sizing this against the ~2 GiB single-`ArrayBuffer` ceiling would be
 * the wrong bound — that limits one buffer, not the three held together.
 */
export const DEFAULT_MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;

/** HTTP status the chat-api throttler guard returns once a caller exceeds its rate limit. */
const RATE_LIMIT_HTTP_STATUS = 429;

/** How many times a single conversation fetch is retried after a 429 before the export gives up on it. */
const MAX_RATE_LIMIT_RETRIES = 5;

/** Backoff used when the 429 response carries no `Retry-After` header. */
const DEFAULT_RATE_LIMIT_RETRY_MS = 2000;

/** True when `error` is the generated client's wrapper around an HTTP 429 response. */
const isRateLimitError = (error: unknown): error is ResponseError =>
  error instanceof ResponseError &&
  error.response.status === RATE_LIMIT_HTTP_STATUS;

/** Resolves how long to wait before retrying a rate-limited request, honoring `Retry-After` when present. */
const getRateLimitRetryDelayMs = (
  error: ResponseError,
  attempt: number,
): number => {
  const retryAfterSeconds = Number(error.response.headers.get('Retry-After'));
  if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
    return retryAfterSeconds * 1000;
  }
  return DEFAULT_RATE_LIMIT_RETRY_MS * attempt;
};

/**
 * Fetches one conversation, transparently retrying on 429 (chat-api's per-user
 * rate limit) with backoff so a bulk export-all over many conversations
 * survives the limiter instead of failing the whole job on the first throttle.
 */
const fetchConversationWithRetry = async (
  conversationsApi: Pick<ConversationsApi, 'getConversation'>,
  path: string,
  signal: AbortSignal,
): Promise<Conversation> => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return (await conversationsApi.getConversation(
        { path },
        { signal },
      )) as unknown as Conversation;
    } catch (error) {
      if (
        signal.aborted ||
        !isRateLimitError(error) ||
        attempt >= MAX_RATE_LIMIT_RETRIES
      ) {
        throw error;
      }
      await sleep(getRateLimitRetryDelayMs(error, attempt), signal);
    }
  }
};

interface ExportErrorClassification {
  isUnauthorized?: boolean;
  isNotFound?: boolean;
}

/**
 * Export-all is scoped to the user's own chats — it must not include conversations
 * shared with the user or published to the organization.
 */
const isOwnConversation = (
  item: Pick<ConversationListItemDto, 'sharedWithMe' | 'publishedWithMe'>,
): boolean => !item.sharedWithMe && !item.publishedWithMe;

/** A failed buffer allocation is how an over-large archive surfaces from `zipSync`. */
const isAllocationFailure = (error: unknown): boolean =>
  error instanceof RangeError;

/** What a multi-conversation export does when one conversation cannot be fetched. */
enum ExportFailurePolicy {
  /** Leaves the conversation out, goes on with the rest, and reports the skipped ones once at the end. */
  SkipFailed = 'skipFailed',
  /** Skips a conversation that is gone (404) with an error report of its own, and stops the job on any other error. */
  AbortOnError = 'abortOnError',
}

/** A conversation an export fetches, by id and display title. */
interface ExportConversationRef {
  id: string;
  title: string;
}

/** Inputs of the fetch, build and download steps that export-all and export-selected share. */
interface RunExportConversationsParams {
  jobId: string;
  fileName: string;
  refs: ExportConversationRef[];
  kind: ConversationTransferKind;
  failurePolicy: ExportFailurePolicy;
  signal: AbortSignal;
}

/** Which weight table a single-conversation export uses, given its mode. */
const getExportKind = (
  mode: ConversationExportMode,
): ConversationTransferKind =>
  mode === ConversationExportMode.WithoutAttachments
    ? ConversationTransferKind.ExportSingle
    : ConversationTransferKind.ExportSingleWithAttachments;

/** Parameters for {@link useConversationExport}. */
export interface UseConversationExportParams {
  /** Already-configured generated-client instance used to read conversations. */
  conversationsApi: Pick<
    ConversationsApi,
    'getConversation' | 'listConversations'
  >;
  /** Already-configured generated-client instance used to download attachments. */
  filesApi: Pick<FilesApi, 'downloadFileRaw'>;
  /** Resolves a conversation id to the bucket-qualified path `getConversation` expects. */
  normalizeConversationPath: (conversationId: string) => string;
  /** Classifies a thrown error as unauthorized/not-found. Host-owned error taxonomy; defaults to neither. */
  classifyTransferError?: (error: unknown) => ExportErrorClassification;
  /** Resolves a trace id for a failing request, for display in an error notification. */
  resolveErrorTraceId?: (error: unknown) => Promise<string | undefined>;
  /**
   * Ceiling on the summed byte length of an export's attachments; a larger
   * export fails with `FileTooLarge` instead of being zipped. Defaults to
   * {@link DEFAULT_MAX_ARCHIVE_BYTES}.
   */
  maxArchiveBytes?: number;
  /** Called when a job completes successfully. */
  onSuccess?: (event: ConversationTransferSuccessEvent) => void;
  /** Called when a job succeeds but had to skip something (e.g. an unreachable attachment). */
  onWarning?: (event: ConversationTransferWarningEvent) => void;
  /** Called when a job fails. */
  onError?: (event: ConversationTransferErrorEvent) => void;
}

/** Return value of {@link useConversationExport}. */
export interface UseConversationExportResult {
  /** Export jobs, most recently added last. Multiple jobs can be in progress concurrently. */
  jobs: ConversationTransferJob[];
  /** Enqueues a single-conversation export job and starts it immediately. */
  exportSingle: (
    conversationId: string,
    title: string,
    mode: ConversationExportMode,
  ) => Promise<void>;
  /** Enqueues an export-all job and starts it immediately. */
  exportAll: () => Promise<void>;
  /**
   * Enqueues one job that exports the given conversations, without attachments,
   * into a single JSON file, and starts it immediately. A conversation that
   * cannot be fetched is skipped and the job settles with a warning that names
   * it; only a 401, a cancel, a failed file build or no readable conversation
   * stops the job. Does nothing for an empty list.
   */
  exportSelected: (
    conversations: Array<{ id: string; title: string }>,
  ) => Promise<void>;
  /** Aborts a job's underlying requests and marks it canceled, keeping it in `jobs`. */
  cancelJob: (jobId: string) => void;
  /** Removes a job from the queue. If still in progress, aborts its underlying requests. */
  dismissJob: (jobId: string) => void;
  /** Re-attempts a failed or canceled job in place (same job id, same parameters). */
  retryJob: (jobId: string) => void;
  /** Aborts all in-progress jobs and clears the entire queue. */
  dismissAll: () => void;
}

/**
 * Owns the export job queue: fetches conversation data through the injected
 * generated-client operations, builds the JSON v5 / ZIP output via the pure
 * export utils, reports determinate per-job progress and structured
 * success/warning/error events, and tracks each job's lifecycle (in progress /
 * success / failed / canceled) independently so multiple exports can run
 * concurrently.
 */
export const useConversationExport = ({
  conversationsApi,
  filesApi,
  normalizeConversationPath,
  classifyTransferError = () => ({}),
  resolveErrorTraceId = async () => undefined,
  maxArchiveBytes = DEFAULT_MAX_ARCHIVE_BYTES,
  onSuccess,
  onWarning,
  onError,
}: UseConversationExportParams): UseConversationExportResult => {
  const queue = useConversationTransferQueue();

  const fetchAttachments = useCallback(
    async (
      refs: AttachmentRef[],
      signal: AbortSignal,
      onUnitSettled: (completed: number, total: number) => void,
    ): Promise<{
      entries: ZipAttachmentEntry[];
      anySkipped: boolean;
      isUnauthorized: boolean;
    }> => {
      let anySkipped = false;
      let isUnauthorized = false;
      let settled = 0;

      const settleUnit = (): void => {
        settled += 1;
        onUnitSettled(settled, refs.length);
      };

      const entries = await runWithConcurrency(
        refs,
        ATTACHMENT_CONCURRENCY,
        async (ref): Promise<ZipAttachmentEntry | undefined> => {
          if (signal.aborted || isUnauthorized) return undefined;
          const resolved = resolveDialFileBucketAndPath(ref.fileId);
          if (!resolved) {
            anySkipped = true;
            settleUnit();
            return undefined;
          }
          try {
            const apiResponse = await filesApi.downloadFileRaw(
              { bucket: resolved.bucket, path: resolved.path },
              { signal },
            );
            const data = new Uint8Array(await apiResponse.raw.arrayBuffer());
            settleUnit();
            return { path: resolved.path, data };
          } catch (error) {
            if (signal.aborted) return undefined;
            if (classifyTransferError(error).isUnauthorized) {
              isUnauthorized = true;
              return undefined;
            }
            anySkipped = true;
            settleUnit();
            return undefined;
          }
        },
      );

      return {
        entries,
        anySkipped: !signal.aborted && !isUnauthorized && anySkipped,
        isUnauthorized: !signal.aborted && isUnauthorized,
      };
    },
    [classifyTransferError, filesApi],
  );

  const runExportSingle = useCallback(
    async (
      jobId: string,
      conversationId: string,
      title: string,
      mode: ConversationExportMode,
      fileName: string,
      signal: AbortSignal,
    ): Promise<void> => {
      const kind = getExportKind(mode);
      let conversation: Conversation;
      try {
        conversation = await fetchConversationWithRetry(
          conversationsApi,
          normalizeConversationPath(conversationId),
          signal,
        );
      } catch (error) {
        if (signal.aborted) return;
        const classification = classifyTransferError(error);
        if (!classification.isUnauthorized) {
          const traceId = await resolveErrorTraceId(error);
          onError?.({
            jobId,
            code: ConversationTransferErrorCode.Unknown,
            titles: [title],
            traceId,
          });
          queue.failJob(jobId, ConversationTransferErrorCode.Unknown);
        } else {
          onError?.({
            jobId,
            code: ConversationTransferErrorCode.Unauthorized,
          });
          queue.failJob(jobId, ConversationTransferErrorCode.Unauthorized);
        }
        console.error('Failed to fetch conversation for export', error);
        return;
      }
      if (signal.aborted) return;
      queue.setJobProgress(
        jobId,
        buildTransferProgress({
          kind,
          phase: ConversationTransferPhase.Prepare,
        }),
      );

      try {
        if (mode === ConversationExportMode.WithoutAttachments) {
          /*
           * This mode ships no attachment bytes, so the references have to go
           * too: they stay valid `files/{bucket}/{path}` ids pointing at the
           * exporting user's own bucket, and the import writes them back
           * verbatim, which restores for that user the very attachments the
           * mode excluded ([#8663](https://github.com/epam/ai-dial-chat/issues/8663)).
           */
          const envelope = buildExportEnvelope(
            [stripConversationAttachments(conversation)],
            [],
          );
          const blob = serializeExportEnvelope(envelope);
          triggerBlobDownload(blob, fileName);
          onSuccess?.({ jobId, titles: [title] });
          queue.succeedJob(jobId);
          return;
        }

        const attachmentRefs = collectAttachmentRefs(conversation);
        const {
          entries: zipAttachments,
          anySkipped,
          isUnauthorized,
        } = await fetchAttachments(
          attachmentRefs,
          signal,
          (completed, total) => {
            queue.setJobProgress(
              jobId,
              buildTransferProgress(
                {
                  kind,
                  phase: ConversationTransferPhase.Transfer,
                  completed,
                  total,
                },
                {
                  completed,
                  total,
                  kind: ConversationTransferUnitKind.Attachment,
                },
              ),
            );
          },
        );
        if (signal.aborted) return;
        if (isUnauthorized) {
          onError?.({
            jobId,
            code: ConversationTransferErrorCode.Unauthorized,
          });
          queue.failJob(jobId, ConversationTransferErrorCode.Unauthorized);
          return;
        }
        /* Credits the transfer phase in full for a conversation with no attachments. */
        queue.setJobProgress(
          jobId,
          buildTransferProgress({
            kind,
            phase: ConversationTransferPhase.Transfer,
            completed: attachmentRefs.length,
            total: attachmentRefs.length,
          }),
        );

        const totalBytes = zipAttachments.reduce(
          (total, entry) => total + entry.data.byteLength,
          0,
        );
        if (totalBytes > maxArchiveBytes) {
          onError?.({
            jobId,
            code: ConversationTransferErrorCode.FileTooLarge,
            titles: [title],
          });
          queue.failJob(jobId, ConversationTransferErrorCode.FileTooLarge);
          console.error(
            `Refused to build an export archive of ${totalBytes} bytes: over the ${maxArchiveBytes}-byte limit`,
          );
          return;
        }

        const envelope = buildExportEnvelope([conversation], []);
        const { blob, skippedPaths } = await buildDialArchive(
          envelope,
          zipAttachments,
        );
        // Building awaits the on-demand ZIP engine, so a cancel can land in between.
        if (signal.aborted) return;
        const hasSkippedAttachments = anySkipped || skippedPaths.length > 0;
        if (hasSkippedAttachments) {
          onWarning?.({
            jobId,
            code: ConversationTransferWarningCode.AttachmentSkipped,
          });
        }
        triggerBlobDownload(blob, fileName);
        onSuccess?.({ jobId, titles: [title] });
        /*
         * The archive was still delivered, so this settles at 100% either way;
         * only the status differs, so the row can say the export is incomplete.
         */
        if (hasSkippedAttachments) {
          queue.warnJob(
            jobId,
            ConversationTransferWarningCode.AttachmentSkipped,
          );
        } else {
          queue.succeedJob(jobId);
        }
      } catch (error) {
        if (signal.aborted) return;
        const code = isAllocationFailure(error)
          ? ConversationTransferErrorCode.FileTooLarge
          : ConversationTransferErrorCode.Unknown;
        const traceId = await resolveErrorTraceId(error);
        onError?.({ jobId, code, titles: [title], traceId });
        queue.failJob(jobId, code);
        console.error('Failed to build conversation export archive', error);
      }
    },
    [
      classifyTransferError,
      conversationsApi,
      fetchAttachments,
      maxArchiveBytes,
      normalizeConversationPath,
      onError,
      onSuccess,
      onWarning,
      queue,
      resolveErrorTraceId,
    ],
  );

  const exportSingle = useCallback(
    (
      conversationId: string,
      title: string,
      mode: ConversationExportMode,
    ): Promise<void> => {
      const fileName = buildExportFileName(
        mode === ConversationExportMode.WithoutAttachments
          ? ExportFileNameKind.SingleConversation
          : ExportFileNameKind.SingleConversationWithAttachments,
        EXPORT_APP_NAME,
      );
      const jobId = queue.addJob(
        {
          kind: ConversationTransferSubjectKind.Single,
          title,
        },
        fileName,
      );
      return queue.startJob(jobId, (signal) =>
        runExportSingle(jobId, conversationId, title, mode, fileName, signal),
      );
    },
    [queue, runExportSingle],
  );

  /*
   * Fetches the given conversations one by one, then builds and downloads one
   * JSON v5 envelope. Export-all and export-selected differ only in where the
   * refs come from and in the failure policy, so both run through here.
   */
  const runExportConversations = useCallback(
    async ({
      jobId,
      fileName,
      refs,
      kind,
      failurePolicy,
      signal,
    }: RunExportConversationsParams): Promise<void> => {
      queue.setJobProgress(
        jobId,
        buildTransferProgress({
          kind,
          phase: ConversationTransferPhase.Prepare,
        }),
      );

      const isSkippingFailures =
        failurePolicy === ExportFailurePolicy.SkipFailed;
      const conversations: Conversation[] = [];
      const skippedTitles: string[] = [];
      let skippedNotFoundCount = 0;
      let lastSkippedError: unknown;
      for (const ref of refs) {
        if (signal.aborted) return;
        try {
          const conversation = await fetchConversationWithRetry(
            conversationsApi,
            normalizeConversationPath(ref.id),
            signal,
          );
          conversations.push(conversation);
        } catch (error) {
          if (signal.aborted) return;
          const classification = classifyTransferError(error);
          if (classification.isUnauthorized) {
            onError?.({
              jobId,
              code: ConversationTransferErrorCode.Unauthorized,
            });
            queue.failJob(jobId, ConversationTransferErrorCode.Unauthorized);
            return;
          }
          if (isSkippingFailures) {
            /* Reported once at the end, so many failures never stack many toasts. */
            skippedTitles.push(ref.title);
            lastSkippedError = error;
            if (classification.isNotFound) skippedNotFoundCount += 1;
            console.error(
              'Skipped a conversation during export: it could not be fetched',
              error,
            );
            continue;
          }
          if (classification.isNotFound) {
            const traceId = await resolveErrorTraceId(error);
            onError?.({
              jobId,
              code: ConversationTransferErrorCode.NotFound,
              titles: [ref.title],
              traceId,
            });
            console.error(
              'Skipped a conversation during export-all: not found',
              error,
            );
            continue;
          }
          const traceId = await resolveErrorTraceId(error);
          onError?.({
            jobId,
            code: ConversationTransferErrorCode.Unknown,
            traceId,
          });
          queue.failJob(jobId, ConversationTransferErrorCode.Unknown);
          console.error(
            'Aborted export-all: failed to fetch conversation',
            error,
          );
          return;
        } finally {
          const settledCount = isSkippingFailures
            ? conversations.length + skippedTitles.length
            : conversations.length;
          queue.setJobProgress(
            jobId,
            buildTransferProgress(
              {
                kind,
                phase: ConversationTransferPhase.Transfer,
                completed: settledCount,
                total: refs.length,
              },
              {
                completed: settledCount,
                total: refs.length,
                kind: ConversationTransferUnitKind.Conversation,
              },
            ),
          );
        }
      }
      if (signal.aborted) return;

      /* Nothing could be read, so there is no file to deliver. */
      if (isSkippingFailures && conversations.length === 0) {
        const code =
          skippedNotFoundCount === skippedTitles.length
            ? ConversationTransferErrorCode.NotFound
            : ConversationTransferErrorCode.Unknown;
        const traceId = await resolveErrorTraceId(lastSkippedError);
        onError?.({ jobId, code, traceId });
        queue.failJob(jobId, code);
        return;
      }

      try {
        /*
         * An export of many conversations ships no attachment bytes, so — as
         * with a single without-attachments export — the references go too.
         * Kept, they point at the exporting user's bucket: another user who
         * imports the file gets a 403 on every preview.
         */
        const envelope = buildExportEnvelope(
          conversations.map(stripConversationAttachments),
          [],
        );
        const blob = serializeExportEnvelope(envelope);
        const hasSkippedConversations = skippedTitles.length > 0;
        if (hasSkippedConversations) {
          onWarning?.({
            jobId,
            code: ConversationTransferWarningCode.ConversationSkipped,
            names: skippedTitles,
          });
        }
        triggerBlobDownload(blob, fileName);
        onSuccess?.(
          kind === ConversationTransferKind.ExportSelected
            ? { jobId, count: conversations.length }
            : { jobId },
        );
        /* The file was still delivered, so the job settles at 100% either way; only the status says it is incomplete. */
        if (hasSkippedConversations) {
          queue.warnJob(
            jobId,
            ConversationTransferWarningCode.ConversationSkipped,
            skippedTitles,
          );
        } else {
          queue.succeedJob(jobId);
        }
      } catch (error) {
        const code = isAllocationFailure(error)
          ? ConversationTransferErrorCode.FileTooLarge
          : ConversationTransferErrorCode.Unknown;
        const traceId = await resolveErrorTraceId(error);
        onError?.({ jobId, code, traceId });
        queue.failJob(jobId, code);
        console.error('Failed to build export archive', error);
      }
    },
    [
      classifyTransferError,
      conversationsApi,
      normalizeConversationPath,
      onError,
      onSuccess,
      onWarning,
      queue,
      resolveErrorTraceId,
    ],
  );

  const runExportAll = useCallback(
    async (
      jobId: string,
      fileName: string,
      signal: AbortSignal,
    ): Promise<void> => {
      const kind = ConversationTransferKind.ExportAll;
      const conversationRefs: Array<{ id: string; title: string }> = [];
      let nextToken: string | undefined;
      do {
        if (signal.aborted) return;
        let page: {
          items: ConversationListItemDto[];
          nextToken?: string;
        };
        try {
          page = await conversationsApi.listConversations(
            { nextToken },
            { signal },
          );
        } catch (error) {
          if (signal.aborted) return;
          const classification = classifyTransferError(error);
          if (!classification.isUnauthorized) {
            const traceId = await resolveErrorTraceId(error);
            onError?.({
              jobId,
              code: ConversationTransferErrorCode.Unknown,
              traceId,
            });
            queue.failJob(jobId, ConversationTransferErrorCode.Unknown);
          } else {
            onError?.({
              jobId,
              code: ConversationTransferErrorCode.Unauthorized,
            });
            queue.failJob(jobId, ConversationTransferErrorCode.Unauthorized);
          }
          console.error('Failed to list conversations for export', error);
          return;
        }
        conversationRefs.push(
          ...page.items
            .filter(isOwnConversation)
            .map((item) => ({ id: item.id, title: item.title })),
        );
        nextToken = page.nextToken;
      } while (nextToken);
      await runExportConversations({
        jobId,
        fileName,
        refs: conversationRefs,
        kind,
        failurePolicy: ExportFailurePolicy.AbortOnError,
        signal,
      });
    },
    [
      classifyTransferError,
      conversationsApi,
      onError,
      queue,
      resolveErrorTraceId,
      runExportConversations,
    ],
  );

  const exportAll = useCallback((): Promise<void> => {
    const fileName = buildExportFileName(
      ExportFileNameKind.AllConversationsHistory,
      EXPORT_APP_NAME,
    );
    const jobId = queue.addJob(
      { kind: ConversationTransferSubjectKind.All },
      fileName,
    );
    return queue.startJob(jobId, (signal) =>
      runExportAll(jobId, fileName, signal),
    );
  }, [queue, runExportAll]);

  const exportSelected = useCallback(
    (refs: ExportConversationRef[]): Promise<void> => {
      if (refs.length === 0) return Promise.resolve();
      const fileName = buildExportFileName(
        ExportFileNameKind.SelectedConversations,
        EXPORT_APP_NAME,
      );
      const jobId = queue.addJob(
        { kind: ConversationTransferSubjectKind.Selected, count: refs.length },
        fileName,
      );
      return queue.startJob(jobId, (signal) =>
        runExportConversations({
          jobId,
          fileName,
          refs,
          kind: ConversationTransferKind.ExportSelected,
          failurePolicy: ExportFailurePolicy.SkipFailed,
          signal,
        }),
      );
    },
    [queue, runExportConversations],
  );

  return {
    jobs: queue.jobs,
    exportSingle,
    exportAll,
    exportSelected,
    cancelJob: queue.cancelJob,
    dismissJob: queue.dismissJob,
    retryJob: queue.retryJob,
    dismissAll: queue.dismissAll,
  };
};
