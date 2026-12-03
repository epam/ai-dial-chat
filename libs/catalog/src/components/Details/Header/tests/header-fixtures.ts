import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CatalogItem } from '../../../../models/catalog-item';

export const makeItem = (type: CatalogEntityType): CatalogItem => ({
  id: '1',
  type,
  name: 'Claude',
  version: '1',
  lastUsed: 'now',
  description: '',
  folder: [],
  topics: [],
  isMyApp: true,
});

export const openManage = async (label = 'Manage') => {
  await userEvent.click(screen.getByRole('button', { name: label }));
};

/*
 * The overflow trigger only exists once two or more actions survive
 * filtering — a lone one is promoted to a button in the action row — so a
 * test that asserts an action is nowhere has to cope with either surface.
 */
export const openManageIfPresent = async () => {
  const trigger = screen.queryByRole('button', { name: 'Manage' });
  if (trigger) await userEvent.click(trigger);
};

export const makeSharedItem = (
  type = CatalogEntityType.Toolset,
): CatalogItem => ({
  ...makeItem(type),
  isMyApp: false,
  sharedWithMe: true,
});
