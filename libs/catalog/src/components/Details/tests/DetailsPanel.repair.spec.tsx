import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeItem, renderPanel } from './details-panel-fixtures';

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockUiKit(importOriginal),
);
vi.mock('@tabler/icons-react', async () =>
  (await import('./details-panel-mocks')).mockTablerIcons(),
);
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockChatShared(importOriginal),
);
vi.mock('../../StarToggleButton/StarToggleButton', async () =>
  (await import('./details-panel-mocks')).mockStarToggleButton(),
);
vi.mock('../Header/Header', async () =>
  (await import('./details-panel-mocks')).mockHeader(),
);
vi.mock('../Credentials/CredentialsBanner/CredentialsBanner', async () =>
  (await import('./details-panel-mocks')).mockCredentialsBanner(),
);
vi.mock(
  '../Credentials/CredentialsManagementPanel/CredentialsManagementPanel',
  async () =>
    (await import('./details-panel-mocks')).mockCredentialsManagementPanel(),
);
vi.mock('../TabsContent/About', async () =>
  (await import('./details-panel-mocks')).mockAboutTab(),
);
vi.mock('../TabsContent/Pricing', async () =>
  (await import('./details-panel-mocks')).mockPricing(),
);
vi.mock('../TabsContent/Limits/Limits', async () =>
  (await import('./details-panel-mocks')).mockLimitsTab(),
);
vi.mock('../TabsContent/Tools/Tools', async () =>
  (await import('./details-panel-mocks')).mockTools(),
);
vi.mock('../ApiDetails', async () =>
  (await import('./details-panel-mocks')).mockApiDetails(),
);
vi.mock('@epam/ai-dial-publish-panel', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockPublishPanel(importOriginal),
);

const REPAIR_TRIGGER = 'RepairTrigger';
const REPAIR_CONFIRM = 'Repair';
const OWN_MESSAGE =
  'Repair will re-register this toolset with the Authorization Server. Continue?';
const ALL_USERS_MESSAGE =
  'Repair will re-register this toolset with the Authorization Server. All users will need to sign in again once their current session expires. Continue?';

const openRepair = async () => {
  await userEvent.click(screen.getByRole('button', { name: REPAIR_TRIGGER }));
};

describe('DetailsPanel — repair', () => {
  it('does not expose the repair action when onRepair is absent', () => {
    renderPanel();

    expect(screen.queryByRole('button', { name: REPAIR_TRIGGER })).toBeNull();
  });

  it('opens the repair confirmation without calling onRepair', async () => {
    const onRepair = vi.fn();
    renderPanel({ onRepair });

    await openRepair();

    expect(onRepair).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: REPAIR_CONFIRM })).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('tells the owner only that the toolset is re-registered', async () => {
    renderPanel({ item: makeItem({ isMyApp: true }), onRepair: vi.fn() });

    await openRepair();

    expect(screen.getByText(OWN_MESSAGE)).toBeTruthy();
  });

  it('warns that every user signs in again for an item the user does not own', async () => {
    renderPanel({ item: makeItem({ isMyApp: false }), onRepair: vi.fn() });

    await openRepair();

    expect(screen.getByText(ALL_USERS_MESSAGE)).toBeTruthy();
  });

  it('uses the host copy for the confirmation', async () => {
    renderPanel({
      item: makeItem({ isMyApp: false }),
      onRepair: vi.fn(),
      texts: {
        repairActionLabel: 'Réparer',
        repairForAllUsersConfirmMessage: 'Tout le monde se reconnecte',
      },
    });

    await openRepair();

    expect(screen.getByRole('dialog', { name: 'Réparer' })).toBeTruthy();
    expect(screen.getByText('Tout le monde se reconnecte')).toBeTruthy();
  });

  it('calls onRepair once with the item and returns to the details content', async () => {
    const onRepair = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    const repairable = makeItem({ isMyApp: true });
    renderPanel({ item: repairable, onRepair, onClose });

    await openRepair();
    await userEvent.click(screen.getByRole('button', { name: REPAIR_CONFIRM }));

    expect(onRepair).toHaveBeenCalledOnce();
    expect(onRepair).toHaveBeenCalledWith(repairable);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('tablist')).toBeTruthy();
  });

  it('returns to the details content and keeps the panel open when the repair fails', async () => {
    const onRepair = vi.fn().mockRejectedValue(new Error('network error'));
    const onClose = vi.fn();
    renderPanel({ onRepair, onClose });

    await openRepair();
    await userEvent.click(screen.getByRole('button', { name: REPAIR_CONFIRM }));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('tablist')).toBeTruthy();
  });
});
