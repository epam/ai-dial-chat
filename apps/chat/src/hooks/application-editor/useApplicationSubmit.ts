import type { UseMetadataFormResult } from '@epam/ai-dial-builder-form';
import { useCallback, useState } from 'react';
import type {
  ApplicationEditorFormDefinition,
  ApplicationSetupValues,
} from '../../models/application-editor';
import type { ApplicationSetupState } from './useApplicationSetupState';

interface Params {
  definition: ApplicationEditorFormDefinition<ApplicationSetupValues>;
  /** The editor's Metadata form, validated first on submit. */
  metadata: Pick<UseMetadataFormResult, 'attemptSubmit'>;
  /** The Setup values the kind's confirmation check reads. */
  setup: ApplicationSetupValues;
  /** Validates the Setup second; shows its errors and returns `false` when it is invalid. */
  validateSetupForSubmit: ApplicationSetupState['validateSetupForSubmit'];
  /** Whether Save goes through the Save panel. */
  isSavePanelFlow: boolean;
  /** Notifies and returns `true` when a create is no longer allowed. */
  isCreationBlocked: () => boolean;
  /** Opens the Save panel. */
  openSavePanel: () => void;
  /** Saves without the Save panel. */
  persist: () => Promise<void>;
}

/** The submit of an application editor and its confirmation popup. */
export interface ApplicationSubmit {
  /** Validates both forms, asks for confirmation when the kind needs it, then saves. */
  handleSubmit: () => void;
  /** Whether the confirmation popup is open. */
  isConfirmOpen: boolean;
  /** Closes the confirmation popup and saves. */
  handleConfirm: () => void;
  /** Closes the confirmation popup without saving; stable. */
  handleConfirmClose: () => void;
}

/**
 * Owns the submit of `ApplicationFormEditor`: the order of the Metadata and
 * Setup checks that block it (each form validates and shows its own errors),
 * the kind's optional confirmation popup, and the
 * choice between the Save panel and a direct save, re-checking the creation
 * permission before the panel opens.
 */
export const useApplicationSubmit = ({
  definition,
  metadata,
  setup,
  validateSetupForSubmit,
  isSavePanelFlow,
  isCreationBlocked,
  openSavePanel,
  persist,
}: Params): ApplicationSubmit => {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  const proceedWithSave = useCallback(() => {
    if (isSavePanelFlow) {
      if (isCreationBlocked()) return;
      openSavePanel();
      return;
    }
    void persist();
  }, [isCreationBlocked, isSavePanelFlow, openSavePanel, persist]);

  const { attemptSubmit } = metadata;
  const handleSubmit = useCallback(() => {
    if (!attemptSubmit()) return;
    if (!validateSetupForSubmit()) return;

    if (definition.needsConfirmation?.(setup)) {
      setIsConfirmOpen(true);
      return;
    }
    proceedWithSave();
  }, [
    attemptSubmit,
    definition,
    proceedWithSave,
    setup,
    validateSetupForSubmit,
  ]);

  const handleConfirm = useCallback(() => {
    setIsConfirmOpen(false);
    proceedWithSave();
  }, [proceedWithSave]);

  const handleConfirmClose = useCallback(() => setIsConfirmOpen(false), []);

  return { handleSubmit, isConfirmOpen, handleConfirm, handleConfirmClose };
};
