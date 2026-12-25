import { FileDndOverlay, AttachmentCard } from '@epam/ai-dial-attachment-input';
import {
  BuilderFormActionsOrder,
  BuilderFormContainer,
} from '@epam/ai-dial-builder-form';
import {
  buildCssVars,
  MARKDOWN_EDITOR_MAX_HEIGHT_CLASS_NAME,
  MARKDOWN_EDITOR_PREVIEW_LIST_CLASS_NAME,
  mergeClasses,
  RequestStatus,
  TextRefinementField,
  useAvailableHeightCap,
  useTextRefinement,
} from '@epam/ai-dial-chat-shared';
import {
  CaptionText,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ErrorText,
  FileDropzone,
  Input,
  Label,
  Spinner,
  LiveRegion,
  LiveRegionElement,
  LiveRegionPoliteness,
} from '@epam/ai-dial-ui-kit';
import { LazyMarkdownEditor } from '@epam/ai-dial-ui-kit/editors';
import { IconArrowNarrowLeft } from '@tabler/icons-react';
/*
 * Only needed once `LazyMarkdownEditor` renders. Importing it here, rather
 * than from the host's entry point, keeps this vendor CSS out of the initial
 * page load — it loads with this module, i.e. with the route-lazy page.
 */
import '@uiw/react-markdown-preview/markdown.css';
import '@uiw/react-md-editor/markdown-editor.css';
import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FC,
  type MouseEvent,
} from 'react';
import { useFileDropSurface } from '../../hooks/useFileDropSurface';
import type { ProjectCreateFormProps } from '../../models/project-create-form-props';
import { ContextFileRejection } from '../../types/context-file-rejection';
import {
  checkContextFiles,
  findInvalidContentFiles,
  findRejectedContextFile,
  type RejectedContextFile,
} from '../../utils/context-files';
import {
  PROJECT_INSTRUCTIONS_MAX_LENGTH,
  isProjectInstructionsTooLong,
} from '../../utils/project-instructions';
import { validateProjectName } from '../../utils/project-name';
import styles from './ProjectCreateForm.module.scss';

const MarkdownEditor = lazy(async () => {
  const module = await LazyMarkdownEditor();
  return { default: module.MarkdownEditor };
});

const DEFAULT_OPEN_FILE_LABEL = (name: string): string => `Preview ${name}`;
const DEFAULT_DOWNLOAD_FILE_LABEL = (name: string): string =>
  `Download ${name}`;
const DEFAULT_INSTRUCTIONS_TOO_LONG_ERROR = (maxLength: number): string =>
  `Use ${maxLength} characters or fewer.`;
const DEFAULT_FILE_REJECTIONS: Partial<
  Record<ContextFileRejection, (name: string) => string>
> = {
  [ContextFileRejection.TooManyFiles]: (name) =>
    `${name}: too many context files`,
  [ContextFileRejection.InvalidContent]: (name) =>
    `${name}: the file content doesn't match its format`,
};
const DEFAULT_NAME_READ_ONLY_HINT =
  "The project name can't be changed after creation";

/** Presentational New and Edit project form: name, instructions and context files, including stored ones when editing. */
export const ProjectCreateForm: FC<ProjectCreateFormProps> = ({
  values,
  errors,
  onFieldChange,
  contextFiles,
  onContextFilesChange,
  onContextFilesRejected,
  onContextFileClick,
  onContextFileDownload,
  selectedContextFileId,
  allowedExtensions,
  maxFiles,
  instructionsMaxLength = PROJECT_INSTRUCTIONS_MAX_LENGTH,
  maxFileBytes,
  maxTotalBytes,
  onPickFromFileManager,
  onRefineInstructions,
  onBack,
  onCancel,
  onSubmit,
  isSubmitting = false,
  isNameReadOnly = false,
  labels,
  markdownEditorTheme,
  className,
  styles: formStyles,
}) => {
  const nameId = useId();
  const nameErrorId = useId();
  const nameValidationErrorId = useId();
  const nameHintId = useId();
  const instructionsId = useId();
  const instructionsErrorId = useId();
  const contextLabelId = useId();
  const nameInputRef = useRef<HTMLInputElement>(null);
  const instructionsCapRef = useAvailableHeightCap<HTMLDivElement>();
  const [isNameTouched, setIsNameTouched] = useState(false);
  const [rejections, setRejections] = useState<RejectedContextFile[]>([]);
  const [statusMessage, setStatusMessage] = useState('');
  /* A pending content check appends against the latest list, not the one at drop time. */
  const contextFilesRef = useRef(contextFiles);
  const isMountedRef = useRef(true);

  /* A layout effect, so a check that resolves before passive effects flush still sees the host's latest list. */
  useLayoutEffect(() => {
    contextFilesRef.current = contextFiles;
  }, [contextFiles]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const instructionsRefinement = useTextRefinement({
    value: values.instructions,
    onChange: (value) => onFieldChange('instructions', value),
    onRefine: onRefineInstructions,
    disabled: isSubmitting,
  });
  const isRefining = instructionsRefinement.isPending;

  const nameCheck = validateProjectName(values.name);
  const nameReadOnlyHint =
    labels.nameReadOnlyHint ?? DEFAULT_NAME_READ_ONLY_HINT;
  const nameError =
    errors.name ??
    (isNameTouched && nameCheck != null
      ? labels.nameErrors[nameCheck]
      : undefined);
  /* A host name error clears when the name is edited, which a read-only name cannot be, so it must not block Create there. */
  const hasHostNameError = !isNameReadOnly && Boolean(errors.name);
  const isInstructionsTooLong = isProjectInstructionsTooLong(
    values.instructions,
    instructionsMaxLength,
  );
  const instructionsError = isInstructionsTooLong
    ? (labels.instructionsTooLongError ?? DEFAULT_INSTRUCTIONS_TOO_LONG_ERROR)(
        instructionsMaxLength,
      )
    : undefined;
  const contextError = errors.context;
  /* The newly added file a host context error names renders as a rejected card. */
  const rejectedFileId = findRejectedContextFile(contextFiles, errors)?.id;
  const isCreateDisabled =
    nameCheck != null ||
    hasHostNameError ||
    /* Saving again with the file the host rejected would fail the same way. */
    rejectedFileId != null ||
    isInstructionsTooLong ||
    isSubmitting ||
    isRefining;
  /* A host error lives in the always-mounted alert; inline validation has its own, non-announcing element. */
  let nameErrorDescribedBy: string | undefined;
  if (errors.name) nameErrorDescribedBy = nameErrorId;
  else if (nameError) nameErrorDescribedBy = nameValidationErrorId;
  const nameDescribedBy =
    [isNameReadOnly && nameHintId, nameErrorDescribedBy]
      .filter(Boolean)
      .join(' ') || undefined;

  /* A host error on Name sends focus back only when the field is editable. */
  useEffect(() => {
    if (errors.name && !isNameReadOnly) nameInputRef.current?.focus();
  }, [errors.name, isNameReadOnly]);

  const accept = useMemo(
    () => allowedExtensions.map((extension) => `.${extension}`).join(','),
    [allowedExtensions],
  );

  const rejectionMessage = ({ name, reason }: RejectedContextFile) =>
    (labels.fileRejections[reason] ?? DEFAULT_FILE_REJECTIONS[reason])?.(
      name,
    ) ?? name;

  /* The content check runs first; `checkContextFiles` rejects its failures before any limit. */
  const addFilesAsync = async (incoming: File[]) => {
    const invalid = new Set(await findInvalidContentFiles(incoming));
    if (!isMountedRef.current) return;

    const current = contextFilesRef.current;
    const { accepted, rejected } = checkContextFiles(incoming, current, {
      allowedExtensions,
      maxFiles,
      maxFileBytes,
      maxTotalBytes,
      invalidContent: invalid,
    });

    const rejectionMessages = rejected.map(rejectionMessage);
    /* A host that shows rejections as notifications owns them: the form then shows no caption for a file that is not in the list. */
    setRejections(onContextFilesRejected ? [] : rejected);
    if (accepted.length > 0) {
      const next = [...current, ...accepted];
      contextFilesRef.current = next;
      onContextFilesChange(next);
    }
    if (rejectionMessages.length > 0)
      onContextFilesRejected?.(rejectionMessages);
    setStatusMessage(
      [
        accepted.length > 0 ? labels.filesAddedStatus(accepted.length) : '',
        ...(onContextFilesRejected ? [] : rejectionMessages),
      ]
        .filter(Boolean)
        .join(' '),
    );
  };

  const addFiles = (incoming: File[]) => {
    if (incoming.length === 0) return;
    /* Fire-and-forget: the content check never rejects, and every outcome is shown by the form. */
    void addFilesAsync(incoming);
  };

  const { isDragActive, handlers: dropSurfaceHandlers } =
    useFileDropSurface(addFiles);

  const openFileLabel = labels.openFileLabel ?? DEFAULT_OPEN_FILE_LABEL;
  const downloadFileLabel =
    labels.downloadFileLabel ?? DEFAULT_DOWNLOAD_FILE_LABEL;

  const handleRemoveFile = (id: string) => {
    const removed = contextFiles.find((file) => file.id === id);
    /* Removing a file does not touch the rejections: they are about files that never joined the list. */
    onContextFilesChange(contextFiles.filter((file) => file.id !== id));
    if (removed) setStatusMessage(labels.fileRemovedStatus(removed.name));
  };

  const handlePickFromFileManager = async (
    event: MouseEvent<HTMLButtonElement>,
  ) => {
    /* The link sits inside the drop zone's label; keep the click from also opening the device picker. */
    event.preventDefault();
    event.stopPropagation();
    if (!onPickFromFileManager) return;
    try {
      const picked = await onPickFromFileManager();
      if (picked) addFiles(picked);
    } catch {
      /* The host reports its own pick failures. */
    }
  };

  const handleSubmit = () => {
    if (!isCreateDisabled) onSubmit();
  };

  const { colors, typography, contextListClassName } = formStyles ?? {};
  const titleClassName = typography?.titleClassName ?? 'dial-h1-text';
  const labelClassName = mergeClasses(
    typography?.labelClassName ?? 'dial-tiny-semi-text',
    styles.label,
  );
  const helperClassName = typography?.helperClassName ?? 'dial-tiny-text';
  const cssVars = buildCssVars({
    '--pcf-label-text': colors?.labelText,
    '--pcf-link-text': colors?.linkText,
    '--pcf-dropzone-bg': colors?.dropZoneBackground,
  });
  const refinementLabels = labels.refinement;
  /* Client rejections are about files that never joined the list, so they are a caption, not the drop zone's error: only a host error makes the zone invalid. */
  const rejectionsCaption = rejections.map(rejectionMessage).join('\n');
  const dropZoneLabel = labels.dropZoneLabel({
    fromDevice: <span className={styles.link} />,
    fileManager: onPickFromFileManager ? (
      <button
        type="button"
        className={styles.link}
        disabled={isSubmitting}
        onClick={(event) => void handlePickFromFileManager(event)}
      />
    ) : undefined,
  });

  return (
    <div
      className={mergeClasses('relative flex h-full min-h-0 w-full', className)}
      {...dropSurfaceHandlers}
    >
      <FileDndOverlay
        isVisible={isDragActive}
        labels={{
          title: labels.dropOverlayTitle,
          subtitle: labels.dropOverlaySubtitle,
        }}
      />
      <BuilderFormContainer
        labels={{
          title: labels.title,
          backButtonLabel: labels.backLabel,
          cancelButtonLabel: labels.cancelLabel,
          submitButtonLabel: labels.createLabel,
          submittingLabel: labels.submittingLabel ?? labels.createLabel,
        }}
        onBack={onBack}
        onCancel={onCancel}
        onSubmit={handleSubmit}
        isCancelDisabled={isSubmitting}
        isSubmitDisabled={isCreateDisabled}
        isSubmitting={isSubmitting}
        footerActionsOrder={BuilderFormActionsOrder.SubmitFirst}
        backIcon={
          <IconArrowNarrowLeft
            size={DIAL_ICON_SIZE.LG}
            stroke={DIAL_KIT_ICON_STROKE}
            aria-hidden
            className="rtl:scale-x-[-1]"
          />
        }
        styles={{
          colors: { background: colors?.background },
          header: {
            colors: { borderColor: colors?.headerBorder },
            typography: { fontClassName: titleClassName },
          },
          cssVars,
        }}
      >
        <div
          className={mergeClasses(
            'mx-auto flex w-full max-w-262 min-w-0 flex-col gap-5 py-6',
            styles.formColumn,
          )}
        >
          <div className="flex flex-col gap-1">
            <Input
              id={nameId}
              inputRef={nameInputRef}
              value={values.name}
              onChange={(value) => {
                if (!isNameReadOnly) onFieldChange('name', value ?? '');
              }}
              onBlur={() => setIsNameTouched(true)}
              placeholder={labels.namePlaceholder}
              labelProps={{ label: labels.nameLabel, required: true }}
              required
              aria-required
              readOnly={isNameReadOnly}
              disabled={isNameReadOnly}
              tooltipText={isNameReadOnly ? nameReadOnlyHint : undefined}
              invalid={Boolean(nameError)}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameDescribedBy}
            />
            {isNameReadOnly && (
              <CaptionText
                id={nameHintId}
                className={helperClassName}
                text={nameReadOnlyHint}
              />
            )}
            {/* Mounted before a host error (a taken name) arrives, so it is announced; out of the column gap while empty. Inline validation stays outside it, under its own id. */}
            <ErrorText
              announce={LiveRegionPoliteness.Assertive}
              id={nameErrorId}
              className={helperClassName}
              text={errors.name ?? ''}
            />
            {nameError && !errors.name && (
              <ErrorText
                id={nameValidationErrorId}
                className={helperClassName}
                text={nameError}
              />
            )}
          </div>

          <TextRefinementField
            isEnabled={Boolean(onRefineInstructions)}
            fieldId={instructionsId}
            label={labels.instructionsLabel}
            labelClassName={labelClassName}
            labels={refinementLabels}
            refinement={instructionsRefinement}
            disabled={isSubmitting || isRefining}
          >
            <div className="flex flex-1 flex-col gap-2">
              {!onRefineInstructions && (
                <Label
                  htmlFor={instructionsId}
                  className={labelClassName}
                  label={labels.instructionsLabel}
                />
              )}
              <div
                ref={instructionsCapRef}
                className={mergeClasses(
                  'w-full',
                  MARKDOWN_EDITOR_MAX_HEIGHT_CLASS_NAME,
                  MARKDOWN_EDITOR_PREVIEW_LIST_CLASS_NAME,
                )}
              >
                <Suspense
                  fallback={
                    <Spinner
                      ariaLabel={
                        labels.editorLoadingAriaLabel ?? 'Loading editor'
                      }
                    />
                  }
                >
                  <MarkdownEditor
                    id={instructionsId}
                    value={values.instructions}
                    onChange={(value) => {
                      instructionsRefinement.reset();
                      onFieldChange('instructions', value);
                    }}
                    height={176}
                    theme={markdownEditorTheme}
                    placeholder={labels.instructionsPlaceholder}
                    invalid={isInstructionsTooLong}
                    ariaDescribedBy={
                      isInstructionsTooLong ? instructionsErrorId : undefined
                    }
                  />
                </Suspense>
              </div>
              {instructionsError && (
                <ErrorText
                  id={instructionsErrorId}
                  className={helperClassName}
                  text={instructionsError}
                />
              )}
            </div>
          </TextRefinementField>

          <section
            aria-labelledby={contextLabelId}
            className="flex flex-col gap-2"
          >
            <h2 id={contextLabelId} className={labelClassName}>
              {labels.contextLabel}
            </h2>
            <FileDropzone
              label={dropZoneLabel}
              ariaLabel={labels.dropZoneAriaLabel}
              description={labels.dropZoneHint}
              accept={accept}
              multiple
              disabled={isSubmitting}
              onChange={addFiles}
              onReject={addFiles}
              errorText={contextError || undefined}
              className={mergeClasses(
                'min-h-[164px] gap-4 rounded-lg px-6 py-9',
                styles.dropZone,
              )}
            />
            {/* Without `onContextFilesRejected`, one rejection per line until the next add; the status region announces them. */}
            {rejectionsCaption && (
              <CaptionText
                className={mergeClasses(helperClassName, styles.rejections)}
                text={rejectionsCaption}
              />
            )}
            {/* Mounted before a host context error arrives, so it is announced; the drop zone shows it. Client rejections go to `onContextFilesRejected`, or else through the status region. */}
            <LiveRegion
              visuallyHidden
              politeness={LiveRegionPoliteness.Assertive}
            >
              {contextError}
            </LiveRegion>
            {contextFiles.length > 0 && (
              <ul
                className={mergeClasses(
                  'flex min-w-0 flex-wrap gap-2 pt-3',
                  contextListClassName,
                )}
              >
                {contextFiles.map((file) => (
                  <li key={file.id} className="min-w-0">
                    <AttachmentCard
                      attachment={
                        file.id === rejectedFileId
                          ? {
                              ...file,
                              status: RequestStatus.Error,
                              errorReason: undefined,
                            }
                          : file
                      }
                      onClick={onContextFileClick}
                      isSelected={
                        onContextFileClick == null
                          ? undefined
                          : file.id === selectedContextFileId
                      }
                      onRemove={handleRemoveFile}
                      onDownload={onContextFileDownload}
                      labels={{
                        removeLabel: labels.removeFileLabel(file.name),
                        clickLabel: openFileLabel(file.name),
                        downloadLabel: downloadFileLabel(file.name),
                        genericErrorLabel:
                          file.id === rejectedFileId ? contextError : undefined,
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </BuilderFormContainer>
      <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
        {isSubmitting ? labels.creatingStatus : statusMessage}
      </LiveRegion>
    </div>
  );
};
