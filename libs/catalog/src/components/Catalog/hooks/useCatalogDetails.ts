import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogItem } from '../../../models/catalog-item';
import type { CatalogProps } from '../../../models/catalog-props';
import type { CatalogItemDetailsFetchResult } from '../../../models/item-details-data';
import { CredentialsLevel } from '../../../types/toolset-auth';
import { isLevelSignedIn, sleep } from '../../../utils/toolset-credentials';

/**
 * How many times the post-login/post-logout details refetch retries before
 * giving up, and the delay between attempts. A successful login/logout call
 * has already completed against DIAL Core by the time this runs, but DIAL
 * Core's own credential propagation (and, separately, this app's short-lived
 * details cache) can lag the write by a beat — so a single immediate refetch
 * occasionally still reports the pre-change status. Retrying briefly at this
 * layer is scoped to the auth-confirmation flow only; ordinary item selection
 * still does a single fetch for responsiveness.
 */
const POST_AUTH_REFRESH_ATTEMPTS = 3;
const POST_AUTH_REFRESH_DELAY_MS = 300;

type UseCatalogDetailsParams = Pick<
  CatalogProps,
  | 'items'
  | 'initialDetailsItemId'
  | 'onFetchDetails'
  | 'onLogin'
  | 'onLogout'
  | 'onRepair'
> & {
  /** Non-hidden favorites, to tell whether the open item is starred. */
  favorites: CatalogItem[];
};

/**
 * The details panel's state machine: which item is open, the open/close
 * animation timing, the host fetch with its stale-response guard, the
 * post-authentication refetch, the `initialDetailsItemId` deep link, and
 * keeping the open item in step with later corrections to `items`.
 */
export const useCatalogDetails = ({
  items,
  favorites,
  initialDetailsItemId,
  onFetchDetails,
  onLogin,
  onLogout,
  onRepair,
}: UseCatalogDetailsParams) => {
  const [selectedItem, setSelectedItem] = useState<CatalogItem | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [fetchedDetails, setFetchedDetails] = useState<
    CatalogItemDetailsFetchResult | undefined
  >(undefined);
  const [isDetailsLoading, setIsDetailsLoading] = useState(false);
  const detailsCloseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  useEffect(
    () => () => {
      if (detailsCloseTimeoutRef.current !== null) {
        clearTimeout(detailsCloseTimeoutRef.current);
      }
    },
    [],
  );

  const pendingItemIdRef = useRef<string | null>(null);
  /*
   * Identifies each in-flight `onFetchDetails` call by a monotonically
   * increasing token, so state is applied only while the captured token is
   * still current. `pendingItemIdRef` alone cannot tell two requests for the
   * *same* item apart: closing the panel clears it and reopening the same
   * item re-assigns the same id, so a still-pending earlier response would
   * pass an id-only guard and overwrite the newer request's result.
   */
  const pendingRequestIdRef = useRef(0);

  const fetchDetails = useCallback(
    async (
      item: CatalogItem,
    ): Promise<CatalogItemDetailsFetchResult | undefined> => {
      pendingItemIdRef.current = item.id;
      const requestId = ++pendingRequestIdRef.current;

      if (!onFetchDetails) return undefined;

      setIsDetailsLoading(true);
      try {
        const details = await onFetchDetails(item);
        if (pendingRequestIdRef.current === requestId) {
          setFetchedDetails(details);
        }
        return details;
      } finally {
        if (pendingRequestIdRef.current === requestId) {
          setIsDetailsLoading(false);
        }
      }
    },
    [onFetchDetails],
  );

  const handleOpenDetails = useCallback(
    async (
      item: CatalogItem,
    ): Promise<CatalogItemDetailsFetchResult | undefined> => {
      if (detailsCloseTimeoutRef.current !== null) {
        clearTimeout(detailsCloseTimeoutRef.current);
        detailsCloseTimeoutRef.current = null;
        /* The panel is still mounted, including when reopening the same item. */
        setIsDetailsOpen(true);
      }
      setSelectedItem(item);
      setFetchedDetails(undefined);
      return fetchDetails(item);
    },
    [fetchDetails],
  );

  /**
   * Re-fetches details for the item already open in the panel, retrying up
   * to `POST_AUTH_REFRESH_ATTEMPTS` times until `isExpectedState` reports
   * true, or leaving the last attempt's result once attempts run out.
   * Unlike `handleOpenDetails`, this never clears `fetchedDetails` between
   * attempts, so the panel keeps showing the previous (pre-action) snapshot
   * instead of flashing back to the unenriched base item on every retry.
   */
  const retryDetailsUntil = useCallback(
    async (
      item: CatalogItem,
      isExpectedState: (
        details: CatalogItemDetailsFetchResult | undefined,
      ) => boolean,
    ): Promise<void> => {
      for (let attempt = 0; attempt < POST_AUTH_REFRESH_ATTEMPTS; attempt++) {
        /* The user may close the panel (or open a different item) while a
         * login/logout call or an inter-attempt sleep is in flight —
         * `pendingItemIdRef` is cleared/reassigned synchronously by those
         * actions, so bail out rather than resurrecting a closed panel. */
        if (pendingItemIdRef.current !== item.id) return;
        const details = await fetchDetails(item);
        if (isExpectedState(details)) return;
        if (attempt < POST_AUTH_REFRESH_ATTEMPTS - 1) {
          await sleep(POST_AUTH_REFRESH_DELAY_MS);
        }
      }
    },
    [fetchDetails],
  );

  const appliedInitialDetailsItemIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialDetailsItemId) {
      appliedInitialDetailsItemIdRef.current = null;
      return;
    }
    if (appliedInitialDetailsItemIdRef.current === initialDetailsItemId) {
      return;
    }
    const item = items.find(
      (catalogItem) => catalogItem.id === initialDetailsItemId,
    );
    if (!item) return;
    appliedInitialDetailsItemIdRef.current = initialDetailsItemId;
    void handleOpenDetails(item);
  }, [initialDetailsItemId, items, handleOpenDetails]);

  /*
   * Keeps the open details panel in sync with later corrections to `items`
   * (e.g. share-invitation resolution upgrading isMy/canEdit/sharedWithMe
   * from the owner-context placeholder to the real shared-context values).
   * Without this, selectedItem stays frozen on whatever snapshot was current
   * when the panel first opened, so the Edit button and bucket label never
   * update until the page is refreshed.
   */
  useEffect(() => {
    if (selectedItem == null) return;
    const updated = items.find(
      (catalogItem) => catalogItem.id === selectedItem.id,
    );
    if (updated && updated !== selectedItem) {
      setSelectedItem(updated);
    }
  }, [items, selectedItem]);

  const handleLogin = useCallback(
    async (
      item: CatalogItem,
      params: { level: CredentialsLevel; apiKey?: string },
    ) => {
      await onLogin?.(item, params);
      if (!onFetchDetails) return;
      await retryDetailsUntil(item, (details) =>
        isLevelSignedIn(details?.credentials, params.level),
      );
    },
    [onLogin, onFetchDetails, retryDetailsUntil],
  );

  const handleLogout = useCallback(
    async (item: CatalogItem, params: { level: CredentialsLevel }) => {
      await onLogout?.(item, params);
      if (!onFetchDetails) return;
      await retryDetailsUntil(
        item,
        (details) => !isLevelSignedIn(details?.credentials, params.level),
      );
    },
    [onLogout, onFetchDetails, retryDetailsUntil],
  );

  /* Repair clears the caller's own and the item's global credentials, so the refresh waits until neither level reads as signed in. */
  const handleRepair = useCallback(
    async (item: CatalogItem) => {
      await onRepair?.(item);
      if (!onFetchDetails) return;
      await retryDetailsUntil(
        item,
        (details) =>
          !isLevelSignedIn(details?.credentials, CredentialsLevel.User) &&
          !isLevelSignedIn(details?.credentials, CredentialsLevel.Global),
      );
    },
    [onRepair, onFetchDetails, retryDetailsUntil],
  );

  const handleCloseDetails = useCallback(() => {
    setIsDetailsOpen(false);
    pendingItemIdRef.current = null;
    /* Invalidates the in-flight request's token, so a response arriving after close cannot resurrect the closed panel. */
    pendingRequestIdRef.current += 1;
    if (detailsCloseTimeoutRef.current !== null) {
      clearTimeout(detailsCloseTimeoutRef.current);
    }
    detailsCloseTimeoutRef.current = setTimeout(() => {
      detailsCloseTimeoutRef.current = null;
      setSelectedItem(null);
      setFetchedDetails(undefined);
      setIsDetailsLoading(false);
    }, 300);
  }, []);

  const detailsPanelItem = useMemo<CatalogItem | null>(() => {
    if (selectedItem == null) return null;
    if (fetchedDetails == null) return selectedItem;
    const { credentials, ...tabData } = fetchedDetails;
    return {
      ...selectedItem,
      details: tabData,
      credentials: credentials ?? selectedItem.credentials,
    };
  }, [selectedItem, fetchedDetails]);

  const isSelectedItemStarred =
    selectedItem != null && favorites.some((f) => f.id === selectedItem.id);

  useEffect(() => {
    if (selectedItem == null) return;
    const rafId = requestAnimationFrame(() => setIsDetailsOpen(true));
    return () => cancelAnimationFrame(rafId);
  }, [selectedItem]);

  return {
    detailsPanelItem,
    isDetailsOpen,
    /* The panel shows its loading state only until the first result lands; a post-auth refetch keeps the previous snapshot. */
    isDetailsLoading: isDetailsLoading && fetchedDetails == null,
    isSelectedItemStarred,
    handleOpenDetails,
    handleCloseDetails,
    handleLogin,
    handleLogout,
    handleRepair: onRepair ? handleRepair : undefined,
  };
};
