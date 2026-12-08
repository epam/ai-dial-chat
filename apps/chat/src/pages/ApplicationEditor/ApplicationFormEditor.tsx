import { EntityEditor, MetadataForm } from '@epam/ai-dial-builder-form';
import { isPublicCatalogEntityId } from '@epam/ai-dial-chat-hooks';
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
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import {
  ButtonsI18nKeys,
  EditorI18nKeys,
  ResourceSavePanelI18nKeys,
} from '../../constants/translation-keys';
import { useAppConfig } from '../../context/AppConfigContext';
import { useDeployments } from '../../context/DeploymentsContext';
import { useApplicationAvatarPicker } from '../../hooks/application-editor/useApplicationAvatarPicker';
import { useApplicationDescriptionRefinement } from '../../hooks/application-editor/useApplicationDescriptionRefinement';
import { useApplicationMetadataForm } from '../../hooks/application-editor/useApplicationMetadataForm';
import { useApplicationNameConflict } from '../../hooks/application-editor/useApplicationNameConflict';
import { useApplicationPersist } from '../../hooks/application-editor/useApplicationPersist';
import { useApplicationPreview } from '../../hooks/application-editor/useApplicationPreview';
import { useApplicationSavePanel } from '../../hooks/application-editor/useApplicationSavePanel';
import { useApplicationSetupState } from '../../hooks/application-editor/useApplicationSetupState';
import { useApplicationSubmit } from '../../hooks/application-editor/useApplicationSubmit';
import { useMetadataLabels } from '../../hooks/application-editor/useMetadataLabels';
import { useCatalogCreationDecision } from '../../hooks/catalog/useCatalogCreationDecision';
import { useBuilderLeaveGuard } from '../../hooks/unsaved-changes/useBuilderLeaveGuard';
import { useCanEditUnitEntity } from '../../hooks/useCanEditUnitEntity';
import type {
  ApplicationEditorContext,
  ApplicationEditorFormDefinition,
  ApplicationSetupHandle,
  ApplicationSetupValues,
} from '../../models/application-editor';
import type { CatalogCreationCheck } from '../../models/catalog-creation';
import { listApplicationFolders } from '../../server-api/applications';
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
}

/* Matches the fixed Metadata column width the editor had before it became resizable. */
const DEFAULT_METADATA_COLUMN_WIDTH = 400;

const ApplicationFormEditor: FC<Props> = ({ definition, creationCheck }) => {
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
  const {
    canEdit: canEditUnitEntity,
    isEnabled: isUnitEditEnabled,
    refresh: refreshUnitRights,
  } = useCanEditUnitEntity();
  /*
   * A public application is edited in place only inside an org unit the user
   * may write to, and only when it has no embedded editor (its form state
   * lives in the iframe). While the edit feature is off nothing changes: Save
   * is offered and Core decides. While it is on, a public application without
   * that right gets no Save, which covers a direct link and rights that are
   * not loaded yet.
   */
  const isPublicApplication = isEditMode && isPublicCatalogEntityId(appId);
  const isEmbeddedSetup =
    definition.isSetupEmbedded?.(context, appId || undefined) ?? false;
  const isUnitEdit =
    isUnitEditEnabled &&
    isPublicApplication &&
    !isEmbeddedSetup &&
    canEditUnitEntity(appId, CatalogEntityType.Agent);
  const isSaveBlocked = isUnitEditEnabled && isPublicApplication && !isUnitEdit;
  useEffect(() => {
    if (isPublicApplication) refreshUnitRights();
  }, [isPublicApplication, refreshUnitRights]);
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
  } = useApplicationSetupState({ definition, appId, isEditMode, deployment });

  const [isSaving, setIsSaving] = useState(false);
  const setupRef = useRef<ApplicationSetupHandle>(null);

  const { avatarPicker, avatarPickerLabels } = useApplicationAvatarPicker();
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

  const { descriptionRefinement, renderRefinableDescription } =
    useApplicationDescriptionRefinement({
      metadata,
      isSaving,
      appId,
      descriptionLabel: metadataFormLabels.description.label,
    });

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
        disabled={!isSetupReady}
        onClick={() => void handlePreviewStart()}
      />
    ) : undefined;

  const metadataFieldState = definition.getMetadataFieldState?.(isEditMode);
  const isLoading = isLoadingSetup || isResolving;
  const isBusy = isSaving || isLoading;
  const overlayLabel = t(
    isSaving
      ? definition.messageKeys.savingOverlay
      : definition.messageKeys.loadingOverlay,
  );
  const title =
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
        inert={isBusy || isPreviewing}
      >
        <EntityEditor
          title={title}
          onBack={handleCancel}
          onCancel={handleCancel}
          onSubmit={handleSubmit}
          submitLabel={t(
            isEditMode ? ButtonsI18nKeys.Save : ButtonsI18nKeys.Create,
          )}
          isSubmitting={isSaving}
          isSubmitDisabled={
            !isSetupReady || descriptionRefinement.isPending || isSaveBlocked
          }
          extraActions={extraActions}
          resizableLeftColumn={resizableMetadata}
          labels={{
            backAriaLabel: t(EditorI18nKeys.BackAriaLabel),
            savingStatusLabel: t(ButtonsI18nKeys.Saving),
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
              isNameReadOnly={isUnitEdit}
              isVersionReadOnly={
                metadataFieldState?.isVersionReadOnly || isUnitEdit
              }
              versionReadOnlyTooltip={t(
                ResourceSavePanelI18nKeys.VersionReadOnlyTooltip,
              )}
              avatarPicker={avatarPicker}
              availableLocaleOptions={localeOptions}
              formatLocaleLabel={getLocaleDisplayName}
              renderDescription={renderRefinableDescription}
              labels={metadataLabels}
              focusRequestKey={metadata.submitAttemptCount}
            />
          }
          setup={
            <Setup
              ref={setupRef}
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
          inert={isBusy || !isPreviewing}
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
        {isBusy ? overlayLabel : ''}
      </LiveRegion>
      {isBusy && (
        /* The LiveRegion above announces the state, so the overlay is visual only. */
        <div className="absolute inset-0 bg-backdrop" aria-hidden="true">
          <Spinner fullWidth ariaLabel={overlayLabel} />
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
