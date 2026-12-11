import type { PromptEditorValues } from '@epam/ai-dial-prompt-editor';
import { useEffect, useState } from 'react';
import { getPrompt } from '../../server-api/prompts.api';

/** Inputs of `usePromptEditorLoader`. */
export interface PromptEditorLoaderOptions {
  /** Whether prompts are enabled; nothing loads while they are off. */
  isPromptsEnabled: boolean;
  /** The edited prompt; nothing loads in create mode (`undefined`). */
  promptId: string | undefined;
  /** Bump to load the prompt again (retry). */
  loadAttempt: number;
}

/** Ownership facts of the loaded prompt the editor's Save path needs. */
export interface LoadedPromptInfo {
  /** Whether the prompt is the user's own; only then it saves through the Save panel. */
  isMy: boolean;
  /** The prompt's folder, split into segments. */
  folderPath: string[];
}

/** The loaded prompt and the state of its request. */
export interface PromptEditorLoader {
  /** The form values of the loaded prompt; `undefined` until a load succeeds. */
  loadedValues: PromptEditorValues | undefined;
  /** Ownership facts of the loaded prompt. */
  loadedPrompt: LoadedPromptInfo | undefined;
  /** Whether a load is in flight; starts `true` in edit mode. */
  isLoading: boolean;
  /** The last load failure, `null` when none. */
  loadError: unknown;
}

/**
 * Loads the prompt the editor edits, so the editor page never imports
 * `server-api`. A load starts when the prompt, the feature or `loadAttempt`
 * changes; a superseded load never writes state.
 */
export const usePromptEditorLoader = ({
  isPromptsEnabled,
  promptId,
  loadAttempt,
}: PromptEditorLoaderOptions): PromptEditorLoader => {
  const [loadedValues, setLoadedValues] = useState<PromptEditorValues>();
  const [isLoading, setIsLoading] = useState(promptId != null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [loadedPrompt, setLoadedPrompt] = useState<LoadedPromptInfo>();

  useEffect(() => {
    if (!isPromptsEnabled || promptId == null) return;
    const cancelled = { value: false };

    const load = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const dto = await getPrompt(promptId);
        if (cancelled.value) return;
        setLoadedValues({
          name: dto.name,
          description: dto.description ?? '',
          content: dto.content,
        });
        setLoadedPrompt({
          isMy: dto.isMy === true,
          folderPath: dto.folderId ? dto.folderId.split('/') : [],
        });
      } catch (err) {
        if (!cancelled.value) setLoadError(err);
      } finally {
        if (!cancelled.value) setIsLoading(false);
      }
    };

    load();

    return () => {
      cancelled.value = true;
    };
  }, [promptId, isPromptsEnabled, loadAttempt]);

  return { loadedValues, loadedPrompt, isLoading, loadError };
};
