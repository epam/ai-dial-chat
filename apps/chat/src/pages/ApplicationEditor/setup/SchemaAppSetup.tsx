import { FormFieldSkeleton } from '@epam/ai-dial-builder-form';
import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  ErrorMessageNotification,
  ErrorText,
  type JsonSchema,
  NoDataContent,
  SchemaRenderer,
  SchemaRendererVariant,
  SkeletonShimmer,
  LiveRegionPoliteness,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import type { FC, ReactNode } from 'react';
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { AppsEditorI18nKeys } from '../../../constants/translation-keys';
import { requestApplicationSchema } from '../../../hooks/application-editor/application-schema-request';
import type {
  ApplicationSetupProps,
  SchemaApplicationSetup,
} from '../../../models/application-editor';
import { AppsEditorQuery } from '../../../types/apps-editor';
import {
  getSchemaTopLevelDefaults,
  hasVisibleSchemaProperties,
} from '../../../utils/application-editor';

type Props = ApplicationSetupProps<SchemaApplicationSetup>;

/** Setup of an editor-less schema app: a form rendered from the schema's JSON schema, saved as `applicationProperties`. */
const SchemaAppSetup: FC<Props> = ({
  value,
  errors,
  onChange,
  onInitialize,
  isEditMode,
  onReadyChange,
}) => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const propertiesErrorId = useId();
  const schemaId = searchParams.get(AppsEditorQuery.Schema) ?? '';
  /*
   * An edited app's `loadSetup` already requested the schema the deployment
   * names; it is used when the route asks for that same schema.
   */
  const loadedSchema =
    isEditMode && value.loadedSchema?.schemaId === schemaId
      ? value.loadedSchema
      : undefined;
  const [requestedSchema, setRequestedSchema] = useState<JsonSchema>();
  const [hasRequestError, setHasRequestError] = useState(false);

  useEffect(() => {
    if (loadedSchema) return;
    let isCancelled = false;
    const loadSchema = async () => {
      if (!schemaId) {
        setHasRequestError(true);
        return;
      }
      setHasRequestError(false);
      try {
        const loaded = await requestApplicationSchema(schemaId);
        if (!isCancelled) setRequestedSchema(loaded);
      } catch {
        if (!isCancelled) setHasRequestError(true);
      }
    };
    void loadSchema();
    return () => {
      isCancelled = true;
    };
  }, [loadedSchema, schemaId]);

  const schema = loadedSchema ? loadedSchema.schema : requestedSchema;
  const hasLoadError = loadedSchema
    ? loadedSchema.schema === undefined
    : hasRequestError;

  /*
   * Loading an edited app replaces the whole setup, so the schema's required
   * list is re-applied whenever it differs from the one in the setup. It is a
   * set, so only membership is compared.
   */
  const schemaRequired = schema?.required;
  const isRequiredSynced =
    schemaRequired !== undefined &&
    schemaRequired.length === value.requiredProperties.length &&
    schemaRequired.every((name) => value.requiredProperties.includes(name));
  const handleInitialize = onInitialize ?? onChange;
  useEffect(() => {
    if (schemaRequired && !isRequiredSynced) {
      handleInitialize({ requiredProperties: schemaRequired });
    }
  }, [schemaRequired, isRequiredSynced, handleInitialize]);

  /*
   * The renderer reads `defaultValue` once on mount, so an edited app waits
   * for its loaded properties before the form appears.
   */
  const isFormReady =
    schema !== undefined && !(isEditMode && value.properties === undefined);

  /* The schema is the server data here; the page's own skeleton has already covered the saved properties. */
  const {
    showPlaceholder,
    showSkeleton,
    placeholderClassName,
    showContent,
    contentClassName,
  } = useSkeletonTiming(!hasLoadError && !isFormReady, { crossfade: true });

  /*
   * Until the schema's required list is in the setup, validation would let a
   * save through with required fields empty, so the page's Create/Save waits —
   * and it waits for the form to replace the skeleton, too.
   */
  const isReady =
    isFormReady && showContent && (!schema?.required || isRequiredSynced);
  /* Reported before paint: the Setup mounts only once the page has loaded, and Save must not show enabled in between. */
  useLayoutEffect(() => {
    onReadyChange(isReady);
  }, [isReady, onReadyChange]);

  /*
   * Applied once, when the form mounts: the renderer fills in schema defaults
   * only without a `defaultValue`, so an edited app gets the defaults of
   * properties added to the schema after it was saved merged in here.
   */
  const defaultValue = useMemo(
    () =>
      schema && value.properties
        ? { ...getSchemaTopLevelDefaults(schema), ...value.properties }
        : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once, when the form mounts
    [isFormReady],
  );

  const handlePropertiesChange = useCallback(
    (properties: Record<string, unknown>) => onChange({ properties }),
    [onChange],
  );

  /*
   * The renderer reports the defaults it filled in once on mount; that is
   * initialisation, not an edit.
   */
  const handleDefaultValues = useCallback(
    (properties: Record<string, unknown>) => handleInitialize({ properties }),
    [handleInitialize],
  );

  /* Error, empty and form wait for the skeleton: until the schema is in, its settings are unknown, not empty. */
  let content: ReactNode = null;
  if (hasLoadError) {
    content = (
      <ErrorMessageNotification
        message={t(AppsEditorI18nKeys.SchemaFormLoadFailed)}
      />
    );
  } else if (isFormReady && !hasVisibleSchemaProperties(schema)) {
    content = <NoDataContent title={t(AppsEditorI18nKeys.SchemaFormEmpty)} />;
  } else if (isFormReady) {
    content = (
      <>
        <ErrorText
          announce={LiveRegionPoliteness.Assertive}
          id={propertiesErrorId}
          text={errors.properties}
          className="mb-2 block"
        />
        <SchemaRenderer
          schema={schema}
          variant={SchemaRendererVariant.Flat}
          defaultValue={defaultValue}
          // After a blocked save every missing required field is marked, not only the touched ones.
          skipUntouched={!errors.properties}
          onChange={handlePropertiesChange}
          onDefaultValues={handleDefaultValues}
        />
      </>
    );
  }

  return (
    <div className="relative flex flex-col">
      {showPlaceholder && (
        <SkeletonShimmer
          label={
            showSkeleton
              ? t(AppsEditorI18nKeys.SchemaFormLoadingLabel)
              : undefined
          }
          className={mergeClasses('flex flex-col gap-4', placeholderClassName)}
        >
          <FormFieldSkeleton />
          <FormFieldSkeleton />
          <FormFieldSkeleton />
        </SkeletonShimmer>
      )}
      {showContent && (
        <div className={mergeClasses('flex flex-col', contentClassName)}>
          {content}
        </div>
      )}
    </div>
  );
};

export default memo(SchemaAppSetup);
