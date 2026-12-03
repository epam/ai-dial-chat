import type { UseMetadataFormResult } from '@epam/ai-dial-builder-form';
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { ApplicationSetupHandle } from '../../models/application-editor';

interface Params {
  /** The Setup's handle; its `startPreview` saves the Setup for the preview. */
  setupRef: RefObject<ApplicationSetupHandle | null>;
  /** The editor's Metadata form, whose values the preview save sends. */
  metadata: Pick<UseMetadataFormResult, 'values'>;
  /** The editor's busy flag, set while the preview save is in flight. */
  setIsSaving: Dispatch<SetStateAction<boolean>>;
}

/** The full-page preview state of an application editor. */
export interface ApplicationPreview {
  /** Whether the preview replaces the editor. */
  isPreviewing: boolean;
  /** The `Preview`'s key; bumped to start a fresh preview session. */
  previewResetKey: number;
  /** Remounts the `Preview`; the Setup's `onPreviewReset`. */
  handlePreviewReset: () => void;
  /** Leaves the preview; the `Preview`'s `onExit`. */
  handleExitPreview: () => void;
  /** Ref callback for every rendered Preview button, so focus can return to the visible one. */
  registerPreviewButton: (
    node: HTMLButtonElement | null,
  ) => (() => void) | undefined;
  /** Saves the Setup for a preview, then shows the preview; stays in the editor when the save fails. */
  handlePreviewStart: () => Promise<void>;
}

/**
 * Owns the full-page preview of `ApplicationFormEditor`: whether it shows,
 * the key that remounts it for a fresh session, and the focus return to the
 * visible Preview button when it closes. Starting the preview saves the Setup
 * first and sets the editor's shared `isSaving`, so the editor shows its
 * saving overlay meanwhile, as `app-preview-chat` requires.
 */
export const useApplicationPreview = ({
  setupRef,
  metadata,
  setIsSaving,
}: Params): ApplicationPreview => {
  const [isPreviewing, setIsPreviewing] = useState(false);
  /*
   * Bumped whenever a save reports a real configuration change, remounting
   * the preview so the next preview starts a fresh session.
   */
  const [previewResetKey, setPreviewResetKey] = useState(0);

  const handlePreviewReset = useCallback(
    () => setPreviewResetKey((prev) => prev + 1),
    [],
  );

  const handleExitPreview = useCallback(() => setIsPreviewing(false), []);

  /*
   * The layout renders its actions twice (header and mobile bar) and hides one
   * with CSS, so every rendered Preview button is tracked and the visible one
   * gets focus back when the preview closes.
   */
  const previewButtonsRef = useRef(new Set<HTMLButtonElement>());
  const registerPreviewButton = useCallback(
    (node: HTMLButtonElement | null) => {
      if (!node) return;
      const buttons = previewButtonsRef.current;
      buttons.add(node);
      return () => {
        buttons.delete(node);
      };
    },
    [],
  );

  const wasPreviewingRef = useRef(isPreviewing);
  useEffect(() => {
    const wasPreviewing = wasPreviewingRef.current;
    wasPreviewingRef.current = isPreviewing;
    if (!wasPreviewing || isPreviewing) return;
    const buttons = [...previewButtonsRef.current];
    const target =
      buttons.find((button) => button.getClientRects().length > 0) ??
      buttons[0];
    target?.focus();
  }, [isPreviewing]);

  const handlePreviewStart = useCallback(async () => {
    const startPreview = setupRef.current?.startPreview;
    if (!startPreview) return;

    setIsSaving(true);
    try {
      await startPreview(metadata.values);
      setIsPreviewing(true);
    } catch {
      // The Setup component shows its own save error inline.
    } finally {
      setIsSaving(false);
    }
  }, [metadata.values, setIsSaving, setupRef]);

  return {
    isPreviewing,
    previewResetKey,
    handlePreviewReset,
    handleExitPreview,
    registerPreviewButton,
    handlePreviewStart,
  };
};
