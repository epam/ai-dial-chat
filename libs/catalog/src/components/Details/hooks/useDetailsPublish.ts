import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import type {
  PublishDependency,
  PublishHistoryEntry,
} from '@epam/ai-dial-publish-panel';
import {
  derivePublishState,
  PublishPanelView,
  usePublishFlow,
  usePublishFolderView,
} from '@epam/ai-dial-publish-panel';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogItem } from '../../../models/catalog-item';
import type { PublishedFolder } from '../../../models/details-panel';
import type { DetailsPanelProps } from '../../../models/item-details-props';
import {
  CATALOG_PUBLISH_ALLOWS_REPLACE,
  EMPTY_PUBLISH_DEPENDENCIES,
  EMPTY_PUBLISH_FOLDERS,
  NO_OP_PUBLISH,
} from '../../../utils/details-panel';
import { canPublishCredentials } from '../../../utils/toolset-credentials';

/** Parameters for {@link useDetailsPublish}. */
export type UseDetailsPublishParams = Pick<
  DetailsPanelProps,
  | 'item'
  | 'isReadonly'
  | 'getPublishHistory'
  | 'getPublishDependencies'
  | 'publishFolderItems'
  | 'hasPublishWriteAccess'
  | 'publishDefaultAuthor'
  | 'onPublish'
  | 'onPublishSuccess'
  | 'onPublishError'
  | 'onCreatePublishFolder'
  | 'onFetchExistingRules'
  | 'onCheckTargetExists'
  | 'isTargetTakenError'
  | 'canPublishDirectlyTo'
  | 'onPublishDirectly'
  | 'getPublishDirectUnavailableNote'
  | 'getPublishBlockedReason'
  | 'onUnpublish'
  | 'isUnpublishVisible'
  | 'publishLabels'
>;

/** Publish sub-view state and the once-per-item publish-history lookup of the details panel. */
export const useDetailsPublish = ({
  item,
  isReadonly = false,
  getPublishHistory,
  getPublishDependencies,
  publishFolderItems = EMPTY_PUBLISH_FOLDERS,
  hasPublishWriteAccess,
  publishDefaultAuthor,
  onPublish,
  onPublishSuccess,
  onPublishError,
  onCreatePublishFolder,
  onFetchExistingRules,
  onCheckTargetExists,
  isTargetTakenError,
  canPublishDirectlyTo,
  onPublishDirectly,
  getPublishDirectUnavailableNote,
  getPublishBlockedReason,
  onUnpublish,
  isUnpublishVisible,
  publishLabels,
}: UseDetailsPublishParams) => {
  const [isPublishOpen, setIsPublishOpen] = useState(false);
  const [publishHistory, setPublishHistory] = useState<PublishHistoryEntry[]>(
    [],
  );
  /*
   * Distinguishes "resolved, zero folders" from "not looked up yet" — the
   * Unpublish entry is withheld in the second case and hidden in the first.
   */
  const [isPublishHistoryResolved, setIsPublishHistoryResolved] =
    useState(false);
  const publishHistoryRequestedItemIdRef = useRef<string | null>(null);

  /*
   * Publish history is fetched at most once per item and shared by the publish
   * sub-view and the Manage menu's Unpublish gate, so opening Publish after
   * opening the menu issues no second request. For most items it is not
   * fetched on panel open or item render: most items are never unpublished,
   * and the request is only worth making when the user reaches for one of
   * those surfaces. The exception is an item the host has said is
   * unpublishable — see the effect after the per-item reset below.
   */
  const requestPublishHistory = useCallback(() => {
    if (
      !getPublishHistory ||
      publishHistoryRequestedItemIdRef.current === item.id
    ) {
      return;
    }
    const requestedItemId = item.id;
    publishHistoryRequestedItemIdRef.current = requestedItemId;

    const resolve = async () => {
      try {
        const entries = await getPublishHistory(item);
        if (publishHistoryRequestedItemIdRef.current !== requestedItemId)
          return;
        setPublishHistory(entries);
        setIsPublishHistoryResolved(true);
      } catch {
        if (publishHistoryRequestedItemIdRef.current !== requestedItemId)
          return;
        /*
         * Cleared so the next Manage-menu or publish open retries the lookup.
         * Settled all the same, with no folder: the header holds its Manage
         * slot back until the lookup settles, so a failure left pending would
         * hide every other Manage entry along with Unpublish.
         */
        publishHistoryRequestedItemIdRef.current = null;
        setIsPublishHistoryResolved(true);
      }
    };
    void resolve();
  }, [getPublishHistory, item]);

  useEffect(() => {
    if (isPublishOpen) requestPublishHistory();
  }, [isPublishOpen, requestPublishHistory]);

  /*
   * Private dependencies are read each time the publish sub-view opens, for the
   * open item only: the list names what is still private right now, so a
   * dependency published since the last open must drop off. A failed read
   * leaves the list empty (it only informs), and a response that lands after
   * the panel closed or the item changed is dropped. The host's callback and
   * the item are read through refs so only an open or an item change reads.
   */
  const [loadedDependencies, setLoadedDependencies] = useState<
    { itemId: string; dependencies: PublishDependency[] } | undefined
  >();
  const getPublishDependenciesRef = useRef(getPublishDependencies);
  const itemRef = useRef(item);
  useEffect(() => {
    getPublishDependenciesRef.current = getPublishDependencies;
    itemRef.current = item;
  }, [getPublishDependencies, item]);
  const hasPublishDependencies = getPublishDependencies != null;
  const itemId = item.id;

  useEffect(() => {
    if (!isPublishOpen || !hasPublishDependencies) return;
    let isCancelled = false;
    const load = async () => {
      let dependencies = EMPTY_PUBLISH_DEPENDENCIES;
      try {
        dependencies =
          (await getPublishDependenciesRef.current?.(itemRef.current)) ??
          EMPTY_PUBLISH_DEPENDENCIES;
      } catch {
        /* Left empty: the list only informs, publishing does not depend on it. */
      }
      if (!isCancelled) setLoadedDependencies({ itemId, dependencies });
    };
    void load();
    return () => {
      isCancelled = true;
      setLoadedDependencies(undefined);
    };
  }, [isPublishOpen, hasPublishDependencies, itemId]);

  /* `undefined` when the host supplies no lookup, so the panel renders as it always did. */
  let publishDependencies: PublishDependency[] | undefined;
  if (hasPublishDependencies) {
    publishDependencies =
      loadedDependencies?.itemId === itemId
        ? loadedDependencies.dependencies
        : EMPTY_PUBLISH_DEPENDENCIES;
  }
  /* The lookup is in flight until the list for this item has landed (a failed read lands as an empty one). */
  const isPublishDependenciesLoading =
    hasPublishDependencies && loadedDependencies?.itemId !== itemId;

  /*
   * A successful publish adds a folder to this item's history, so the
   * once-per-item lookup guard has to be released: without this the panel
   * keeps the pre-publish folder list, leaving the replace warning stale and
   * Unpublish hidden for the folder the user just published to.
   */
  const handlePublishSuccess = useCallback(
    (
      publishedItem: CatalogItem,
      folderPath: string[],
      isDirectWrite: boolean,
    ) => {
      publishHistoryRequestedItemIdRef.current = null;
      setIsPublishHistoryResolved(false);
      requestPublishHistory();
      onPublishSuccess?.(publishedItem, folderPath, isDirectWrite);
    },
    [requestPublishHistory, onPublishSuccess],
  );

  /*
   * The direct path is offered only once the dependency list has settled
   * (success or failure), so the panel shows the request layout while it
   * loads and switches at most once, to direct, after it settles. A failed
   * read leaves the list empty, so direct is offered and the server's
   * namespace check is the backstop; a host with no lookup has nothing to
   * wait for.
   */
  let settledDependencies: PublishDependency[] | undefined =
    EMPTY_PUBLISH_DEPENDENCIES;
  if (hasPublishDependencies) {
    settledDependencies =
      loadedDependencies?.itemId === itemId
        ? loadedDependencies.dependencies
        : undefined;
  }

  const handleCanPublishDirectlyTo = useCallback(
    (folderPath: string[]) =>
      settledDependencies != null &&
      canPublishDirectlyTo?.(item, folderPath, settledDependencies) === true,
    [canPublishDirectlyTo, item, settledDependencies],
  );

  const publishFlow = usePublishFlow<CatalogItem>({
    item,
    history: publishHistory,
    folderItems: publishFolderItems,
    hasWriteAccess: hasPublishWriteAccess,
    defaultAuthor: publishDefaultAuthor,
    onCreateFolder: onCreatePublishFolder,
    onFetchExistingRules,
    onPublish: onPublish ?? NO_OP_PUBLISH,
    canPublishDirectlyTo: onPublishDirectly
      ? handleCanPublishDirectlyTo
      : undefined,
    onPublishDirectly,
    onPublishSuccess: handlePublishSuccess,
    onPublishError,
    onCheckTargetExists,
    isTargetTakenError,
  });

  const selectedFolderPath = publishFlow.selectedFolderPath;
  const isDirectWrite = publishFlow.isDirectWrite;
  const publishDirectUnavailableNote = useMemo(
    () =>
      selectedFolderPath == null || isDirectWrite || settledDependencies == null
        ? undefined
        : getPublishDirectUnavailableNote?.(
            item,
            selectedFolderPath,
            settledDependencies,
          ),
    [
      getPublishDirectUnavailableNote,
      isDirectWrite,
      item,
      selectedFolderPath,
      settledDependencies,
    ],
  );

  /* Judged only on a settled list, so the host never sees a half-loaded one. */
  const publishBlockedReason = useMemo(
    () =>
      settledDependencies == null
        ? undefined
        : getPublishBlockedReason?.(item, settledDependencies),
    [getPublishBlockedReason, item, settledDependencies],
  );
  /*
   * Until the list settles the host cannot have judged it, so Publish stays off:
   * reported as the host's check still running, which disables submit without a callout.
   * A host with no check to make never waits.
   */
  const isPublishBlockPending =
    getPublishBlockedReason != null && settledDependencies == null;
  const isPublishChecking =
    publishFlow.isTargetChecking || isPublishBlockPending;

  /*
   * Offering the option is the catalog's call, not the panel's: only a toolset
   * that needs a login and whose publisher holds one can pass that access on.
   * `libs/publish-panel` renders whatever it is handed and knows none of this.
   */
  const isPublishCredentialsEligible =
    item.type === CatalogEntityType.Toolset &&
    canPublishCredentials(item.credentials);

  const publishDerived = useMemo(
    () =>
      derivePublishState({
        hasSelectedFolder: publishFlow.selectedFolderPath != null,
        hasExistingPublicationInFolder:
          publishFlow.hasExistingPublicationInFolder,
        hasWriteAccess: publishFlow.hasWriteAccess,
        isSubmitting: publishFlow.isSubmitting,
        hasSubmitError: publishFlow.hasSubmitError,
        isTargetTaken: publishFlow.isTargetTaken,
        isTargetChecking: isPublishChecking,
        isRulesLoading: publishFlow.isRulesLoading,
        allowReplace: CATALOG_PUBLISH_ALLOWS_REPLACE,
        isBlocked: publishBlockedReason != null,
      }),
    [
      publishFlow.selectedFolderPath,
      publishFlow.hasExistingPublicationInFolder,
      publishFlow.hasWriteAccess,
      publishFlow.isSubmitting,
      publishFlow.hasSubmitError,
      publishFlow.isTargetTaken,
      isPublishChecking,
      publishFlow.isRulesLoading,
      publishBlockedReason,
    ],
  );

  useEffect(() => {
    setIsPublishOpen(false);
    publishFlow.reset();
    setPublishHistory([]);
    setIsPublishHistoryResolved(false);
    publishHistoryRequestedItemIdRef.current = null;
    // Reset publish-flow-local state only when the displayed item changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);

  /*
   * An item the host affirmatively calls unpublishable — a published copy the
   * caller may remove — resolves its history up front. Whether "Unpublish"
   * joins the Manage menu decides whether the header shows a menu at all or
   * promotes a lone action to a button, and that decision has to be settled
   * before the pointer arrives rather than flip under it ([#8989](https://github.com/epam/ai-dial-chat/issues/8989), where an
   * Organization copy's only action sat behind `...`). Declared after the
   * reset above so a new item's request is not cleared in the same commit.
   */
  const shouldPrefetchPublishHistory =
    !isReadonly && !!onUnpublish && isUnpublishVisible?.(item) === true;

  useEffect(() => {
    if (shouldPrefetchPublishHistory) requestPublishHistory();
  }, [shouldPrefetchPublishHistory, requestPublishHistory]);

  /*
   * Deduplicated because history lists one entry per publication, and an
   * item republished to the same folder yields that folder twice. Order is
   * preserved, so the most recently published folder stays first. `key` is
   * the joined path, used for identity and display; `segments` is the
   * `string[]` shape `onUnpublish` is handed, matching `onPublish`.
   */
  const publishedFolders = useMemo(() => {
    const seen = new Set<string>();
    const folders: PublishedFolder[] = [];
    for (const entry of publishHistory) {
      const key = entry.folderPath.join('/');
      if (seen.has(key)) continue;
      seen.add(key);
      folders.push({ key, segments: entry.folderPath });
    }
    return folders;
  }, [publishHistory]);

  const hasPublishedFolders =
    isPublishHistoryResolved && publishedFolders.length > 0;

  /*
   * The public root has no path segments, so it borrows the publish panel's
   * own root label rather than rendering as an empty string.
   */
  const formatFolderLabel = useCallback(
    (folderKey: string) =>
      folderKey || (publishLabels?.rootFolderLabel ?? 'Organization'),
    [publishLabels],
  );

  const handleOpenPublish = useCallback(() => setIsPublishOpen(true), []);
  const handleClosePublish = useCallback(() => {
    setIsPublishOpen(false);
    publishFlow.reset();
  }, [publishFlow]);
  const publishFolderView = usePublishFolderView({
    isOpen: isPublishOpen,
    selectedFolderPath: publishFlow.selectedFolderPath,
    onSelectedFolderPathChange: publishFlow.setSelectedFolderPath,
  });
  const isPublishFolderView =
    publishFolderView.view === PublishPanelView.ChangeFolder;
  const handleSubmitPublish = useCallback(async () => {
    /* The footer already disables Publish; this keeps any other way of submitting from getting past the check. */
    if (isPublishBlockPending || publishBlockedReason != null) return;
    const isSuccess = await publishFlow.handleSubmit();
    if (isSuccess) {
      handleClosePublish();
    }
  }, [
    publishFlow,
    handleClosePublish,
    isPublishBlockPending,
    publishBlockedReason,
  ]);

  return {
    isPublishOpen,
    isPublishHistoryResolved,
    requestPublishHistory,
    publishFlow,
    publishDependencies,
    isPublishDependenciesLoading,
    publishDirectUnavailableNote,
    publishBlockedReason,
    isPublishChecking,
    isPublishCredentialsEligible,
    publishDerived,
    publishedFolders,
    hasPublishedFolders,
    formatFolderLabel,
    handleOpenPublish,
    handleClosePublish,
    publishFolderView,
    isPublishFolderView,
    handleSubmitPublish,
  };
};
