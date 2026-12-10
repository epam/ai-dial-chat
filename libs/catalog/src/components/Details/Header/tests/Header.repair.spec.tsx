import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogItem } from '../../../../models/catalog-item';
import {
  CredentialStatus,
  ToolsetAuthenticationType,
} from '../../../../types/toolset-auth';
import { Header } from '../Header';
import { makeItem, openManage, openManageIfPresent } from './header-fixtures';

vi.mock('@epam/ai-dial-ui-kit', async () =>
  (await import('./header-mocks')).mockUiKit(),
);
vi.mock('@tabler/icons-react', async () =>
  (await import('./header-mocks')).mockTablerIcons(),
);
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) =>
  (await import('./header-mocks')).mockChatShared(importOriginal),
);
vi.mock('../ShareButton/ShareButton', async () =>
  (await import('./header-mocks')).mockShareButton(),
);
vi.mock('../HeaderCopyLinkButton', async () =>
  (await import('./header-mocks')).mockHeaderCopyLinkButton(),
);
vi.mock('../CredentialsApiKeyOverlay/CredentialsApiKeyOverlay', async () =>
  (await import('./header-mocks')).mockCredentialsApiKeyOverlay(),
);

const makeRepairableToolset = (
  overrides: Partial<NonNullable<CatalogItem['credentials']>> = {},
): CatalogItem => ({
  ...makeItem(CatalogEntityType.Toolset),
  credentials: {
    authenticationType: ToolsetAuthenticationType.OAuth,
    userStatus: CredentialStatus.SignedOut,
    globalStatus: CredentialStatus.SignedOut,
    isRepairable: true,
    ...overrides,
  },
});

describe('Header — repair', () => {
  it('renders Repair in the Manage menu and calls onRepair with the item when it is clicked', async () => {
    const item = makeRepairableToolset();
    const onRepair = vi.fn();
    render(<Header item={item} onRepair={onRepair} onLogin={vi.fn()} />);

    await openManage();
    await userEvent.click(screen.getByRole('button', { name: 'Repair' }));

    expect(onRepair).toHaveBeenCalledWith(item);
  });

  it('labels the entry with texts.repairActionLabel', async () => {
    render(
      <Header
        item={makeRepairableToolset()}
        onRepair={vi.fn()}
        texts={{ repairActionLabel: 'Réparer' }}
      />,
    );

    await openManage();

    expect(screen.getByRole('button', { name: 'Réparer' })).toBeTruthy();
  });

  it('does not render Repair when the item is not repairable', async () => {
    render(
      <Header
        item={makeRepairableToolset({ isRepairable: false })}
        onRepair={vi.fn()}
      />,
    );

    await openManageIfPresent();

    expect(screen.queryByRole('button', { name: 'Repair' })).toBeNull();
  });

  it('does not render Repair when onRepair is not supplied', async () => {
    render(<Header item={makeRepairableToolset()} />);

    await openManageIfPresent();

    expect(screen.queryByRole('button', { name: 'Repair' })).toBeNull();
  });

  it('does not render Repair for an API key toolset even when it is marked repairable', async () => {
    render(
      <Header
        item={makeRepairableToolset({
          authenticationType: ToolsetAuthenticationType.ApiKey,
        })}
        onRepair={vi.fn()}
      />,
    );

    await openManageIfPresent();

    expect(screen.queryByRole('button', { name: 'Repair' })).toBeNull();
  });

  it('does not render Repair when the header is read-only', async () => {
    render(
      <Header item={makeRepairableToolset()} onRepair={vi.fn()} isReadonly />,
    );

    await openManageIfPresent();

    expect(screen.queryByRole('button', { name: 'Repair' })).toBeNull();
  });
});
