import { formatFileSize } from '@epam/ai-dial-chat-shared';
import {
  SkillFileCandidateKind,
  SkillFileValidationStatus,
  type SkillFileBatchError,
  type SkillFileUploadCandidate,
  type SkillFileValidationResult,
} from '@epam/ai-dial-skill-editor';
import {
  isValidSkillRelativePath,
  parseSkillManifest,
  SKILL_FILE_UPLOAD_MAX_BYTES,
  SKILL_MANIFEST_FILE,
  SKILL_UPLOAD_MAX_TOTAL_BYTES,
} from './skill';

/** A recognized, structurally valid manifest candidate from a staged batch. */
export interface SkillManifestImportCandidate {
  /** The `SkillFileUploadCandidate.id` this manifest came from. */
  candidateId: string;
  /** The imported manifest's `name` field. */
  name: string;
  /** The imported manifest's `description` field. */
  description: string;
  /** The imported manifest's full parsed frontmatter, including unknown fields. */
  frontmatter: Record<string, unknown>;
  /** The imported manifest's instructions body. */
  instructions: string;
}

/** Localized messages the batch validator needs, resolved by the caller. */
export interface SkillFileBatchValidationMessages {
  /** Shown when a required field (e.g. a candidate's path) is empty. */
  required: string;
  /** Shown when a candidate's path collides with a reserved entry name. */
  pathReserved: string;
  /** Shown when a candidate's path fails DIAL's relative-path rules. */
  pathInvalid: string;
  /** Shown when a candidate's path duplicates another candidate or an existing file. */
  pathDuplicate: string;
  /** Shown when a candidate exceeds the per-file size limit; receives the formatted limit. */
  fileTooLarge: (maxSize: string) => string;
  /** Shown when a root-level `SKILL.md`-like path has the wrong casing. */
  manifestCasingInvalid: string;
  /** Shown when the batch stages more than one root `SKILL.md`. */
  manifestDuplicate: string;
  /** Shown when a root `SKILL.md`'s bytes are not valid UTF-8. */
  manifestInvalidUtf8: string;
  /** Shown when a root `SKILL.md`'s frontmatter is missing or missing `name`/`description`. */
  manifestInvalidFrontmatter: string;
  /** Shown when the batch's projected total package size exceeds the limit. */
  totalSizeExceeded: string;
  /** Shown when the batch's projected total file count exceeds the limit. */
  totalCountExceeded: string;
}

/** Snapshot of editor state the batch validator projects new totals against. */
export interface SkillFileBatchValidationContext {
  /** Maximum total files including SKILL.md. When omitted, the server checks the count. */
  maxFiles?: number;
  /** Maximum bytes per file, including the manifest. Defaults to 1 MiB. */
  maxFileBytes?: number;
  /** Maximum total bytes, including the manifest. Defaults to 16 MiB. */
  maxTotalBytes?: number;
  /** Paths already present in the editor's supporting-file tree. */
  existingPaths: string[];
  /** Sum of the bytes already held for existing supporting files. */
  existingTotalBytes: number;
  /** Bytes held for each existing supporting file, keyed by path; a replacing upload frees its target's share. Defaults to none. */
  existingFileBytes?: ReadonlyMap<string, number>;
  /** Paths of the folders in the tree; a file can never take one over, so a candidate at such a path is a duplicate. Defaults to none. */
  existingFolderPaths?: string[];
  /** UTF-8 byte length of the currently generated/loaded root `SKILL.md`. */
  manifestByteLength: number;
  /** Localized messages. */
  messages: SkillFileBatchValidationMessages;
}

/** Result of validating a whole staged batch. */
export interface SkillFileBatchValidationOutcome {
  /** One result per candidate, in the same order as the input. */
  results: SkillFileValidationResult[];
  /** Batch-level errors (projected total size/count, multiple manifests). */
  batchErrors: SkillFileBatchError[];
  /** The single accepted manifest import, when the batch has exactly one valid `SKILL.md`. */
  manifestCandidate?: SkillManifestImportCandidate;
}

/**
 * Validates a whole staged upload batch against per-file limits, path
 * safety, in-batch/against-existing duplicates, and projected total
 * size/count — mirroring the BFF's authoritative `SkillsPackageService`
 * limits for immediate feedback (the server remains the final gate). Reads
 * each candidate's bytes only where required (the root `SKILL.md` manifest,
 * to decode and parse its frontmatter) — never for an ordinary supporting
 * file, whose size is checked via `File.size` alone.
 */
export const validateSkillFileBatch = async (
  candidates: SkillFileUploadCandidate[],
  context: SkillFileBatchValidationContext,
): Promise<SkillFileBatchValidationOutcome> => {
  const {
    existingPaths,
    existingTotalBytes,
    existingFileBytes,
    existingFolderPaths,
    manifestByteLength,
    maxFileBytes = SKILL_FILE_UPLOAD_MAX_BYTES,
    maxTotalBytes = SKILL_UPLOAD_MAX_TOTAL_BYTES,
    messages,
  } = context;
  const results: SkillFileValidationResult[] = [];
  const batchErrors: SkillFileBatchError[] = [];
  const existingPathSet = new Set(existingPaths);
  const existingFolderPathSet = new Set(existingFolderPaths);

  /*
   * Count occurrences of each supporting-file path up front, so every
   * candidate sharing a duplicated path is marked invalid — not just the
   * second (and later) occurrences.
   */
  const pathOccurrences = new Map<string, number>();
  for (const { path } of candidates) {
    if (path === SKILL_MANIFEST_FILE) continue;
    pathOccurrences.set(path, (pathOccurrences.get(path) ?? 0) + 1);
  }

  let stagedSupportingBytes = 0;
  let replacedExistingBytes = 0;
  const countedSupportingPaths = new Set<string>();
  let manifestCandidate: SkillManifestImportCandidate | undefined;
  let manifestFileSize = manifestByteLength;
  let manifestCandidateCount = 0;

  for (const candidate of candidates) {
    const { id, file, path } = candidate;
    /* The user chose to overwrite this existing file, so its path is not a clash. */
    const isReplacing =
      candidate.replacesExisting === true && existingPathSet.has(path);
    let error: string | undefined;
    let kind = SkillFileCandidateKind.SupportingFile;

    const isRootManifestCasingVariant =
      path.toLowerCase() === SKILL_MANIFEST_FILE.toLowerCase() &&
      path !== SKILL_MANIFEST_FILE;

    if (isRootManifestCasingVariant) {
      error = messages.manifestCasingInvalid;
    } else if (path === SKILL_MANIFEST_FILE) {
      kind = SkillFileCandidateKind.Manifest;
      manifestCandidateCount += 1;
      if (file.size > maxFileBytes) {
        error = messages.fileTooLarge(formatFileSize(maxFileBytes));
      } else {
        try {
          const text = await file.text();
          if (text.includes('�')) {
            error = messages.manifestInvalidUtf8;
          } else {
            const { frontmatter, instructions } = parseSkillManifest(text);
            const name =
              typeof frontmatter.name === 'string' ? frontmatter.name : '';
            const description =
              typeof frontmatter.description === 'string'
                ? frontmatter.description
                : '';
            if (!name.trim() || !description.trim()) {
              error = messages.manifestInvalidFrontmatter;
            } else if (manifestCandidateCount === 1) {
              manifestCandidate = {
                candidateId: id,
                name,
                description,
                frontmatter,
                instructions,
              };
              manifestFileSize = file.size;
            }
          }
        } catch {
          error = messages.manifestInvalidFrontmatter;
        }
      }
    } else if (!path) {
      error = messages.required;
    } else if (!isValidSkillRelativePath(path)) {
      error = messages.pathInvalid;
    } else if (
      (existingPathSet.has(path) && !isReplacing) ||
      existingFolderPathSet.has(path) ||
      (pathOccurrences.get(path) ?? 0) > 1
    ) {
      error = messages.pathDuplicate;
    } else if (file.size > maxFileBytes) {
      error = messages.fileTooLarge(formatFileSize(maxFileBytes));
    }

    if (!error && kind === SkillFileCandidateKind.SupportingFile) {
      countedSupportingPaths.add(path);
      stagedSupportingBytes += file.size;
      if (isReplacing) {
        replacedExistingBytes += existingFileBytes?.get(path) ?? 0;
      }
    }

    results.push({
      candidateId: id,
      status: error
        ? SkillFileValidationStatus.Invalid
        : SkillFileValidationStatus.Valid,
      kind,
      error,
    });
  }

  if (manifestCandidateCount > 1) {
    batchErrors.push({ message: messages.manifestDuplicate });
    manifestCandidate = undefined;
    manifestFileSize = manifestByteLength;
    for (const result of results) {
      if (result.kind === SkillFileCandidateKind.Manifest && !result.error) {
        result.status = SkillFileValidationStatus.Invalid;
        result.error = messages.manifestDuplicate;
      }
    }
  }

  const projectedTotalBytes =
    existingTotalBytes -
    replacedExistingBytes +
    stagedSupportingBytes +
    manifestFileSize;
  if (projectedTotalBytes > maxTotalBytes) {
    batchErrors.push({ message: messages.totalSizeExceeded });
  }

  // A replaced path is already one of the existing files, so it is counted once.
  const projectedTotalFiles =
    new Set([...existingPathSet, ...countedSupportingPaths]).size + 1;
  if (
    context.maxFiles !== undefined &&
    projectedTotalFiles > context.maxFiles
  ) {
    batchErrors.push({ message: messages.totalCountExceeded });
  }

  return { results, batchErrors, manifestCandidate };
};
