import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogItem } from '../../../../models/catalog-item';
import type { CatalogItemDetailsFetchResult } from '../../../../models/item-details-data';
import { CredentialsLevel } from '../../../../types/toolset-auth';
import { useCatalogDetails } from '../useCatalogDetails';

const makeItem = (id: string, flags: Partial<CatalogItem> = {}) =>
  ({
    id,
    type: CatalogEntityType.Agent,
    name: id,
    version: '1',
    lastUsed: '',
    description: '',
    topics: [],
    ...flags,
  }) as CatalogItem;

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

const deferred = <T>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const details = (label: string) =>
  ({ about: label }) as unknown as CatalogItemDetailsFetchResult;

const ITEM_A = makeItem('a');
const ITEM_B = makeItem('b');

type Params = Parameters<typeof useCatalogDetails>[0];

const render = (initial: Partial<Params>) =>
  renderHook(
    (props: Partial<Params>) =>
      useCatalogDetails({
        items: [ITEM_A, ITEM_B],
        ...props,
      }),
    { initialProps: initial },
  );

describe('useCatalogDetails', () => {
  it('opens an item, fetches its details and merges them into the panel item', async () => {
    const onFetchDetails = vi.fn().mockResolvedValue(details('fetched'));
    const { result } = render({ onFetchDetails });

    await act(() => result.current.handleOpenDetails(ITEM_A));

    expect(onFetchDetails).toHaveBeenCalledWith(ITEM_A);
    expect(result.current.detailsPanelItem).toMatchObject({
      id: 'a',
      details: { about: 'fetched' },
    });
    expect(result.current.isDetailsLoading).toBe(false);
    await waitFor(() => expect(result.current.isDetailsOpen).toBe(true));
  });

  it('keeps the item credentials when the fetch returns none', async () => {
    const credentials = { user: { isSignedIn: true } };
    const item = makeItem('c', {
      credentials,
    } as unknown as Partial<CatalogItem>);
    const onFetchDetails = vi.fn().mockResolvedValue(details('x'));
    const { result } = render({ items: [item], onFetchDetails });

    await act(() => result.current.handleOpenDetails(item));

    expect(result.current.detailsPanelItem?.credentials).toBe(credentials);
  });

  it('reports loading only until the first result lands', async () => {
    const pending = deferred<CatalogItemDetailsFetchResult | undefined>();
    const { result } = render({ onFetchDetails: () => pending.promise });

    act(() => {
      void result.current.handleOpenDetails(ITEM_A);
    });
    expect(result.current.isDetailsLoading).toBe(true);
    expect(result.current.detailsPanelItem).toBe(ITEM_A);

    await act(async () => pending.resolve(details('done')));
    expect(result.current.isDetailsLoading).toBe(false);
  });

  it('drops an earlier response when the same item is closed and reopened', async () => {
    const first = deferred<CatalogItemDetailsFetchResult | undefined>();
    const second = deferred<CatalogItemDetailsFetchResult | undefined>();
    const onFetchDetails = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { result } = render({ onFetchDetails });

    act(() => {
      void result.current.handleOpenDetails(ITEM_A);
    });
    act(() => result.current.handleCloseDetails());
    act(() => {
      void result.current.handleOpenDetails(ITEM_A);
    });

    await act(async () => first.resolve(details('first')));
    expect(result.current.detailsPanelItem?.details).toBeUndefined();

    await act(async () => second.resolve(details('second')));
    expect(result.current.detailsPanelItem?.details).toEqual({
      about: 'second',
    });
  });

  it('ignores a response that arrives after the panel closed', async () => {
    const pending = deferred<CatalogItemDetailsFetchResult | undefined>();
    const { result } = render({ onFetchDetails: () => pending.promise });

    act(() => {
      void result.current.handleOpenDetails(ITEM_A);
    });
    act(() => result.current.handleCloseDetails());
    await act(async () => pending.resolve(details('late')));

    expect(result.current.isDetailsOpen).toBe(false);
    expect(result.current.detailsPanelItem?.details).toBeUndefined();
  });

  it('shows only the newer item when another item opens before the first fetch settles', async () => {
    const first = deferred<CatalogItemDetailsFetchResult | undefined>();
    const onFetchDetails = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(details('b'));
    const { result } = render({ onFetchDetails });

    act(() => {
      void result.current.handleOpenDetails(ITEM_A);
    });
    await act(() => result.current.handleOpenDetails(ITEM_B));
    await act(async () => first.resolve(details('a')));

    expect(result.current.detailsPanelItem).toMatchObject({
      id: 'b',
      details: { about: 'b' },
    });
  });

  it('stops the post-login refetch once the panel closes between attempts', async () => {
    vi.useFakeTimers();
    try {
      const onFetchDetails = vi.fn().mockResolvedValue(undefined);
      const onLogin = vi.fn().mockResolvedValue(undefined);
      const { result } = render({ onFetchDetails, onLogin });
      await act(() => result.current.handleOpenDetails(ITEM_A));
      onFetchDetails.mockClear();

      let login!: Promise<void>;
      act(() => {
        login = result.current.handleLogin(ITEM_A, {
          level: CredentialsLevel.User,
        });
      });
      /* Settle the login and the first refetch; the loop then sleeps before the next attempt. */
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(onFetchDetails).toHaveBeenCalledTimes(1);

      act(() => result.current.handleCloseDetails());
      await act(() => vi.advanceTimersByTimeAsync(300));
      await act(() => login);

      expect(onLogin).toHaveBeenCalledTimes(1);
      expect(onFetchDetails).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('follows a corrected copy of the open item in items', async () => {
    const { result, rerender } = render({});
    await act(() => result.current.handleOpenDetails(ITEM_A));

    const corrected = makeItem('a', { name: 'corrected' });
    rerender({ items: [corrected, ITEM_B] });

    expect(result.current.detailsPanelItem).toBe(corrected);
  });

  it('applies initialDetailsItemId once, and again after it is cleared', async () => {
    const onFetchDetails = vi.fn().mockResolvedValue(undefined);
    const { result, rerender } = render({
      onFetchDetails,
      initialDetailsItemId: 'b',
    });
    await waitFor(() => expect(result.current.detailsPanelItem).toBe(ITEM_B));
    expect(onFetchDetails).toHaveBeenCalledTimes(1);

    rerender({ onFetchDetails, initialDetailsItemId: 'b', items: [ITEM_B] });
    expect(onFetchDetails).toHaveBeenCalledTimes(1);

    rerender({ onFetchDetails, initialDetailsItemId: undefined });
    rerender({ onFetchDetails, initialDetailsItemId: 'b' });
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledTimes(2));
  });

  it('exposes handleRepair only when the host supplies onRepair', () => {
    expect(render({}).result.current.handleRepair).toBeUndefined();
    expect(
      render({ onRepair: vi.fn() }).result.current.handleRepair,
    ).toBeInstanceOf(Function);
  });
});
