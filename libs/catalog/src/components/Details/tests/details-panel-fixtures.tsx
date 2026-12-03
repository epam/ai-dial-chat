import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import type { PublishFolderNode } from '@epam/ai-dial-publish-panel';
import { render, screen, type RenderResult } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { vi } from 'vitest';
import type { CatalogItem } from '../../../models/catalog-item';
import { DetailsPanel } from '../DetailsPanel';

export const item: CatalogItem = {
  id: '1',
  type: CatalogEntityType.Model,
  name: 'GPT-4o',
  version: '1.0',
  lastUsed: 'now',
  description: '',
  folder: [],
  topics: [],
};

export const folderItems: PublishFolderNode[] = [
  { path: ['Shared'], name: 'Shared' },
];

export const makeItem = (
  overrides: Partial<CatalogItem> = {},
): CatalogItem => ({
  id: '1',
  type: CatalogEntityType.Model,
  name: 'Claude',
  version: '1',
  lastUsed: 'now',
  description: '',
  folder: [],
  topics: [],
  ...overrides,
});

export const renderPanel = (
  props?: Partial<ComponentProps<typeof DetailsPanel>>,
): RenderResult =>
  render(
    <DetailsPanel
      item={item}
      isOpen
      onClose={vi.fn()}
      publishFolderItems={folderItems}
      onPublish={vi.fn().mockResolvedValue(undefined)}
      {...props}
    />,
  );

export const toolsetWithCredentials = (
  credentials: CatalogItem['credentials'],
): CatalogItem => makeItem({ type: CatalogEntityType.Toolset, credentials });

/* The mocked body drills into the folder view and picks Shared; the footer's Select commits it. */
export const selectSharedFolder = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Select Shared' }));
  await userEvent.click(screen.getByRole('button', { name: 'Confirm folder' }));
};

export const openPublish = async () =>
  userEvent.click(screen.getByRole('button', { name: 'Publish' }));

export const credentialsToggle = () =>
  screen.queryByRole('button', { name: /^Toggle credentials:/ });
