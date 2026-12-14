import {
  ToolsetAuthTypes,
  ToolsetCredentialsLevel,
  WithLogin,
} from '@epam/ai-dial-chat-hooks/oauth';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AuthSectionLabels,
  AuthSectionProps,
} from '../../../models/auth-section-props';
import type {
  ToolsetAuthActions,
  ToolsetAuthFormData,
  ToolsetFormErrors,
} from '../../../models/toolset-form';
import type { ToolsetOAuthLoginHandler } from '../../../models/toolset-oauth-login';
import { ToolsetOAuthLoginStatus } from '../../../models/toolset-oauth-login';
import { AuthSection } from '../AuthSection';

/*
 * Partial mock: the kit's real exports stay in place — the chat-hooks barrel
 * pulls in `@epam/ai-dial-publish-panel`, which reads several of them at
 * import time — while the form controls this section renders are replaced by
 * minimal, queryable equivalents.
 */
vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-ui-kit')>()),
  Input: ({
    value,
    onChange,
    labelProps,
    error,
    disabled,
  }: {
    value?: string;
    onChange?: (v?: string) => void;
    labelProps?: { label?: string; required?: boolean };
    error?: string;
    disabled?: boolean;
  }) => {
    /* Mirrors the kit 2.0 Input: the error is a described caption with no live-region role. */
    const errorId = `${labelProps?.label ?? 'input'}-error`;
    return (
      <>
        <label>
          {labelProps?.label}
          <input
            value={value ?? ''}
            disabled={disabled}
            required={labelProps?.required}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => onChange?.(e.target.value)}
          />
        </label>
        {error && <p id={errorId}>{error}</p>}
      </>
    );
  },
  TagInput: ({
    labelProps,
    placeholder,
    onChange,
    value,
    disabled,
  }: {
    labelProps?: { label?: string };
    placeholder?: string;
    onChange?: (tags: string[]) => void;
    value?: string[];
    disabled?: boolean;
  }) => (
    <label>
      {labelProps?.label}
      <input
        placeholder={placeholder}
        value={(value ?? []).join(',')}
        disabled={disabled}
        onChange={(e) =>
          onChange?.(e.target.value ? e.target.value.split(',') : [])
        }
      />
    </label>
  ),
  Radio: ({
    id,
    value,
    labelProps,
    isSelected,
    disabled,
    onChange,
  }: {
    name?: string;
    id?: string;
    value?: string;
    labelProps?: { label?: string };
    isSelected?: boolean;
    disabled?: boolean;
    onChange?: (v: string) => void;
  }) => (
    <label htmlFor={id}>
      <input
        id={id}
        type="radio"
        value={value}
        checked={isSelected}
        disabled={disabled}
        onChange={() => onChange?.(value ?? '')}
      />
      {labelProps?.label}
    </label>
  ),
  NeutralButton: ({
    label,
    onClick,
    disabled,
  }: {
    label?: ReactNode;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {label}
    </button>
  ),
  ConfirmationPopup: ({
    open,
    confirmLabel,
    cancelLabel,
    onConfirm,
    onCancel,
    isLoading,
  }: {
    open?: boolean;
    confirmLabel?: string;
    cancelLabel?: string;
    onConfirm?: () => void;
    onCancel?: () => void;
    isLoading?: boolean;
  }) =>
    open ? (
      <div role="dialog">
        <button type="button" onClick={onConfirm} disabled={isLoading}>
          {confirmLabel}
        </button>
        <button type="button" onClick={onCancel}>
          {cancelLabel}
        </button>
      </div>
    ) : null,
  ConfirmationPopupVariant: { Danger: 'danger' },
  SegmentedControl: ({
    items,
    value,
    onChange,
    'aria-label': ariaLabel,
  }: {
    items?: Array<{
      value: string;
      label?: ReactNode;
      disabled?: boolean;
    }>;
    value?: string;
    onChange?: (v: string) => void;
    disabled?: boolean;
    'aria-label'?: string;
  }) => (
    <div role="radiogroup" aria-label={ariaLabel}>
      {(items ?? []).map((item) => (
        <button
          key={item.value}
          role="radio"
          aria-checked={item.value === value}
          disabled={item.disabled}
          onClick={() => onChange?.(item.value)}
        >
          {item.label}
        </button>
      ))}
    </div>
  ),
  DIAL_KIT_ICON_STROKE: 1.5,
  DIAL_ICON_SIZE: { SM: 16, MD: 20 },
}));

const TOOLSET_ID = 'toolsets/b/my__1.0.0';
const NEW_TOOLSET_ID = 'toolsets/b/newly-created';
const VALID_ENDPOINT = 'https://example.com/mcp';

const LOGIN_SUCCESS_MESSAGE = 'Successfully logged in.';
const LOGIN_FAILED_MESSAGE =
  'Failed to log in. Please check your credentials and try again.';
const LOGOUT_SUCCESS_MESSAGE = 'Successfully logged out.';
const LOGOUT_FAILED_MESSAGE = 'Failed to log out. Please try again.';
const POPUP_BLOCKED_MESSAGE =
  'The login popup was blocked by your browser. Please allow popups for this site and try again.';
const OAUTH_CONFIG_MISSING_MESSAGE =
  'The OAuth provider did not return a valid client configuration. Please check the endpoint or contact your administrator.';

const authActions = {
  login: vi.fn<ToolsetAuthActions['login']>(),
  logout: vi.fn<ToolsetAuthActions['logout']>(),
  fetchAuthSettings: vi.fn<ToolsetAuthActions['fetchAuthSettings']>(),
} satisfies ToolsetAuthActions;
const onNotifySuccess = vi.fn();
const onNotifyError = vi.fn();
const onOAuthLogin = vi
  .fn<ToolsetOAuthLoginHandler>()
  .mockResolvedValue({ status: ToolsetOAuthLoginStatus.Cancelled });

const noneAuth = (): ToolsetAuthFormData => ({
  authenticationType: ToolsetAuthTypes.None,
  withLogin: WithLogin.WithoutLogin,
  isLoggedIn: false,
});

const apiKeyAuth = (): ToolsetAuthFormData => ({
  authenticationType: ToolsetAuthTypes.ApiKey,
  withLogin: WithLogin.WithLogin,
  isLoggedIn: false,
  keyHeader: 'X-API-Key',
  apiKey: 'secret',
});

const oauthWithConfigAuth = (): ToolsetAuthFormData => ({
  authenticationType: ToolsetAuthTypes.OAuth,
  withLogin: WithLogin.WithConfig,
  isLoggedIn: false,
  clientId: 'client-id',
  clientSecret: 'secret',
  authorizationEndpoint: 'https://auth.example.com/authorize',
  tokenEndpoint: 'https://auth.example.com/token',
  scopes: [],
});

/** OAuth "With Login" with no manually configured client — relies on Core's dynamic client registration. */
const oauthWithLoginDynamicAuth = (): ToolsetAuthFormData => ({
  authenticationType: ToolsetAuthTypes.OAuth,
  withLogin: WithLogin.WithLogin,
  isLoggedIn: false,
});

const renderSection = (props: Partial<AuthSectionProps> = {}) =>
  render(
    <AuthSection
      auth={noneAuth()}
      errors={{}}
      isSaving={false}
      toolsetId={TOOLSET_ID}
      isEditMode
      endpoint={VALID_ENDPOINT}
      authActions={authActions}
      onOAuthLogin={onOAuthLogin}
      onNotifySuccess={onNotifySuccess}
      onNotifyError={onNotifyError}
      onAuthChange={vi.fn()}
      onEnsureSaved={vi.fn().mockResolvedValue(TOOLSET_ID)}
      {...props}
    />,
  );

describe('AuthSection', () => {
  const user = userEvent.setup({ delay: null });

  beforeEach(() => {
    vi.clearAllMocks();
    onOAuthLogin.mockResolvedValue({
      status: ToolsetOAuthLoginStatus.Cancelled,
    });
  });

  describe('type selection', () => {
    it('calls onAuthChange with ApiKey type when the ApiKey option is clicked', async () => {
      const onAuthChange = vi.fn();
      renderSection({ onAuthChange });
      await user.click(screen.getByRole('radio', { name: 'API Key' }));
      expect(onAuthChange).toHaveBeenCalledWith(
        expect.objectContaining({
          authenticationType: ToolsetAuthTypes.ApiKey,
        }),
      );
    });

    it('calls onAuthChange with OAuth type when the OAuth option is clicked', async () => {
      const onAuthChange = vi.fn();
      renderSection({ onAuthChange });
      await user.click(screen.getByRole('radio', { name: 'OAuth' }));
      expect(onAuthChange).toHaveBeenCalledWith(
        expect.objectContaining({
          authenticationType: ToolsetAuthTypes.OAuth,
        }),
      );
    });

    it('disables every non-selected auth-type option while the toolset is logged in, leaving the selected one enabled', () => {
      renderSection({ auth: { ...apiKeyAuth(), isLoggedIn: true } });

      const typeOptions = ['Open access', 'API Key', 'OAuth'].map(
        (name) => screen.getByRole('radio', { name }) as HTMLButtonElement,
      );

      expect(typeOptions.map((option) => option.disabled)).toEqual([
        true,
        false,
        true,
      ]);
    });

    it('marks the active auth type as checked for assistive technology', () => {
      renderSection({ auth: apiKeyAuth() });

      expect(
        screen
          .getByRole('radio', { name: 'API Key' })
          .getAttribute('aria-checked'),
      ).toBe('true');
      expect(
        screen
          .getByRole('radio', { name: 'OAuth' })
          .getAttribute('aria-checked'),
      ).toBe('false');
    });

    it('defaults a fresh OAuth selection to standard login', async () => {
      const onAuthChange = vi.fn();
      renderSection({ onAuthChange });
      await user.click(screen.getByRole('radio', { name: 'OAuth' }));
      expect(onAuthChange).toHaveBeenCalledWith(
        expect.objectContaining({ withLogin: WithLogin.WithLogin }),
      );
    });

    it('defaults an OAuth selection to WithLogin when a client is already configured', async () => {
      const onAuthChange = vi.fn();
      renderSection({
        auth: { ...apiKeyAuth(), clientId: 'existing-client' },
        onAuthChange,
      });
      await user.click(screen.getByRole('radio', { name: 'OAuth' }));
      expect(onAuthChange).toHaveBeenCalledWith(
        expect.objectContaining({ withLogin: WithLogin.WithLogin }),
      );
    });
  });

  describe('API Key conditional fields', () => {
    it('renders key header and API key inputs when ApiKey + WithLogin is active', () => {
      renderSection({ auth: apiKeyAuth() });
      expect(screen.getByLabelText('API Key parameter name')).toBeTruthy();
      expect(screen.getByLabelText(/^API key/)).toBeTruthy();
    });

    it('masks the API key value and exposes a reveal toggle', async () => {
      renderSection({ auth: apiKeyAuth() });

      const input = screen.getByLabelText(/^API key/) as HTMLInputElement;
      expect(input.type).toBe('password');

      await user.click(screen.getByRole('button', { name: 'Show API key' }));
      expect((screen.getByLabelText(/^API key/) as HTMLInputElement).type).toBe(
        'text',
      );
      expect(screen.getByRole('button', { name: 'Hide API key' })).toBeTruthy();
    });

    it('renders only the key header input when ApiKey + WithoutLogin is active', () => {
      renderSection({
        auth: {
          ...apiKeyAuth(),
          withLogin: WithLogin.WithoutLogin,
          apiKey: '',
        },
      });
      expect(screen.getByLabelText('API Key parameter name')).toBeTruthy();

      expect(screen.queryByRole('button', { name: 'Log in' })).toBeNull();
    });

    it('renders WithLogin and WithoutLogin radio buttons for ApiKey', () => {
      renderSection({ auth: apiKeyAuth() });
      expect(screen.getByLabelText('With login')).toBeTruthy();
      expect(screen.getByLabelText('Without login')).toBeTruthy();
    });
  });

  /*
   * The kit marks a required field inside its <label> — a visual asterisk plus
   * visually hidden "(required)" text — rather than through the native
   * `required` attribute, so the label text is what carries the requirement.
   */
  const clientSecretLabelText = (): string =>
    (screen.getByLabelText(/^Client secret/) as HTMLInputElement).labels?.[0]
      ?.textContent ?? '';

  describe('OAuth conditional fields', () => {
    it('renders client ID, client secret, auth endpoint, token endpoint, and scopes when OAuth + WithConfig is active', () => {
      renderSection({ auth: oauthWithConfigAuth() });
      expect(screen.getByLabelText('Client ID')).toBeTruthy();
      expect(screen.getByLabelText(/^Client secret/)).toBeTruthy();
      expect(screen.getByLabelText('Authorization endpoint')).toBeTruthy();
      expect(screen.getByLabelText('Token endpoint')).toBeTruthy();
      expect(screen.getByLabelText('Scopes')).toBeTruthy();
    });

    it('masks the client secret value and exposes a reveal toggle', async () => {
      renderSection({ auth: oauthWithConfigAuth() });

      const input = screen.getByLabelText(/^Client secret/) as HTMLInputElement;
      expect(input.type).toBe('password');

      await user.click(
        screen.getByRole('button', { name: 'Show client secret' }),
      );
      expect(
        (screen.getByLabelText(/^Client secret/) as HTMLInputElement).type,
      ).toBe('text');
      expect(
        screen.getByRole('button', { name: 'Hide client secret' }),
      ).toBeTruthy();
    });

    it('renders Standard login and Custom login radio buttons for OAuth', () => {
      renderSection({ auth: oauthWithConfigAuth() });
      expect(screen.getByLabelText('Standard login')).toBeTruthy();
      expect(screen.getByLabelText('Custom login')).toBeTruthy();
    });

    it('keeps client secret required while creating a new toolset even after a draft is auto-saved', () => {
      renderSection({
        auth: oauthWithConfigAuth(),
        toolsetId: 'toolsets/b/draft-123__1.0.0',
        isEditMode: false,
      });
      expect(clientSecretLabelText()).toContain('(required)');
    });

    it('does not require client secret when editing an already-saved toolset', () => {
      renderSection({
        auth: { ...oauthWithConfigAuth(), clientSecret: '' },
      });
      expect(clientSecretLabelText()).not.toContain('(required)');
      expect(
        (screen.getByRole('button', { name: 'Log in' }) as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });

    it('marks the authorization and token endpoints as required', () => {
      renderSection({ auth: oauthWithConfigAuth() });
      for (const label of ['Authorization endpoint', 'Token endpoint']) {
        expect(
          (screen.getByLabelText(label) as HTMLInputElement).required,
        ).toBe(true);
      }
    });

    it('keeps Log in disabled while an OAuth endpoint is empty', () => {
      renderSection({
        auth: { ...oauthWithConfigAuth(), tokenEndpoint: '' },
      });
      expect(
        (screen.getByRole('button', { name: 'Log in' }) as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });

    describe('saved client secret hint', () => {
      const hintedAuth = (): ToolsetAuthFormData => ({
        ...oauthWithConfigAuth(),
        clientSecret: '',
        clientSecretHint: 'd4c6',
      });
      const clientSecretInput = () =>
        screen.getByLabelText(/^Client secret/) as HTMLInputElement;
      const expectDescribedBy = (input: HTMLInputElement, text: string) =>
        expect(input.getAttribute('aria-describedby')).toBe(
          screen.getByText(text).id,
        );

      it('shows the masked hint and the keep caption while editing with no new secret', () => {
        renderSection({ auth: hintedAuth() });

        const input = clientSecretInput();
        expect(input.value).toBe('');
        expect(input.placeholder).toBe('******d4c6');
        expectDescribedBy(input, 'Leave empty to keep the saved secret.');
      });

      it('drops the hint once a new secret is typed', () => {
        renderSection({ auth: { ...hintedAuth(), clientSecret: 'new' } });

        const input = clientSecretInput();
        expect(input.placeholder).toBe('Enter client secret');
        expect(input.getAttribute('aria-describedby')).toBeNull();
        expect(
          screen.queryByText('Leave empty to keep the saved secret.'),
        ).toBeNull();
      });

      it('ignores the hint while creating a toolset', () => {
        renderSection({ auth: hintedAuth(), isEditMode: false });

        expect(clientSecretInput().placeholder).toBe('Enter client secret');
        expect(clientSecretLabelText()).toContain('(required)');
        expect(
          screen.queryByText('Leave empty to keep the saved secret.'),
        ).toBeNull();
      });

      it('renders the regular field when there is no hint', () => {
        renderSection({ auth: { ...oauthWithConfigAuth(), clientSecret: '' } });

        expect(clientSecretInput().placeholder).toBe('Enter client secret');
        expect(
          screen.queryByText('Leave empty to keep the saved secret.'),
        ).toBeNull();
      });

      it('uses host-supplied copy for the hint', () => {
        renderSection({
          auth: hintedAuth(),
          labels: {
            clientSecretHintPlaceholder: (hint) => `•••• ${hint}`,
            clientSecretKeepCaption: 'Keep the saved secret',
          },
        });

        const input = clientSecretInput();
        expect(input.placeholder).toBe('•••• d4c6');
        expectDescribedBy(input, 'Keep the saved secret');
      });

      it('hands the host no client secret derived from the hint on Log in', async () => {
        const auth = hintedAuth();
        renderSection({ auth });

        await user.click(screen.getByRole('button', { name: 'Log in' }));

        expect(onOAuthLogin).toHaveBeenCalledWith(
          expect.objectContaining({
            auth: expect.objectContaining({ clientSecret: '' }),
          }),
        );
      });
    });

    describe('resource', () => {
      it('renders an optional Resource field for OAuth with a static client', () => {
        renderSection({ auth: oauthWithConfigAuth() });
        const input = screen.getByLabelText('Resource') as HTMLInputElement;
        expect(input.required).toBe(false);
      });

      it.each([
        ['OAuth with dynamic registration', oauthWithLoginDynamicAuth()],
        [
          'API key',
          {
            authenticationType: ToolsetAuthTypes.ApiKey,
            withLogin: WithLogin.WithLogin,
            isLoggedIn: false,
          },
        ],
        ['no authentication', noneAuth()],
      ])('renders no Resource field for %s', (_label, auth) => {
        renderSection({ auth });
        expect(screen.queryByLabelText('Resource')).toBeNull();
      });

      it('reports the typed value to the host', async () => {
        const onAuthChange = vi.fn();
        renderSection({ auth: oauthWithConfigAuth(), onAuthChange });

        await user.type(screen.getByLabelText('Resource'), 'u');

        expect(onAuthChange).toHaveBeenLastCalledWith({ resource: 'u' });
      });

      it('shows the stored value and its validation error', () => {
        renderSection({
          auth: {
            ...oauthWithConfigAuth(),
            resource: 'https://mcp.example.com/mcp#x',
          },
          errors: { resource: 'Enter an absolute URI without a fragment' },
        });

        expect(
          (screen.getByLabelText('Resource') as HTMLInputElement).value,
        ).toBe('https://mcp.example.com/mcp#x');
        expect(
          screen.getByText('Enter an absolute URI without a fragment'),
        ).toBeTruthy();
      });

      it('keeps Log in disabled while the resource is invalid', () => {
        renderSection({
          auth: { ...oauthWithConfigAuth(), resource: 'mcp.example.com/mcp' },
        });
        expect(
          (screen.getByRole('button', { name: 'Log in' }) as HTMLButtonElement)
            .disabled,
        ).toBe(true);
      });

      it('disables the field while saving', () => {
        renderSection({ auth: oauthWithConfigAuth(), isSaving: true });
        expect(
          (screen.getByLabelText('Resource') as HTMLInputElement).disabled,
        ).toBe(true);
      });

      it('uses host-supplied copy', () => {
        renderSection({
          auth: oauthWithConfigAuth(),
          labels: { resourceLabel: 'Ресурс', resourcePlaceholder: 'URI' },
        });
        expect(screen.getByLabelText('Ресурс')).toBeTruthy();
      });
    });

    it('renders OAuth endpoint URL validation errors', () => {
      const errors: ToolsetFormErrors = {
        authorizationEndpoint: 'Invalid authorization endpoint',
        tokenEndpoint: 'Invalid token endpoint',
      };
      renderSection({ auth: oauthWithConfigAuth(), errors });

      const authorization = screen.getByLabelText('Authorization endpoint');
      const token = screen.getByLabelText('Token endpoint');
      expect(authorization.getAttribute('aria-invalid')).toBe('true');
      expect(token.getAttribute('aria-invalid')).toBe('true');
      expect(authorization.getAttribute('aria-describedby')).toBe(
        screen.getByText('Invalid authorization endpoint').id,
      );
      expect(token.getAttribute('aria-describedby')).toBe(
        screen.getByText('Invalid token endpoint').id,
      );
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  describe('OAuth login', () => {
    /*
     * The flow itself — popup, callback route, credentials level, channel
     * and storage coordination — belongs to the host. These tests cover the
     * only part this component still owns: handing the host the request and
     * applying whatever status comes back.
     */
    it('hands the host the current auth state and the save continuation', async () => {
      const onEnsureSaved = vi.fn().mockResolvedValue(NEW_TOOLSET_ID);
      const auth = oauthWithConfigAuth();
      const onOAuthLogin = vi
        .fn()
        .mockResolvedValue({ status: ToolsetOAuthLoginStatus.Cancelled });
      renderSection({ auth, onOAuthLogin, onEnsureSaved });

      await user.click(screen.getByRole('button', { name: 'Log in' }));

      expect(onOAuthLogin).toHaveBeenCalledWith({
        auth,
        ensureSaved: onEnsureSaved,
      });
    });

    it('flips the action to Log out after a successful login', async () => {
      const onAuthChange = vi.fn();
      renderSection({
        auth: oauthWithConfigAuth(),
        onAuthChange,
        onOAuthLogin: vi
          .fn()
          .mockResolvedValue({ status: ToolsetOAuthLoginStatus.Success }),
      });

      await user.click(screen.getByRole('button', { name: 'Log in' }));

      await waitFor(() =>
        expect(onAuthChange).toHaveBeenCalledWith({ isLoggedIn: true }),
      );
      expect(onNotifySuccess).toHaveBeenCalledWith(LOGIN_SUCCESS_MESSAGE);
    });

    it('merges auth fields the host resolved during the flow', async () => {
      /*
       * Dynamic client registration assigns the client only once the toolset
       * exists, so the host is the first to see it.
       */
      const onAuthChange = vi.fn();
      renderSection({
        auth: oauthWithLoginDynamicAuth(),
        onAuthChange,
        onOAuthLogin: vi.fn().mockResolvedValue({
          status: ToolsetOAuthLoginStatus.Success,
          auth: { clientId: 'dcr-client-id' },
        }),
      });

      await user.click(screen.getByRole('button', { name: 'Log in' }));

      await waitFor(() =>
        expect(onAuthChange).toHaveBeenCalledWith({
          clientId: 'dcr-client-id',
        }),
      );
    });

    it('reports a blocked popup with its own actionable message', async () => {
      renderSection({
        auth: oauthWithConfigAuth(),
        onOAuthLogin: vi
          .fn()
          .mockResolvedValue({ status: ToolsetOAuthLoginStatus.PopupBlocked }),
      });

      await user.click(screen.getByRole('button', { name: 'Log in' }));

      await waitFor(() =>
        expect(onNotifyError).toHaveBeenCalledWith(POPUP_BLOCKED_MESSAGE),
      );
    });

    it('reports an unusable client configuration separately from a failed login', async () => {
      renderSection({
        auth: oauthWithConfigAuth(),
        onOAuthLogin: vi
          .fn()
          .mockResolvedValue({ status: ToolsetOAuthLoginStatus.InvalidConfig }),
      });

      await user.click(screen.getByRole('button', { name: 'Log in' }));

      await waitFor(() =>
        expect(onNotifyError).toHaveBeenCalledWith(
          OAUTH_CONFIG_MISSING_MESSAGE,
        ),
      );
    });

    it('passes the trace id of a failed login to the notification', async () => {
      renderSection({
        auth: oauthWithConfigAuth(),
        onOAuthLogin: vi.fn().mockResolvedValue({
          status: ToolsetOAuthLoginStatus.Failed,
          traceId: 'trace-1',
        }),
      });

      await user.click(screen.getByRole('button', { name: 'Log in' }));

      await waitFor(() =>
        expect(onNotifyError).toHaveBeenCalledWith(
          LOGIN_FAILED_MESSAGE,
          'trace-1',
        ),
      );
    });

    it('stays silent when the flow was cancelled', async () => {
      const onAuthChange = vi.fn();
      renderSection({
        auth: oauthWithConfigAuth(),
        onAuthChange,
        onOAuthLogin: vi
          .fn()
          .mockResolvedValue({ status: ToolsetOAuthLoginStatus.Cancelled }),
      });

      await user.click(screen.getByRole('button', { name: 'Log in' }));

      /* The action returns to its idle state once the host flow settles. */
      expect(
        await screen.findByRole('button', { name: 'Log in' }),
      ).toBeTruthy();
      expect(onNotifyError).not.toHaveBeenCalled();
      expect(onNotifySuccess).not.toHaveBeenCalled();
      expect(onAuthChange).not.toHaveBeenCalled();
    });

    it('blocks a second login while the host flow is still running', async () => {
      let settle: (result: {
        status: ToolsetOAuthLoginStatus;
      }) => void = () => {
        /* replaced synchronously below */
      };
      const onOAuthLogin = vi.fn(
        () =>
          new Promise<{ status: ToolsetOAuthLoginStatus }>((resolve) => {
            settle = resolve;
          }),
      );
      renderSection({ auth: oauthWithConfigAuth(), onOAuthLogin });

      const button = screen.getByRole('button', { name: 'Log in' });
      await user.click(button);
      await user.click(button);

      expect(onOAuthLogin).toHaveBeenCalledOnce();
      settle({ status: ToolsetOAuthLoginStatus.Cancelled });
    });

    it('enables the Log In button before the toolset is saved when the form is valid', () => {
      renderSection({ auth: oauthWithConfigAuth(), toolsetId: '' });

      expect(
        screen.getByRole('button', { name: 'Log in' }).hasAttribute('disabled'),
      ).toBe(false);
    });
  });

  describe('API key login', () => {
    it('calls login and updates isLoggedIn on successful API key login', async () => {
      authActions.login.mockResolvedValue(undefined);
      const onAuthChange = vi.fn();
      renderSection({ auth: apiKeyAuth(), onAuthChange });
      await user.click(screen.getByRole('button', { name: 'Log in' }));
      await waitFor(() =>
        expect(onAuthChange).toHaveBeenCalledWith({ isLoggedIn: true }),
      );
      expect(authActions.login).toHaveBeenCalledWith(
        TOOLSET_ID,
        expect.objectContaining({
          authenticationType: ToolsetAuthTypes.ApiKey,
        }),
      );
    });

    it('shows a success notification on successful API key login', async () => {
      authActions.login.mockResolvedValue(undefined);
      renderSection({ auth: apiKeyAuth() });
      await user.click(screen.getByRole('button', { name: 'Log in' }));
      await waitFor(() =>
        expect(onNotifySuccess).toHaveBeenCalledWith(LOGIN_SUCCESS_MESSAGE),
      );
    });

    it('shows an error notification when login fails', async () => {
      authActions.login.mockRejectedValue(new Error('fail'));
      renderSection({ auth: apiKeyAuth() });
      await user.click(screen.getByRole('button', { name: 'Log in' }));
      await waitFor(() =>
        expect(onNotifyError).toHaveBeenCalledWith(
          LOGIN_FAILED_MESSAGE,
          undefined,
        ),
      );
    });

    it('saves unsaved changes before logging in', async () => {
      authActions.login.mockResolvedValue(undefined);
      const onEnsureSaved = vi.fn().mockResolvedValue(TOOLSET_ID);
      renderSection({ auth: apiKeyAuth(), onEnsureSaved });
      await user.click(screen.getByRole('button', { name: 'Log in' }));
      await waitFor(() => expect(onEnsureSaved).toHaveBeenCalledOnce());
      expect(authActions.login).toHaveBeenCalled();
    });

    it('uses the id returned by onEnsureSaved, not a stale toolsetId prop, for the first login of a brand-new toolset', async () => {
      authActions.login.mockResolvedValue(undefined);
      const onEnsureSaved = vi.fn().mockResolvedValue(NEW_TOOLSET_ID);
      renderSection({
        auth: apiKeyAuth(),
        toolsetId: '',
        isEditMode: false,
        onEnsureSaved,
      });
      await user.click(screen.getByRole('button', { name: 'Log in' }));
      await waitFor(() =>
        expect(authActions.login).toHaveBeenCalledWith(
          NEW_TOOLSET_ID,
          expect.objectContaining({ url: NEW_TOOLSET_ID }),
        ),
      );
    });

    it('does not attempt to log in when saving unsaved changes fails', async () => {
      const onEnsureSaved = vi.fn().mockResolvedValue(false);
      renderSection({ auth: apiKeyAuth(), onEnsureSaved });
      await user.click(screen.getByRole('button', { name: 'Log in' }));
      await waitFor(() => expect(onEnsureSaved).toHaveBeenCalledOnce());
      expect(authActions.login).not.toHaveBeenCalled();
    });

    it('disables the Log In button when endpoint is empty', () => {
      renderSection({ auth: apiKeyAuth(), endpoint: '' });
      const btn = screen.getByRole('button', {
        name: 'Log in',
      }) as HTMLButtonElement;
      expect(btn.disabled).toBe(true);
    });

    it('disables the Log In button when endpoint is invalid', () => {
      renderSection({ auth: apiKeyAuth(), endpoint: 'not-url' });
      const btn = screen.getByRole('button', {
        name: 'Log in',
      }) as HTMLButtonElement;
      expect(btn.disabled).toBe(true);
    });

    it('enables the Log In button before the toolset is saved when the form is valid', () => {
      renderSection({
        auth: apiKeyAuth(),
        toolsetId: '',
        isEditMode: false,
      });
      const btn = screen.getByRole('button', {
        name: 'Log in',
      }) as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
    });

    it('disables the Log In button when the key header is empty', () => {
      renderSection({ auth: { ...apiKeyAuth(), keyHeader: '' } });
      const btn = screen.getByRole('button', {
        name: 'Log in',
      }) as HTMLButtonElement;
      expect(btn.disabled).toBe(true);
    });

    it('disables the Log In button when the API key is empty', () => {
      renderSection({ auth: { ...apiKeyAuth(), apiKey: '' } });
      const btn = screen.getByRole('button', {
        name: 'Log in',
      }) as HTMLButtonElement;
      expect(btn.disabled).toBe(true);
    });
  });

  describe('API key field', () => {
    const apiKeyLabelText = (): string =>
      (screen.getByLabelText(/^API key/) as HTMLInputElement).labels?.[0]
        ?.textContent ?? '';

    it('marks the API key field as required by default', () => {
      renderSection({ auth: apiKeyAuth() });
      expect(apiKeyLabelText()).toContain('(required)');
    });

    it('does not mark the API key field as required when the key is optional', () => {
      renderSection({ auth: apiKeyAuth(), isApiKeyOptional: true });
      expect(apiKeyLabelText()).not.toContain('(required)');
    });

    it('keeps Log in disabled without a key for an existing logged-out toolset even when the key is optional', async () => {
      renderSection({
        auth: { ...apiKeyAuth(), apiKey: '' },
        isApiKeyOptional: true,
      });
      const btn = screen.getByRole('button', {
        name: 'Log in',
      }) as HTMLButtonElement;
      expect(btn.disabled).toBe(true);
      await user.click(btn);
      expect(authActions.login).not.toHaveBeenCalled();
    });
  });

  describe('Logout', () => {
    it('calls logout, shows a success notification, and closes the confirm dialog', async () => {
      authActions.logout.mockResolvedValue(undefined);
      const onAuthChange = vi.fn();
      renderSection({
        auth: { ...apiKeyAuth(), isLoggedIn: true },
        onAuthChange,
      });

      await user.click(screen.getByRole('button', { name: 'Log out' }));
      const dialog = screen.getByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Log out' }));

      await waitFor(() =>
        expect(authActions.logout).toHaveBeenCalledWith(
          TOOLSET_ID,
          expect.objectContaining({ url: TOOLSET_ID }),
        ),
      );
      expect(onAuthChange).toHaveBeenCalledWith({ isLoggedIn: false });
      expect(onNotifySuccess).toHaveBeenCalledWith(LOGOUT_SUCCESS_MESSAGE);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('shows an error notification when logout fails', async () => {
      authActions.logout.mockRejectedValue(new Error('fail'));
      renderSection({ auth: { ...apiKeyAuth(), isLoggedIn: true } });

      await user.click(screen.getByRole('button', { name: 'Log out' }));
      const dialog = screen.getByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Log out' }));

      await waitFor(() =>
        expect(onNotifyError).toHaveBeenCalledWith(
          LOGOUT_FAILED_MESSAGE,
          undefined,
        ),
      );
    });

    it('does not call logout when the confirm dialog is cancelled', async () => {
      renderSection({ auth: { ...apiKeyAuth(), isLoggedIn: true } });

      await user.click(screen.getByRole('button', { name: 'Log out' }));
      const dialog = screen.getByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

      expect(authActions.logout).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  describe('credentials level', () => {
    it('puts the host level in the login body and resolves it for the persisted id', async () => {
      authActions.login.mockResolvedValue(undefined);
      const resolveCredentialsLevel = vi
        .fn<(toolsetId: string) => ToolsetCredentialsLevel>()
        .mockReturnValue(ToolsetCredentialsLevel.Global);
      renderSection({ auth: apiKeyAuth(), resolveCredentialsLevel });
      await user.click(screen.getByRole('button', { name: 'Log in' }));
      await waitFor(() =>
        expect(authActions.login).toHaveBeenCalledWith(
          TOOLSET_ID,
          expect.objectContaining({
            credentialsLevel: ToolsetCredentialsLevel.Global,
          }),
        ),
      );
      expect(resolveCredentialsLevel).toHaveBeenCalledWith(TOOLSET_ID);
    });

    it('resolves the level for the id onEnsureSaved returned when the login creates the toolset', async () => {
      authActions.login.mockResolvedValue(undefined);
      const resolveCredentialsLevel = vi
        .fn<(toolsetId: string) => ToolsetCredentialsLevel>()
        .mockReturnValue(ToolsetCredentialsLevel.Global);
      renderSection({
        auth: apiKeyAuth(),
        toolsetId: '',
        isEditMode: false,
        onEnsureSaved: vi.fn().mockResolvedValue(NEW_TOOLSET_ID),
        resolveCredentialsLevel,
      });
      await user.click(screen.getByRole('button', { name: 'Log in' }));
      await waitFor(() =>
        expect(authActions.login).toHaveBeenCalledWith(
          NEW_TOOLSET_ID,
          expect.objectContaining({
            credentialsLevel: ToolsetCredentialsLevel.Global,
          }),
        ),
      );
      expect(resolveCredentialsLevel).toHaveBeenCalledWith(NEW_TOOLSET_ID);
      expect(resolveCredentialsLevel).not.toHaveBeenCalledWith('');
    });

    it('puts the host level in the logout body', async () => {
      authActions.logout.mockResolvedValue(undefined);
      const resolveCredentialsLevel = vi
        .fn<(toolsetId: string) => ToolsetCredentialsLevel>()
        .mockReturnValue(ToolsetCredentialsLevel.Global);
      renderSection({
        auth: { ...apiKeyAuth(), isLoggedIn: true },
        resolveCredentialsLevel,
      });
      await user.click(screen.getByRole('button', { name: 'Log out' }));
      const dialog = screen.getByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Log out' }));
      await waitFor(() =>
        expect(authActions.logout).toHaveBeenCalledWith(
          TOOLSET_ID,
          expect.objectContaining({
            credentialsLevel: ToolsetCredentialsLevel.Global,
          }),
        ),
      );
      expect(resolveCredentialsLevel).toHaveBeenCalledWith(TOOLSET_ID);
    });

    it('uses the USER level in both bodies when the host passes no callback', async () => {
      authActions.login.mockResolvedValue(undefined);
      authActions.logout.mockResolvedValue(undefined);
      const { unmount } = renderSection({ auth: apiKeyAuth() });
      await user.click(screen.getByRole('button', { name: 'Log in' }));
      await waitFor(() =>
        expect(authActions.login).toHaveBeenCalledWith(
          TOOLSET_ID,
          expect.objectContaining({
            credentialsLevel: ToolsetCredentialsLevel.User,
          }),
        ),
      );
      unmount();

      renderSection({ auth: { ...apiKeyAuth(), isLoggedIn: true } });
      await user.click(screen.getByRole('button', { name: 'Log out' }));
      const dialog = screen.getByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Log out' }));
      await waitFor(() =>
        expect(authActions.logout).toHaveBeenCalledWith(
          TOOLSET_ID,
          expect.objectContaining({
            credentialsLevel: ToolsetCredentialsLevel.User,
          }),
        ),
      );
    });
  });

  describe('labels', () => {
    it('renders host-supplied labels instead of the English defaults', () => {
      const labels: AuthSectionLabels = {
        sectionTitle: 'Authentication (custom)',
        typeApiKey: 'Key auth',
        typeOAuth: 'OAuth (custom)',
        typeNone: 'Open access (custom)',
      };
      renderSection({ auth: apiKeyAuth(), labels });
      expect(screen.getByText('Authentication (custom)')).toBeTruthy();
      expect(screen.getByRole('radio', { name: 'Key auth' })).toBeTruthy();
    });
  });
});
