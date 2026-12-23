import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  CredentialsLevel,
  CredentialStatus,
  ToolsetAuthenticationType,
} from '../../../../types/toolset-auth';
import { Header } from '../Header';
import { makeItem } from './header-fixtures';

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

describe('Header', () => {
  it('does not render a credentials button when the item has no credentials', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onLogin={vi.fn()}
        onLogout={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Log in' })).toBeNull();
  });

  it('does not render a credentials button when authenticationType is NONE', () => {
    render(
      <Header
        item={{
          ...makeItem(CatalogEntityType.Toolset),
          credentials: { authenticationType: ToolsetAuthenticationType.None },
        }}
        onLogin={vi.fn()}
        onLogout={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Log in' })).toBeNull();
  });

  describe('OAuth authentication', () => {
    it('renders Log in when not signed in at any level', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              userStatus: CredentialStatus.SignedOut,
            },
          }}
          onLogin={vi.fn()}
        />,
      );
      expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
    });

    it('renders Log out when signed in at USER level', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              userStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogout={vi.fn()}
        />,
      );
      expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy();
    });

    it('renders Log out with the same neutral style as Log in, not a danger style', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              userStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogout={vi.fn()}
        />,
      );
      const logoutButton = screen.getByRole('button', { name: 'Log out' });
      expect(logoutButton.dataset.variant).toBe('neutral');
      /*
       * The fixed width this action used to carry moved to the credentials
       * sub-view's rows, where two stacked buttons need to line up.
       */
      expect(logoutButton.className ?? '').not.toContain('w-28');
    });

    it('still renders plain "Log in" for a public item not signed in at USER level (org fallback is conveyed by the banner, not the button)', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              isPublic: true,
              globalStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogin={vi.fn()}
        />,
      );
      expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
      expect(
        screen.queryByRole('button', { name: 'Login with my creds' }),
      ).toBeNull();
    });

    it('renders Manage credentials when isManageableByAdmin is true', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              isManageableByAdmin: true,
            },
          }}
          onLogin={vi.fn()}
        />,
      );
      expect(
        screen.getByRole('button', { name: 'Manage credentials' }),
      ).toBeTruthy();
    });

    it('calls onOpenCredentialsManagement when Manage credentials is clicked', async () => {
      const onOpenCredentialsManagement = vi.fn();
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              isManageableByAdmin: true,
            },
          }}
          onLogin={vi.fn()}
          onOpenCredentialsManagement={onOpenCredentialsManagement}
        />,
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'Manage credentials' }),
      );
      expect(onOpenCredentialsManagement).toHaveBeenCalledOnce();
    });

    it('calls onLogin directly at GLOBAL level when Log in is clicked on a private toolset', async () => {
      const onLogin = vi.fn();
      const item = {
        ...makeItem(CatalogEntityType.Toolset),
        credentials: {
          authenticationType: ToolsetAuthenticationType.OAuth,
          userStatus: CredentialStatus.SignedOut,
        },
      };
      render(<Header item={item} onLogin={onLogin} />);
      await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
      expect(onLogin).toHaveBeenCalledWith(item, {
        level: CredentialsLevel.Global,
      });
    });

    it('calls onLogin directly at USER level when Log in is clicked on a public toolset', async () => {
      const onLogin = vi.fn();
      const item = {
        ...makeItem(CatalogEntityType.Toolset),
        credentials: {
          authenticationType: ToolsetAuthenticationType.OAuth,
          isPublic: true,
          userStatus: CredentialStatus.SignedOut,
        },
      };
      render(<Header item={item} onLogin={onLogin} />);
      await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
      expect(onLogin).toHaveBeenCalledWith(item, {
        level: CredentialsLevel.User,
      });
    });

    it('renders the credentials button as the primary action, first in the action row, for a Toolset item', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              userStatus: CredentialStatus.SignedOut,
            },
          }}
          onLogin={vi.fn()}
        />,
      );

      const buttons = screen.getAllByRole('button');
      expect(buttons[0].textContent).toBe('Log in');
      expect(buttons[0].dataset.variant).toBe('primary');
    });

    it('keeps the credentials button as a non-primary, non-leading action for a non-Toolset item', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Agent),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              userStatus: CredentialStatus.SignedOut,
            },
          }}
          onLogin={vi.fn()}
        />,
      );

      const logInButton = screen.getByRole('button', { name: 'Log in' });
      expect(logInButton.dataset.variant).toBe('neutral');
    });

    it('calls onRequestLogout instead of logging in directly when signed in', async () => {
      const onLogin = vi.fn();
      const onRequestLogout = vi.fn();
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              userStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogout={vi.fn()}
          onLogin={onLogin}
          onRequestLogout={onRequestLogout}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'Log out' }));
      expect(onRequestLogout).toHaveBeenCalledOnce();
      expect(onLogin).not.toHaveBeenCalled();
    });
  });

  describe('API-key authentication', () => {
    it('renders "API key" when not signed in, instead of generic Log in wording', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              userStatus: CredentialStatus.SignedOut,
            },
          }}
          onLogin={vi.fn()}
        />,
      );
      expect(screen.getByRole('button', { name: 'API key' })).toBeTruthy();
    });

    it('renders "Change API key" when signed in', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              userStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogout={vi.fn()}
        />,
      );
      expect(
        screen.getByRole('button', { name: 'Change API key' }),
      ).toBeTruthy();
    });

    it('renders the "API key" trigger as the primary (call-to-action) style before a key is added', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              userStatus: CredentialStatus.SignedOut,
            },
          }}
          onLogin={vi.fn()}
        />,
      );
      expect(
        screen.getByRole('button', { name: 'API key' }).dataset.variant,
      ).toBe('primary');
    });

    it('drops the "Change API key" trigger to the low-emphasis style once a key is configured', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              userStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogout={vi.fn()}
        />,
      );
      const trigger = screen.getByRole('button', { name: 'Change API key' });
      expect(trigger.dataset.variant).toBe('neutral');
    });

    it('opens the personal API-key popover instead of calling onLogin directly', async () => {
      const onLogin = vi.fn();
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              userStatus: CredentialStatus.SignedOut,
            },
          }}
          onLogin={onLogin}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'API key' }));
      expect(onLogin).not.toHaveBeenCalled();
      expect(screen.getByText('Add GLOBAL popover content')).toBeTruthy();
    });

    it('opens the API key popover as a dialog named by its title', async () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              userStatus: CredentialStatus.SignedOut,
            },
          }}
          onLogin={vi.fn()}
          texts={{ personalApiKeyPanelTitle: 'Your API key' }}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'API key' }));
      expect(screen.getByRole('dialog', { name: 'Your API key' })).toBeTruthy();
    });

    it('opens the popover showing the delete affordance when already signed in', async () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              userStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogout={vi.fn()}
        />,
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'Change API key' }),
      );
      expect(screen.getByText('Delete USER popover content')).toBeTruthy();
    });

    it("manages the owner's GLOBAL key in the popover of a private toolset signed in globally", async () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              globalStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogout={vi.fn()}
        />,
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'Change API key' }),
      );
      expect(screen.getByText('Delete GLOBAL popover content')).toBeTruthy();
    });

    it('adds a personal USER key in the popover of a public toolset', async () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              isPublic: true,
            },
          }}
          onLogin={vi.fn()}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'API key' }));
      expect(screen.getByText('Add USER popover content')).toBeTruthy();
    });

    it('renders Manage API keys when isManageableByAdmin is true', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              isManageableByAdmin: true,
            },
          }}
          onLogin={vi.fn()}
        />,
      );
      expect(
        screen.getByRole('button', { name: 'Manage API keys' }),
      ).toBeTruthy();
    });

    it('calls onOpenCredentialsManagement instead of opening a popover for Manage API keys', async () => {
      const onOpenCredentialsManagement = vi.fn();
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              isManageableByAdmin: true,
            },
          }}
          onLogin={vi.fn()}
          onOpenCredentialsManagement={onOpenCredentialsManagement}
        />,
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'Manage API keys' }),
      );
      expect(onOpenCredentialsManagement).toHaveBeenCalledOnce();
      expect(screen.queryByText(/popover content/)).toBeNull();
    });
  });
});
