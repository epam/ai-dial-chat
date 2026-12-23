import { ConfirmationPopupVariant } from '@epam/ai-dial-ui-kit';
import type { ReactNode } from 'react';
import type {
  ConfirmationContent,
  PublishedFolder,
} from '../../../models/details-panel';
import type { DetailsPanelProps } from '../../../models/item-details-props';
import { DetailsConfirmationKind } from '../../../types/details-confirmation';
import { CredentialsLevel } from '../../../types/toolset-auth';
import { UnpublishOutcome } from '../../../types/unpublish-outcome';
import {
  DEFAULT_DELETE_CONSEQUENCES,
  DEFAULT_REVOKE_SHARE_CONSEQUENCES,
  DEFAULT_UNPUBLISH_CONSEQUENCES,
  DEFAULT_UNSHARE_CONSEQUENCES,
  defaultDeleteApiKeyConfirmMessage,
  resolveUnpublishFolder,
} from '../../../utils/details-panel';

/** What a confirmation's action reads: the item, its callbacks and the pending selections. */
export interface ConfirmationRunContext extends Pick<
  DetailsPanelProps,
  | 'item'
  | 'onDelete'
  | 'onUnshare'
  | 'onRevokeShare'
  | 'onLogout'
  | 'onUnpublish'
  | 'onRepair'
> {
  pendingApiKeyDeleteLevel: CredentialsLevel | null;
  pendingLogoutLevel: CredentialsLevel | null;
  publishedFolders: PublishedFolder[];
  selectedUnpublishFolder: string | null;
}

/** What a confirmation's copy reads: the item, the host texts and the pending selections. */
export interface ConfirmationContentContext extends Pick<
  DetailsPanelProps,
  'item' | 'texts' | 'isUnpublishDirect'
> {
  pendingApiKeyDeleteLevel: CredentialsLevel | null;
  publishedFolders: PublishedFolder[];
  selectedUnpublishFolder: string | null;
  formatFolderLabel: (folderKey: string) => string;
}

/** One confirmation kind: the action it confirms and the copy it shows. */
export interface ConfirmationEntry {
  /**
   * Runs the confirmed action and resolves to whether the item left the
   * caller's view, which closes the panel. `Delete` destroys the item and
   * `Unshare` drops the caller's own grant, so both resolve `true`;
   * `Unpublish` does only when the folder was removed right away;
   * `Logout`, `RevokeAccess`, `DeleteApiKey` and `Repair` leave the item in
   * place and resolve `false`.
   */
  run: (ctx: ConfirmationRunContext) => Promise<boolean>;
  /** Builds the confirmation copy. */
  content: (ctx: ConfirmationContentContext) => ConfirmationContent;
}

const unpublishContent = ({
  item,
  texts,
  isUnpublishDirect,
  publishedFolders,
  selectedUnpublishFolder,
  formatFolderLabel,
}: ConfirmationContentContext): ConfirmationContent => {
  const unpublishLabel = texts?.unpublishLabel ?? 'Unpublish';
  const isSingleFolder = publishedFolders.length === 1;
  const singleFolderLabel = isSingleFolder
    ? formatFolderLabel(publishedFolders[0].key)
    : '';
  const isFolderDirect = (folder: PublishedFolder): boolean =>
    isUnpublishDirect?.(item, folder.segments) === true;
  const isSingleDirect = isSingleFolder && isFolderDirect(publishedFolders[0]);
  const isEveryFolderDirect =
    publishedFolders.length > 1 && publishedFolders.every(isFolderDirect);
  const isSomeFolderDirect =
    !isEveryFolderDirect && publishedFolders.some(isFolderDirect);
  const chosenFolder = resolveUnpublishFolder(
    publishedFolders,
    selectedUnpublishFolder,
  );
  const isChosenDirect = chosenFolder != null && isFolderDirect(chosenFolder);
  const singleFolderMessage =
    (isSingleDirect
      ? texts?.unpublishConfirmMessageDirect
      : texts?.unpublishConfirmMessage)?.(item.name, singleFolderLabel) ??
    (isSingleDirect ? (
      <>
        Unpublish <strong>{item.name}</strong> from "{singleFolderLabel}"? It is
        removed for everyone right away.
      </>
    ) : (
      <>
        Unpublish <strong>{item.name}</strong> from "{singleFolderLabel}"? The
        request is submitted for admin approval.
      </>
    ));
  let multiFolderMessage: ReactNode;
  if (isEveryFolderDirect) {
    multiFolderMessage = texts?.unpublishSelectFolderMessageDirect?.(
      item.name,
    ) ?? (
      <>
        Choose which folder to unpublish <strong>{item.name}</strong> from.
      </>
    );
  } else if (isSomeFolderDirect) {
    multiFolderMessage = texts?.unpublishSelectFolderMessageMixed?.(
      item.name,
    ) ?? (
      <>
        Choose which folder to unpublish <strong>{item.name}</strong> from.
        Removal from a folder you approve takes effect right away; other folders
        get an admin approval request.
      </>
    );
  } else {
    multiFolderMessage = texts?.unpublishSelectFolderMessage?.(item.name) ?? (
      <>
        Choose which folder to unpublish <strong>{item.name}</strong> from. The
        request is submitted for admin approval.
      </>
    );
  }
  return {
    title: texts?.unpublishConfirmTitle ?? unpublishLabel,
    message: isSingleFolder ? singleFolderMessage : multiFolderMessage,
    consequences:
      texts?.unpublishConfirmConsequences ?? DEFAULT_UNPUBLISH_CONSEQUENCES,
    confirmLabel: unpublishLabel,
    loadingStatusLabel: isChosenDirect
      ? (texts?.unpublishingDirectStatusLabel ?? 'Unpublishing…')
      : (texts?.unpublishingStatusLabel ?? 'Requesting unpublish'),
    /*
     * Everyone loses access to the published copy and the owner must
     * publish again to restore it — the same reasoning as revoke, with
     * the same caveat that the source item is untouched.
     */
    variant: ConfirmationPopupVariant.Danger,
  };
};

/**
 * Every details confirmation kind with its action and copy. Typed as a full
 * `Record`, so a new `DetailsConfirmationKind` member fails to compile until
 * it has an entry here.
 */
export const CONFIRMATIONS: Record<DetailsConfirmationKind, ConfirmationEntry> =
  {
    [DetailsConfirmationKind.Delete]: {
      run: async ({ item, onDelete }) => {
        await onDelete?.(item);
        return true;
      },
      content: ({ item, texts }) => {
        const deleteLabel = texts?.deleteActionLabel ?? 'Delete';
        return {
          title: texts?.deleteConfirmTitle ?? deleteLabel,
          message: texts?.deleteConfirmMessage?.(item.name) ?? (
            <>
              Are you sure you want to delete <strong>{item.name}</strong>? This
              action is permanent and cannot be undone.
            </>
          ),
          consequences:
            texts?.deleteConfirmConsequences ?? DEFAULT_DELETE_CONSEQUENCES,
          confirmLabel: deleteLabel,
          loadingStatusLabel: texts?.deletingStatusLabel ?? 'Deleting',
          variant: ConfirmationPopupVariant.Danger,
        };
      },
    },
    [DetailsConfirmationKind.Unshare]: {
      run: async ({ item, onUnshare }) => {
        await onUnshare?.(item);
        return true;
      },
      content: ({ item, texts }) => {
        const unshareLabel = texts?.unshareLabel ?? 'Remove from My List';
        return {
          title: texts?.unshareConfirmTitle ?? unshareLabel,
          message: texts?.unshareConfirmMessage?.(item.name) ?? (
            <>
              Remove <strong>{item.name}</strong> from your list? You&apos;ll
              need a new invitation to access it again.
            </>
          ),
          consequences:
            texts?.unshareConfirmConsequences ?? DEFAULT_UNSHARE_CONSEQUENCES,
          confirmLabel: unshareLabel,
          loadingStatusLabel: texts?.unsharingStatusLabel ?? 'Removing',
          /*
           * Removal only revokes the caller's own access and is recoverable
           * with a new invitation, so it is not framed as destructive.
           */
          variant: ConfirmationPopupVariant.Info,
        };
      },
    },
    [DetailsConfirmationKind.RevokeAccess]: {
      run: async ({ item, onRevokeShare }) => {
        await onRevokeShare?.(item);
        return false;
      },
      content: ({ item, texts }) => {
        const revokeShareLabel = texts?.revokeShareLabel ?? 'Revoke access';
        return {
          title: texts?.revokeShareConfirmTitle ?? revokeShareLabel,
          message: texts?.revokeShareConfirmMessage?.(item.name) ?? (
            <>
              Revoke shared access to <strong>{item.name}</strong>? Anyone you
              shared it with will lose access.
            </>
          ),
          consequences:
            texts?.revokeShareConfirmConsequences ??
            DEFAULT_REVOKE_SHARE_CONSEQUENCES,
          confirmLabel: revokeShareLabel,
          loadingStatusLabel:
            texts?.revokingShareStatusLabel ?? 'Revoking access',
          /*
           * Other people irreversibly lose access and the owner must re-share
           * to restore it, so this is framed as destructive — even though the
           * item itself survives untouched for its owner.
           */
          variant: ConfirmationPopupVariant.Danger,
        };
      },
    },
    [DetailsConfirmationKind.Unpublish]: {
      run: async ({
        item,
        onUnpublish,
        publishedFolders,
        selectedUnpublishFolder,
      }) => {
        /*
         * With one published folder there is nothing to choose, so it is
         * confirmed directly; with several the footer stays disabled until
         * the user picks one.
         */
        const chosen = resolveUnpublishFolder(
          publishedFolders,
          selectedUnpublishFolder,
        );
        if (chosen == null) return false;
        return (
          (await onUnpublish?.(item, chosen.segments)) ===
          UnpublishOutcome.Removed
        );
      },
      content: unpublishContent,
    },
    [DetailsConfirmationKind.Logout]: {
      run: async ({ item, onLogout, pendingLogoutLevel }) => {
        if (pendingLogoutLevel != null) {
          await onLogout?.(item, { level: pendingLogoutLevel });
        }
        return false;
      },
      content: ({ texts }) => {
        const logoutLabel = texts?.logoutActionLabel ?? 'Log out';
        return {
          title: logoutLabel,
          message:
            texts?.logoutConfirmMessage ?? 'Are you sure you want to log out?',
          consequences: undefined,
          confirmLabel: logoutLabel,
          loadingStatusLabel: texts?.loggingOutStatusLabel ?? 'Logging out',
          variant: ConfirmationPopupVariant.Info,
        };
      },
    },
    [DetailsConfirmationKind.DeleteApiKey]: {
      run: async ({ item, onLogout, pendingApiKeyDeleteLevel }) => {
        if (pendingApiKeyDeleteLevel != null) {
          await onLogout?.(item, { level: pendingApiKeyDeleteLevel });
        }
        return false;
      },
      content: ({ texts, pendingApiKeyDeleteLevel }) => {
        const deleteLabel = texts?.deleteActionLabel ?? 'Delete';
        const level = pendingApiKeyDeleteLevel ?? CredentialsLevel.User;
        return {
          title: deleteLabel,
          message: (
            texts?.deleteApiKeyConfirmMessage ??
            defaultDeleteApiKeyConfirmMessage
          )(level),
          consequences: undefined,
          confirmLabel: deleteLabel,
          loadingStatusLabel: texts?.deletingStatusLabel ?? 'Deleting',
          variant: ConfirmationPopupVariant.Danger,
          /*
           * Removing one credential doesn't warrant a red toolset card — the
           * item itself is unaffected, only the confirm button stays danger.
           */
          cardVariant: ConfirmationPopupVariant.Info,
        };
      },
    },
    [DetailsConfirmationKind.Repair]: {
      run: async ({ item, onRepair }) => {
        await onRepair?.(item);
        return false;
      },
      content: ({ item, texts }) => {
        const repairLabel = texts?.repairActionLabel ?? 'Repair';
        /*
         * Only on an item the user owns are they the one signing in again;
         * otherwise every user of the item has to sign in again.
         */
        const message = item.isMyApp
          ? (texts?.repairConfirmMessage ??
            'Repair will re-register this toolset with the Authorization Server. Continue?')
          : (texts?.repairForAllUsersConfirmMessage ??
            'Repair will re-register this toolset with the Authorization Server. All users will need to sign in again once their current session expires. Continue?');
        return {
          title: repairLabel,
          message,
          consequences: undefined,
          confirmLabel: repairLabel,
          loadingStatusLabel: texts?.repairingStatusLabel ?? 'Repairing',
          variant: ConfirmationPopupVariant.Info,
        };
      },
    },
  };
