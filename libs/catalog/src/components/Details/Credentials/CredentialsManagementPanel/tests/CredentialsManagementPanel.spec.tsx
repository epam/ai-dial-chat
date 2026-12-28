import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { act, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogItem } from '../../../../../models/catalog-item';
import type { CatalogItemCredentials } from '../../../../../models/catalog-item-credentials';
import {
  CredentialsLevel,
  CredentialStatus,
  ToolsetAuthenticationType,
} from '../../../../../types/toolset-auth';
import { CredentialsManagementPanel } from '../CredentialsManagementPanel';

vi.mock('@epam/ai-dial-ui-kit', () => ({
  LiveRegionPoliteness: { Polite: 'polite', Assertive: 'assertive' },
  LiveRegionElement: { Div: 'div', Span: 'span', P: 'p' },
  LiveRegion: ({
    politeness = 'polite',
    visuallyHidden,
    as: Tag = 'div',
    atomic,
    className,
    children,
    ...rest
  }: {
    politeness?: string;
    visuallyHidden?: boolean;
    as?: 'div' | 'span' | 'p';
    atomic?: boolean;
  } & React.HTMLAttributes<HTMLElement>) => (
    <Tag
      {...rest}
      role={politeness === 'assertive' ? 'alert' : 'status'}
      aria-live={politeness as 'polite' | 'assertive'}
      aria-atomic={atomic}
      className={visuallyHidden ? 'sr-only' : className}
    >
      {children}
    </Tag>
  ),
  DIAL_KIT_ICON_STROKE: 1.5,
  CaptionText: ({ id, text }: { id?: string; text?: string }) =>
    text ? <span id={id}>{text}</span> : null,
  DIAL_ICON_SIZE: { SM: 16, MD: 20, LG: 24 },
  ButtonAppearance: {
    Solid: 'solid',
    Outlined: 'outlined',
    Ghost: 'ghost',
    Link: 'link',
  },
  ElementSize: {
    Small: 'small',
    Standard: 'standard',
    Large: 'large',
  },
  /* The kit ErrorText has no live-region role since 0.16. */
  ErrorText: ({ text, id }: { text?: string; id?: string }) =>
    text ? <span id={id}>{text}</span> : null,
  Input: ({
    onChange,
    labelProps,
    error,
    id,
    'aria-describedby': ariaDescribedBy,
  }: {
    onChange: (value?: string) => void;
    labelProps?: { label?: string };
    error?: string;
    id?: string;
    'aria-describedby'?: string;
  }) => (
    <div>
      <input
        id={id}
        aria-describedby={ariaDescribedBy}
        aria-label={labelProps?.label}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && <span>{error}</span>}
    </div>
  ),
  NeutralButton: ({
    label,
    onClick,
    disabled,
    iconBefore,
    className,
  }: {
    label?: string;
    onClick: () => void;
    disabled?: boolean;
    iconBefore?: React.ReactNode;
    className?: string;
  }) => (
    <button onClick={onClick} disabled={disabled} className={className}>
      {iconBefore}
      {label}
    </button>
  ),
  DangerButton: ({
    label,
    onClick,
    className,
    appearance,
  }: {
    label?: string;
    onClick: () => void;
    className?: string;
    appearance?: string;
  }) => (
    <button
      onClick={onClick}
      className={className}
      data-variant="danger"
      data-appearance={appearance}
    >
      {label}
    </button>
  ),
  LinkButton: ({ label, onClick }: { label?: string; onClick: () => void }) => (
    <button onClick={onClick}>{label}</button>
  ),
  Spinner: ({ ariaLabel }: { ariaLabel?: string }) => (
    <span role="status">{ariaLabel}</span>
  ),
  /*
   * Rendered by the real EntityHeader (via ItemHeader/DeploymentIcon) that
   * CredentialsManagementPanel pulls in from @epam/ai-dial-chat-shared.
   */
  EllipsisTooltip: ({ text }: { text?: ReactNode }) => <span>{text}</span>,
  Tooltip: ({ children }: { children?: ReactNode }) => <>{children}</>,
  Highlight: ({ text }: { text?: ReactNode }) => <span>{text}</span>,
  /* Rendered by the shared InitialsAvatar fallback when the item has no icon. */
  AvatarShape: { Circle: 'circle', Square: 'square' },
  Avatar: () => <span aria-hidden="true" />,
}));
vi.mock('@tabler/icons-react', () => ({
  IconBuildingCommunity: () => <svg />,
  IconCircleCheckFilled: () => <svg />,
  IconKey: () => <svg />,
  IconUser: () => <svg />,
}));
vi.mock('../../../../EntityHeader/EntityHeader', () => ({
  EntityHeader: ({ item }: { item: CatalogItem }) => <div>{item.name}</div>,
}));

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

const makeItem = (
  overrides?: Partial<CatalogItemCredentials>,
): CatalogItem => ({
  id: '1',
  type: CatalogEntityType.Toolset,
  name: 'sm-github-copilot',
  version: '1.0.0',
  lastUsed: 'now',
  description: '',
  folder: [],
  topics: [],
  credentials: {
    authenticationType: ToolsetAuthenticationType.OAuth,
    isManageableByAdmin: true,
    ...overrides,
  },
});

describe('CredentialsManagementPanel', () => {
  it('renders nothing when the item has no credentials', () => {
    render(
      <CredentialsManagementPanel
        item={{
          id: '1',
          type: CatalogEntityType.Toolset,
          name: 'x',
          version: '1',
          lastUsed: 'now',
          description: '',
          folder: [],
          topics: [],
        }}
      />,
    );
    expect(screen.queryByText('Personal credentials')).toBeNull();
    expect(screen.queryByText('Organization credentials')).toBeNull();
  });

  it('renders both credentials rows', () => {
    render(<CredentialsManagementPanel item={makeItem()} />);
    expect(screen.getByText('Personal credentials')).toBeTruthy();
    expect(screen.getByText('Organization credentials')).toBeTruthy();
  });

  it('shows Log in for OAuth rows that are signed out', () => {
    render(<CredentialsManagementPanel item={makeItem()} />);
    expect(screen.getAllByRole('button', { name: 'Log in' })).toHaveLength(2);
  });

  it('calls onLogin at USER level from the personal row', async () => {
    const onLogin = vi.fn();
    const item = makeItem();
    render(<CredentialsManagementPanel item={item} onLogin={onLogin} />);
    const [personalLogin] = screen.getAllByRole('button', { name: 'Log in' });
    await userEvent.click(personalLogin);
    expect(onLogin).toHaveBeenCalledWith(item, {
      level: CredentialsLevel.User,
    });
  });

  it('requests the host to show a full logout-confirmation sub-view instead of logging out directly', async () => {
    const onRequestLogout = vi.fn();
    const item = makeItem({ userStatus: CredentialStatus.SignedIn });
    render(
      <CredentialsManagementPanel
        item={item}
        onRequestLogout={onRequestLogout}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Log out' }));

    expect(onRequestLogout).toHaveBeenCalledWith(CredentialsLevel.User);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders Log out as a ghost danger button, matching the design', () => {
    const item = makeItem({ userStatus: CredentialStatus.SignedIn });
    render(<CredentialsManagementPanel item={item} />);
    const logoutButton = screen.getByRole('button', { name: 'Log out' });
    expect(logoutButton.dataset.variant).toBe('danger');
    expect(logoutButton.dataset.appearance).toBe('ghost');
  });

  /*
   * A minimum rather than a fixed width: the two rows' buttons line up at the
   * same size, and a longer translation is still allowed to grow instead of
   * being clipped by a hard 112px box.
   */
  it('gives Log in and Log out the same minimum width so the two rows stay column-aligned', () => {
    const signedOutItem = makeItem();
    const { unmount } = render(
      <CredentialsManagementPanel item={signedOutItem} />,
    );
    const [loginButton] = screen.getAllByRole('button', { name: 'Log in' });
    const loginClassName = loginButton.className;
    unmount();

    const signedInItem = makeItem({ userStatus: CredentialStatus.SignedIn });
    render(<CredentialsManagementPanel item={signedInItem} />);
    const logoutClassName = screen.getByRole('button', {
      name: 'Log out',
    }).className;

    expect(loginClassName.split(' ')).toContain('min-w-28');
    expect(loginClassName.split(' ')).not.toContain('w-28');
    expect(loginClassName).toBe(logoutClassName);
  });

  it('shows an API key input for ApiKey rows that are signed out', () => {
    render(
      <CredentialsManagementPanel
        item={makeItem({
          authenticationType: ToolsetAuthenticationType.ApiKey,
        })}
      />,
    );
    expect(screen.getAllByLabelText('API key')).toHaveLength(2);
  });

  it('submits the personal API key at USER level via Add', async () => {
    const onLogin = vi.fn();
    const item = makeItem({
      authenticationType: ToolsetAuthenticationType.ApiKey,
    });
    render(<CredentialsManagementPanel item={item} onLogin={onLogin} />);

    const [personalInput] = screen.getAllByLabelText('API key');
    await userEvent.type(personalInput, 'user-key');
    const [personalAdd] = screen.getAllByRole('button', { name: 'Add' });
    await userEvent.click(personalAdd);

    expect(onLogin).toHaveBeenCalledWith(item, {
      level: CredentialsLevel.User,
      apiKey: 'user-key',
    });
  });

  it('submits the personal API key at USER level when Enter is pressed in the field', async () => {
    const onLogin = vi.fn();
    const item = makeItem({
      authenticationType: ToolsetAuthenticationType.ApiKey,
    });
    render(<CredentialsManagementPanel item={item} onLogin={onLogin} />);

    const [personalInput] = screen.getAllByLabelText('API key');
    await userEvent.type(personalInput, 'user-key{Enter}');

    expect(onLogin).toHaveBeenCalledOnce();
    expect(onLogin).toHaveBeenCalledWith(item, {
      level: CredentialsLevel.User,
      apiKey: 'user-key',
    });
  });

  it('shows the validation error and does not submit when Enter is pressed in an empty field', async () => {
    const onLogin = vi.fn();
    const item = makeItem({
      authenticationType: ToolsetAuthenticationType.ApiKey,
    });
    render(<CredentialsManagementPanel item={item} onLogin={onLogin} />);

    const [personalInput] = screen.getAllByLabelText('API key');
    await userEvent.type(personalInput, '{Enter}');

    expect(screen.getAllByText('API key is required.').length).toBeGreaterThan(
      0,
    );
    expect(onLogin).not.toHaveBeenCalled();
  });

  it('shows a spinner in place of the Add label while saving', async () => {
    const { promise, resolve } = deferred<void>();
    const onLogin = vi.fn(() => promise);
    const item = makeItem({
      authenticationType: ToolsetAuthenticationType.ApiKey,
    });
    render(<CredentialsManagementPanel item={item} onLogin={onLogin} />);

    const [personalInput] = screen.getAllByLabelText('API key');
    await userEvent.type(personalInput, 'user-key');
    const [personalAdd] = screen.getAllByRole('button', { name: 'Add' });
    await userEvent.click(personalAdd);

    expect(personalAdd).toHaveProperty('disabled', true);
    expect(personalAdd.textContent).toBe('Adding');
    expect(screen.getAllByRole('button', { name: 'Add' })).toHaveLength(1);

    await act(async () => {
      resolve();
      await promise;
    });
  });

  it('keeps Add enabled and shows a validation error instead when submitted empty', async () => {
    const onLogin = vi.fn();
    const item = makeItem({
      authenticationType: ToolsetAuthenticationType.ApiKey,
    });
    render(<CredentialsManagementPanel item={item} onLogin={onLogin} />);

    const [personalAdd] = screen.getAllByRole('button', { name: 'Add' });
    expect(personalAdd).toHaveProperty('disabled', false);
    await userEvent.click(personalAdd);

    expect(screen.getAllByText('API key is required.').length).toBeGreaterThan(
      0,
    );
    expect(onLogin).not.toHaveBeenCalled();
  });

  it('shows the configured message and the added caption for a signed-in API key', () => {
    const item = makeItem({
      authenticationType: ToolsetAuthenticationType.ApiKey,
      globalStatus: CredentialStatus.SignedIn,
      globalApiKeyAddedWhen: '1 week ago',
    });
    render(<CredentialsManagementPanel item={item} />);

    expect(screen.getByText('Key has been configured')).toBeTruthy();
    expect(screen.getByText('Added 1 week ago')).toBeTruthy();
  });

  it('announces the configured key through a status region mounted before the key is added', () => {
    const { rerender } = render(
      <CredentialsManagementPanel
        item={makeItem({
          authenticationType: ToolsetAuthenticationType.ApiKey,
          globalStatus: CredentialStatus.SignedOut,
        })}
      />,
    );
    const regionsBefore = screen.getAllByRole('status');

    rerender(
      <CredentialsManagementPanel
        item={makeItem({
          authenticationType: ToolsetAuthenticationType.ApiKey,
          globalStatus: CredentialStatus.SignedIn,
        })}
      />,
    );

    const region = screen
      .getAllByRole('status')
      .find((element) =>
        element.textContent?.includes('Key has been configured'),
      );
    expect(region).toBeTruthy();
    expect(regionsBefore).toContain(region);
  });

  it('requests the host to show a delete-confirmation sub-view instead of deleting directly', async () => {
    const onRequestDeleteApiKey = vi.fn();
    const item = makeItem({
      authenticationType: ToolsetAuthenticationType.ApiKey,
      globalStatus: CredentialStatus.SignedIn,
    });
    render(
      <CredentialsManagementPanel
        item={item}
        onRequestDeleteApiKey={onRequestDeleteApiKey}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(onRequestDeleteApiKey).toHaveBeenCalledWith(CredentialsLevel.Global);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('omits the added caption but still shows the configured message when apiKeyAddedWhen is absent', () => {
    const item = makeItem({
      authenticationType: ToolsetAuthenticationType.ApiKey,
      globalStatus: CredentialStatus.SignedIn,
    });
    render(<CredentialsManagementPanel item={item} />);

    expect(screen.getByText('Key has been configured')).toBeTruthy();
    expect(screen.queryByText(/^Added/)).toBeNull();
  });

  it('uses texts.apiKeyConfiguredMessage when provided', () => {
    const item = makeItem({
      authenticationType: ToolsetAuthenticationType.ApiKey,
      globalStatus: CredentialStatus.SignedIn,
    });
    render(
      <CredentialsManagementPanel
        item={item}
        texts={{ apiKeyConfiguredMessage: 'Key configured!' }}
      />,
    );
    expect(screen.getByText('Key configured!')).toBeTruthy();
  });

  it('uses texts overrides for row labels and descriptions', () => {
    render(
      <CredentialsManagementPanel
        item={makeItem()}
        texts={{
          personalCredentialsLabel: 'Mine',
          organizationCredentialsLabel: 'Ours',
        }}
      />,
    );
    expect(screen.getByText('Mine')).toBeTruthy();
    expect(screen.getByText('Ours')).toBeTruthy();
  });

  describe('active-credential checkmark', () => {
    it('marks only the organization row active when only organization credentials are signed in', () => {
      const item = makeItem({ globalStatus: CredentialStatus.SignedIn });
      render(<CredentialsManagementPanel item={item} />);

      expect(screen.getByText('Signed out')).toBeTruthy();
      expect(screen.getByText('Signed in')).toBeTruthy();
    });

    it('marks only the personal row active when both personal and organization credentials are signed in', () => {
      const item = makeItem({
        userStatus: CredentialStatus.SignedIn,
        globalStatus: CredentialStatus.SignedIn,
      });
      render(<CredentialsManagementPanel item={item} />);

      expect(screen.getAllByText('Signed in')).toHaveLength(1);
      expect(screen.getAllByText('Signed out')).toHaveLength(1);
    });

    it('marks neither row active when both are signed out', () => {
      const item = makeItem();
      render(<CredentialsManagementPanel item={item} />);

      expect(screen.queryByText('Signed in')).toBeNull();
      expect(screen.getAllByText('Signed out')).toHaveLength(2);
    });
  });

  it('shows a hint naming the configured API key header on both API key inputs', () => {
    const item = makeItem({
      authenticationType: ToolsetAuthenticationType.ApiKey,
      apiKeyHeader: 'X-Api-Key',
    });
    render(<CredentialsManagementPanel item={item} />);

    expect(
      screen.getAllByRole('textbox', {
        name: 'API key',
        description: 'Enter your API key value for "X-Api-Key" header',
      }),
    ).toHaveLength(2);
  });

  it('uses texts.apiKeyHeaderHint for the header hint when provided', () => {
    const item = makeItem({
      authenticationType: ToolsetAuthenticationType.ApiKey,
      apiKeyHeader: 'X-Api-Key',
    });
    render(
      <CredentialsManagementPanel
        item={item}
        texts={{ apiKeyHeaderHint: (header) => `Header: ${header}` }}
      />,
    );

    expect(
      screen.getAllByRole('textbox', { description: 'Header: X-Api-Key' }),
    ).toHaveLength(2);
  });

  it('omits the header hint when no API key header is configured', () => {
    const item = makeItem({
      authenticationType: ToolsetAuthenticationType.ApiKey,
    });
    render(<CredentialsManagementPanel item={item} />);

    for (const input of screen.getAllByRole('textbox', { name: 'API key' })) {
      expect(input.getAttribute('aria-describedby')).toBeNull();
    }
    expect(screen.queryByText(/header$/)).toBeNull();
  });
});
