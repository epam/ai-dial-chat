import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useImperativeHandle } from 'react';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';
import type { CatalogItem } from '../../../models/catalog-item';
import type { ListViewHandle, ListViewProps } from '../../../models/list-props';
import { CatalogLoadStatus } from '../../../types/load-status';
import { ListView } from '../../ListView/ListView';
import {
  CatalogPickerModal,
  type CatalogPickerModalProps,
} from '../CatalogPickerModal';

const listViewScrollToTop = vi.hoisted(() => vi.fn());

// The default list as a plain one: ListView's own behaviour has its own spec.
vi.mock('../../ListView/ListView', () => ({
  ListView: vi.fn(
    ({ items, query, ariaLabel, onItemClick, ref }: ListViewProps) => {
      useImperativeHandle(ref, () => ({ scrollToTop: listViewScrollToTop }));
      return (
        <ul aria-label={`${ariaLabel} for "${query}"`}>
          {items.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => onItemClick?.(item)}>
                {item.name}
              </button>
            </li>
          ))}
        </ul>
      );
    },
  ),
}));

const makeItem = (id: string, name: string): CatalogItem => ({
  id,
  type: CatalogEntityType.Model,
  name,
  version: '',
  lastUsed: '',
  description: '',
  topics: [],
  folder: [],
});

const ITEMS = [makeItem('a', 'Alpha'), makeItem('b', 'Beta')];

const renderPicker = (
  props: Partial<
    Omit<CatalogPickerModalProps, 'listProps' | 'renderList'>
  > = {},
) => {
  const handlers = {
    onConfirm: vi.fn(),
    onClose: vi.fn(),
    renderList: vi.fn((rows: CatalogItem[], query: string) => (
      <ul aria-label={`Rows for "${query}"`}>
        {rows.map((row) => (
          <li key={row.id}>{row.name}</li>
        ))}
      </ul>
    )),
  };
  render(
    <CatalogPickerModal
      items={ITEMS}
      labels={{ title: 'Change model', catalog: 'Models catalog' }}
      status={CatalogLoadStatus.Ready}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
};

/*
 * The kit's Popup moves focus to the dialog on a deferred tick after mount;
 * typing before that lands the click on the input and the keys on the dialog.
 */
const typeSearch = async (text: string) => {
  await waitFor(() =>
    expect(screen.getByRole('dialog').matches(':focus')).toBe(true),
  );
  await userEvent.type(screen.getByRole('textbox', { name: 'Search' }), text);
};

describe('CatalogPickerModal', () => {
  it('renders the items through renderList, with the search query', async () => {
    renderPicker();

    await typeSearch('be');

    const list = screen.getByRole('list', { name: 'Rows for "be"' });
    expect(list.textContent).toBe('Beta');
  });

  it('offers an icon-only sort button named after the sort label', () => {
    renderPicker({
      labels: {
        title: 'Change model',
        catalog: 'Models catalog',
        sort: 'Order',
      },
    });

    expect(screen.getByRole('button', { name: 'Order' }).textContent).toBe('');
    expect(
      screen.queryByRole('button', { name: 'Recently Updated' }),
    ).toBeNull();
  });

  it('re-sorts the rows by name when Name A-Z is picked', async () => {
    renderPicker({ items: [makeItem('b', 'Beta'), makeItem('a', 'Alpha')] });

    await userEvent.click(screen.getByRole('button', { name: 'Sort' }));
    await userEvent.click(
      screen.getByRole('menuitemradio', { name: 'Name A-Z' }),
    );

    expect(screen.getByRole('list', { name: 'Rows for ""' }).textContent).toBe(
      'AlphaBeta',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Sort' }));
    expect(
      screen
        .getByRole('menuitemradio', { name: 'Name A-Z' })
        .getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('confirms with Add and cancels with Cancel', async () => {
    const { onConfirm, onClose } = renderPicker();

    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('keeps Add disabled while the items load, with a spinner in place of the list', () => {
    const { renderList } = renderPicker({ status: CatalogLoadStatus.Loading });

    expect(
      (screen.getByRole('button', { name: 'Add' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.getByLabelText('Loading')).toBeTruthy();
    expect(renderList).not.toHaveBeenCalled();
  });

  it('keeps Add disabled when isConfirmDisabled is set', () => {
    renderPicker({ isConfirmDisabled: true });

    expect(
      (screen.getByRole('button', { name: 'Add' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('shows a failure with its reason, and Retry only when onRetry is given', async () => {
    const onRetry = vi.fn();
    renderPicker({
      status: CatalogLoadStatus.Error,
      error: 'Network down',
      onRetry,
    });

    expect(screen.getByText('Failed to load')).toBeTruthy();
    expect(screen.getByText('Network down')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('offers no Retry without onRetry', () => {
    renderPicker({ status: CatalogLoadStatus.Error });

    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('tells an empty catalog from a search that matched nothing', async () => {
    renderPicker({
      items: [],
      labels: { title: 'T', catalog: 'C', empty: 'No models' },
    });
    expect(screen.getByText('No models')).toBeTruthy();
  });

  it('says no results when the search leaves nothing', async () => {
    renderPicker();

    await typeSearch('zz');

    expect(screen.getByText('No results found')).toBeTruthy();
  });

  it('lists the searched items in a ListView of its own when given listProps', async () => {
    const onItemClick = vi.fn();
    render(
      <CatalogPickerModal
        items={ITEMS}
        labels={{ title: 'Change model', catalog: 'Models catalog' }}
        status={CatalogLoadStatus.Ready}
        listProps={{
          type: CatalogEntityType.Model,
          selectedItemId: 'b',
          onItemClick,
        }}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    await typeSearch('be');

    const list = screen.getByRole('list', { name: 'Models catalog for "be"' });
    expect(list.textContent).toBe('Beta');
    expect(vi.mocked(ListView).mock.lastCall?.[0]).toMatchObject({
      type: CatalogEntityType.Model,
      selectedItemId: 'b',
    });
    await userEvent.click(screen.getByRole('button', { name: 'Beta' }));
    expect(onItemClick).toHaveBeenCalledWith(ITEMS[1]);
  });

  it("lets listProps name the list instead of the catalog's heading", () => {
    render(
      <CatalogPickerModal
        items={ITEMS}
        labels={{ title: 'Change model', catalog: 'Models catalog' }}
        status={CatalogLoadStatus.Ready}
        listProps={{ type: CatalogEntityType.Model, ariaLabel: 'Models' }}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('list', { name: 'Models for ""' })).toBeTruthy();
  });

  it('puts footerStart beside its own Cancel and Add', async () => {
    const { onConfirm } = renderPicker({
      footerStart: <span>Effort: high</span>,
    });

    expect(screen.getByText('Effort: high')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });
  describe('scroll to top', () => {
    const LIST_HEIGHT = 400;
    let pendingFrames: FrameRequestCallback[] = [];
    let clientHeight: MockInstance;
    const originalScrollTo = Element.prototype.scrollTo;

    beforeEach(() => {
      listViewScrollToTop.mockClear();
      pendingFrames = [];
      vi.stubGlobal(
        'requestAnimationFrame',
        (callback: FrameRequestCallback) => {
          pendingFrames.push(callback);
          return pendingFrames.length;
        },
      );
      vi.stubGlobal('cancelAnimationFrame', vi.fn());
      // jsdom has no layout: every box reports the list's height.
      clientHeight = vi
        .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
        .mockReturnValue(LIST_HEIGHT);
      Element.prototype.scrollTo = vi.fn();
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      clientHeight.mockRestore();
      Element.prototype.scrollTo = originalScrollTo;
    });

    const renderListPicker = (props: Partial<CatalogPickerModalProps> = {}) =>
      render(
        <CatalogPickerModal
          items={ITEMS}
          labels={{ title: 'Change model', catalog: 'Models catalog' }}
          status={CatalogLoadStatus.Ready}
          listProps={{ type: CatalogEntityType.Model }}
          onConfirm={vi.fn()}
          onClose={vi.fn()}
          {...(props as object)}
        />,
      );

    const flushFrames = () => {
      act(() => {
        const frames = pendingFrames;
        pendingFrames = [];
        frames.forEach((frame) => frame(0));
      });
    };

    /* The grid reports its rows' offset; the update lands on the next frame. */
    const scrollRows = (top: number) => {
      act(() => {
        vi.mocked(ListView).mock.lastCall?.[0].onRowsScroll?.(top);
      });
      flushFrames();
    };

    const queryButton = (name = 'Scroll to top') =>
      screen.queryByRole('button', { name });

    it('is not offered at the top of the list', () => {
      renderListPicker();

      expect(queryButton()).toBeNull();
    });

    it('is offered once the rows are scrolled by one list height', () => {
      renderListPicker();

      scrollRows(LIST_HEIGHT - 1);
      expect(queryButton()).toBeNull();

      scrollRows(LIST_HEIGHT);
      expect(queryButton()).toBeTruthy();

      scrollRows(0);
      expect(queryButton()).toBeNull();
    });

    it('returns the rows to the first row and focuses search', async () => {
      renderListPicker();
      scrollRows(LIST_HEIGHT * 2);

      await userEvent.click(
        screen.getByRole('button', { name: 'Scroll to top' }),
      );

      expect(listViewScrollToTop).toHaveBeenCalledOnce();
      expect(
        screen.getByRole('textbox', { name: 'Search' }).matches(':focus'),
      ).toBe(true);
    });

    it('is named by labels.scrollToTop', () => {
      renderListPicker({
        labels: {
          title: 'Change model',
          catalog: 'Models catalog',
          scrollToTop: 'Nach oben',
        },
      });

      scrollRows(LIST_HEIGHT);

      expect(queryButton('Nach oben')).toBeTruthy();
    });

    it('goes with the list when a search empties it, and stays hidden when the list returns', async () => {
      renderListPicker();
      scrollRows(LIST_HEIGHT);

      /*
       * Frames are stubbed here, so the field is typed into directly rather
       * than after the dialog's deferred focus.
       */
      const search = screen.getByRole('textbox', { name: 'Search' });
      await userEvent.type(search, 'zz');
      expect(screen.getByText('No results found')).toBeTruthy();
      expect(queryButton()).toBeNull();

      await userEvent.clear(search);
      flushFrames();
      expect(
        screen.getByRole('list', { name: 'Models catalog for ""' }),
      ).toBeTruthy();
      expect(queryButton()).toBeNull();
    });

    it('is never offered for a list from renderList', () => {
      renderPicker();

      expect(queryButton()).toBeNull();
    });

    it("still reports row scroll to the host's onRowsScroll", () => {
      const onRowsScroll = vi.fn();
      renderListPicker({
        listProps: { type: CatalogEntityType.Model, onRowsScroll },
      });

      scrollRows(480);

      expect(onRowsScroll).toHaveBeenCalledWith(480);
    });

    it("still hands the list's handle to the host's ref", () => {
      const ref: { current: ListViewHandle | null } = { current: null };
      renderListPicker({ listProps: { type: CatalogEntityType.Model, ref } });

      ref.current?.scrollToTop();

      expect(listViewScrollToTop).toHaveBeenCalledOnce();
    });
  });
});

/* Clicks before the Popup's deferred focus move would close the opened dropdown. */
const waitForDialogFocus = () =>
  waitFor(() =>
    expect(screen.getByRole('dialog').matches(':focus')).toBe(true),
  );

describe('CatalogPickerModal — topics and folders', () => {
  const items = [
    { ...makeItem('a', 'Alpha'), topics: ['Business'], isMyApp: true },
    { ...makeItem('b', 'Beta'), topics: ['Coding'] },
  ];

  it('applies a topic on toggle and shows its tag below the search', async () => {
    renderPicker({ items });
    await waitForDialogFocus();
    await userEvent.click(
      screen.getByRole('button', { name: 'Filter by topic' }),
    );
    await userEvent.click(
      await screen.findByRole('menuitemcheckbox', { name: 'Business' }),
    );

    expect(screen.getByRole('list', { name: 'Rows for ""' }).textContent).toBe(
      'Alpha',
    );
    expect(screen.getByRole('group', { name: 'Applied topics' })).toBeTruthy();
    expect(screen.queryByRole('menuitemcheckbox', { name: 'My' })).toBeNull();
  });

  it('narrows to a folder and shows the trail headed by the catalog', async () => {
    renderPicker({ items });
    await waitForDialogFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Folders' }));
    await userEvent.click(
      await screen.findByRole('treeitem', { name: 'Personal' }),
    );

    expect(screen.getByRole('list', { name: 'Rows for ""' }).textContent).toBe(
      'Alpha',
    );
    const trail = screen.getByRole('navigation', { name: 'Folder path' });
    expect(trail.textContent).toContain('Models catalog');
    expect(trail.textContent).toContain('Personal');
  });
});
