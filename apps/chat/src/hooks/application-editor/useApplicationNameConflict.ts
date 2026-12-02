import {
  type DeploymentCreationFormFieldErrors,
  MetadataField,
  type UseMetadataFormResult,
} from '@epam/ai-dial-builder-form';
import type { TFunction } from 'i18next';
import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useMemo,
  useState,
} from 'react';
import type { AppsEditorI18nKeys } from '../../constants/translation-keys';
import { translateDeploymentCreationErrors } from '../../utils/entity-field-validation';

/** The name/version pair a create or rename was rejected for as already taken. */
export interface ConflictedIdentity {
  name: string;
  version: string;
  messageKey: AppsEditorI18nKeys;
}

interface Params {
  /** The editor's Metadata form. */
  metadata: Pick<
    UseMetadataFormResult,
    'values' | 'visibleErrorCodes' | 'markTouched'
  >;
  t: TFunction;
}

/** The Metadata errors an application editor shows, and the Name and Version blur handlers. */
export interface ApplicationNameConflict {
  /** Translated Metadata errors, with the conflict message on Name while the identity still matches. */
  metadataErrors: DeploymentCreationFormFieldErrors;
  /** Records the identity a save was rejected for; `null` clears it. */
  setConflictedIdentity: Dispatch<SetStateAction<ConflictedIdentity | null>>;
  handleNameBlur: () => void;
  handleVersionBlur: () => void;
}

/**
 * Keeps the "name already taken" error of `ApplicationFormEditor` on the
 * Name field. The rejected identity is recorded by the editor's save, and the
 * error is derived from it on every render, so it disappears as soon as the
 * user changes the name or the version, and comes back if they type the same
 * pair again. A Name validation error always wins over it.
 */
export const useApplicationNameConflict = ({
  metadata,
  t,
}: Params): ApplicationNameConflict => {
  /*
   * The name/version pair a create was rejected for with 409. The conflict
   * error stays on the Name field until the user changes either value.
   */
  const [conflictedIdentity, setConflictedIdentity] = useState<{
    name: string;
    version: string;
    messageKey: AppsEditorI18nKeys;
  } | null>(null);
  const isNameConflicted =
    conflictedIdentity != null &&
    conflictedIdentity.name === metadata.values.name.trim() &&
    conflictedIdentity.version === metadata.values.version.trim();

  const metadataErrors = useMemo(() => {
    const errors = translateDeploymentCreationErrors(
      metadata.visibleErrorCodes,
      t,
    );
    if (isNameConflicted && !errors.name) {
      errors.name = t(conflictedIdentity.messageKey);
    }
    return errors;
  }, [conflictedIdentity, isNameConflicted, metadata.visibleErrorCodes, t]);

  const { markTouched } = metadata;
  const handleNameBlur = useCallback(
    () => markTouched(MetadataField.Name),
    [markTouched],
  );
  const handleVersionBlur = useCallback(
    () => markTouched(MetadataField.Version),
    [markTouched],
  );

  return {
    metadataErrors,
    setConflictedIdentity,
    handleNameBlur,
    handleVersionBlur,
  };
};
