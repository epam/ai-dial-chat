import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CATALOG_FOLDER_ROOTS } from '../../../../constants/catalog-folders';
import type { CatalogItem } from '../../../../models/catalog-item';
import { CatalogFolderRootKind } from '../../../../types/catalog-folders';
import { CatalogSortKey } from '../../../../types/sort';
import { useCatalogBrowseState } from '../useCatalogBrowseState';

const makeItem = (
  id: string,
  type: CatalogEntityType,
  flags: Partial<CatalogItem> = {},
) =>
  ({
    id,
    type,
    name: id,
    version: '1',
    lastUsed: '',
    description: '',
    topics: [],
    ...flags,
  }) as CatalogItem;

const ITEMS = [
  makeItem('agent', CatalogEntityType.Agent, { topics: ['coding'] }),
  makeItem('model', CatalogEntityType.Model, { topics: ['chat'] }),
  makeItem('hidden', CatalogEntityType.Skill, {
    isHidden: true,
    topics: ['secret'],
  }),
];

const render = (
  params: Partial<Parameters<typeof useCatalogBrowseState>[0]> = {},
) =>
  renderHook(
    (props: Partial<Parameters<typeof useCatalogBrowseState>[0]>) =>
      useCatalogBrowseState({
        items: ITEMS,
        folderRoots: DEFAULT_CATALOG_FOLDER_ROOTS,
        ...props,
      }),
    { initialProps: params },
  );

describe('useCatalogBrowseState', () => {
  it('derives tabs and topic options from non-hidden items only', () => {
    const { result } = render();

    expect(result.current.visibleItems.map((item) => item.id)).toEqual([
      'agent',
      'model',
    ]);
    expect(result.current.tabs.map((tab) => tab.id)).not.toContain(
      CatalogEntityType.Skill,
    );
    expect(result.current.topicOptions).toEqual(new Set(['coding', 'chat']));
  });

  it('builds the folder tree from every item, hidden ones included', () => {
    const items = [
      makeItem('mine', CatalogEntityType.Agent, {
        isMyApp: true,
        isHidden: true,
      }),
    ];
    const { result } = render({ items });

    expect(result.current.folderTree.map((node) => node.root)).toContain(
      CatalogFolderRootKind.Personal,
    );
  });

  it('prefers host-supplied tabs and topic options', () => {
    const tabs = [{ id: CatalogEntityType.Prompt, label: 'Prompts' }];
    const topicOptions = new Set(['host']);
    const { result } = render({ tabs, topicOptions });

    expect(result.current.tabs).toBe(tabs);
    expect(result.current.topicOptions).toBe(topicOptions);
    expect(result.current.activeTab).toBe(CatalogEntityType.Prompt);
  });

  it('defaults the active tab to the first tab', () => {
    const { result } = render();

    expect(result.current.activeTab).toBe(result.current.tabs[0].id);
  });

  it('adopts the first tab once tabs arrive after an empty first render', () => {
    const { result, rerender } = render({ items: [] });
    expect(result.current.activeTab).toBe('');

    rerender({ items: ITEMS });

    expect(result.current.activeTab).toBe(result.current.tabs[0].id);
  });

  it('keeps uncontrolled values in internal state and notifies the host', () => {
    const onSortChange = vi.fn();
    const onFilterTopicsChange = vi.fn();
    const onFolderSelectionChange = vi.fn();
    const onActiveTabChange = vi.fn();
    const { result } = render({
      onSortChange,
      onFilterTopicsChange,
      onFolderSelectionChange,
      onActiveTabChange,
    });
    const topics = new Set(['coding']);
    const selection = { root: CatalogFolderRootKind.Shared, path: [] };

    act(() => {
      result.current.handleSortChange(CatalogSortKey.NameAZ);
      result.current.handleFiltersChange(topics);
      result.current.handleFolderSelectionChange(selection);
      result.current.handleActiveTabChange(CatalogEntityType.Model);
      result.current.setQuery('abc');
    });

    expect(result.current.sortKey).toBe(CatalogSortKey.NameAZ);
    expect(result.current.filters).toBe(topics);
    expect(result.current.folderSelection).toBe(selection);
    expect(result.current.activeTab).toBe(CatalogEntityType.Model);
    expect(result.current.query).toBe('abc');
    expect(onSortChange).toHaveBeenCalledWith(CatalogSortKey.NameAZ);
    expect(onFilterTopicsChange).toHaveBeenCalledWith(topics);
    expect(onFolderSelectionChange).toHaveBeenCalledWith(selection);
    expect(onActiveTabChange).toHaveBeenCalledWith(CatalogEntityType.Model);
  });

  it('reads controlled values from props and still notifies the host', () => {
    const onSortChange = vi.fn();
    const filterTopics = new Set(['chat']);
    const folderSelection = { root: CatalogFolderRootKind.Personal, path: [] };
    const { result } = render({
      sortKey: CatalogSortKey.Newest,
      onSortChange,
      filterTopics,
      folderSelection,
      activeTab: CatalogEntityType.Agent,
    });

    act(() => {
      result.current.handleSortChange(CatalogSortKey.NameAZ);
      result.current.handleActiveTabChange(CatalogEntityType.Model);
    });

    expect(result.current.sortKey).toBe(CatalogSortKey.Newest);
    expect(result.current.filters).toBe(filterTopics);
    expect(result.current.folderSelection).toBe(folderSelection);
    expect(result.current.activeTab).toBe(CatalogEntityType.Agent);
    expect(onSortChange).toHaveBeenCalledWith(CatalogSortKey.NameAZ);
  });
});
