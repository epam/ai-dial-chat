import { FilterTab } from '@epam/ai-dial-chat-shared';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ComponentType } from 'react';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { LONG_PRESS_DELAY_MS } from '../../../hooks/useLongPress';
import type { ConversationListSectionProps } from '../../../models/conversation-list-section';
import type { ConversationSelectionAction } from '../../../models/conversation-selection';
import type { ConversationItem } from '../../../models/panel-props';
import { ConversationSelectionActionVariant } from '../../../types/conversation-selection-action-variant';
import { ConversationListSection } from '../ConversationListSection';

const labels = {
  title: 'Chats',
  searchOpenLabel: 'Open search',
  searchCloseLabel: 'Close search',
  searchPlaceholder: 'Search chats',
  filterLabels: {
    all: 'All',
    myChats: 'My chats',
    shared: 'Shared',
    organization: 'Organization',
  },
  emptyLabel: 'No chats',
  noResultsLabel: 'No results',
};

const conversations: ConversationItem[] = [
  { id: 'a', title: 'Alpha plan', source: FilterTab.MyChats },
  { id: 'b', title: 'Beta notes', source: FilterTab.MyChats },
  { id: 's1', title: 'Shared roadmap', source: FilterTab.Shared },
  { id: 's2', title: 'Shared budget', source: FilterTab.Shared },
];

const makeActions = () => {
  const onExport = vi.fn();
  const onDelete = vi.fn();
  const actions: ConversationSelectionAction[] = [
    { key: 'export', label: 'Export', onAction: onExport },
    {
      key: 'delete',
      label: 'Delete',
      variant: ConversationSelectionActionVariant.Danger,
      isApplicable: (item) => item.source !== FilterTab.Shared,
      onAction: onDelete,
    },
  ];
  return { actions, onExport, onDelete };
};

interface HarnessProps extends Partial<ConversationListSectionProps> {
  onModeChange?: (isOn: boolean, initialSelectedIds?: string[]) => void;
}

/* Plays the host: it owns the mode flag and applies what the section asks for. */
const Harness = ({ onModeChange, ...props }: HarnessProps) => {
  const [isOn, setIsOn] = useState(props.isSelectionMode ?? true);
  const [pickedIds, setPickedIds] = useState(props.initialSelectedIds);
  return (
    <>
      <button type="button" onClick={() => setIsOn(true)}>
        Enter select mode
      </button>
      <ConversationListSection
        conversations={conversations}
        labels={labels}
        onSelectConversation={vi.fn()}
        headerActions={<button type="button">Host menu</button>}
        {...props}
        isSelectionMode={isOn}
        initialSelectedIds={pickedIds}
        onSelectionModeChange={(...args) => {
          onModeChange?.(...args);
          setPickedIds(args[1]);
          setIsOn(args[0]);
        }}
      />
    </>
  );
};

const renderSection = (props?: HarnessProps) => {
  const { actions, onExport, onDelete } = makeActions();
  const view = render(<Harness selectionActions={actions} {...props} />);
  return { ...view, actions, onExport, onDelete };
};

const checkboxOf = (name: RegExp | string) =>
  screen.getByRole('checkbox', { name });

/* The section's own live region; the list keeps a second one for its loading messages. */
const getCountRegion = (): HTMLElement => {
  const region = screen
    .getAllByRole('status')

    .find((node) => node.parentElement?.tagName === 'SECTION');
  if (!region) throw new Error('Count live region is not mounted');
  return region;
};

describe('ConversationListSection — select mode', () => {
  /* jsdom has no layout, so the virtual list renders every row instead. */
  vi.mock('react-window', () => ({
    List: ({
      rowComponent: RowComponent,
      rowCount,
      rowProps,
      role,
    }: {
      rowComponent: ComponentType<Record<string, unknown>>;
      rowCount: number;
      rowProps: Record<string, unknown>;
      role?: string;
    }) => (
      <div role={role}>
        {Array.from({ length: rowCount }, (_, index) => (
          <RowComponent key={index} index={index} style={{}} {...rowProps} />
        ))}
      </div>
    ),
  }));

  /* The kit Dropdown observes its trigger, which jsdom does not implement. */
  beforeAll(() => {
    class ObserverStub {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      takeRecords = () => [];
    }
    vi.stubGlobal('IntersectionObserver', ObserverStub);
    vi.stubGlobal('ResizeObserver', ObserverStub);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders as before when select mode has no actions', async () => {
    const onSelectConversation = vi.fn();
    render(
      <Harness
        selectionActions={[]}
        onSelectConversation={onSelectConversation}
      />,
    );

    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(
      screen.queryByRole('group', { name: 'Selection actions' }),
    ).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Alpha plan/ }));
    expect(onSelectConversation).toHaveBeenCalledWith('a');
  });

  it('shows Select all, a checkbox per row and the actions in the given order', () => {
    renderSection();

    expect(checkboxOf('Select all')).toBeTruthy();
    expect(screen.getAllByRole('checkbox')).toHaveLength(
      conversations.length + 1,
    );
    const bar = screen.getByRole('group', { name: 'Selection actions' });
    expect(
      within(bar)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Export', 'Delete']);
  });

  it('starts with the rows the host pre-picked', () => {
    renderSection({ initialSelectedIds: ['b'] });

    expect(checkboxOf(/Beta notes/).getAttribute('aria-checked')).toBe('true');
    expect(checkboxOf(/Alpha plan/).getAttribute('aria-checked')).toBe('false');
    expect(getCountRegion().textContent).toMatch(/1 selected/i);
  });

  it('starts empty when the mode is entered again without ids', async () => {
    renderSection({ initialSelectedIds: ['b'] });
    await userEvent.click(
      screen.getByRole('button', { name: 'Cancel selection' }),
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Enter select mode' }),
    );

    expect(checkboxOf(/Beta notes/).getAttribute('aria-checked')).toBe('false');
  });

  it('hides the host header actions while the mode is on', () => {
    renderSection();

    expect(screen.queryByRole('button', { name: 'Host menu' })).toBeNull();
  });

  it('toggles a row without opening the conversation', async () => {
    const onSelectConversation = vi.fn();
    renderSection({ onSelectConversation });

    await userEvent.click(checkboxOf(/Alpha plan/));

    expect(checkboxOf(/Alpha plan/).getAttribute('aria-checked')).toBe('true');
    expect(getCountRegion().textContent).toBe('1 selected');
    expect(onSelectConversation).not.toHaveBeenCalled();
  });

  it('selects every row and reports a mixed state while some are selected', async () => {
    renderSection();

    await userEvent.click(checkboxOf(/Alpha plan/));
    expect(checkboxOf('Select all').getAttribute('aria-checked')).toBe('mixed');

    await userEvent.click(checkboxOf('Select all'));
    expect(checkboxOf('Select all').getAttribute('aria-checked')).toBe('true');
    expect(getCountRegion().textContent).toBe('4 selected');
  });

  it('limits Select all to the rows the search shows and keeps picks the search hides', async () => {
    renderSection();
    await userEvent.click(checkboxOf(/Alpha plan/));

    await userEvent.click(screen.getByRole('button', { name: 'Open search' }));
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Search chats' }),
      'Shared',
    );
    await userEvent.click(checkboxOf('Select all'));

    /* Alpha stays selected although the search hides it. */
    expect(getCountRegion().textContent).toBe('3 selected');
    await userEvent.click(checkboxOf('Select all'));
    expect(getCountRegion().textContent).toBe('1 selected');
  });

  it('passes only the applicable rows, and the whole selection, to the action', async () => {
    const { onDelete } = renderSection();

    await userEvent.click(checkboxOf(/Alpha plan/));
    await userEvent.click(checkboxOf(/Shared roadmap/));
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(onDelete).toHaveBeenCalledOnce();
    const [applicable, selected] = onDelete.mock.calls[0] as [
      ConversationItem[],
      ConversationItem[],
    ];
    expect(applicable.map(({ id }) => id)).toEqual(['a']);
    expect(selected.map(({ id }) => id)).toEqual(['a', 's1']);
  });

  it('disables an action no selected row applies to and explains why', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ delay: null });
    renderSection();

    await user.click(checkboxOf(/Shared roadmap/));

    const deleteButton = screen.getByRole('button', { name: 'Delete' });
    expect(deleteButton.getAttribute('aria-disabled')).toBe('true');
    await user.hover(deleteButton);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(
      screen.getByText('Not available for the selected chats'),
    ).toBeTruthy();
  });

  it('disables every action while nothing is selected', () => {
    renderSection();

    expect(
      (screen.getByRole('button', { name: 'Export' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('moves the actions beyond the second into a More menu', async () => {
    const onPin = vi.fn();
    const { actions } = makeActions();
    render(
      <Harness
        selectionActions={[
          ...actions,
          { key: 'pin', label: 'Pin', onAction: onPin },
        ]}
      />,
    );

    const bar = screen.getByRole('group', { name: 'Selection actions' });
    expect(within(bar).queryByRole('button', { name: 'Delete' })).toBeNull();

    await userEvent.click(checkboxOf(/Alpha plan/));
    await userEvent.click(
      within(bar).getByRole('button', { name: 'More actions' }),
    );
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Pin' }));

    expect(onPin).toHaveBeenCalledOnce();
  });

  it('leaves select mode when Exit is activated', async () => {
    const onModeChange = vi.fn();
    renderSection({ onModeChange });

    await userEvent.click(
      screen.getByRole('button', { name: 'Cancel selection' }),
    );

    expect(onModeChange).toHaveBeenCalledWith(false);
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('leaves select mode on Escape and returns focus to the title', async () => {
    const onModeChange = vi.fn();
    renderSection({ onModeChange });

    checkboxOf(/Alpha plan/).focus();
    await userEvent.keyboard('{Escape}');

    expect(onModeChange).toHaveBeenCalledWith(false);
    // eslint-disable-next-line testing-library/no-node-access
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /Chats/ }),
    );
  });

  it('leaves select mode on Escape from an expanded group header', async () => {
    const onModeChange = vi.fn();
    renderSection({ onModeChange });

    const groupHeader = screen.getAllByRole('button', { expanded: true })[0];
    groupHeader.focus();
    await userEvent.keyboard('{Escape}');

    expect(onModeChange).toHaveBeenCalledWith(false);
  });

  it('does not pass Escape on to an enclosing drawer when it leaves select mode', async () => {
    const onDrawerKeyDown = vi.fn();
    const { actions } = makeActions();
    render(
      // eslint-disable-next-line jsx-a11y/no-static-element-interactions
      <div onKeyDown={onDrawerKeyDown}>
        <Harness selectionActions={actions} />
      </div>,
    );

    checkboxOf(/Alpha plan/).focus();
    await userEvent.keyboard('{Escape}');

    expect(onDrawerKeyDown).not.toHaveBeenCalled();
  });

  it('keeps select mode when Escape closes the search field', async () => {
    const onModeChange = vi.fn();
    renderSection({ onModeChange });

    await userEvent.click(screen.getByRole('button', { name: 'Open search' }));
    await userEvent.keyboard('{Escape}');

    expect(onModeChange).not.toHaveBeenCalled();
    expect(checkboxOf('Select all')).toBeTruthy();
  });

  it('keeps select mode when Escape closes the filter menu', async () => {
    const onModeChange = vi.fn();
    renderSection({ onModeChange, onFilterChange: vi.fn() });

    await userEvent.click(screen.getByRole('button', { name: 'Filter chats' }));
    await screen.findByRole('menu');
    await userEvent.keyboard('{Escape}');

    expect(onModeChange).not.toHaveBeenCalled();
  });

  it('focuses Select all when the mode turns on', async () => {
    renderSection({ isSelectionMode: false });

    await userEvent.click(
      screen.getByRole('button', { name: 'Enter select mode' }),
    );

    await waitFor(() =>
      // eslint-disable-next-line testing-library/no-node-access
      expect(document.activeElement).toBe(checkboxOf('Select all')),
    );
  });

  it('mounts the count live region before select mode starts and fills the same node', async () => {
    renderSection({ isSelectionMode: false });
    const region = getCountRegion();
    expect(region.textContent).toBe('');

    await userEvent.click(
      screen.getByRole('button', { name: 'Enter select mode' }),
    );

    expect(getCountRegion()).toBe(region);
    expect(region.textContent).toBe('0 selected');
  });

  it('announces each change of the count in the same live region', async () => {
    renderSection();
    const region = getCountRegion();

    await userEvent.click(checkboxOf(/Alpha plan/));
    await userEvent.click(checkboxOf(/Beta notes/));

    expect(getCountRegion()).toBe(region);
    expect(region.textContent).toBe('2 selected');
  });

  it('drops a selected row that leaves the list', async () => {
    const { rerender, actions } = renderSection();
    await userEvent.click(checkboxOf(/Alpha plan/));
    await userEvent.click(checkboxOf(/Beta notes/));

    rerender(
      <Harness
        selectionActions={actions}
        conversations={conversations.filter(({ id }) => id !== 'b')}
      />,
    );

    expect(getCountRegion().textContent).toBe('1 selected');
  });

  it('makes pinned project rows inert and dimmed', () => {
    render(
      <Harness
        selectionActions={makeActions().actions}
        pinnedProjects={{
          projects: [
            {
              id: 'p1',
              name: 'Apollo',
              conversations: [{ id: 'p1c', title: 'Launch chat' }],
              hasMore: false,
            },
          ],
          onSelectProject: vi.fn(),
          onSelectConversation: vi.fn(),
          onSeeAll: vi.fn(),
        }}
      />,
    );

    /* The rows stay in the tree but sit under an inert wrapper, out of the tab order and the pointer's reach. */
    const projectRow = screen.getByRole('button', { name: /Apollo/ });
    // eslint-disable-next-line testing-library/no-node-access -- `inert` is an attribute with no role query
    expect(projectRow.closest('[inert]')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: /Launch chat/ })).toBeNull();
  });

  it('disables Select all and every action while the list loads, and keeps the selection', async () => {
    const { rerender, actions } = renderSection();
    await userEvent.click(checkboxOf(/Alpha plan/));

    rerender(<Harness selectionActions={actions} isLoading />);

    expect(
      (screen.getByRole('checkbox', { name: 'Select all' }) as HTMLInputElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Export' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    rerender(<Harness selectionActions={actions} isLoading={false} />);
    expect(getCountRegion().textContent).toBe('1 selected');
  });
});

describe('ConversationListSection — long-press entry', () => {
  const touch = {
    pointerType: 'touch',
    isPrimary: true,
    clientX: 3,
    clientY: 3,
  };
  const originalPointerEvent = globalThis.PointerEvent;

  beforeEach(() => {
    vi.useFakeTimers();
    /* jsdom has no PointerEvent, so fireEvent.pointer* would drop pointerType and isPrimary. */
    globalThis.PointerEvent = class extends MouseEvent {
      pointerType: string;
      isPrimary: boolean;

      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? '';
        this.isPrimary = init.isPrimary ?? false;
      }
    } as typeof PointerEvent;
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.PointerEvent = originalPointerEvent;
  });

  const getRow = (name: RegExp) => screen.getByRole('button', { name });

  const holdRow = (name: RegExp) => {
    fireEvent.pointerDown(getRow(name), touch);
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));
  };

  it('asks for select mode with the held row, and the host starts it with that row picked', () => {
    const onModeChange = vi.fn();
    renderSection({ isSelectionMode: false, onModeChange });

    holdRow(/Beta notes/);

    expect(onModeChange).toHaveBeenCalledOnce();
    expect(onModeChange).toHaveBeenCalledWith(true, ['b']);
    expect(checkboxOf(/Beta notes/).getAttribute('aria-checked')).toBe('true');
    expect(checkboxOf(/Alpha plan/).getAttribute('aria-checked')).toBe('false');
    expect(getCountRegion().textContent).toMatch(/1 selected/i);
  });

  it('does not toggle the held row off when its touch ends on the new checkbox', () => {
    renderSection({ isSelectionMode: false });

    holdRow(/Beta notes/);
    fireEvent.pointerUp(checkboxOf(/Beta notes/), touch);
    fireEvent.click(checkboxOf(/Beta notes/));

    expect(checkboxOf(/Beta notes/).getAttribute('aria-checked')).toBe('true');
  });

  it('does not open the held conversation', () => {
    const onSelectConversation = vi.fn();
    renderSection({ isSelectionMode: false, onSelectConversation });

    holdRow(/Beta notes/);
    fireEvent.pointerUp(checkboxOf(/Beta notes/), touch);
    fireEvent.click(checkboxOf(/Beta notes/));

    expect(onSelectConversation).not.toHaveBeenCalled();
  });

  it('ignores a touch that ends before the delay', () => {
    const onModeChange = vi.fn();
    renderSection({ isSelectionMode: false, onModeChange });

    fireEvent.pointerDown(getRow(/Beta notes/), touch);
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS - 1));
    fireEvent.pointerUp(getRow(/Beta notes/), touch);
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    expect(onModeChange).not.toHaveBeenCalled();
  });

  it('does nothing without selection actions', () => {
    const onModeChange = vi.fn();
    renderSection({
      isSelectionMode: false,
      selectionActions: [],
      onModeChange,
    });

    holdRow(/Beta notes/);

    expect(onModeChange).not.toHaveBeenCalled();
  });

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
    ['Shift', { shiftKey: true }],
  ])('does not start select mode on a %s click', (_name, modifier) => {
    const onModeChange = vi.fn();
    renderSection({ isSelectionMode: false, onModeChange });

    fireEvent.click(getRow(/Beta notes/), modifier);

    expect(onModeChange).not.toHaveBeenCalled();
  });
});

describe('ConversationListSection — select mode in RTL', () => {
  it('lays the header out with the checkbox first and Exit last, using logical classes only', () => {
    document.documentElement.dir = 'rtl';
    try {
      const { container } = renderSection();

      /* Logical layout: in the DOM the checkbox starts the header and Exit ends it, and the browser mirrors both. */
      const selectAll = checkboxOf('Select all');
      const exit = screen.getByRole('button', { name: 'Cancel selection' });
      expect(
        selectAll.compareDocumentPosition(exit) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- class names are the subject of this assertion
      const classes = [...container.querySelectorAll('[class]')]
        .flatMap((node) => node.className.toString().split(/\s+/))
        .filter((name) =>
          /^(ml|mr|pl|pr|left|right|text-left|text-right|border-l|border-r|rounded-l|rounded-r)-/.test(
            name,
          ),
        );
      expect(classes).toEqual([]);
    } finally {
      document.documentElement.removeAttribute('dir');
    }
  });
});
