import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AvatarGenerationState,
  type AddAvatarAction,
  type UseAvatarGenerationOptions,
} from '../models/avatar-generation';

/**
 * Runs "Generate icon" for `MetadataForm` and returns its presentational
 * state, or `undefined` without host wiring. A new request supersedes the
 * previous one, unmounting, removing the wiring or the host disabling it (for
 * example on Save) cancels it, and the icon is replaced only when a request
 * succeeds and the icon has not changed since the click. The action is
 * disabled while the Name is blank.
 * @param options - host wiring, current values and the form's `onChange`
 */
export const useAvatarGeneration = ({
  generation,
  values,
  onChange,
}: UseAvatarGenerationOptions): AddAvatarAction | undefined => {
  const [state, setState] = useState(AvatarGenerationState.Idle);
  const controllerRef = useRef<AbortController | undefined>(undefined);
  const latest = useRef({ generation, values, onChange });
  useLayoutEffect(() => {
    latest.current = { generation, values, onChange };
  });

  const hasGeneration = Boolean(generation);
  const isHostDisabled = generation?.isDisabled === true;
  useEffect(() => {
    if (hasGeneration && !isHostDisabled) return undefined;
    if (controllerRef.current) {
      controllerRef.current.abort();
      controllerRef.current = undefined;
      setState(AvatarGenerationState.Idle);
    }
    return undefined;
  }, [hasGeneration, isHostDisabled]);
  useEffect(
    () => () => {
      controllerRef.current?.abort();
      controllerRef.current = undefined;
    },
    [],
  );
  useEffect(() => {
    setState((previous) =>
      previous === AvatarGenerationState.Error
        ? AvatarGenerationState.Idle
        : previous,
    );
  }, [values.iconUrl]);

  const handleGenerate = useCallback(async () => {
    const current = latest.current;
    if (!current.generation) return;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState(AvatarGenerationState.Pending);
    const originalIconUrl = current.values.iconUrl;
    const isIconChanged = () =>
      latest.current.values.iconUrl !== originalIconUrl;
    try {
      const iconUrl = await current.generation.onGenerate(
        current.values,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (isIconChanged()) {
        setState(AvatarGenerationState.Idle);
        return;
      }
      latest.current.onChange({ iconUrl });
      setState(AvatarGenerationState.Success);
    } catch {
      if (controller.signal.aborted) return;
      setState(
        isIconChanged()
          ? AvatarGenerationState.Idle
          : AvatarGenerationState.Error,
      );
    } finally {
      if (controllerRef.current === controller)
        controllerRef.current = undefined;
    }
  }, []);

  const labels = generation?.labels;
  const isDisabled = generation?.isDisabled === true || !values.name.trim();
  return useMemo(() => {
    if (!hasGeneration) return undefined;
    return {
      label: labels?.generateLabel ?? 'Generate icon',
      pendingLabel: labels?.generatingLabel ?? 'Generating icon',
      isPending: state === AvatarGenerationState.Pending,
      isDisabled,
      errorMessage:
        state === AvatarGenerationState.Error
          ? (labels?.errorLabel ??
            'Could not generate the icon. Please try again.')
          : undefined,
      statusAnnouncement:
        state === AvatarGenerationState.Success
          ? (labels?.successAriaLabel ?? 'Icon generated')
          : undefined,
      onClick: () => {
        void handleGenerate();
      },
    };
  }, [hasGeneration, labels, state, isDisabled, handleGenerate]);
};
