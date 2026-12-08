import type { SkillUploadResponseDto } from '@epam/ai-dial-chat-api-client';
import type {
  SkillEditorErrors,
  SkillEditorValues,
  SkillFileTreeNode,
} from '@epam/ai-dial-skill-editor';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { useCallback, useMemo, useRef, useState } from 'react';
import { getApiErrorDetails, getApiErrorStatus } from '../api-error/api-error';
import {
  ResourceSaveError,
  type ResourceSaveAdapter,
} from '../catalog/resource-save-adapter';
import { createOrgUnitWriter } from '../catalog/resource-save-adapters';
import type { ResourceSavePublishClient } from '../catalog/resource-save-adapters';
import {
  buildSkillFilesPayload,
  buildSkillManifestForSubmit,
  getSkillFieldLengthViolations,
  isValidSkillRelativePath,
  normalizeSkillName,
  SKILL_TEXT_FIELD_MAX_LENGTHS,
  startsWithFrontmatterBlock,
  type SkillTextField,
} from './skill';
import type { SkillFileContent } from './skill-file-preview';
import { SkillEditorSubmitPhase } from './types/skill-editor-submit';

/*
 * Fingerprints the in-memory package (form values, supporting-file paths, and
 * how often each file's bytes were replaced in place) so
 * a retried submission after a 503 resubmits the exact same request payload
 * rather than re-deriving it from (possibly since-edited) current form state.
 */
const fingerprintAttempt = (
  values: SkillEditorValues,
  files: SkillFileTreeNode[],
  contentRevisions: Readonly<Record<string, number>>,
): string =>
  JSON.stringify({
    values,
    files: [...files].sort((a, b) => a.path.localeCompare(b.path)),
    contentRevisions: Object.entries(contentRevisions).sort(([a], [b]) =>
      a.localeCompare(b),
    ),
  });

const NO_CONTENT_REVISIONS: Readonly<Record<string, number>> = {};

interface LastAttempt {
  fingerprint: string;
  bucket: string;
  path: string;
  skillManifest: string;
  filePaths: string[];
  files: Blob[];
}

/** Already-configured DIAL Core write operations `useSkillEditorSubmit` needs. */
export interface SkillEditorSubmitClient {
  /** Creates a new skill. */
  createSkill: (
    bucket: string,
    path: string,
    skillManifest: string,
    filePaths: string[],
    files: Blob[],
  ) => Promise<SkillUploadResponseDto>;
  /** Updates an existing skill, sending `ifMatch` as the concurrency guard. */
  updateSkill: (
    bucket: string,
    path: string,
    skillManifest: string,
    filePaths: string[],
    files: Blob[],
    ifMatch: string,
  ) => Promise<SkillUploadResponseDto>;
  /** Moves one of the caller's skills into `folderPath` (plain text, `''` for the root); needed by the Save panel flow. */
  moveSkill?: (path: string, folderPath: string) => Promise<{ id: string }>;
}

/** Localized messages `useSkillEditorSubmit` needs. */
export interface SkillEditorSubmitMessages {
  /** Shown when a required field is empty. */
  required: string;
  /** Shown when a name, description or instructions value exceeds its length limit, given that limit. */
  tooLong: (maxLength: number) => string;
  /**
   * Shown when the Instructions value opens with its own YAML frontmatter
   * block — pasting a whole `SKILL.md` in there would otherwise produce a
   * manifest with two frontmatter blocks.
   */
  instructionsFrontmatter: string;
  /** Shown when the normalized skill name fails DIAL's naming rules. */
  nameInvalid: string;
  /** Shown when the skill name already exists (409 in create mode; edit mode never renames, so a 409 there takes the generic save error), or defensively on an unreachable create-mode 412. */
  nameConflict: string;
  /** Shown when the submitted package exceeds the server's size limit (413). */
  archiveTooLarge: string;
  /** Shown when the backend is temporarily unavailable (503). */
  serviceUnavailable: string;
  /** Fallback shown for a 400 whose response body carries no message. */
  pathInvalid: string;
  /** Generic fallback shown for any other error status. */
  saveError: string;
  /** Notification title on a successful create. */
  saveSuccessTitle: string;
  /** Notification message on a successful create, given the created name. */
  createSuccess: (name: string) => string;
  /** Notification title on a successful update. */
  updateSuccessTitle: string;
  /** Notification message on a successful update, given the skill's name. */
  updateSuccess: (name: string) => string;
  /** Shown when a save hits a stale-ETag conflict (412) in edit mode. */
  conflictMessage: string;
}

/** A host notification `useSkillEditorSubmit` asks to be shown. */
export interface SkillEditorSubmitNotification {
  /** Notification style. */
  variant: NotificationVariant;
  /** Optional heading. */
  title?: string;
  /** Body text. */
  message: string;
  /** W3C trace ID, when the triggering error carried one. */
  requestId?: string;
}

/** Parameters accepted by {@link useSkillEditorSubmit}. */
export interface UseSkillEditorSubmitParams {
  /** DIAL Core bucket the skill is saved to. */
  bucket: string | undefined;
  /** Whether the form is editing an existing skill rather than creating a new one. */
  isEditMode: boolean;
  /** The editor's current supporting-file tree. */
  files: SkillFileTreeNode[];
  /** In-memory bytes for every supporting file, keyed by relative path. */
  filesContentRef: React.MutableRefObject<Map<string, SkillFileContent>>;
  /** `useSkillFileActions`'s `contentRevisions`; a replaced file's new bytes must not reuse a cached retry payload. Defaults to none. */
  contentRevisions?: Readonly<Record<string, number>>;
  /** The loaded (or imported) manifest's full parsed frontmatter. */
  frontmatterRef: React.MutableRefObject<Record<string, unknown>>;
  /** The path the currently loaded edit-mode state belongs to. */
  loadedPathRef: React.MutableRefObject<string | undefined>;
  /** The concurrency ETag from the load, sent back as `If-Match` on save. */
  etagRef: React.MutableRefObject<string | undefined>;
  /** Where to navigate on a successful save. */
  returnUrl: string;
  /** Resolves the destination after creation from the normalized skill path. Defaults to `returnUrl`. */
  getCreateReturnUrl?: (path: string) => string;
  /** Refetches the host's skill listing after a successful save. */
  refetchSkills: () => Promise<void>;
  /** Already-configured create/update operations. */
  client: SkillEditorSubmitClient;
  /** Client whose `copyCatalogEntityToOrgUnit` the direct write into an org unit calls; without it the Save panel offers no direct write for skills. */
  publishClient?: ResourceSavePublishClient;
  /** Localized messages, resolved by the host. */
  messages: SkillEditorSubmitMessages;
  /** Called with `returnUrl` after a successful save. */
  onNavigate: (url: string) => void;
  /** Called to surface a host notification (success toast or unexpected-error toast). */
  onNotify: (notification: SkillEditorSubmitNotification) => void;
  /**
   * Hands a validated submit to the host's Save panel instead of writing it:
   * the adapter creates the skill in the chosen folder, or saves it in place
   * and moves it. Its failures carry already-translated messages. The hook
   * then shows no notification and does not navigate; the panel owns both.
   */
  onSaveRequest?: (
    adapter: ResourceSaveAdapter,
    values: SkillEditorValues,
  ) => void;
}

/** Return value of {@link useSkillEditorSubmit}. */
export interface UseSkillEditorSubmitResult {
  /** Current submit-phase. */
  phase: SkillEditorSubmitPhase;
  /** Inline field validation errors. */
  errors: SkillEditorErrors;
  /** General submit-time error, distinct from a stale-edit `conflict`. */
  submitError: string | undefined;
  /** Whether `submitError` was caused by something a plain re-send can clear, rather than by the submission itself. */
  isSubmitErrorRetryable: boolean;
  /** Re-submits the values of the attempt that produced `submitError`. No-op before the first submit. */
  retrySubmit: () => void;
  /** Present when the last save hit a stale-ETag conflict. */
  conflict: { message: string } | undefined;
  /** Clears `conflict`, e.g. once the host has reloaded the latest skill. */
  clearConflict: () => void;
  /** Validates and submits the given form values. */
  handleSubmit: (values: SkillEditorValues) => Promise<void>;
  /**
   * Re-runs the Instructions frontmatter check against the editor's current
   * values, so a pasted `SKILL.md` is flagged as the text lands rather than
   * only on submit. Pass as the editor's `onValuesChange`.
   */
  handleValuesChange: (values: SkillEditorValues) => void;
}

/**
 * Owns the Skill Editor's create/edit submission flow: field validation,
 * building and (in edit mode) merging the `SKILL.md` manifest, calling
 * `client.createSkill`/`client.updateSkill`, and mapping the resulting
 * success/error/conflict outcomes to presentable state.
 */
export const useSkillEditorSubmit = ({
  bucket,
  isEditMode,
  files,
  filesContentRef,
  contentRevisions = NO_CONTENT_REVISIONS,
  frontmatterRef,
  loadedPathRef,
  etagRef,
  returnUrl,
  getCreateReturnUrl,
  refetchSkills,
  client,
  publishClient,
  messages,
  onNavigate,
  onNotify,
  onSaveRequest,
}: UseSkillEditorSubmitParams): UseSkillEditorSubmitResult => {
  const [errors, setErrors] = useState<SkillEditorErrors>({});
  const [submitError, setSubmitError] = useState<string | undefined>();
  const [isSubmitErrorRetryable, setIsSubmitErrorRetryable] = useState(false);
  const [conflict, setConflict] = useState<{ message: string } | undefined>();
  const [phase, setPhase] = useState(SkillEditorSubmitPhase.Idle);
  const lastAttemptRef = useRef<LastAttempt | null>(null);
  const lastValuesRef = useRef<SkillEditorValues | null>(null);

  const applyUploadErrorStatus = useCallback(
    async (err: unknown, isEdit = false) => {
      /* Edit mode never renames (the Name is read-only), so a 409 there cannot be a name conflict and takes the generic save error. */
      const rawStatus = getApiErrorStatus(err);
      const status = isEdit && rawStatus === 409 ? undefined : rawStatus;
      switch (status) {
        case 409:
          setErrors({ name: messages.nameConflict });
          return;
        case 412:
          /*
           * In edit mode this is a genuine stale-edit conflict, handled
           * separately by `handleSubmit` before this function is ever
           * called. In create mode it is unreachable (create never sends
           * `If-Match`) — treated defensively the same as `409` should it
           * ever occur, which would indicate an unexpected upstream change.
           */
          setErrors({ name: messages.nameConflict });
          return;
        case 413:
          setSubmitError(messages.archiveTooLarge);
          return;
        case 503:
          /*
           * Nothing about the submission was wrong, so the message is only
           * half the answer — the form still holds everything needed to send
           * it again, and the caller is offered a retry rather than being
           * left to find the Save button again.
           */
          setSubmitError(messages.serviceUnavailable);
          setIsSubmitErrorRetryable(true);
          return;
        case 400: {
          /*
           * A 400 has no single fixed cause (bad archive, rejected manifest
           * field, upstream request-shape issue, ...) — show the BFF's own
           * message (which now forwards DIAL Core's `upstreamMessage`)
           * instead of a fixed, potentially misleading guess.
           */
          const { message } = await getApiErrorDetails(err);
          setSubmitError(message ?? messages.pathInvalid);
          return;
        }
        default: {
          const { traceId } = await getApiErrorDetails(err);
          setSubmitError(messages.saveError);
          onNotify({
            variant: NotificationVariant.Error,
            message: messages.saveError,
            requestId: traceId,
          });
        }
      }
    },
    [messages, onNotify],
  );

  const handleSubmitCreate = useCallback(
    async (values: SkillEditorValues) => {
      const normalizedName = normalizeSkillName(values.name);
      if (!normalizedName || !isValidSkillRelativePath(normalizedName)) {
        setErrors({ name: messages.nameInvalid });
        return;
      }

      const fingerprint = fingerprintAttempt(values, files, contentRevisions);
      const cached = lastAttemptRef.current;
      const canReuse = cached != null && cached.fingerprint === fingerprint;

      const path = normalizedName;
      let skillManifest: string;
      let filePaths: string[];
      let fileBlobs: Blob[];
      if (canReuse) {
        ({ skillManifest, filePaths, files: fileBlobs } = cached);
      } else {
        /*
         * A dropped SKILL.md's unknown frontmatter fields (e.g. `version`)
         * are preserved by merging into the imported frontmatter object
         * rather than always building a fresh one — `frontmatterRef` stays
         * `{}` unless a manifest was imported in this create session.
         */
        skillManifest = buildSkillManifestForSubmit(
          frontmatterRef.current,
          normalizedName,
          values.description,
          values.instructions,
        );
        ({ filePaths, files: fileBlobs } = buildSkillFilesPayload(
          files,
          filesContentRef.current,
        ));
      }

      setPhase(SkillEditorSubmitPhase.Submitting);
      lastAttemptRef.current = {
        fingerprint,
        bucket: bucket as string,
        path,
        skillManifest,
        filePaths,
        files: fileBlobs,
      };

      try {
        await client.createSkill(
          bucket as string,
          path,
          skillManifest,
          filePaths,
          fileBlobs,
        );
        await refetchSkills();

        setPhase(SkillEditorSubmitPhase.Success);
        onNotify({
          variant: NotificationVariant.Success,
          title: messages.saveSuccessTitle,
          message: messages.createSuccess(normalizedName),
        });
        onNavigate(getCreateReturnUrl?.(path) ?? returnUrl);
      } catch (err) {
        setPhase(SkillEditorSubmitPhase.Failure);
        await applyUploadErrorStatus(err);
      }
    },
    [
      bucket,
      files,
      filesContentRef,
      contentRevisions,
      frontmatterRef,
      messages,
      client,
      onNotify,
      onNavigate,
      returnUrl,
      getCreateReturnUrl,
      refetchSkills,
      applyUploadErrorStatus,
    ],
  );

  const handleSubmitEdit = useCallback(
    async (values: SkillEditorValues) => {
      const path = loadedPathRef.current;
      const etag = etagRef.current;
      if (!path || !etag) {
        setSubmitError(messages.saveError);
        return;
      }

      const skillManifest = buildSkillManifestForSubmit(
        frontmatterRef.current,
        values.name,
        values.description,
        values.instructions,
      );
      const { filePaths, files: fileBlobs } = buildSkillFilesPayload(
        files,
        filesContentRef.current,
      );

      setPhase(SkillEditorSubmitPhase.Submitting);
      try {
        const result = await client.updateSkill(
          bucket as string,
          path,
          skillManifest,
          filePaths,
          fileBlobs,
          etag,
        );
        etagRef.current = result.etag ?? etag;
        await refetchSkills();

        setPhase(SkillEditorSubmitPhase.Success);
        onNotify({
          variant: NotificationVariant.Success,
          title: messages.updateSuccessTitle,
          message: messages.updateSuccess(values.name),
        });
        onNavigate(returnUrl);
      } catch (err) {
        setPhase(SkillEditorSubmitPhase.Failure);
        const status = getApiErrorStatus(err);
        if (status === 412) {
          setConflict({ message: messages.conflictMessage });
          return;
        }
        await applyUploadErrorStatus(err, true);
      }
    },
    [
      bucket,
      files,
      filesContentRef,
      frontmatterRef,
      loadedPathRef,
      etagRef,
      messages,
      client,
      onNotify,
      onNavigate,
      returnUrl,
      refetchSkills,
      applyUploadErrorStatus,
    ],
  );

  /* The panel shows a failed write as text, so every status becomes the message the inline flow would show. */
  const toSaveError = useCallback(
    async (err: unknown, isEdit: boolean): Promise<ResourceSaveError> => {
      const status = getApiErrorStatus(err);
      if (status === 412 && isEdit) {
        setConflict({ message: messages.conflictMessage });
        return new ResourceSaveError(messages.conflictMessage);
      }
      if (status === 409 || status === 412) {
        return new ResourceSaveError(messages.nameConflict);
      }
      if (status === 413)
        return new ResourceSaveError(messages.archiveTooLarge);
      if (status === 503) {
        return new ResourceSaveError(messages.serviceUnavailable);
      }
      if (status === 400) {
        const { message } = await getApiErrorDetails(err);
        return new ResourceSaveError(message ?? messages.pathInvalid);
      }
      return new ResourceSaveError(messages.saveError);
    },
    [messages],
  );

  const orgUnitWriter = useMemo(
    () => createOrgUnitWriter(publishClient, 'skill'),
    [publishClient],
  );

  const buildPanelAdapter = useCallback(
    (values: SkillEditorValues): ResourceSaveAdapter | undefined => {
      const skillBucket = bucket as string;
      const { filePaths, files: fileBlobs } = buildSkillFilesPayload(
        files,
        filesContentRef.current,
      );
      if (!isEditMode) {
        const normalizedName = normalizeSkillName(values.name);
        if (!normalizedName || !isValidSkillRelativePath(normalizedName)) {
          setErrors({ name: messages.nameInvalid });
          return undefined;
        }
        const skillManifest = buildSkillManifestForSubmit(
          frontmatterRef.current,
          normalizedName,
          values.description,
          values.instructions,
        );
        return {
          publishEntityType: 'skill',
          isVersioned: false,
          createIn: async (folderPath) => {
            const path = [...folderPath, normalizedName].join('/');
            try {
              await client.createSkill(
                skillBucket,
                path,
                skillManifest,
                filePaths,
                fileBlobs,
              );
            } catch (err) {
              throw await toSaveError(err, false);
            }
            await refetchSkills().catch(() => undefined);
            return { id: `skills/${skillBucket}/${path}` };
          },
          ...orgUnitWriter,
        };
      }

      const path = loadedPathRef.current;
      const etag = etagRef.current;
      if (!path || !etag) {
        setSubmitError(messages.saveError);
        return undefined;
      }
      const skillManifest = buildSkillManifestForSubmit(
        frontmatterRef.current,
        values.name,
        values.description,
        values.instructions,
      );
      return {
        publishEntityType: 'skill',
        isVersioned: false,
        saveInPlace: async () => {
          try {
            const result = await client.updateSkill(
              skillBucket,
              path,
              skillManifest,
              filePaths,
              fileBlobs,
              etagRef.current ?? etag,
            );
            etagRef.current = result.etag ?? etag;
          } catch (err) {
            throw await toSaveError(err, true);
          }
          await refetchSkills().catch(() => undefined);
          return { id: `skills/${skillBucket}/${path}` };
        },
        move: async (_id, folderPath) => {
          if (!client.moveSkill) {
            throw new ResourceSaveError(messages.saveError);
          }
          try {
            return await client.moveSkill(path, folderPath.join('/'));
          } catch (err) {
            throw await toSaveError(err, false);
          }
        },
        ...orgUnitWriter,
      };
    },
    [
      bucket,
      client,
      orgUnitWriter,
      etagRef,
      files,
      filesContentRef,
      frontmatterRef,
      isEditMode,
      loadedPathRef,
      messages,
      refetchSkills,
      toSaveError,
    ],
  );

  const handleValuesChange = useCallback(
    (values: SkillEditorValues) => {
      const hasFrontmatter = startsWithFrontmatterBlock(values.instructions);
      const violations = getSkillFieldLengthViolations(values);
      setErrors((prev) => {
        /*
         * Touch only the messages these live checks own (too long, and the
         * instructions frontmatter one): a required-field or any other
         * host-set message must survive until the next submit.
         */
        const next = { ...prev };
        for (const field of Object.keys(
          SKILL_TEXT_FIELD_MAX_LENGTHS,
        ) as SkillTextField[]) {
          const tooLongMessage = messages.tooLong(
            SKILL_TEXT_FIELD_MAX_LENGTHS[field],
          );
          if (violations[field]) {
            next[field] = tooLongMessage;
          } else if (next[field] === tooLongMessage) {
            delete next[field];
          }
        }
        if (!violations.instructions) {
          const isShowing =
            next.instructions === messages.instructionsFrontmatter;
          if (hasFrontmatter && !isShowing) {
            next.instructions = messages.instructionsFrontmatter;
          } else if (!hasFrontmatter && isShowing) {
            delete next.instructions;
          }
        }
        const isUnchanged =
          Object.keys(next).length === Object.keys(prev).length &&
          (Object.keys(next) as (keyof SkillEditorErrors)[]).every(
            (key) => next[key] === prev[key],
          );
        return isUnchanged ? prev : next;
      });
    },
    [messages],
  );

  const handleSubmit = useCallback(
    async (values: SkillEditorValues) => {
      if (phase === SkillEditorSubmitPhase.Submitting || !bucket) return;

      const nextErrors: SkillEditorErrors = {};
      if (!values.name.trim()) nextErrors.name = messages.required;
      if (!values.description.trim()) {
        nextErrors.description = messages.required;
      }
      if (!values.instructions.trim()) {
        nextErrors.instructions = messages.required;
      } else if (startsWithFrontmatterBlock(values.instructions)) {
        /*
         * The required-field check above takes precedence, so the field never
         * renders two messages at once. This guard is deliberately kept here
         * as well as on the live `handleValuesChange` path: a value that
         * never passed through the change callback (a host that omits
         * `onValuesChange`, or a skill loaded already carrying a second
         * block) must still be unable to reach `buildSkillManifestForSubmit`.
         */
        nextErrors.instructions = messages.instructionsFrontmatter;
      }
      const violations = getSkillFieldLengthViolations(values);
      for (const field of Object.keys(violations) as SkillTextField[]) {
        nextErrors[field] ??= messages.tooLong(
          SKILL_TEXT_FIELD_MAX_LENGTHS[field],
        );
      }
      if (Object.keys(nextErrors).length > 0) {
        setErrors(nextErrors);
        return;
      }

      setErrors({});
      setSubmitError(undefined);
      setIsSubmitErrorRetryable(false);
      setConflict(undefined);
      lastValuesRef.current = values;

      if (onSaveRequest) {
        const adapter = buildPanelAdapter(values);
        if (adapter) onSaveRequest(adapter, values);
        return;
      }

      if (isEditMode) {
        await handleSubmitEdit(values);
      } else {
        await handleSubmitCreate(values);
      }
    },
    [
      phase,
      bucket,
      messages,
      isEditMode,
      onSaveRequest,
      buildPanelAdapter,
      handleSubmitEdit,
      handleSubmitCreate,
    ],
  );

  /*
   * Re-submits the values the failed attempt carried. `handleSubmit`
   * fingerprints them and reuses the payload it already built, so a retry
   * costs no rebuild of the manifest or the file blobs.
   */
  const retrySubmit = useCallback(() => {
    const values = lastValuesRef.current;
    if (values == null) return;
    void handleSubmit(values);
  }, [handleSubmit]);

  return {
    phase,
    errors,
    submitError,
    isSubmitErrorRetryable,
    retrySubmit,
    conflict,
    clearConflict: () => setConflict(undefined),
    handleSubmit,
    handleValuesChange,
  };
};
