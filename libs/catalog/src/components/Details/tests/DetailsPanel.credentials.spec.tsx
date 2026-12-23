import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  CredentialsLevel,
  CredentialStatus,
  ToolsetAuthenticationType,
} from '../../../types/toolset-auth';
import { DetailsPanel } from '../DetailsPanel';
import { item, makeItem, renderPanel } from './details-panel-fixtures';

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

describe('DetailsPanel', () => {
  it('shows the org-credentials banner for a non-admin using org fallback credentials', () => {
    renderPanel({
      item: makeItem({
        credentials: {
          authenticationType: ToolsetAuthenticationType.OAuth,
          isPublic: true,
          globalStatus: CredentialStatus.SignedIn,
        },
      }),
    });
    expect(
      screen.getByText('CredentialsBanner:USING_ORG_CREDENTIALS'),
    ).toBeTruthy();
  });

  it('shows the org-credentials-active banner for an admin once org credentials are set', () => {
    renderPanel({
      item: makeItem({
        credentials: {
          authenticationType: ToolsetAuthenticationType.OAuth,
          isManageableByAdmin: true,
          globalStatus: CredentialStatus.SignedIn,
        },
      }),
    });
    expect(
      screen.getByText('CredentialsBanner:ORG_CREDENTIALS_ACTIVE'),
    ).toBeTruthy();
  });

  it('shows the personal-credentials-active banner for an admin once personal credentials are set', () => {
    renderPanel({
      item: makeItem({
        credentials: {
          authenticationType: ToolsetAuthenticationType.OAuth,
          isManageableByAdmin: true,
          userStatus: CredentialStatus.SignedIn,
        },
      }),
    });
    expect(
      screen.getByText('CredentialsBanner:PERSONAL_CREDENTIALS_ACTIVE'),
    ).toBeTruthy();
  });

  it('omits the banner when no organization credentials are active', () => {
    renderPanel({
      item: makeItem({
        credentials: { authenticationType: ToolsetAuthenticationType.OAuth },
      }),
    });
    expect(screen.queryByText(/^CredentialsBanner:/)).toBeNull();
  });

  describe('Credentials management sub-view', () => {
    const MANAGE_TRIGGER = 'ManageCredentialsTrigger';

    const openCredentialsManagement = async () => {
      await userEvent.click(
        screen.getByRole('button', { name: MANAGE_TRIGGER }),
      );
    };

    it('replaces the details content with the credentials management panel', async () => {
      renderPanel({
        item: makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.OAuth,
            isManageableByAdmin: true,
          },
        }),
      });
      await openCredentialsManagement();
      expect(screen.queryByRole('tablist')).toBeNull();
      expect(screen.getByText('CredentialsManagementPanel')).toBeTruthy();
    });

    it('titles the sub-view "Toolset credentials" for OAuth authentication', async () => {
      renderPanel({
        item: makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.OAuth,
            isManageableByAdmin: true,
          },
        }),
      });
      await openCredentialsManagement();
      expect(
        screen.getByRole('dialog', { name: 'Toolset credentials' }),
      ).toBeTruthy();
    });

    it('titles the sub-view "Toolset API keys" for API-key authentication', async () => {
      renderPanel({
        item: makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.ApiKey,
            isManageableByAdmin: true,
          },
        }),
      });
      await openCredentialsManagement();
      expect(
        screen.getByRole('dialog', { name: 'Toolset API keys' }),
      ).toBeTruthy();
    });

    it('returns to the details content when the back button is clicked', async () => {
      renderPanel({
        item: makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.OAuth,
            isManageableByAdmin: true,
          },
        }),
      });
      await openCredentialsManagement();
      await userEvent.click(screen.getByRole('button', { name: 'Back' }));
      expect(screen.getByRole('tablist')).toBeTruthy();
      expect(screen.queryByText('CredentialsManagementPanel')).toBeNull();
    });

    it('uses texts.credentialsManagementTitle when provided', async () => {
      renderPanel({
        item: makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.OAuth,
            isManageableByAdmin: true,
          },
        }),
        texts: { credentialsManagementTitle: () => 'Custom title' },
      });
      await openCredentialsManagement();
      expect(screen.getByRole('dialog', { name: 'Custom title' })).toBeTruthy();
    });
  });

  describe('Delete API key sub-view', () => {
    const MANAGE_TRIGGER = 'ManageCredentialsTrigger';
    const DELETE_API_KEY_TRIGGER = 'DeleteApiKeyTrigger';
    const DELETE_CONFIRM = 'Delete';

    const apiKeyItem = () =>
      makeItem({
        credentials: {
          authenticationType: ToolsetAuthenticationType.ApiKey,
          isManageableByAdmin: true,
          globalStatus: CredentialStatus.SignedIn,
        },
      });

    const openDeleteApiKeyConfirmation = async () => {
      await userEvent.click(
        screen.getByRole('button', { name: MANAGE_TRIGGER }),
      );
      await userEvent.click(
        screen.getByRole('button', { name: DELETE_API_KEY_TRIGGER }),
      );
    };

    it('replaces the credentials management panel with a full-page confirmation', async () => {
      renderPanel({ item: apiKeyItem() });
      await openDeleteApiKeyConfirmation();
      expect(screen.queryByText('CredentialsManagementPanel')).toBeNull();
      expect(screen.getByRole('dialog', { name: DELETE_CONFIRM })).toBeTruthy();
    });

    it('keeps the toolset card in the default palette even though Delete stays danger', async () => {
      const item = apiKeyItem();
      renderPanel({ item });
      await openDeleteApiKeyConfirmation();

      /*
       * The info card root carries no role, so its palette class is only
       * reachable by traversal — a CSS-level assertion with no semantic query.
       */
      // eslint-disable-next-line testing-library/no-node-access
      const card = screen.getByText(item.name).parentElement;
      expect(card?.className).not.toContain('danger');
      expect(
        screen.getByRole('button', { name: DELETE_CONFIRM }).className,
      ).toContain('danger');
    });

    it('calls onLogout with the requested level and returns to the management panel on confirm', async () => {
      const onLogout = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();
      renderPanel({ item: apiKeyItem(), onLogout, onClose });
      await openDeleteApiKeyConfirmation();

      await userEvent.click(
        screen.getByRole('button', { name: DELETE_CONFIRM }),
      );

      expect(onLogout).toHaveBeenCalledWith(apiKeyItem(), {
        level: CredentialsLevel.Global,
      });
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByText('CredentialsManagementPanel')).toBeTruthy();
    });

    it('returns to the management panel without calling onLogout when Cancel is clicked', async () => {
      const onLogout = vi.fn();
      renderPanel({ item: apiKeyItem(), onLogout });
      await openDeleteApiKeyConfirmation();

      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(onLogout).not.toHaveBeenCalled();
      expect(screen.getByText('CredentialsManagementPanel')).toBeTruthy();
    });

    it('returns to the management panel without calling onLogout when the back button is clicked', async () => {
      const onLogout = vi.fn();
      renderPanel({ item: apiKeyItem(), onLogout });
      await openDeleteApiKeyConfirmation();

      await userEvent.click(screen.getByRole('button', { name: 'Back' }));

      expect(onLogout).not.toHaveBeenCalled();
      expect(screen.getByText('CredentialsManagementPanel')).toBeTruthy();
    });

    it('names the organization key in the confirmation message, since the trigger requests the Global level', async () => {
      renderPanel({ item: apiKeyItem() });
      await openDeleteApiKeyConfirmation();

      expect(
        screen.getByText(
          'Are you sure you want to delete the organization API key?',
        ),
      ).toBeTruthy();
    });
  });

  describe('Logout sub-view (admin)', () => {
    const MANAGE_TRIGGER = 'ManageCredentialsTrigger';
    const MANAGEMENT_LOGOUT_TRIGGER = 'ManagementLogoutTrigger';
    const LOGOUT_CONFIRM = 'Log out';

    const oauthItem = () =>
      makeItem({
        credentials: {
          authenticationType: ToolsetAuthenticationType.OAuth,
          isManageableByAdmin: true,
          userStatus: CredentialStatus.SignedIn,
          globalStatus: CredentialStatus.SignedIn,
        },
      });

    const openManagementLogoutConfirmation = async () => {
      await userEvent.click(
        screen.getByRole('button', { name: MANAGE_TRIGGER }),
      );
      await userEvent.click(
        screen.getByRole('button', { name: MANAGEMENT_LOGOUT_TRIGGER }),
      );
    };

    it('replaces the credentials management panel with a full-page confirmation', async () => {
      renderPanel({ item: oauthItem() });
      await openManagementLogoutConfirmation();
      expect(screen.queryByText('CredentialsManagementPanel')).toBeNull();
      expect(screen.getByRole('dialog', { name: LOGOUT_CONFIRM })).toBeTruthy();
    });

    it('calls onLogout with the requested level (not getSignedInLevel) and returns to the management panel', async () => {
      const onLogout = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();
      renderPanel({ item: oauthItem(), onLogout, onClose });
      await openManagementLogoutConfirmation();

      await userEvent.click(
        screen.getByRole('button', { name: LOGOUT_CONFIRM }),
      );

      /*
       * The mock trigger requests Global specifically. getSignedInLevel would
       * have picked User (it is checked first), so this proves the panel's
       * own request — not the top-level fallback — decided the level.
       */
      expect(onLogout).toHaveBeenCalledWith(oauthItem(), {
        level: CredentialsLevel.Global,
      });
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByText('CredentialsManagementPanel')).toBeTruthy();
    });

    it('returns to the management panel without calling onLogout when Cancel is clicked', async () => {
      const onLogout = vi.fn();
      renderPanel({ item: oauthItem(), onLogout });
      await openManagementLogoutConfirmation();

      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(onLogout).not.toHaveBeenCalled();
      expect(screen.getByText('CredentialsManagementPanel')).toBeTruthy();
    });
  });
});

describe('DetailsPanel host credential slot', () => {
  it('renders host forms for an open editable item and hides them in readonly mode', () => {
    const renderCredentials = vi.fn(() => (
      <div>Application credential forms</div>
    ));
    const { rerender } = render(
      <DetailsPanel
        item={item}
        isOpen
        onClose={vi.fn()}
        renderCredentials={renderCredentials}
      />,
    );
    expect(screen.getByText('Application credential forms')).toBeTruthy();
    expect(renderCredentials).toHaveBeenCalledWith(item);
    rerender(
      <DetailsPanel
        item={item}
        isOpen
        isReadonly
        onClose={vi.fn()}
        renderCredentials={renderCredentials}
      />,
    );
    expect(screen.queryByText('Application credential forms')).toBeNull();
  });
  it('keeps a host form keyed by the item id apart from the details tabs', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const renderCredentials = (label: string) => () => (
      <div key={item.id}>{label}</div>
    );
    const { rerender } = render(
      <DetailsPanel
        item={item}
        isOpen
        onClose={vi.fn()}
        renderCredentials={renderCredentials('Loading forms')}
      />,
    );
    rerender(
      <DetailsPanel
        item={item}
        isOpen
        onClose={vi.fn()}
        renderCredentials={renderCredentials('Loaded forms')}
      />,
    );

    expect(screen.queryByText('Loading forms')).toBeNull();
    expect(screen.getAllByText('Loaded forms')).toHaveLength(1);
    expect(
      consoleError.mock.calls.some((args) =>
        String(args[0]).includes('same key'),
      ),
    ).toBe(false);
    consoleError.mockRestore();
  });
  it('does not mount credential forms while the details panel is closed', () => {
    const renderCredentials = vi.fn(() => (
      <div>Application credential forms</div>
    ));
    render(
      <DetailsPanel
        item={item}
        isOpen={false}
        onClose={vi.fn()}
        renderCredentials={renderCredentials}
      />,
    );
    expect(renderCredentials).not.toHaveBeenCalled();
  });
});
