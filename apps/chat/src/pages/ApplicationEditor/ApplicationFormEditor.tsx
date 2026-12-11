import {
  EntityEditor,
  MetadataForm,
  MetadataFormSkeleton,
} from '@epam/ai-dial-builder-form';
import { MetadataGenerationIconEntityType } from '@epam/ai-dial-chat-api-client';
import { CatalogEntityType, mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  ConfirmationPopup,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  GhostButton,
  Spinner,
  LiveRegion,
  LiveRegionElement,
} from '@epam/ai-dial-ui-kit';
import { IconEye } from '@tabler/icons-react';
import type { FC } from 'react';
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import {
  AppsEditorI18nKeys,
  ButtonsI18nKeys,
  EditorI18nKeys,
  ResourceSavePanelI18nKeys,
} from '../../constants/translation-keys';
import { useAppConfig } from '../../context/AppConfigContext';
import { useDeployments } from '../../context/DeploymentsContext';
import { useApplicationAvatarPicker } from '../../hooks/application-editor/useApplicationAvatarPicker';
import { useApplicationDescriptionRefinement } from '../../hooks/application-editor/useApplicationDescriptionRefinement';
import { useApplicationFolderLister } from '../../hooks/application-editor/useApplicationFolderLister';
import { useApplicationMetadataForm } from '../../hooks/application-editor/useApplicationMetadataForm';
import { useApplicationNameConflict } from '../../hooks/application-editor/useApplicationNameConflict';
import { useApplicationPersist } from '../../hooks/application-editor/useApplicationPersist';
import { useApplicationPreview } from '../../hooks/application-editor/useApplicationPreview';
import { useApplicationSavePanel } from '../../hooks/application-editor/useApplicationSavePanel';
import { useApplicationSetupState } from '../../hooks/application-editor/useApplicationSetupState';
import { useApplicationSubmit } from '../../hooks/application-editor/useApplicationSubmit';
import { useMetadataLabels } from '../../hooks/application-editor/useMetadataLabels';
import { useCatalogCreationDecision } from '../../hooks/catalog/useCatalogCreationDecision';
import { useIconGeneration } from '../../hooks/metadata-generation/useIconGeneration';
import { useBuilderLeaveGuard } from '../../hooks/unsaved-changes/useBuilderLeaveGuard';
import { useUnitEntityEditGate } from '../../hooks/useUnitEntityEditGate';
import type {
  ApplicationEditorContext,
  ApplicationEditorFormDefinition,
  ApplicationSetupHandle,
  ApplicationSetupValues,
} from '../../models/application-editor';
import type { CatalogCreationCheck } from '../../models/catalog-creation';
import { ApplicationCreateStrategy } from '../../types/application-editor';
import { ROUTES } from '../../types/routes';
import {
  buildAdditionalLocaleOptions,
  getLocaleDisplayName,
} from '../../utils/locale';

/* Loaded on the first Save of an edit session, so opening the editor fetches no folder listing. */
const ResourceSavePanelContainer = lazy(
  async () =>
    import('../../components/ResourceSavePanelContainer/ResourceSavePanelContainer'),
);

interface Props {
  definition: ApplicationEditorFormDefinition<ApplicationSetupValues>;
  /** What creating a new application is checked against, re-read right before each create. */
  creationCheck: CatalogCreationCheck;
  /**
   * Whether the schema list that decides the route's kind is still loading,
   * so `definition` is provisional: the editor shows its header over the
   * loading skeleton and starts none of the kind's loads. The page then hands
   * this same mount the resolved definition, so one skeleton covers both
   * loads. Defaults to `false`.
   */
  isKindPending?: boolean;
}

/* Matches the fixed Metadata column width the editor had before it became resizable. */
const DEFAULT_METADATA_COLUMN_WIDTH = 400;

const ApplicationFormEditor: FC<Props> = ({
  definition,
  creationCheck,
  isKindPending = false,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { schemas } = useDeployments();

  const appId = searchParams.get(definition.idQueryParam) ?? '';
  const isEditMode = Boolean(appId);
  const isMetadataFirst =
    definition.createStrategy === ApplicationCreateStrategy.MetadataFirst;
  const creationDecision = useCatalogCreationDecision(creationCheck);
  const context = useMemo<ApplicationEditorContext>(
    () => ({ searchParams, schemas, t }),
    [searchParams, schemas, t],
  );
  /* A public application is edited in place only inside an org unit the user may write to, an embedded-editor one included; see `useUnitEntityEditGate`. */
  const { isUnitEdit, isSaveBlocked } = useUnitEntityEditGate(
    appId,
    CatalogEntityType.Agent,
    isEditMode,
  );
  const { entity: notifiableEntity, type: notificationType } = useMemo(
    () =>
      definition.getNotificationTarget?.(context) ?? {
        entity: definition.notifiableEntity,
      },
    [context, definition],
  );

  const {
    metadata,
    deployment,
    isResolving,
    wasCreatedThisSession,
    markCreatedThisSession,
  } = useApplicationMetadataForm({
    appId,
    isEditMode,
    defaultMetadata: definition.defaultMetadata,
    metadataValidation: definition.metadataValidation,
  });

  const {
    setup,
    setupErrors,
    validateSetupForSubmit,
    isLoadingSetup,
    isSetupReady,
    setIsSetupReady,
    isEmbeddedEditorLoaded,
    setIsEmbeddedEditorLoaded,
    setIsSetupEditorDirty,
    isSetupDirty,
    isSetupEditorDirty,
    rebaselineSetup,
    handleSetupChange,
    handleSetupInitialize,
    handleSetupFieldBlur,
  } = useApplicationSetupState({
    definition,
    appId,
    isEditMode,
    deployment,
    isKindPending,
  });
  /* The kind, the edited deployment or its setup is still loading: the form slots show a skeleton. */
  const isLoading = isKindPending || isLoadingSetup || isResolving;

  const [isSaving, setIsSaving] = useState(false);
  const setupRef = useRef<ApplicationSetupHandle>(null);
  /*
   * Whether the mounted Setup can start a preview. The Setup mounts only once
   * the skeleton has had its minimum time, after `isLoading` is already
   * `false`, so Preview waits for the Setup's handle rather than the load.
   */
  const [canSetupStartPreview, setCanSetupStartPreview] = useState(false);
  const handleSetupRef = useCallback(
    (handle: ApplicationSetupHandle | null) => {
      setupRef.current = handle;
      setCanSetupStartPreview(Boolean(handle?.startPreview));
    },
    [],
  );

  const { avatarPicker, avatarPickerLabels } = useApplicationAvatarPicker();
  const listApplicationFolders = useApplicationFolderLister();
  /* View preference only: it is not persisted, so every editor open starts at the default. */
  const [metadataWidth, setMetadataWidth] = useState(
    DEFAULT_METADATA_COLUMN_WIDTH,
  );
  const resizableMetadata = useMemo(
    () => ({ width: metadataWidth, onWidthChange: setMetadataWidth }),
    [metadataWidth],
  );
  const metadataFormLabels = useMetadataLabels(
    definition.getMetadataLabelOverrides,
  );
  const metadataLabels = useMemo(
    () => ({ form: metadataFormLabels, avatarPicker: avatarPickerLabels }),
    [metadataFormLabels, avatarPickerLabels],
  );
  const {
    config: { additionalContentLocales },
  } = useAppConfig();
  const localeOptions = useMemo(
    () => buildAdditionalLocaleOptions(additionalContentLocales),
    [additionalContentLocales],
  );
  /* Without offered locales `MetadataForm` renders no Locales row, so its skeleton draws none either. */
  const hasLocaleOptions = localeOptions.length > 0;
  const metadataSkeleton = useMemo(
    () => <MetadataFormSkeleton hasLocales={hasLocaleOptions} />,
    [hasLocaleOptions],
  );

  const { descriptionRefinement, renderRefinableDescription } =
    useApplicationDescriptionRefinement({
      metadata,
      isSaving,
      appId,
      descriptionLabel: metadataFormLabels.description.label,
    });

  const avatarGeneration = useIconGeneration(
    MetadataGenerationIconEntityType.Application,
    isSaving,
  );

  const {
    metadataErrors,
    setConflictedIdentity,
    handleNameBlur,
    handleVersionBlur,
  } = useApplicationNameConflict({ metadata, t });

  const { allowNextNavigation } = useBuilderLeaveGuard({
    isDirty: metadata.isDirty || isSetupDirty || isSetupEditorDirty,
  });

  const handleCancel = useCallback(() => {
    navigate(ROUTES.Catalog);
  }, [navigate]);

  const { persist, isCreationBlocked } = useApplicationPersist({
    definition,
    appId,
    isEditMode,
    isMetadataFirst,
    context,
    creationDecision,
    metadata,
    setup,
    setupRef,
    notifiableEntity,
    notificationType,
    setIsSaving,
    markCreatedThisSession,
    rebaselineSetup,
    setConflictedIdentity,
    allowNextNavigation,
    isNameReadOnly: isUnitEdit,
  });

  const {
    isSavePanelFlow,
    openSavePanel,
    isSavePanelOpen,
    saveAdapter,
    handleSavePanelClose,
    handleSavePanelSaved,
    savePanelDependencyValues,
    savedVersion,
    currentFolderPath,
    hasUploadedIcon,
    savePanelIconUrl,
  } = useApplicationSavePanel({
    definition,
    appId,
    isEditMode,
    isMetadataFirst,
    wasCreatedThisSession,
    deployment,
    context,
    creationDecision,
    metadata,
    setup,
    setupRef,
    avatarPicker,
    allowNextNavigation,
  });

  const {
    handleSubmit: submitApplication,
    isConfirmOpen,
    handleConfirm,
    handleConfirmClose,
  } = useApplicationSubmit({
    definition,
    metadata,
    setup,
    validateSetupForSubmit,
    isSavePanelFlow,
    isCreationBlocked,
    openSavePanel,
    persist,
  });
  const handleSubmit = () => {
    if (isSaveBlocked) return;
    submitApplication();
  };

  const {
    isPreviewing,
    previewResetKey,
    handlePreviewReset,
    handleExitPreview,
    registerPreviewButton,
    handlePreviewStart,
  } = useApplicationPreview({ setupRef, metadata, setIsSaving });

  /* Preview saves the Setup first, so it is a write path like Save and follows the same gate. */
  const handlePreview = () => {
    if (isSaveBlocked) return;
    void handlePreviewStart();
  };

  const { Setup, Preview, confirmation } = definition;
  const previewKey = definition.messageKeys.preview;
  const hasPreview =
    isEditMode &&
    Boolean(Preview) &&
    Boolean(previewKey) &&
    (definition.isPreviewAvailable?.(context) ?? true);
  const extraActions =
    hasPreview && previewKey ? (
      <GhostButton
        ref={registerPreviewButton}
        label={t(previewKey)}
        iconBefore={
          <IconEye
            size={DIAL_ICON_SIZE.SM}
            stroke={DIAL_KIT_ICON_STROKE}
            aria-hidden
          />
        }
        disabled={!canSetupStartPreview || !isSetupReady || isSaveBlocked}
        onClick={handlePreview}
      />
    ) : undefined;

  const metadataFieldState = definition.getMetadataFieldState?.(isEditMode);
  const savingLabel = t(definition.messageKeys.savingOverlay);
  /* Until the schema list names the kind, the provisional definition would
     title the page after the wrong kind (a schema form as "quick app"). */
  const pendingTitle = isKindPending
    ? t(
        isEditMode
          ? AppsEditorI18nKeys.EditTitle
          : AppsEditorI18nKeys.CreateTitle,
        {
          type: t(AppsEditorI18nKeys.PendingTypeName),
        },
      )
    : undefined;
  const title =
    pendingTitle ??
    definition.getTitle?.(context, isEditMode) ??
    t(
      isEditMode
        ? definition.messageKeys.editTitle
        : definition.messageKeys.createTitle,
    );
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* Hidden, not unmounted, while previewing, so the embedded editor keeps its state. */}
      <div
        className={mergeClasses(
          'min-h-0 flex-1 flex-col',
          isPreviewing ? 'hidden' : 'flex',
        )}
        hidden={isPreviewing}
        inert={isSaving || isPreviewing}
      >
        {/* While loading, the header, Back and Cancel stay usable; only the form slots are skeletons. */}
        <EntityEditor
          title={title}
          onBack={handleCancel}
          onCancel={handleCancel}
          onSubmit={handleSubmit}
          submitLabel={t(
            isEditMode ? ButtonsI18nKeys.Save : ButtonsI18nKeys.Create,
          )}
          isLoading={isLoading}
          metadataSkeleton={metadataSkeleton}
          isSubmitting={isSaving}
          isSubmitDisabled={
            !isSetupReady || descriptionRefinement.isPending || isSaveBlocked
          }
          extraActions={extraActions}
          resizableLeftColumn={resizableMetadata}
          labels={{
            backAriaLabel: t(EditorI18nKeys.BackAriaLabel),
            savingStatusLabel: t(ButtonsI18nKeys.Saving),
            loadingLabel: t(definition.messageKeys.loadingOverlay),
            metadataTitle: t(EditorI18nKeys.MetadataSectionTitle),
            setupTitle: t(EditorI18nKeys.SetupSectionTitle),
            resizeHandleLabel: t(EditorI18nKeys.ResizeHandleAriaLabel),
            resizeHandleTooltip: t(EditorI18nKeys.ResizeHandleTooltip),
            cancelLabel: t(ButtonsI18nKeys.Cancel),
          }}
          setupTitle={
            definition.isSetupEmbedded?.(context, appId || undefined)
              ? null
              : undefined
          }
          hasSetupSectionPadding={!isEmbeddedEditorLoaded}
          metadata={
            <MetadataForm
              values={metadata.values}
              errors={metadataErrors}
              onChange={metadata.setValues}
              onNameBlur={handleNameBlur}
              onVersionBlur={handleVersionBlur}
              isNameReadOnly={isUnitEdit || isSaveBlocked}
              isVersionReadOnly={
                metadataFieldState?.isVersionReadOnly ||
                isUnitEdit ||
                isSaveBlocked
              }
              versionReadOnlyTooltip={t(
                ResourceSavePanelI18nKeys.VersionReadOnlyTooltip,
              )}
              avatarPicker={avatarPicker}
              avatarGeneration={avatarGeneration}
              availableLocaleOptions={localeOptions}
              formatLocaleLabel={getLocaleDisplayName}
              renderDescription={renderRefinableDescription}
              labels={metadataLabels}
              focusRequestKey={metadata.submitAttemptCount}
            />
          }
          setup={
            <Setup
              ref={handleSetupRef}
              value={setup}
              errors={setupErrors}
              onChange={handleSetupChange}
              onInitialize={handleSetupInitialize}
              onDirtyChange={setIsSetupEditorDirty}
              onFieldBlur={handleSetupFieldBlur}
              isEditMode={isEditMode}
              appId={appId || undefined}
              metadata={metadata.values}
              onPreviewReset={handlePreviewReset}
              onSubmit={handleSubmit}
              isSubmitting={isSaving}
              onReadyChange={setIsSetupReady}
              onEmbeddedEditorLoadedChange={setIsEmbeddedEditorLoaded}
            />
          }
        />
      </div>
      {hasPreview && Preview && (
        /* Kept mounted while hidden, so a preview session survives going back to the editor. */
        <div
          className={mergeClasses(
            'min-h-0 flex-1 flex-col',
            isPreviewing ? 'flex' : 'hidden',
          )}
          hidden={!isPreviewing}
          inert={isSaving || !isPreviewing}
        >
          <Preview
            key={previewResetKey}
            appId={appId}
            metadata={metadata.values}
            isVisible={isPreviewing}
            onExit={handleExitPreview}
          />
        </div>
      )}
      {/* Always mounted so screen readers announce the label when it is filled in. */}
      <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
        {isSaving ? savingLabel : ''}
      </LiveRegion>
      {isSaving && (
        /* A save is an action in progress, so it keeps a spinner; the LiveRegion above announces it, so the overlay is visual only. */
        <div className="absolute inset-0 bg-backdrop" aria-hidden="true">
          <Spinner fullWidth ariaLabel={savingLabel} />
        </div>
      )}
      {saveAdapter && definition.savePanel && (
        <Suspense fallback={null}>
          <ResourceSavePanelContainer
            isOpen={isSavePanelOpen}
            onClose={handleSavePanelClose}
            adapter={saveAdapter}
            listPersonalFolders={listApplicationFolders}
            resourceId={appId}
            currentFolderPath={currentFolderPath}
            resourceName={metadata.values.name}
            currentVersion={savedVersion}
            resourceType={CatalogEntityType.Agent}
            iconUrl={savePanelIconUrl}
            typeLabel={definition.savePanel.getTypeLabel(context)}
            notifiableEntity={notifiableEntity}
            notificationType={notificationType}
            canPublish
            dependencyValues={savePanelDependencyValues}
            isFormStateEmbedded={definition.savePanel.isFormStateEmbedded}
            hasUploadedIcon={hasUploadedIcon}
            onSaved={handleSavePanelSaved}
          />
        </Suspense>
      )}
      {confirmation && (
        <ConfirmationPopup
          open={isConfirmOpen}
          header={t(confirmation.titleKey)}
          description={t(confirmation.descriptionKey)}
          confirmLabel={t(confirmation.confirmKey)}
          cancelLabel={t(ButtonsI18nKeys.Cancel)}
          onConfirm={handleConfirm}
          onCancel={handleConfirmClose}
          onClose={handleConfirmClose}
        />
      )}
    </div>
  );
};

export default memo(ApplicationFormEditor);
