import {
  DeploymentCreationFieldErrorCode,
  EntityEditor,
  MetadataField,
  MetadataForm,
  MetadataFormSkeleton,
  useMetadataForm,
} from '@epam/ai-dial-builder-form';
import { ToolsetAuthTypes, WithLogin } from '@epam/ai-dial-chat-hooks/oauth';
import { getApiErrorDetails } from '@epam/ai-dial-chat-hooks/utils';
import {
  ENTITY_DESCRIPTION_MAX_LENGTH,
  ENTITY_NAME_MAX_LENGTH,
  TextRefinementField,
  bindDescriptionGeneration,
  useTextRefinement,
} from '@epam/ai-dial-chat-shared';
import type { FC, ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TOOLSET_EDITOR_CLASS } from '../../constants/public-class-names';
import { DEFAULT_TOOLSET_METADATA_LABELS } from '../../constants/toolsets';
import type { ToolsetEditorProps } from '../../models/toolset-editor-props';
import type {
  ToolsetAuthFormData,
  ToolsetFormData,
  ToolsetFormErrors,
} from '../../models/toolset-form';
import { ToolsetPersistReason } from '../../models/toolset-form';
import {
  getToolsetMetadataValidationOptions,
  isApiKeyOptionalOnSave,
  isApiKeyWithLogin,
  isToolsetFormValid,
  isValidEndpointUrl,
  isValidOAuthResource,
  pickToolsetMetadata,
  splitToolsetFormPatch,
} from '../../utils/toolsets';
import { SettingsForm } from '../SettingsForm/SettingsForm';

const AUTH_ERROR_FIELDS: (keyof ToolsetFormErrors)[] = [
  'keyHeader',
  'apiKey',
  'clientId',
  'clientSecret',
  'authorizationEndpoint',
  'tokenEndpoint',
  'resource',
];

/* Setup-section fields; Metadata errors are owned by `useMetadataForm`. */
const SETUP_ERROR_FIELDS: (keyof ToolsetFormErrors)[] = [
  'endpoint',
  ...AUTH_ERROR_FIELDS,
];

const SETUP_ERROR_FIELD_SET = new Set<string>(SETUP_ERROR_FIELDS);

type ToolsetDirtyFields = Partial<Record<keyof ToolsetFormErrors, true>>;

const getDirtyFieldsFromPatch = (patch: object): ToolsetDirtyFields => {
  const dirtyFields: ToolsetDirtyFields = {};
  for (const key of Object.keys(patch)) {
    if (SETUP_ERROR_FIELD_SET.has(key)) {
      dirtyFields[key as keyof ToolsetFormErrors] = true;
    }
  }
  return dirtyFields;
};

/** Host-agnostic composed editor for authoring a DIAL MCP toolset: metadata form, Setup section, validation, and save/persist orchestration via injected callbacks. */
export const ToolsetEditor: FC<ToolsetEditorProps> = ({
  initialForm,
  isLoading = false,
  toolsetId,
  onPersist,
  onPostSaveLogin,
  onToolsetsChanged,
  onSaveSuccess,
  onSaveComplete,
  onBack,
  onDirtyChange,
  buildMcpUrl,
  listToolNames,
  authActions,
  onOAuthLogin,
  resolveCredentialsLevel,
  onNotifySuccess,
  onNotifyError,
  avatarPicker,
  availableLocaleOptions,
  formatLocaleLabel,
  onRefineDescription,
  onGenerateDescription,
  avatarGeneration,
  labels,
  colors,
  typography,
  isVersionReadOnly = false,
  isNameReadOnly = false,
  isSaveDisabled: isSaveDisabledByHost = false,
}) => {
  const isEditMode = Boolean(toolsetId);
  const [draftToolsetId, setDraftToolsetId] = useState('');
  const persistedToolsetId = toolsetId || draftToolsetId;

  /*
   * A new `initialForm` identity is a new load. Counting identities gives
   * `useMetadataForm` a re-seed key, so it resets in the same render in which
   * the Setup state below resets.
   */
  const [seed, setSeed] = useState({ initialForm, key: 0 });
  /*
   * The values unsaved changes are measured against: the seeded form, then
   * whatever was last persisted.
   */
  const [baselineForm, setBaselineForm] = useState(initialForm);
  // Holds the Setup fields; its Metadata fields are superseded by `metadataValues`.
  const [setupForm, setSetupForm] = useState<ToolsetFormData>(initialForm);
  const [errors, setErrors] = useState<ToolsetFormErrors>({});
  const [dirtyFields, setDirtyFields] = useState<ToolsetDirtyFields>({});
  /*
   * Re-seeds every piece of edit-session state in the render that receives a
   * new `initialForm`, so a reused mount behaves like a fresh one: the loaded
   * form never renders against the placeholder Setup, whose endpoint the
   * Setup would list tools for, and a new load never reads as an edit.
   */
  if (seed.initialForm !== initialForm) {
    setSeed({ initialForm, key: seed.key + 1 });
    setBaselineForm(initialForm);
    setSetupForm(initialForm);
    setErrors({});
    setDirtyFields({});
    setDraftToolsetId('');
  }

  const metadataInitialValues = useMemo(
    () => pickToolsetMetadata(initialForm),
    [initialForm],
  );
  const metadataValidationOptions = useMemo(
    () => getToolsetMetadataValidationOptions(isEditMode),
    [isEditMode],
  );
  const metadata = useMetadataForm({
    initialValues: metadataInitialValues,
    validationOptions: metadataValidationOptions,
    reseedKey: seed.key,
  });
  const {
    values: metadataValues,
    setValues: setMetadataValues,
    markTouched: markMetadataTouched,
    visibleErrorCodes: metadataErrorCodes,
    attemptSubmit: attemptMetadataSubmit,
  } = metadata;

  const form = useMemo<ToolsetFormData>(
    () => ({ ...setupForm, ...metadataValues }),
    [setupForm, metadataValues],
  );

  /* Covers Metadata and Setup alike: `form` carries both, seeded from the same object. */
  const isDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(baselineForm),
    [form, baselineForm],
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const savedAuth = baselineForm.auth;
  const isApiKeyOptional = isApiKeyOptionalOnSave(
    form.auth,
    isEditMode,
    savedAuth,
  );

  const [isSaving, setIsSaving] = useState(false);
  const lastPersistedFormRef = useRef<ToolsetFormData | null>(null);

  /* A re-seeded form counts as persisted; a ref, so it is written after the render that re-seeded. */
  useEffect(() => {
    lastPersistedFormRef.current = initialForm;
  }, [initialForm]);

  const handleChange = useCallback(
    (patch: Partial<ToolsetFormData>) => {
      const { metadata: metadataPatch, setup: setupPatch } =
        splitToolsetFormPatch(patch);

      if (Object.keys(metadataPatch).length > 0) {
        setMetadataValues(metadataPatch);
        // Metadata errors show as soon as a field is edited, as they always have here.
        if ('name' in metadataPatch) markMetadataTouched(MetadataField.Name);
        if ('version' in metadataPatch) {
          markMetadataTouched(MetadataField.Version);
        }
      }

      if (Object.keys(setupPatch).length === 0) return;

      setSetupForm((prev) => ({ ...prev, ...setupPatch }));
      setDirtyFields((prev) => ({
        ...prev,
        ...getDirtyFieldsFromPatch(setupPatch),
      }));
      setErrors((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(setupPatch)) {
          delete next[key as keyof ToolsetFormErrors];
        }
        return next;
      });
    },
    [setMetadataValues, markMetadataTouched],
  );

  const handleAuthChange = useCallback(
    (patch: Partial<ToolsetAuthFormData>) => {
      setSetupForm((prev) => ({ ...prev, auth: { ...prev.auth, ...patch } }));
      setDirtyFields((prev) => ({
        ...prev,
        ...getDirtyFieldsFromPatch(patch),
      }));
      setErrors((prev) => {
        const next = { ...prev };
        const shouldClearAllAuthErrors =
          'authenticationType' in patch ||
          'withLogin' in patch ||
          'isLoggedIn' in patch;

        if (shouldClearAllAuthErrors) {
          for (const key of AUTH_ERROR_FIELDS) delete next[key];
        } else {
          for (const key of Object.keys(patch)) {
            delete next[key as keyof ToolsetFormErrors];
          }
        }
        return next;
      });

      /*
       * The auth block only includes isLoggedIn in a patch after a login or
       * logout request has actually resolved (or a successful OAuth login
       * has been recovered) — never speculatively. Keep the shared toolset
       * list in sync with that confirmed status in either direction so
       * returning to the Catalog never shows a stale pre-change snapshot.
       */
      if ('isLoggedIn' in patch) {
        void onToolsetsChanged();
      }
    },
    [onToolsetsChanged],
  );

  /**
   * Persists the form (if it has no id yet: creates it; if the form has
   * changed since it was last persisted: updates it), so the backend
   * reflects whatever the user has typed so far. Returns the toolset id on
   * success — including when nothing needed to be sent — or `null` if a
   * create/update call failed (the host surfaces the failure). Used by
   * Log In (which must not authenticate against stale endpoint/auth
   * settings).
   */
  const persistFormIfChanged = useCallback(async (): Promise<string | null> => {
    const isUnchangedSincePersist =
      persistedToolsetId &&
      lastPersistedFormRef.current != null &&
      JSON.stringify(lastPersistedFormRef.current) === JSON.stringify(form);
    if (isUnchangedSincePersist) return persistedToolsetId;

    setIsSaving(true);
    try {
      const id = await onPersist(
        form,
        persistedToolsetId,
        ToolsetPersistReason.LogIn,
      );
      if (!id) return null;
      if (!persistedToolsetId) {
        setDraftToolsetId(id);
      }
      lastPersistedFormRef.current = form;
      /* The draft now holds every edit; reported at once, ahead of the login it precedes. */
      setBaselineForm(form);
      onDirtyChange?.(false);
      await onToolsetsChanged();
      return id;
    } catch {
      // The host adapter already surfaced the failure notification.
      return null;
    } finally {
      setIsSaving(false);
    }
  }, [form, persistedToolsetId, onPersist, onToolsetsChanged, onDirtyChange]);

  const handleEnsureSaved = useCallback(
    async () => (await persistFormIfChanged()) ?? false,
    [persistFormIfChanged],
  );

  /** Validates the Setup section; Metadata is validated by `useMetadataForm`. */
  const validateSetup = useCallback(
    (data: ToolsetFormData): ToolsetFormErrors => {
      const validationLabels = labels?.validation;
      const nextErrors: ToolsetFormErrors = {};
      if (!data.endpoint.trim()) {
        nextErrors.endpoint =
          validationLabels?.endpointRequired ?? 'Endpoint is required';
      } else if (!isValidEndpointUrl(data.endpoint)) {
        nextErrors.endpoint =
          validationLabels?.endpointInvalid ?? 'Enter a valid http(s) URL';
      }
      if (!data.auth.isLoggedIn) {
        if (data.auth.authenticationType === ToolsetAuthTypes.ApiKey) {
          if (!data.auth.keyHeader?.trim()) {
            nextErrors.keyHeader =
              validationLabels?.keyHeaderRequired ?? 'Key name is required';
          }
          if (
            data.auth.withLogin === WithLogin.WithLogin &&
            !data.auth.apiKey?.trim() &&
            !isApiKeyOptionalOnSave(data.auth, isEditMode, savedAuth)
          ) {
            nextErrors.apiKey =
              validationLabels?.apiKeyRequired ?? 'API key is required';
          }
        }
        if (
          data.auth.authenticationType === ToolsetAuthTypes.OAuth &&
          data.auth.withLogin === WithLogin.WithConfig
        ) {
          if (!data.auth.clientId?.trim()) {
            nextErrors.clientId =
              validationLabels?.clientIdRequired ?? 'Client ID is required';
          }
          if (!isEditMode && !data.auth.clientSecret?.trim()) {
            nextErrors.clientSecret =
              validationLabels?.clientSecretRequired ??
              'Client secret is required';
          }
          if (!data.auth.authorizationEndpoint?.trim()) {
            nextErrors.authorizationEndpoint =
              validationLabels?.authorizationEndpointRequired ??
              'Authorization endpoint is required';
          } else if (!isValidEndpointUrl(data.auth.authorizationEndpoint)) {
            nextErrors.authorizationEndpoint =
              validationLabels?.endpointInvalid ?? 'Enter a valid http(s) URL';
          }
          if (!data.auth.tokenEndpoint?.trim()) {
            nextErrors.tokenEndpoint =
              validationLabels?.tokenEndpointRequired ??
              'Token endpoint is required';
          } else if (!isValidEndpointUrl(data.auth.tokenEndpoint)) {
            nextErrors.tokenEndpoint =
              validationLabels?.endpointInvalid ?? 'Enter a valid http(s) URL';
          }
          if (!isValidOAuthResource(data.auth.resource)) {
            nextErrors.resource =
              validationLabels?.resourceInvalid ??
              'Enter an absolute URI without a fragment';
          }
        }
      }
      return nextErrors;
    },
    [labels, isEditMode, savedAuth],
  );

  const handleSave = useCallback(async () => {
    const isMetadataValid = attemptMetadataSubmit();
    const nextErrors = validateSetup(form);
    if (!isMetadataValid || Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setIsSaving(true);
    try {
      const id = await onPersist(
        form,
        persistedToolsetId,
        ToolsetPersistReason.Save,
      );
      if (!id) return;
      setBaselineForm(form);
      await onToolsetsChanged();
      /*
       * Reported before the post-save auth attempt: the toolset is persisted at this
       * point, so a failing connection must not read as a failed save. The
       * operation follows edit mode, not the request kind — a toolset authored
       * in this session is saved through an update once its draft exists, but
       * the user created it.
       */
      onSaveSuccess(form);
      if (isApiKeyWithLogin(form.auth) && !form.auth.apiKey?.trim()) {
        onSaveComplete();
        return;
      }
      try {
        await onPostSaveLogin(id, form.auth);
        onSaveComplete();
      } catch (error) {
        const { traceId } = await getApiErrorDetails(error);
        onNotifyError(
          labels?.settings?.auth?.errorLoginFailed ??
            'Failed to log in. Please check your credentials and try again.',
          traceId,
        );
      }
    } catch {
      // The host adapter already surfaced the failure notification.
    } finally {
      setIsSaving(false);
    }
  }, [
    attemptMetadataSubmit,
    form,
    validateSetup,
    persistedToolsetId,
    onPersist,
    onToolsetsChanged,
    onSaveSuccess,
    onSaveComplete,
    onPostSaveLogin,
    onNotifyError,
    labels,
  ]);

  const descriptionRefinement = useTextRefinement({
    value: metadataValues.description,
    onChange: (description) => handleChange({ description }),
    onRefine: onRefineDescription,
    ...bindDescriptionGeneration(onGenerateDescription, {
      name: metadataValues.name,
      topics: metadataValues.topics,
    }),
    disabled: isSaving,
    resetKey: seed.key,
  });

  const renderRefinableDescription =
    onRefineDescription || onGenerateDescription
      ? (textarea: ReactNode, fieldId: string) => (
          <TextRefinementField
            isEnabled
            fieldId={fieldId}
            label={labels?.general?.form?.description.label ?? 'Description'}
            labels={labels?.refinement}
            refinement={descriptionRefinement}
            disabled={descriptionRefinement.isPending || isSaving}
          >
            {textarea}
          </TextRefinementField>
        )
      : undefined;

  const metadataLabels = useMemo(
    () => ({
      form: labels?.general?.form ?? DEFAULT_TOOLSET_METADATA_LABELS,
      avatarPicker: labels?.general?.avatarPicker,
    }),
    [labels?.general?.form, labels?.general?.avatarPicker],
  );

  /* Without offered locales `MetadataForm` renders no Locales row, so its skeleton draws none either. */
  const hasLocaleOptions = availableLocaleOptions.length > 0;
  const metadataSkeleton = useMemo(
    () => <MetadataFormSkeleton hasLocales={hasLocaleOptions} />,
    [hasLocaleOptions],
  );

  const isSaveDisabled = useMemo(
    () => !isToolsetFormValid(form, isEditMode, savedAuth),
    [form, isEditMode, savedAuth],
  );

  const visibleErrors = useMemo(() => {
    const validationLabels = labels?.validation;
    const validationErrors = validateSetup(form);
    const nextErrors = { ...errors };
    for (const key of SETUP_ERROR_FIELDS) {
      if (!dirtyFields[key]) continue;

      const message = validationErrors[key];
      if (message) {
        nextErrors[key] = message;
      } else {
        delete nextErrors[key];
      }
    }

    if (metadataErrorCodes.name === DeploymentCreationFieldErrorCode.Required) {
      nextErrors.name = validationLabels?.nameRequired ?? 'Name is required';
    } else if (
      metadataErrorCodes.name === DeploymentCreationFieldErrorCode.TooLong
    ) {
      nextErrors.name =
        validationLabels?.nameTooLong ??
        `Use ${ENTITY_NAME_MAX_LENGTH} characters or fewer.`;
    } else if (
      metadataErrorCodes.name ===
      DeploymentCreationFieldErrorCode.ControlCharacters
    ) {
      nextErrors.name =
        validationLabels?.nameControlCharacters ??
        'Remove line breaks, tabs and other control characters.';
    }
    if (
      metadataErrorCodes.description ===
      DeploymentCreationFieldErrorCode.TooLong
    ) {
      nextErrors.description =
        validationLabels?.descriptionTooLong ??
        `Use ${ENTITY_DESCRIPTION_MAX_LENGTH} characters or fewer.`;
    }
    if (
      metadataErrorCodes.version ===
      DeploymentCreationFieldErrorCode.InvalidFormat
    ) {
      nextErrors.version =
        validationLabels?.versionInvalid ??
        'Version may only contain letters, digits, dots, underscores, plus signs and hyphens, up to 64 characters; it cannot end with a dot, contain two underscores in a row, or start with an underscore';
    }
    return nextErrors;
  }, [dirtyFields, errors, form, labels, metadataErrorCodes, validateSetup]);

  const connectUrl =
    buildMcpUrl && persistedToolsetId
      ? buildMcpUrl(persistedToolsetId)
      : undefined;

  return (
    <EntityEditor
      title={
        isEditMode
          ? (labels?.layout?.editTitle ?? 'Edit toolset')
          : (labels?.layout?.createTitle ?? 'Create toolset')
      }
      onBack={onBack}
      onCancel={onBack}
      onSubmit={handleSave}
      submitLabel={
        isEditMode
          ? (labels?.layout?.saveLabel ?? 'Save')
          : (labels?.layout?.createLabel ?? 'Create')
      }
      isLoading={isLoading}
      metadataSkeleton={metadataSkeleton}
      isSubmitting={isSaving}
      isSubmitDisabled={
        isSaveDisabled ||
        isSaveDisabledByHost ||
        descriptionRefinement.isPending
      }
      metadataSectionClassName={TOOLSET_EDITOR_CLASS.metadataSection}
      setupSectionClassName={TOOLSET_EDITOR_CLASS.setupSection}
      labels={{
        backAriaLabel: labels?.layout?.backAriaLabel ?? 'Back to catalog',
        savingStatusLabel: labels?.layout?.savingStatusLabel ?? 'Saving',
        metadataTitle: labels?.layout?.metadataSectionTitle ?? 'Metadata',
        setupTitle: labels?.layout?.setupSectionTitle ?? 'Setup',
        cancelLabel: labels?.layout?.cancelLabel ?? 'Cancel',
        loadingLabel: labels?.layout?.loadingLabel ?? 'Loading toolset',
      }}
      metadata={
        <MetadataForm
          values={form}
          errors={visibleErrors}
          onChange={handleChange}
          avatarPicker={avatarPicker}
          avatarGeneration={avatarGeneration}
          availableLocaleOptions={availableLocaleOptions}
          formatLocaleLabel={formatLocaleLabel}
          renderDescription={renderRefinableDescription}
          labels={metadataLabels}
          isVersionReadOnly={isVersionReadOnly}
          isNameReadOnly={isNameReadOnly}
          versionReadOnlyTooltip={labels?.versionReadOnlyTooltip}
        />
      }
      setup={
        <SettingsForm
          form={form}
          errors={visibleErrors}
          isSaving={isSaving}
          toolsetId={persistedToolsetId}
          isEditMode={isEditMode}
          connectUrl={connectUrl}
          listToolNames={listToolNames}
          authActions={authActions}
          onOAuthLogin={onOAuthLogin}
          resolveCredentialsLevel={resolveCredentialsLevel}
          isApiKeyOptional={isApiKeyOptional}
          onNotifySuccess={onNotifySuccess}
          onNotifyError={onNotifyError}
          onChange={handleChange}
          onAuthChange={handleAuthChange}
          onEnsureSaved={handleEnsureSaved}
          labels={labels?.settings}
          colors={colors?.settings}
          typography={typography?.settings}
        />
      }
    />
  );
};
