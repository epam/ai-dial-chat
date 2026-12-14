import type {
  IconGenerationCallback,
  MetadataFormAvatarGeneration,
} from '@epam/ai-dial-builder-form';
import type { MetadataGenerationIconEntityType } from '@epam/ai-dial-chat-api-client';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { EditorI18nKeys } from '../../constants/translation-keys';
import { generateIcon } from '../../server-api/metadata-generation.api';
import { useIsIconGenerationAvailable } from './useIsIconGenerationAvailable';

/**
 * Supplies `MetadataForm.avatarGeneration` for an editor, or `undefined` while
 * icon generation is unavailable. The form owns the request state and applies
 * the returned icon; this adapter only sends the request and the copy.
 * @param entityType - kind of entity the editor edits
 * @param isDisabled - whether the editor is saving or otherwise unavailable
 */
export const useIconGeneration = (
  entityType: MetadataGenerationIconEntityType,
  isDisabled: boolean,
): MetadataFormAvatarGeneration | undefined => {
  const { t } = useTranslation();
  const isAvailable = useIsIconGenerationAvailable();
  const onGenerate = useCallback<IconGenerationCallback>(
    ({ name, description, topics }, signal) =>
      generateIcon(entityType, name, description, topics, signal),
    [entityType],
  );
  const labels = useMemo(
    () => ({
      generateLabel: t(EditorI18nKeys.GenerateIconButtonLabel),
      generatingLabel: t(EditorI18nKeys.GenerateIconPending),
      errorLabel: t(EditorI18nKeys.GenerateIconError),
      successAriaLabel: t(EditorI18nKeys.GenerateIconSuccess),
    }),
    [t],
  );
  return useMemo(
    () => (isAvailable ? { onGenerate, isDisabled, labels } : undefined),
    [isAvailable, onGenerate, isDisabled, labels],
  );
};
