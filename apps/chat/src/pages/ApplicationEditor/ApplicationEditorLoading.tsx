import { EntityEditor } from '@epam/ai-dial-builder-form';
import type { FC } from 'react';
import { memo, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import {
  ButtonsI18nKeys,
  EditorI18nKeys,
} from '../../constants/translation-keys';
import { useDeployments } from '../../context/DeploymentsContext';
import type {
  ApplicationEditorContext,
  ApplicationEditorFormDefinition,
  ApplicationSetupValues,
} from '../../models/application-editor';
import { ROUTES } from '../../types/routes';

interface Props {
  /** The kind the route resolves to while the schema list is still loading. */
  definition: ApplicationEditorFormDefinition<ApplicationSetupValues>;
  isEditMode: boolean;
}

/* Never rendered: this editor unmounts as soon as the schema list arrives. */
const PENDING_CONTENT = <></>;
const noop = () => undefined;

/**
 * The application editor while the schema list that decides its kind is
 * still loading: the editor's header, with Back and Cancel, above skeletons
 * of its Metadata and Setup sections.
 */
const ApplicationEditorLoading: FC<Props> = ({ definition, isEditMode }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { schemas } = useDeployments();
  const context = useMemo<ApplicationEditorContext>(
    () => ({ searchParams, schemas, t }),
    [searchParams, schemas, t],
  );

  const handleLeave = useCallback(() => {
    navigate(ROUTES.Catalog);
  }, [navigate]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <EntityEditor
        title={
          definition.getTitle?.(context, isEditMode) ??
          t(
            isEditMode
              ? definition.messageKeys.editTitle
              : definition.messageKeys.createTitle,
          )
        }
        onBack={handleLeave}
        onCancel={handleLeave}
        onSubmit={noop}
        submitLabel={t(
          isEditMode ? ButtonsI18nKeys.Save : ButtonsI18nKeys.Create,
        )}
        isLoading
        labels={{
          backAriaLabel: t(EditorI18nKeys.BackAriaLabel),
          loadingLabel: t(definition.messageKeys.loadingOverlay),
          metadataTitle: t(EditorI18nKeys.MetadataSectionTitle),
          setupTitle: t(EditorI18nKeys.SetupSectionTitle),
          cancelLabel: t(ButtonsI18nKeys.Cancel),
        }}
        metadata={PENDING_CONTENT}
        setup={PENDING_CONTENT}
      />
    </div>
  );
};

export default memo(ApplicationEditorLoading);
