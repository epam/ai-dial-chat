import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ConfirmationContent,
  PublishedFolder,
} from '../../../models/details-panel';
import type { DetailsPanelProps } from '../../../models/item-details-props';
import { DetailsConfirmationKind } from '../../../types/details-confirmation';
import type { CredentialsLevel } from '../../../types/toolset-auth';
import {
  CONFIRMATIONS_REMOVING_ITEM_FROM_VIEW,
  resolveUnpublishFolder,
} from '../../../utils/details-panel';
import { getSignedInLevel } from '../../../utils/toolset-credentials';
import { CONFIRMATIONS } from './details-confirmation-table';

/** Parameters for {@link useDetailsConfirmation}. */
export interface UseDetailsConfirmationParams extends Pick<
  DetailsPanelProps,
  | 'item'
  | 'isOpen'
  | 'onClose'
  | 'onDelete'
  | 'onUnshare'
  | 'onRevokeShare'
  | 'onLogout'
  | 'onUnpublish'
  | 'isUnpublishDirect'
  | 'onRepair'
  | 'texts'
> {
  /** Folders the item is published to, from `useDetailsPublish`. */
  publishedFolders: PublishedFolder[];
  /** Display label of a published folder key, from `useDetailsPublish`. */
  formatFolderLabel: (folderKey: string) => string;
}

/** Confirmation step of the details panel: the pending kind, its handlers, and its copy. */
export const useDetailsConfirmation = ({
  item,
  isOpen,
  onClose,
  onDelete,
  onUnshare,
  onRevokeShare,
  onLogout,
  onUnpublish,
  isUnpublishDirect,
  onRepair,
  texts,
  publishedFolders,
  formatFolderLabel,
}: UseDetailsConfirmationParams) => {
  const [confirmation, setConfirmation] =
    useState<DetailsConfirmationKind | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  /* Set alongside `confirmation` only for `DeleteApiKey`, since that step can apply to either credentials slot on the same item. */
  const [pendingApiKeyDeleteLevel, setPendingApiKeyDeleteLevel] =
    useState<CredentialsLevel | null>(null);
  /*
   * Set alongside `confirmation` for `Logout`. The top-level header action
   * has only one signed-in level to log out of, resolved via
   * `getSignedInLevel`; the admin management panel can request either level
   * explicitly since both may be independently signed in.
   */
  const [pendingLogoutLevel, setPendingLogoutLevel] =
    useState<CredentialsLevel | null>(null);
  /*
   * Set alongside `confirmation` for `Unpublish` when the item is published
   * to more than one folder. Held here rather than in `ConfirmationView` so
   * that view stays presentational, and cleared on cancel and on item change.
   */
  const [selectedUnpublishFolder, setSelectedUnpublishFolder] = useState<
    string | null
  >(null);

  /* Clears the confirmation step and every value pending alongside it. */
  const resetPendingConfirmation = useCallback(() => {
    setConfirmation(null);
    setPendingApiKeyDeleteLevel(null);
    setPendingLogoutLevel(null);
    setSelectedUnpublishFolder(null);
  }, []);

  useEffect(() => {
    resetPendingConfirmation();
    setIsConfirming(false);
  }, [item.id, resetPendingConfirmation]);

  const handleRequestDelete = useCallback(() => {
    setConfirmation(DetailsConfirmationKind.Delete);
  }, []);

  const handleRequestLogout = useCallback(
    (level?: CredentialsLevel) => {
      setPendingLogoutLevel(
        level ??
          (item.credentials != null
            ? getSignedInLevel(item.credentials)
            : null),
      );
      setConfirmation(DetailsConfirmationKind.Logout);
    },
    [item.credentials],
  );

  const handleRequestUnshare = useCallback(() => {
    setConfirmation(DetailsConfirmationKind.Unshare);
  }, []);

  const handleRequestRevokeShare = useCallback(() => {
    setConfirmation(DetailsConfirmationKind.RevokeAccess);
  }, []);

  const handleRequestUnpublish = useCallback(() => {
    setConfirmation(DetailsConfirmationKind.Unpublish);
  }, []);

  const handleRequestRepair = useCallback(() => {
    setConfirmation(DetailsConfirmationKind.Repair);
  }, []);

  const handleRequestDeleteApiKey = useCallback((level: CredentialsLevel) => {
    setPendingApiKeyDeleteLevel(level);
    setConfirmation(DetailsConfirmationKind.DeleteApiKey);
  }, []);

  const handleCancelConfirmation = useCallback(() => {
    if (isConfirming) return;
    resetPendingConfirmation();
  }, [isConfirming, resetPendingConfirmation]);

  const handleConfirm = useCallback(async () => {
    if (isConfirming || confirmation == null) return;
    setIsConfirming(true);
    try {
      const isRemoved = await CONFIRMATIONS[confirmation].run({
        item,
        onDelete,
        onUnshare,
        onRevokeShare,
        onLogout,
        onUnpublish,
        onRepair,
        pendingApiKeyDeleteLevel,
        pendingLogoutLevel,
        publishedFolders,
        selectedUnpublishFolder,
      });
      resetPendingConfirmation();
      if (
        CONFIRMATIONS_REMOVING_ITEM_FROM_VIEW.has(confirmation) ||
        isRemoved
      ) {
        onClose();
      }
    } catch {
      /*
       * Failure feedback (e.g. a notification) is the caller's
       * responsibility; the item stays visible and the panel stays open.
       */
      resetPendingConfirmation();
    } finally {
      setIsConfirming(false);
    }
  }, [
    isConfirming,
    confirmation,
    pendingApiKeyDeleteLevel,
    pendingLogoutLevel,
    item,
    onDelete,
    onUnshare,
    onRevokeShare,
    onUnpublish,
    onRepair,
    selectedUnpublishFolder,
    publishedFolders,
    onLogout,
    onClose,
    resetPendingConfirmation,
  ]);

  useEffect(() => {
    if (!isOpen || confirmation == null) return;

    /*
     * Escape backs out of an open confirmation before it closes the panel.
     * Listening in the capture phase and stopping the event there keeps it
     * from the drawer's own dismiss handler, which would close the panel.
     */
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      handleCancelConfirmation();
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, confirmation, handleCancelConfirmation]);

  const confirmationContent = useMemo<ConfirmationContent | null>(
    () =>
      confirmation == null
        ? null
        : CONFIRMATIONS[confirmation].content({
            item,
            texts,
            isUnpublishDirect,
            pendingApiKeyDeleteLevel,
            publishedFolders,
            selectedUnpublishFolder,
            formatFolderLabel,
          }),
    [
      confirmation,
      item,
      pendingApiKeyDeleteLevel,
      texts,
      publishedFolders,
      formatFolderLabel,
      isUnpublishDirect,
      selectedUnpublishFolder,
    ],
  );

  /*
   * Kept separate from `isConfirming`: a confirmation that cannot run yet
   * and one already running are different states, and only the latter also
   * disables the back/cancel control. Today only `Unpublish` can be blocked,
   * and only while it is published to several folders and none is chosen.
   */
  const isConfirmDisabled =
    confirmation === DetailsConfirmationKind.Unpublish &&
    resolveUnpublishFolder(publishedFolders, selectedUnpublishFolder) == null;

  return {
    confirmation,
    isConfirming,
    selectedUnpublishFolder,
    setSelectedUnpublishFolder,
    handleRequestDelete,
    handleRequestLogout,
    handleRequestUnshare,
    handleRequestRevokeShare,
    handleRequestUnpublish,
    handleRequestDeleteApiKey,
    handleRequestRepair,
    handleCancelConfirmation,
    handleConfirm,
    confirmationContent,
    isConfirmDisabled,
  };
};
