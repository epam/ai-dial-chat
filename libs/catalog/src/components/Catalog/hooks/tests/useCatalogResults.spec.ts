import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  ALL_ENTITIES_FOLDER_SELECTION,
  DEFAULT_CATALOG_FOLDER_ROOTS,
} from '../../../../constants/catalog-folders';
import type { CatalogItem } from '../../../../models/catalog-item';
import { CatalogFolderRootKind } from '../../../../types/catalog-folders';
import { CatalogSortKey } from '../../../../types/sort';
import { useCatalogResults } from '../useCatalogResults';

const makeItem = (
  name: string,
  type: CatalogEntityType,
  flags: Partial<CatalogItem> = {},
) =>
  ({
    id: name,
    type,
    name,
    version: '1',
    lastUsed: '',
    description: '',
    topics: [],
    ...flags,
  }) as CatalogItem;

const ITEMS = [
  makeItem('charlie', CatalogEntityType.Agent, { topics: ['coding'] }),
  makeItem('alpha', CatalogEntityType.Model, { topics: ['chat'] }),
  makeItem('bravo', CatalogEntityType.Agent, {
    topics: ['chat'],
    isMyApp: true,
  }),
  makeItem('delta', CatalogEntityType.Skill, {
    catalogTabs: [CatalogEntityType.Skill, CatalogEntityType.Agent],
  }),
];

const TABS = [
  { id: CatalogEntityType.Agent, label: 'Agents' },
  { id: CatalogEntityType.Model, label: 'Models' },
  { id: CatalogEntityType.Skill, label: 'Skills' },
];

type Params = Parameters<typeof useCatalogResults>[0];

const run = (params: Partial<Params> = {}) =>
  renderHook(() =>
    useCatalogResults({
      visibleItems: ITEMS,
      sortKey: CatalogSortKey.NameAZ,
      query: '',
      filters: new Set(),
      folderSelection: ALL_ENTITIES_FOLDER_SELECTION,
      folderRoots: DEFAULT_CATALOG_FOLDER_ROOTS,
      activeTab: '',
      tabs: TABS,
      ...params,
    }),
  ).result.current;

const names = (items: CatalogItem[]) => items.map((item) => item.name);

describe('useCatalogResults', () => {
  it('sorts the items', () => {
    expect(names(run().tabFiltered)).toEqual([
      'alpha',
      'bravo',
      'charlie',
      'delta',
    ]);
  });

  it('narrows by search query', () => {
    expect(names(run({ query: 'AL' }).tabFiltered)).toEqual(['alpha']);
  });

  it('narrows by topic', () => {
    expect(names(run({ filters: new Set(['chat']) }).tabFiltered)).toEqual([
      'alpha',
      'bravo',
    ]);
  });

  it('narrows by folder', () => {
    const folderSelection = { root: CatalogFolderRootKind.Personal, path: [] };

    expect(names(run({ folderSelection }).tabFiltered)).toEqual(['bravo']);
  });

  it('narrows by the active tab, including items listed on extra tabs', () => {
    expect(
      names(run({ activeTab: CatalogEntityType.Agent }).tabFiltered),
    ).toEqual(['bravo', 'charlie', 'delta']);
  });

  it('keeps every folder-filtered item when no tab is active', () => {
    const result = run({ query: 'a' });

    expect(result.tabFiltered).toBe(result.folderFiltered);
  });

  it('counts each tab after the folder step and before the tab step', () => {
    const result = run({
      activeTab: CatalogEntityType.Model,
      filters: new Set(['chat']),
    });

    expect(names(result.tabFiltered)).toEqual(['alpha']);
    expect(result.tabCounts).toEqual({
      [CatalogEntityType.Agent]: 1,
      [CatalogEntityType.Model]: 1,
      [CatalogEntityType.Skill]: 0,
    });
  });
});
