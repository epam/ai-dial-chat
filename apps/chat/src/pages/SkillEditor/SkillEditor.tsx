import { useAttachmentCanvas } from '@epam/ai-dial-attachment-canvas';
import {
  CatalogCreationType,
  MetadataGenerationEntityType,
  TextRefinementPurpose,
} from '@epam/ai-dial-chat-api-client';
import {
  createSkillFolderLister,
  parseSkillResourceUrl,
  type ResourceSaveAdapter,
  type ResourceSaveResult,
  withResourceCreateGuard,
} from '@epam/ai-dial-chat-hooks/catalog';
import {
  isValidSkillRelativePath,
  SkillEditorLoadState,
  SkillEditorSubmitPhase,
  SKILL_FILE_UPLOAD_MAX_BYTES,
  SKILL_MANIFEST_FILE,
  useSkillEditorLoad,
  useSkillEditorSubmit,
  useSkillFileActions,
  type SkillEditorLoadClient,
  type SkillEditorSubmitClient,
  type SkillEditorSubmitMessages,
  type SkillEditorSubmitNotification,
  type SkillFileActionsMessages,
} from '@epam/ai-dial-chat-hooks/skill-editor';
import { OrgUnitsStatus } from '@epam/ai-dial-chat-hooks/utils';
import {
  CatalogEntityType,
  formatFileSize,
  PUBLIC_BUCKET,
} from '@epam/ai-dial-chat-shared';
import {
  SkillEditor as SkillEditorForm,
  type SkillEditorLabels,
  type SkillEditorValues,
} from '@epam/ai-dial-skill-editor';
import {
  ConfirmationPopup,
  ConfirmationPopupVariant,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  EditorThemes,
  NotificationVariant,
  PrimaryButton,
  StateScreen,
  LiveRegion,
  LiveRegionElement,
} from '@epam/ai-dial-ui-kit';
import { IconAlertTriangle } from '@tabler/icons-react';
import type { FC } from 'react';
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import RequireCatalogCreation from '../../components/RequireCatalogCreation/RequireCatalogCreation';
import RouteFallback from '../../components/RouteFallback/RouteFallback';
import { SkillFilePreview } from '../../components/SkillFilePreview/SkillFilePreview';
import SkillFileSystemModal from '../../components/SkillFileSystemModal/SkillFileSystemModal';
import {
  ButtonsI18nKeys,
  CatalogI18nKeys,
  DialFileManagerI18nKeys,
  EditorI18nKeys,
  SkillEditorI18nKeys,
} from '../../constants/translation-keys';
import { useAppConfig } from '../../context/AppConfigContext';
import { useUser } from '../../context/auth/UserContext';
import { useNotification } from '../../context/NotificationContext';
import { useSkills } from '../../context/SkillsContext';
import { useTheme } from '../../context/ThemeContext';
import { useSkillFilePreviewSync } from '../../hooks/attachment/useSkillFilePreviewSync';
import { useCatalogCreationBlockedMessage } from '../../hooks/catalog/useCatalogCreationBlockedMessage';
import { useCatalogCreationDecision } from '../../hooks/catalog/useCatalogCreationDecision';
import { useDescriptionGeneration } from '../../hooks/metadata-generation/useDescriptionGeneration';
import { useSkillFileSystemPicker } from '../../hooks/skills/useSkillFileSystemPicker';
import { useBuilderLeaveGuard } from '../../hooks/unsaved-changes/useBuilderLeaveGuard';
import { useCanEditUnitEntity } from '../../hooks/useCanEditUnitEntity';
import { useTextRefinementCallback } from '../../hooks/useTextRefinementCallback';
import { useTextRefinementLabels } from '../../hooks/useTextRefinementLabels';
import { skillsApi } from '../../server-api/api-client';
import { publishApiClient } from '../../server-api/publish.api';
import {
  createSkill,
  downloadSkill,
  downloadSkillFile,
  listSkillFiles,
  moveSkill,
  updateSkill,
} from '../../server-api/skills.api';
import { CatalogCreationDecision } from '../../types/catalog-creation';
import { EditorQuery } from '../../types/editor-query';
import {
  EntityOperation,
  NotifiableEntity,
} from '../../types/entity-notification';
import { ROUTES } from '../../types/routes';
import { ThemeId } from '../../types/theme-id';
import { ENTITY_OPERATION_NOTIFICATIONS } from '../../utils/entity-notification';

const skillEditorLoadClient: SkillEditorLoadClient = {
  downloadSkill,
  downloadSkillFile,
  listSkillFiles,
};

/* Used while creation is not allowed: the reusable submit workflow (its
 * retry included) then has no way to create, without knowing why. */
const blockedCreateSkill: SkillEditorSubmitClient['createSkill'] = () =>
  Promise.reject(new Error('Skill creation is not allowed'));

/* Loaded on the first Save, so opening the editor fetches no folder listing. */
const ResourceSavePanelContainer = lazy(
  async () =>
    import('../../components/ResourceSavePanelContainer/ResourceSavePanelContainer'),
);

/** What the Save panel needs for the save it was opened for. */
interface SkillSaveRequest {
  adapter: ResourceSaveAdapter;
  name: string;
}

/* Stands in for the skill path while creating a skill that has none yet, so a
 * create-mode preview is still scoped to its own resource. */
const NEW_SKILL_CANVAS_SCOPE = '<new>';

/* Separates the resource scope from the file's relative path in a canvas key.
 * The key is only ever compared for equality, never parsed back, so an
 * ambiguous split point costs nothing; a collision would need one skill's path
 * to end with this character and absorb the next key's leading path segment. */
const CANVAS_SCOPE_SEPARATOR = '#';

const SKILL_NOTIFICATIONS =
  ENTITY_OPERATION_NOTIFICATIONS[NotifiableEntity.Skill];

const SkillEditorPage: FC = () => {
  const { t } = useTranslation();
  const onRefineDescription = useTextRefinementCallback(
    TextRefinementPurpose.SkillDescription,
  );
  const onGenerateDescription = useDescriptionGeneration(
    MetadataGenerationEntityType.Skill,
  );
  const onRefineInstructions = useTextRefinementCallback(
    TextRefinementPurpose.SkillInstructions,
  );
  const refinementLabels = useTextRefinementLabels();
  const { config } = useAppConfig();
  const maxFileBytes =
    config.skillFileUploadMaxBytes ?? SKILL_FILE_UPLOAD_MAX_BYTES;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useUser();
  const { refetchSkills } = useSkills();
  const { currentTheme } = useTheme();
  const { closeCanvas } = useAttachmentCanvas();
  const { showSuccessNotification, showErrorNotification } = useNotification();

  const handleSubmitNotification = useCallback(
    ({ variant, ...notification }: SkillEditorSubmitNotification) =>
      variant === NotificationVariant.Success
        ? showSuccessNotification(notification)
        : showErrorNotification(notification),
    [showSuccessNotification, showErrorNotification],
  );

  const returnUrl = ROUTES.Catalog;
  const personalBucket = user?.bucket;

  const rawId = searchParams.get(EditorQuery.Id);
  const isEditMode = rawId != null && rawId !== '';
  const creationDecision = useCatalogCreationDecision({
    type: CatalogCreationType.Skill,
  });
  const isCreationAllowed =
    creationDecision === CatalogCreationDecision.Allowed;
  const getCreationBlockedMessage =
    useCatalogCreationBlockedMessage(creationDecision);
  const skillEditorSubmitClient = useMemo<SkillEditorSubmitClient>(
    () => ({
      createSkill: isCreationAllowed ? createSkill : blockedCreateSkill,
      updateSkill,
      moveSkill,
    }),
    [isCreationAllowed],
  );
  const {
    canEdit: canEditUnitEntity,
    isEnabled: isUnitEditEnabled,
    refresh: refreshUnitRights,
    status: unitRightsStatus,
  } = useCanEditUnitEntity();
  const publicSkillUrl = useMemo(() => {
    if (!isEditMode) return undefined;
    try {
      const parsed = parseSkillResourceUrl(decodeURIComponent(rawId));
      return parsed?.bucket === PUBLIC_BUCKET
        ? `skills/${parsed.bucket}/${parsed.path}`
        : undefined;
    } catch {
      return undefined;
    }
  }, [isEditMode, rawId]);
  const isPublicSkillLink = publicSkillUrl != null;
  /*
   * A public skill opens only for a user who may write its org unit, decided
   * once per link when the rights first allow it: a later refresh that answers
   * false must not replace a form with unsaved edits, so it only blocks Save.
   */
  const [openedPublicRawId, setOpenedPublicRawId] = useState<string>();
  const skillResource = useMemo(() => {
    if (!isEditMode) {
      return personalBucket
        ? { bucket: personalBucket, path: undefined }
        : null;
    }
    try {
      const decoded = decodeURIComponent(rawId);
      const parsed = parseSkillResourceUrl(decoded);
      if (parsed != null) {
        /*
         * `canEdit` answers false while the edit feature is off or the rights
         * are not loaded, so today's refusal stands in those cases.
         */
        if (publicSkillUrl == null) return parsed;
        const canOpen =
          openedPublicRawId === rawId ||
          canEditUnitEntity(publicSkillUrl, CatalogEntityType.Skill);
        return canOpen ? parsed : null;
      }
      return personalBucket && isValidSkillRelativePath(decoded)
        ? { bucket: personalBucket, path: decoded }
        : null;
    } catch {
      return null;
    }
  }, [
    canEditUnitEntity,
    isEditMode,
    openedPublicRawId,
    personalBucket,
    publicSkillUrl,
    rawId,
  ]);
  const isPublicSkillOpen = isPublicSkillLink && skillResource != null;
  useEffect(() => {
    if (isPublicSkillOpen) setOpenedPublicRawId(rawId ?? undefined);
  }, [isPublicSkillOpen, rawId]);
  const isSkillSaveBlocked =
    isUnitEditEnabled &&
    isPublicSkillLink &&
    !canEditUnitEntity(publicSkillUrl, CatalogEntityType.Skill);
  useEffect(() => {
    if (isPublicSkillLink) refreshUnitRights();
  }, [isPublicSkillLink, refreshUnitRights]);
  /* Until the unit rights are known a public skill link is neither refused nor opened. */
  const isUnitRightsPending =
    isUnitEditEnabled &&
    isPublicSkillLink &&
    (unitRightsStatus === OrgUnitsStatus.Idle ||
      unitRightsStatus === OrgUnitsStatus.Loading);
  const bucket = skillResource?.bucket;
  const skillPath = skillResource?.path;
  const getCreateReturnUrl = useCallback(
    (path: string) =>
      `${ROUTES.Catalog}?${new URLSearchParams({
        itemId: `skills/${bucket}/${path}`,
      }).toString()}`,
    [bucket],
  );

  const {
    loadState,
    loadedValues,
    setLoadedValues,
    files,
    setFiles,
    filesContentRef,
    frontmatterRef,
    etagRef,
    loadedPathRef,
    retryLoad,
  } = useSkillEditorLoad({
    isEditMode,
    bucket,
    skillPath,
    client: skillEditorLoadClient,
  });

  const [selectedPath, setSelectedPath] = useState(SKILL_MANIFEST_FILE);
  const [isDirty, setIsDirty] = useState(false);
  const { allowNextNavigation } = useBuilderLeaveGuard({ isDirty });
  /* A successful save exits while `isDirty` may still read `true`. */
  const handleSubmitNavigate = useCallback(
    (url: string) => {
      allowNextNavigation();
      navigate(url);
    },
    [allowNextNavigation, navigate],
  );
  /*
   * A new skill, or the user's own, saves through the Save panel, which picks
   * the folder and may publish it; a skill shared with the user saves in
   * place, because moving acts on the caller's own bucket.
   */
  const isSavePanelFlow =
    !isEditMode ||
    (personalBucket != null && skillResource?.bucket === personalBucket);
  const [saveRequest, setSaveRequest] = useState<SkillSaveRequest>();
  const [isSavePanelOpen, setIsSavePanelOpen] = useState(false);
  const handleSaveRequest = useCallback(
    (adapter: ResourceSaveAdapter, values: SkillEditorValues) => {
      /* The adapter keeps the client it was built with, so a permission lost
       * while the panel is open is re-checked on its Save. */
      setSaveRequest({
        adapter: withResourceCreateGuard(adapter, getCreationBlockedMessage),
        name: values.name.trim(),
      });
      setIsSavePanelOpen(true);
    },
    [getCreationBlockedMessage],
  );
  const handleSavePanelClose = useCallback(() => setIsSavePanelOpen(false), []);
  const handleSavePanelSaved = useCallback(
    (result: ResourceSaveResult) => {
      setIsSavePanelOpen(false);
      handleSubmitNavigate(
        result.isCreated
          ? `${ROUTES.Catalog}?${new URLSearchParams({ itemId: result.savedId }).toString()}`
          : returnUrl,
      );
    },
    [handleSubmitNavigate, returnUrl],
  );
  const listSkillFolders = useMemo(
    () =>
      personalBucket
        ? createSkillFolderLister(skillsApi, personalBucket)
        : undefined,
    [personalBucket],
  );
  const [pendingReload, setPendingReload] = useState(false);
  const [hasReturnedToManifest, setHasReturnedToManifest] = useState(false);

  const isManifestSelected = selectedPath === SKILL_MANIFEST_FILE;

  /*
   * The canvas is shared application state, so the key a preview is recorded
   * under has to identify the resource as well as the file: the same relative
   * path can exist in another skill, or in another bucket.
   */
  const canvasAttachmentId = useMemo(
    () =>
      isManifestSelected
        ? undefined
        : /* `bucket` is always set here — the page early-returns without one
             below — but the guard runs after this hook, so the type needs it. */
          `${bucket ?? ''}/${skillPath ?? NEW_SKILL_CANVAS_SCOPE}` +
          `${CANVAS_SCOPE_SEPARATOR}${selectedPath}`,
    [bucket, skillPath, isManifestSelected, selectedPath],
  );

  const handleSelectedPathChange = useCallback((path: string) => {
    setSelectedPath(path);
    setHasReturnedToManifest(false);
  }, []);

  const fileActionsMessages = useMemo<SkillFileActionsMessages>(
    () => ({
      required: t(SkillEditorI18nKeys.ErrorRequired),
      pathReserved: t(SkillEditorI18nKeys.ErrorPathReserved),
      pathInvalid: t(SkillEditorI18nKeys.ErrorPathInvalid),
      pathDuplicate: t(SkillEditorI18nKeys.ErrorPathDuplicate),
      fileTooLarge: (maxSize) =>
        t(SkillEditorI18nKeys.ErrorFileTooLarge, { maxSize }),
      manifestCasingInvalid: t(SkillEditorI18nKeys.ErrorManifestCasingInvalid),
      manifestDuplicate: t(SkillEditorI18nKeys.ErrorManifestDuplicate),
      manifestInvalidUtf8: t(SkillEditorI18nKeys.ErrorManifestInvalidUtf8),
      manifestInvalidFrontmatter: t(
        SkillEditorI18nKeys.ErrorManifestInvalidFrontmatter,
      ),
      totalSizeExceeded: t(SkillEditorI18nKeys.ErrorTotalSizeExceeded),
      totalCountExceeded: t(SkillEditorI18nKeys.ErrorTotalCountExceeded),
      manifestNameMismatch: t(SkillEditorI18nKeys.ErrorManifestNameMismatch),
      manifestImportDeclined: t(
        SkillEditorI18nKeys.ErrorManifestImportDeclined,
      ),
      saveError: t(SkillEditorI18nKeys.ErrorSave),
    }),
    [t],
  );

  const fileSystemPicker = useSkillFileSystemPicker(bucket);

  const {
    fileActions,
    pendingManifestImport,
    resolveManifestImport,
    contentRevisions,
  } = useSkillFileActions({
    maxFiles: config.skillUploadMaxFiles,
    maxFileBytes,
    maxTotalBytes: config.skillUploadMaxTotalBytes,
    files,
    setFiles,
    filesContentRef,
    frontmatterRef,
    loadedValues,
    setLoadedValues,
    isEditMode,
    isDirty,
    setSelectedPath,
    messages: fileActionsMessages,
    pickFromFileSystem: fileSystemPicker.pickFromFileSystem,
  });

  const { state: previewState, retry: retryPreview } = useSkillFilePreviewSync({
    selectedPath,
    canvasAttachmentId,
    files,
    filesContentRef,
    contentRevision: contentRevisions[selectedPath],
  });

  const submitMessages = useMemo<SkillEditorSubmitMessages>(
    () => ({
      required: t(SkillEditorI18nKeys.ErrorRequired),
      tooLong: (count) => t(EditorI18nKeys.FieldTooLong, { count }),
      instructionsFrontmatter: t(
        SkillEditorI18nKeys.ErrorInstructionsFrontmatter,
      ),
      nameInvalid: t(SkillEditorI18nKeys.ErrorNameInvalid),
      nameConflict: t(SkillEditorI18nKeys.ErrorNameConflict),
      archiveTooLarge: t(SkillEditorI18nKeys.ErrorArchiveTooLarge),
      serviceUnavailable: t(SkillEditorI18nKeys.ErrorServiceUnavailable),
      pathInvalid: t(SkillEditorI18nKeys.ErrorPathInvalid),
      saveError: t(SkillEditorI18nKeys.ErrorSave),
      /* Success wording comes from the shared entity-operation map, like every other "X created/edited" toast. */
      saveSuccessTitle: t(
        SKILL_NOTIFICATIONS[EntityOperation.Created].titleKey,
      ),
      createSuccess: (name) =>
        t(SKILL_NOTIFICATIONS[EntityOperation.Created].messageKey, { name }),
      updateSuccessTitle: t(
        SKILL_NOTIFICATIONS[EntityOperation.Edited].titleKey,
      ),
      updateSuccess: (name) =>
        t(SKILL_NOTIFICATIONS[EntityOperation.Edited].messageKey, { name }),
      conflictMessage: t(SkillEditorI18nKeys.ConflictMessage),
    }),
    [t],
  );

  const {
    phase,
    errors,
    submitError,
    isSubmitErrorRetryable,
    retrySubmit,
    conflict,
    clearConflict,
    handleSubmit,
    handleValuesChange,
  } = useSkillEditorSubmit({
    bucket,
    isEditMode,
    files,
    filesContentRef,
    contentRevisions,
    frontmatterRef,
    loadedPathRef,
    etagRef,
    returnUrl,
    getCreateReturnUrl,
    refetchSkills,
    client: skillEditorSubmitClient,
    publishClient: publishApiClient,
    messages: submitMessages,
    onNavigate: handleSubmitNavigate,
    onNotify: handleSubmitNotification,
    onSaveRequest: isSavePanelFlow ? handleSaveRequest : undefined,
  });

  /*
   * A skill stored with two frontmatter blocks (created before the editor
   * refused them) seeds an Instructions body that still opens with a fence.
   * The library deliberately stays silent while seeding, so run the check
   * once per loaded skill here — otherwise the message would only appear
   * after the user's first keystroke or a rejected Save.
   */
  useEffect(() => {
    if (loadState !== SkillEditorLoadState.Loaded || !loadedValues) return;
    handleValuesChange({
      name: loadedValues.name ?? '',
      description: loadedValues.description ?? '',
      instructions: loadedValues.instructions ?? '',
    });
  }, [loadState, loadedValues, handleValuesChange]);

  // Reset selection and close any open preview when switching between
  // resources (create <-> edit, or editing a different skill).
  useEffect(() => {
    setSelectedPath(SKILL_MANIFEST_FILE);
    setHasReturnedToManifest(false);
    closeCanvas();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on resource identity only
  }, [isEditMode, skillPath]);

  const navigateAway = useCallback(() => {
    navigate(returnUrl);
  }, [navigate, returnUrl]);

  /* The form may have opened under a permission the current config no
   * longer grants; nothing is created then. */
  const handleFormSubmit = useCallback(
    (values: SkillEditorValues) => {
      if (isSkillSaveBlocked) {
        showErrorNotification({ message: t(SkillEditorI18nKeys.ErrorSave) });
        return;
      }
      const creationBlockedMessage = isEditMode
        ? undefined
        : getCreationBlockedMessage();
      if (creationBlockedMessage != null) {
        showErrorNotification({ message: creationBlockedMessage });
        return;
      }
      return handleSubmit(values);
    },
    [
      getCreationBlockedMessage,
      handleSubmit,
      isEditMode,
      isSkillSaveBlocked,
      showErrorNotification,
      t,
    ],
  );

  /*
   * Back is preview-aware: while a supporting file is selected it is a return
   * to the `SKILL.md` view inside the editor, not a navigation, so it neither
   * resolves `returnUrl` nor raises the unsaved-changes guard. From the
   * manifest view it leaves, and the router-level guard intercepts that.
   */
  const handleBack = useCallback(() => {
    if (!isManifestSelected) {
      setSelectedPath(SKILL_MANIFEST_FILE);
      setHasReturnedToManifest(true);
      return;
    }
    navigateAway();
  }, [isManifestSelected, navigateAway]);

  const handleReloadLatestClick = useCallback(() => {
    setPendingReload(true);
  }, []);

  const confirmReloadLatest = useCallback(() => {
    setPendingReload(false);
    clearConflict();
    retryLoad();
  }, [clearConflict, retryLoad]);

  const labels = useMemo<SkillEditorLabels>(() => {
    const resolveLoadErrorMessage = () => {
      if (loadState === SkillEditorLoadState.Forbidden) {
        return t(SkillEditorI18nKeys.LoadErrorForbidden);
      }
      if (loadState === SkillEditorLoadState.NotFound) {
        return t(SkillEditorI18nKeys.LoadErrorNotFound);
      }
      return t(SkillEditorI18nKeys.LoadError);
    };
    return {
      ...refinementLabels,
      filesHeading: t(SkillEditorI18nKeys.FilesHeading),
      filesTreeAriaLabel: t(SkillEditorI18nKeys.FilesTreeAriaLabel),
      addLabel: t(ButtonsI18nKeys.Add),
      createFolderLabel: t(SkillEditorI18nKeys.CreateFolder),
      uploadFilesLabel: t(SkillEditorI18nKeys.UploadDialogTitle),
      uploadArchiveLabel: t(SkillEditorI18nKeys.UploadArchive),
      openFileSystemLabel: t(SkillEditorI18nKeys.OpenFileSystem),
      deleteLabel: t(ButtonsI18nKeys.Delete),
      newFolderDefaultName: t(SkillEditorI18nKeys.NewFolderDefaultName),
      folderNameRequiredError: t(SkillEditorI18nKeys.FolderNameRequired),
      folderNameInvalidError: t(SkillEditorI18nKeys.FolderNameInvalid),
      folderNameDuplicateError: t(SkillEditorI18nKeys.FolderNameDuplicate),
      uploadArchiveDialogTitle: t(SkillEditorI18nKeys.UploadArchive),
      uploadArchiveDropZoneLabel: t(SkillEditorI18nKeys.UploadArchiveDropZone),
      uploadArchiveDropZoneMobileLabel: t(
        SkillEditorI18nKeys.UploadArchiveDropZoneMobile,
      ),
      uploadArchiveErrorMessage: t(SkillEditorI18nKeys.UploadArchiveError),
      uploadArchiveEmptyMessage: t(SkillEditorI18nKeys.UploadArchiveEmpty),
      uploadArchiveExtractingAriaLabel: t(
        SkillEditorI18nKeys.UploadArchiveExtractingAriaLabel,
      ),
      editingFileLabel: t(SkillEditorI18nKeys.EditingFileLabel),
      nameLabel: t(SkillEditorI18nKeys.NameLabel),
      namePlaceholder: t(SkillEditorI18nKeys.NamePlaceholder),
      nameCaption: t(SkillEditorI18nKeys.NameCaption),
      nameReadOnlyTooltip: t(SkillEditorI18nKeys.NameReadOnlyTooltip),
      descriptionLabel: t(SkillEditorI18nKeys.DescriptionLabel),
      descriptionPlaceholder: t(SkillEditorI18nKeys.DescriptionPlaceholder),
      instructionsLabel: t(SkillEditorI18nKeys.InstructionsLabel),
      instructionsPlaceholder: t(SkillEditorI18nKeys.InstructionsPlaceholder),
      createLabel: isEditMode
        ? t(ButtonsI18nKeys.Save)
        : t(ButtonsI18nKeys.Create),
      cancelLabel: t(ButtonsI18nKeys.Cancel),
      retryLabel: t(ButtonsI18nKeys.Retry),
      loadErrorMessage: resolveLoadErrorMessage(),
      savingStatusLabel: t(ButtonsI18nKeys.Saving),
      loadingAriaLabel: t(SkillEditorI18nKeys.LoadingAriaLabel),
      instructionsLoadingAriaLabel: t(
        SkillEditorI18nKeys.InstructionsLoadingAriaLabel,
      ),
      supportingFileNote: t(SkillEditorI18nKeys.SupportingFileNote),
      folderPreviewRootLabel: t(SkillEditorI18nKeys.FolderPreviewRootLabel),
      folderPreviewBreadcrumbAriaLabel: t(
        SkillEditorI18nKeys.FolderPreviewBreadcrumbAriaLabel,
      ),
      folderPreviewOverflowAriaLabel: t(
        SkillEditorI18nKeys.FolderPreviewOverflowAriaLabel,
      ),
      folderPreviewListAriaLabel: t(
        SkillEditorI18nKeys.FolderPreviewListAriaLabel,
      ),
      folderEmptyTitle: t(SkillEditorI18nKeys.FolderEmptyTitle),
      folderEmptyDescription: t(SkillEditorI18nKeys.FolderEmptyDescription),
      folderItemCountLabel: (count: number) =>
        t(SkillEditorI18nKeys.FolderItemCount, { count }),
      reloadLatestLabel: t(SkillEditorI18nKeys.ReloadLatestLabel),
      uploadDialogTitle: t(SkillEditorI18nKeys.UploadDialogTitle),
      uploadDialogCloseAriaLabel: t(ButtonsI18nKeys.Close),
      uploadDropZoneLabel: t(SkillEditorI18nKeys.UploadDropZoneLabel),
      uploadDropZoneMobileLabel: t(
        SkillEditorI18nKeys.UploadDropZoneMobileLabel,
      ),
      uploadDropZoneAriaLabel: t(SkillEditorI18nKeys.UploadDropZoneAriaLabel),
      uploadRemoveCandidateLabel: (path) =>
        t(SkillEditorI18nKeys.UploadRemoveCandidateLabel, { path }),
      uploadManifestRowNote: t(SkillEditorI18nKeys.UploadManifestRowNote),
      uploadConfirmLabel: t(ButtonsI18nKeys.Add),
      uploadCancelLabel: t(ButtonsI18nKeys.Cancel),
      uploadBatchErrorAriaPrefix: t(
        SkillEditorI18nKeys.UploadBatchErrorAriaPrefix,
      ),
      dropOverlayTitle: t(SkillEditorI18nKeys.DropOverlayTitle),
      dropOverlaySubtitle: t(SkillEditorI18nKeys.DropOverlaySubtitle),
      uploadDropZoneDescription: t(DialFileManagerI18nKeys.MaxSizeOnly, {
        maxSize: formatFileSize(maxFileBytes),
      }),
      uploadArchiveDropZoneDescription: t(
        SkillEditorI18nKeys.UploadArchiveFormats,
      ),
      uploadConflictTitle: t(SkillEditorI18nKeys.UploadConflictTitle),
      uploadConflictMessage: (path) =>
        t(SkillEditorI18nKeys.UploadConflictMessage, { path }),
      uploadConflictReplaceLabel: t(ButtonsI18nKeys.Replace),
      uploadConflictDuplicateLabel: t(ButtonsI18nKeys.Duplicate),
      uploadConflictConfirmLabel: t(ButtonsI18nKeys.Confirm),
      uploadReplaceRowNote: t(SkillEditorI18nKeys.UploadReplaceRowNote),
      createFolderNameLabel: t(SkillEditorI18nKeys.NameLabel),
      createFolderNamePlaceholder: t(
        SkillEditorI18nKeys.CreateFolderNamePlaceholder,
      ),
      createFolderCloseAriaLabel: t(ButtonsI18nKeys.Close),
      createFolderConfirmLabel: t(ButtonsI18nKeys.Create),
    };
  }, [t, isEditMode, loadState, refinementLabels, maxFileBytes]);

  if (isUnitRightsPending) {
    return <RouteFallback />;
  }

  if (!bucket) {
    return (
      <div className="h-full">
        <StateScreen
          icon={
            <IconAlertTriangle
              aria-hidden
              size={DIAL_ICON_SIZE.LG}
              stroke={DIAL_KIT_ICON_STROKE}
            />
          }
          title={t(SkillEditorI18nKeys.BucketMissingTitle)}
          description={t(SkillEditorI18nKeys.BucketMissingMessage)}
          action={
            <PrimaryButton
              label={t(ButtonsI18nKeys.Cancel)}
              onClick={navigateAway}
            />
          }
        />
      </div>
    );
  }

  return (
    <RequireCatalogCreation
      isCreateMode={!isEditMode}
      type={CatalogCreationType.Skill}
    >
      <div className="flex h-full min-h-0 flex-col">
        {/* Announces the return to the manifest view; the Back control keeps
          focus across the transition, so nothing else signals the change. */}
        <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
          {hasReturnedToManifest && isManifestSelected
            ? t(SkillEditorI18nKeys.ReturnedToManifestStatus)
            : ''}
        </LiveRegion>

        <SkillEditorForm
          key={`${bucket}/${skillPath ?? NEW_SKILL_CANVAS_SCOPE}`}
          onRefineDescription={onRefineDescription}
          onGenerateDescription={onGenerateDescription}
          onRefineInstructions={onRefineInstructions}
          initialValues={loadedValues}
          files={files}
          selectedPath={selectedPath}
          onSelectedPathChange={handleSelectedPathChange}
          isLoading={loadState === SkillEditorLoadState.Loading}
          hasLoadError={
            loadState === SkillEditorLoadState.Error ||
            loadState === SkillEditorLoadState.Forbidden ||
            loadState === SkillEditorLoadState.NotFound
          }
          isSubmitting={phase === SkillEditorSubmitPhase.Submitting}
          errors={errors}
          submitError={submitError}
          onRetrySubmit={isSubmitErrorRetryable ? retrySubmit : undefined}
          conflict={conflict}
          onReloadLatest={handleReloadLatestClick}
          isNameReadOnly={isEditMode}
          onDirtyChange={setIsDirty}
          onValuesChange={handleValuesChange}
          fileActions={fileActions}
          supportingFileContent={
            <SkillFilePreview state={previewState} onRetry={retryPreview} />
          }
          labels={labels}
          onSubmit={handleFormSubmit}
          onCancel={navigateAway}
          onBack={handleBack}
          onRetry={retryLoad}
          backAriaLabel={
            isManifestSelected
              ? t(ButtonsI18nKeys.Back)
              : t(SkillEditorI18nKeys.BackToManifestAriaLabel)
          }
          title={
            isEditMode
              ? t(SkillEditorI18nKeys.EditTitle)
              : t(SkillEditorI18nKeys.Title)
          }
          instructionsEditorTheme={
            currentTheme === ThemeId.Dark
              ? EditorThemes.dark
              : EditorThemes.light
          }
        />

        <ConfirmationPopup
          open={pendingReload}
          header={t(SkillEditorI18nKeys.ReloadConfirmTitle)}
          description={t(SkillEditorI18nKeys.ReloadConfirmMessage)}
          confirmLabel={t(ButtonsI18nKeys.Reload)}
          cancelLabel={t(ButtonsI18nKeys.Cancel)}
          variant={ConfirmationPopupVariant.Danger}
          onConfirm={confirmReloadLatest}
          onCancel={() => setPendingReload(false)}
          onClose={() => setPendingReload(false)}
        />

        <SkillFileSystemModal
          isOpen={fileSystemPicker.isOpen}
          bucket={bucket}
          onAttach={fileSystemPicker.handleAttach}
          onClose={fileSystemPicker.handleClose}
        />

        <ConfirmationPopup
          open={pendingManifestImport}
          header={t(SkillEditorI18nKeys.ManifestImportConfirmTitle)}
          description={t(SkillEditorI18nKeys.ManifestImportConfirmMessage)}
          confirmLabel={t(ButtonsI18nKeys.Replace)}
          cancelLabel={t(ButtonsI18nKeys.Cancel)}
          variant={ConfirmationPopupVariant.Danger}
          onConfirm={() => resolveManifestImport(true)}
          onCancel={() => resolveManifestImport(false)}
          onClose={() => resolveManifestImport(false)}
        />

        {saveRequest && listSkillFolders && (
          <Suspense fallback={null}>
            <ResourceSavePanelContainer
              isOpen={isSavePanelOpen}
              onClose={handleSavePanelClose}
              adapter={saveRequest.adapter}
              listPersonalFolders={listSkillFolders}
              resourceId={
                isEditMode && bucket && skillPath
                  ? `skills/${bucket}/${skillPath}`
                  : ''
              }
              currentFolderPath={
                isEditMode && skillPath ? skillPath.split('/').slice(0, -1) : []
              }
              resourceName={saveRequest.name}
              resourceType={CatalogEntityType.Skill}
              typeLabel={t(CatalogI18nKeys.CreateSkill)}
              notifiableEntity={NotifiableEntity.Skill}
              canPublish
              onSaved={handleSavePanelSaved}
            />
          </Suspense>
        )}
      </div>
    </RequireCatalogCreation>
  );
};

export default memo(SkillEditorPage);
