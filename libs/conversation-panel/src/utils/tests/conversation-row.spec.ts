import { FilterTab } from '@epam/ai-dial-chat-shared';
import { describe, expect, it, vi } from 'vitest';
import {
  FIRST_GROUP_HEADER_ROW_HEIGHT,
  GROUP_HEADER_ROW_HEIGHT,
  INDICATOR_ITEM_ROW_HEIGHT,
  ITEM_ROW_HEIGHT,
} from '../../constants/virtual-list';
import type { ConversationItem } from '../../models/panel-props';
import type { PinnedProjectGroup } from '../../models/pinned-projects';
import type { RowRendererData } from '../../models/virtual-row';
import { ConversationRowVariant } from '../../types/conversation-row-variant';
import { VirtualRowKind } from '../../types/virtual-row';
import {
  applyGroupLimit,
  buildProjectRows,
  getButtonPaddingEnd,
  getConversationIdsInRange,
  getNestedRowProps,
  getOverscanCount,
  getRowHeight,
  isPastGroupLimit,
  isProjectExpanded,
  SKELETON_ROW_COUNT,
} from '../conversation-row';

describe('SKELETON_ROW_COUNT', () => {
  it('is 15', () => {
    expect(SKELETON_ROW_COUNT).toBe(15);
  });
});

describe('getButtonPaddingEnd', () => {
  it('returns pe-3 for an Avatar row without actions', () => {
    expect(getButtonPaddingEnd(false, false)).toBe('pe-3');
    expect(getButtonPaddingEnd(false, true)).toBe('pe-3');
    expect(
      getButtonPaddingEnd(false, false, ConversationRowVariant.Avatar),
    ).toBe('pe-3');
  });

  it('returns pe-2 for an Indicator row without actions', () => {
    expect(
      getButtonPaddingEnd(false, false, ConversationRowVariant.Indicator),
    ).toBe('pe-2');
  });

  it('keeps the trigger gutter for an Indicator row with actions', () => {
    expect(
      getButtonPaddingEnd(true, true, ConversationRowVariant.Indicator),
    ).toBe('pe-9');
    expect(
      getButtonPaddingEnd(true, false, ConversationRowVariant.Indicator),
    ).toBe(
      'pe-2 group-focus-within/conversation:pe-9 group-hover/conversation:pe-9',
    );
  });

  it('returns pe-9 when actions exist and the menu is open', () => {
    expect(getButtonPaddingEnd(true, true)).toBe('pe-9');
  });

  it('reserves the trigger gutter on hover and on focus-within while idle', () => {
    /*
     * The trigger is painted in both states, so both have to reserve room or it
     * lands on top of the truncated title.
     */
    expect(getButtonPaddingEnd(true, false)).toBe(
      'pe-2 group-focus-within/conversation:pe-9 group-hover/conversation:pe-9',
    );
  });
});

describe('getRowHeight', () => {
  const makeItemRow = (id: string) => ({
    kind: VirtualRowKind.Item as const,
    item: { id, title: id },
    groupKey: FilterTab.MyChats,
  });

  const makeHeaderRow = (key: FilterTab) => ({
    kind: VirtualRowKind.Header as const,
    groupKey: key,
    label: key,
  });

  const makeRowProps = (rows: RowRendererData['rows']): RowRendererData =>
    ({ rows }) as RowRendererData;

  it('returns ITEM_ROW_HEIGHT for an item row at any index', () => {
    const rows = [
      makeHeaderRow(FilterTab.Pinned),
      makeItemRow('a'),
      makeItemRow('b'),
    ];
    const rowProps = makeRowProps(rows);
    expect(getRowHeight(1, rowProps)).toBe(ITEM_ROW_HEIGHT);
    expect(getRowHeight(2, rowProps)).toBe(ITEM_ROW_HEIGHT);
  });

  it('gives a chat nested under a project the Avatar item height only in the Avatar variant', () => {
    const project = {
      id: 'p1',
      name: 'Support',
      conversations: [],
    };
    const rows: RowRendererData['rows'] = [
      {
        kind: VirtualRowKind.ProjectConversation,
        item: { id: 'n1', title: 'n1' },
        projectId: 'p1',
        posInSet: 1,
        setSize: 1,
        isFirstNested: true,
        isLastNested: true,
      },
      { kind: VirtualRowKind.Project, project, isExpanded: true },
    ];

    expect(getRowHeight(0, makeRowProps(rows))).toBe(INDICATOR_ITEM_ROW_HEIGHT);
    expect(
      getRowHeight(0, {
        ...makeRowProps(rows),
        projectConversationVariant: ConversationRowVariant.Avatar,
      }),
    ).toBe(ITEM_ROW_HEIGHT);
    expect(
      getRowHeight(1, {
        ...makeRowProps(rows),
        projectConversationVariant: ConversationRowVariant.Avatar,
      }),
    ).toBe(INDICATOR_ITEM_ROW_HEIGHT);
  });

  it('gives a group footer the item height of the active row variant', () => {
    const rows: RowRendererData['rows'] = [
      makeHeaderRow(FilterTab.MyChats),
      makeItemRow('a'),
      {
        kind: VirtualRowKind.GroupFooter,
        groupKey: FilterTab.MyChats,
        isLimited: true,
        isFaded: true,
        onToggle: vi.fn(),
      },
    ];

    expect(getRowHeight(2, makeRowProps(rows))).toBe(ITEM_ROW_HEIGHT);
    expect(
      getRowHeight(2, {
        ...makeRowProps(rows),
        rowVariant: ConversationRowVariant.Indicator,
      }),
    ).toBe(INDICATOR_ITEM_ROW_HEIGHT);
  });

  it('returns FIRST_GROUP_HEADER_ROW_HEIGHT for a header at index 0', () => {
    const rows = [makeHeaderRow(FilterTab.MyChats), makeItemRow('a')];
    const rowProps = makeRowProps(rows);
    expect(getRowHeight(0, rowProps)).toBe(FIRST_GROUP_HEADER_ROW_HEIGHT);
  });

  it('returns GROUP_HEADER_ROW_HEIGHT for a header at index > 0', () => {
    const rows = [
      makeHeaderRow(FilterTab.Pinned),
      makeItemRow('a'),
      makeHeaderRow(FilterTab.MyChats),
      makeItemRow('b'),
    ];
    const rowProps = makeRowProps(rows);
    expect(getRowHeight(2, rowProps)).toBe(GROUP_HEADER_ROW_HEIGHT);
  });

  it('FIRST_GROUP_HEADER_ROW_HEIGHT is smaller than GROUP_HEADER_ROW_HEIGHT (no top gap for first)', () => {
    expect(FIRST_GROUP_HEADER_ROW_HEIGHT).toBeLessThan(GROUP_HEADER_ROW_HEIGHT);
  });
});

describe('getOverscanCount', () => {
  it('keeps at least five rows for an unmeasured list', () => {
    expect(getOverscanCount(0)).toBe(5);
  });

  it('keeps at least five rows for a list shorter than one row', () => {
    expect(getOverscanCount(ITEM_ROW_HEIGHT - 1)).toBe(5);
  });

  it('overscans half a viewport on each side for a tall list', () => {
    expect(getOverscanCount(900)).toBe(13);
  });
});

describe('getNestedRowProps', () => {
  it('returns the level-2 position and the guide-line classes of a first nested row', () => {
    const props = getNestedRowProps({
      posInSet: 1,
      setSize: 3,
      isFirstNested: true,
      isLastNested: false,
    });

    expect(props['aria-level']).toBe(2);
    expect(props['aria-posinset']).toBe(1);
    expect(props['aria-setsize']).toBe(3);
    expect(props.className).toMatch(/ps-7/);
    expect(props.className).toMatch(/guideLine/);
    expect(props.className).toMatch(/guideLineFirst/);
    expect(props.className).not.toMatch(/guideLineLast/);
  });

  it('marks only the last segment of a last nested row', () => {
    const { className } = getNestedRowProps({
      posInSet: 3,
      setSize: 3,
      isFirstNested: false,
      isLastNested: true,
    });

    expect(className).toMatch(/guideLineLast/);
    expect(className).not.toMatch(/guideLineFirst/);
  });
});

describe('buildProjectRows', () => {
  const project: PinnedProjectGroup = {
    id: 'p1',
    name: 'Support',
    conversations: [
      { id: 'c1', title: 'Weekly summary' },
      { id: 'c2', title: 'Billing reply' },
      { id: 'c3', title: 'Older chat' },
    ],
    groupLimit: { limit: 2, isLimited: true, onToggle: vi.fn() },
  };

  it('returns the project row, its shown chats and preview footer while expanded', () => {
    expect(buildProjectRows(project, true).map((row) => row.kind)).toEqual([
      VirtualRowKind.Project,
      VirtualRowKind.ProjectConversation,
      VirtualRowKind.ProjectConversation,
      VirtualRowKind.ProjectFooter,
    ]);
  });

  it('expands by default', () => {
    expect(buildProjectRows(project)).toHaveLength(4);
  });

  it('uses the same group limit for project previews, search and active-chat preservation', () => {
    const onToggle = vi.fn();
    const limited = {
      ...project,
      conversations: Array.from({ length: 4 }, (_, index) => ({
        id: `c${index + 1}`,
        title: `Chat ${index + 1}`,
      })),
      groupLimit: { limit: 2, isLimited: true, onToggle },
    };
    const rows = buildProjectRows(limited, true);
    expect(rows).toHaveLength(4);
    expect(rows.at(-1)).toMatchObject({
      isLimited: true,
      isFaded: true,
      onToggle,
    });
    expect(
      buildProjectRows(
        { ...limited, groupLimit: { ...limited.groupLimit, isLimited: false } },
        true,
      ),
    ).toHaveLength(6);
    expect(buildProjectRows(limited, true, 'Chat')).toHaveLength(5);
    const activeRows = buildProjectRows(limited, true, '', 'c4');
    expect(activeRows).toHaveLength(5);
    expect(activeRows.at(-1)).toMatchObject({
      isLimited: true,
      isFaded: false,
    });
  });

  it('returns only the project row while collapsed', () => {
    const rows = buildProjectRows(project, false);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: VirtualRowKind.Project,
      isExpanded: false,
    });
  });
});

describe('isProjectExpanded', () => {
  const project: PinnedProjectGroup = {
    id: 'p1',
    name: 'Support',
    conversations: [{ id: 'c1', title: 'Billing reply' }],
    isExpanded: false,
  };

  it('treats a project with no isExpanded as expanded', () => {
    expect(isProjectExpanded({ ...project, isExpanded: undefined }, '')).toBe(
      true,
    );
  });

  it('keeps a collapsed project collapsed without a search', () => {
    expect(isProjectExpanded(project, '')).toBe(false);
  });

  it('expands a collapsed project while a search matches one of its chats', () => {
    expect(isProjectExpanded(project, 'billing')).toBe(true);
  });

  it('keeps a collapsed project collapsed when the search matches only its name', () => {
    expect(isProjectExpanded(project, 'support')).toBe(false);
  });
});

describe('applyGroupLimit', () => {
  const makeItems = (count: number): ConversationItem[] =>
    Array.from({ length: count }, (_, index) => ({
      id: `c${index + 1}`,
      title: `Chat ${index + 1}`,
    }));
  const limited = { limit: 3, isLimited: true };
  const ids = (items: ConversationItem[]) => items.map(({ id }) => id);

  it('keeps every chat and adds no footer for a group without a limit', () => {
    const items = makeItems(5);

    const result = applyGroupLimit(items, undefined, '');

    expect(result.items).toBe(items);
    expect(result.footer).toBeNull();
  });

  it('cuts a limited group to its first chats and describes what is hidden', () => {
    const result = applyGroupLimit(makeItems(5), limited, '');

    expect(ids(result.items)).toEqual(['c1', 'c2', 'c3']);
    expect(result.footer).toEqual({ isLimited: true, isFaded: true });
  });

  it('keeps every chat but still offers the footer once the host lifts the limit', () => {
    const result = applyGroupLimit(
      makeItems(5),
      { limit: 3, isLimited: false },
      '',
    );

    expect(ids(result.items)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5']);
    expect(result.footer).toEqual({ isLimited: false, isFaded: false });
  });

  it.each([3, 2, 0])(
    'adds no footer and keeps the same array when the group holds %i chats, at most the limit',
    (count) => {
      const items = makeItems(count);

      for (const isLimited of [true, false]) {
        const result = applyGroupLimit(items, { limit: 3, isLimited }, '');

        expect(result.items).toBe(items);
        expect(result.footer).toBeNull();
      }
    },
  );

  it('ignores the limit while a search is typed', () => {
    const items = makeItems(5);

    const result = applyGroupLimit(items, limited, 'chat');

    expect(result.items).toBe(items);
    expect(result.footer).toBeNull();
  });

  it('keeps the open chat visible, in its place, when it is past the limit', () => {
    const result = applyGroupLimit(makeItems(8), limited, '', ['c6']);

    expect(ids(result.items)).toEqual(['c1', 'c2', 'c3', 'c6']);
    expect(result.footer).toEqual({ isLimited: true, isFaded: false });
  });

  it('does not fade the open chat that closes the shown chats', () => {
    const result = applyGroupLimit(makeItems(8), limited, '', ['c6']);

    expect(result.footer?.isFaded).toBe(false);
  });

  it('keeps a just-dropped chat visible past the limit like the open one', () => {
    const result = applyGroupLimit(makeItems(8), limited, '', ['c4']);

    expect(ids(result.items)).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect(result.footer).toEqual({ isLimited: true, isFaded: false });
  });

  it('keeps several chats past the limit, and fades only when the last shown chat is not kept', () => {
    const result = applyGroupLimit(makeItems(8), limited, '', ['c4', 'c6']);

    expect(ids(result.items)).toEqual(['c1', 'c2', 'c3', 'c4', 'c6']);
    expect(result.footer?.isFaded).toBe(false);
    expect(
      applyGroupLimit(makeItems(8), limited, '', ['c2']).footer?.isFaded,
    ).toBe(true);
  });

  it('does not count an open chat that is already within the limit twice', () => {
    const result = applyGroupLimit(makeItems(5), limited, '', ['c2']);

    expect(ids(result.items)).toEqual(['c1', 'c2', 'c3']);
    expect(result.footer).toEqual({ isLimited: true, isFaded: true });
  });

  it('adds no footer when the open chat is the only one past the limit, so nothing is hidden', () => {
    const items = makeItems(4);

    const result = applyGroupLimit(items, limited, '', ['c4']);

    expect(result.items).toBe(items);
    expect(result.footer).toBeNull();
  });

  it('keeps the footer of a lifted limit even when the open chat is past it', () => {
    const result = applyGroupLimit(
      makeItems(4),
      { limit: 3, isLimited: false },
      '',
      ['c4'],
    );

    expect(result.footer).toEqual({ isLimited: false, isFaded: false });
  });

  it.each([0, -1, Number.NaN])(
    'ignores a limit of %s, which cannot show a chat',
    (limit) => {
      const items = makeItems(5);

      const result = applyGroupLimit(items, { limit, isLimited: true }, '');

      expect(result.items).toBe(items);
      expect(result.footer).toBeNull();
    },
  );

  it('rounds a fractional limit down', () => {
    const result = applyGroupLimit(
      makeItems(5),
      { limit: 2.9, isLimited: true },
      '',
    );

    expect(ids(result.items)).toEqual(['c1', 'c2']);
  });
});

describe('isPastGroupLimit', () => {
  const items: ConversationItem[] = Array.from({ length: 5 }, (_, index) => ({
    id: `c${index + 1}`,
    title: `Chat ${index + 1}`,
  }));

  it('is true for a chat past the limit of a limited group', () => {
    expect(isPastGroupLimit(items, { limit: 3, isLimited: true }, 'c4')).toBe(
      true,
    );
  });

  it('is false for a chat within the limit', () => {
    expect(isPastGroupLimit(items, { limit: 3, isLimited: true }, 'c3')).toBe(
      false,
    );
  });

  it('is false once the limit is lifted, for a chat the group does not hold, and without a usable limit', () => {
    expect(isPastGroupLimit(items, { limit: 3, isLimited: false }, 'c5')).toBe(
      false,
    );
    expect(isPastGroupLimit(items, { limit: 3, isLimited: true }, 'x')).toBe(
      false,
    );
    expect(isPastGroupLimit(items, undefined, 'c5')).toBe(false);
    expect(isPastGroupLimit(items, { limit: 0, isLimited: true }, 'c5')).toBe(
      false,
    );
  });
});

describe('getConversationIdsInRange', () => {
  const itemRow = (id: string) => ({
    kind: VirtualRowKind.Item as const,
    item: { id, title: id },
    groupKey: FilterTab.MyChats,
  });

  it('lists the chats of the item rows in the range, in row order', () => {
    const rows = [itemRow('a'), itemRow('b'), itemRow('c')];

    expect(
      getConversationIdsInRange(rows, { startIndex: 1, stopIndex: 2 }),
    ).toEqual(['b', 'c']);
  });
});
