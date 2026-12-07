import type { MetadataFormAvatarAction } from '@epam/ai-dial-builder-form';
import type { MetadataGenerationIconEntityType } from '@epam/ai-dial-chat-api-client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EditorI18nKeys } from '../../constants/translation-keys';
import { generateIcon } from '../../server-api/metadata-generation.api';
import { useIsTextRefinementAvailable } from '../useTextRefinementCallback';

/** The editor's current, possibly unsaved, metadata that an icon is generated from. */
export interface IconGenerationInputs {
  name: string;
  description?: string;
  topics: readonly string[];
}

interface Params {
  /** Kind of entity the editor edits. */
  entityType: MetadataGenerationIconEntityType;
  /** Reads the editor's current values at click time; keep its identity stable. */
  getInputs: () => IconGenerationInputs;
  /** Applies the generated icon reference to the editor's form, the way a picked file is applied. */
  onGenerated: (iconUrl: string) => void;
  /** Whether the Name is blank; generating needs a Name, so the action is disabled then. */
  isNameBlank: boolean;
  /** Whether the editor is saving or otherwise unavailable. */
  isDisabled: boolean;
}

enum IconGenerationState {
  Idle = 'idle',
  Pending = 'pending',
  Success = 'success',
  Error = 'error',
}

/**
 * Builds the "Generate icon" action that `MetadataForm` renders beside the
 * avatar, or `undefined` while AI text capability is unavailable. It keeps its
 * own request, pending and error state, apart from the Description's, so
 * either generation can run while the other is pending or failed. A new
 * request supersedes the previous one, and leaving the editor or changing the
 * entity type cancels it; the current icon is only replaced when a request
 * succeeds. The object identity changes only with its visible state.
 */
export const useIconGeneration = ({
  entityType,
  getInputs,
  onGenerated,
  isNameBlank,
  isDisabled,
}: Params): MetadataFormAvatarAction | undefined => {
  const { t } = useTranslation();
  const isAvailable = useIsTextRefinementAvailable();
  const [state, setState] = useState(IconGenerationState.Idle);
  const controllerRef = useRef<AbortController | undefined>(undefined);
  const onGeneratedRef = useRef(onGenerated);
  useEffect(() => {
    onGeneratedRef.current = onGenerated;
  });

  useEffect(
    () => () => {
      controllerRef.current?.abort();
      controllerRef.current = undefined;
    },
    [entityType],
  );

  const run = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState(IconGenerationState.Pending);
    try {
      const { name, description, topics } = getInputs();
      const iconUrl = await generateIcon(
        entityType,
        name,
        description,
        topics,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      onGeneratedRef.current(iconUrl);
      setState(IconGenerationState.Success);
    } catch {
      if (controller.signal.aborted) return;
      setState(IconGenerationState.Error);
    }
  }, [entityType, getInputs]);

  return useMemo(() => {
    if (!isAvailable) return undefined;
    return {
      label: t(EditorI18nKeys.GenerateIconButtonLabel),
      pendingLabel: t(EditorI18nKeys.GenerateIconPending),
      isPending: state === IconGenerationState.Pending,
      isDisabled: isDisabled || isNameBlank,
      errorMessage:
        state === IconGenerationState.Error
          ? t(EditorI18nKeys.GenerateIconError)
          : undefined,
      statusAnnouncement:
        state === IconGenerationState.Success
          ? t(EditorI18nKeys.GenerateIconSuccess)
          : undefined,
      onClick: () => {
        void run();
      },
    };
  }, [isAvailable, isDisabled, isNameBlank, run, state, t]);
};
