import { Popup } from '@epam/ai-dial-ui-kit';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  SigninConsentRow,
  SigninInterruptDialogProps,
  SigninInterruptDialogRow,
} from '../../../models/signin-interrupt-dialog';
import { SigninInterruptResolution } from '../../../types/signin-interrupt';
import { ToolsetAuthenticationType } from '../../../types/toolset-auth';
import { SigninInterruptDialog } from '../SigninInterruptDialog';

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@epam/ai-dial-ui-kit')>();
  return {
    ...actual,
    Popup: vi.fn((props: ComponentProps<typeof actual.Popup>) => (
      <actual.Popup {...props} />
    )),
  };
});

const makeRow = (
  overrides: Partial<SigninInterruptDialogRow> = {},
): SigninInterruptDialogRow => ({
  id: 'evt-1',
  displayName: 'My Toolset',
  apiKey: '',
  isProcessing: false,
  canSubmitLogin: true,
  requiresApiKey: false,
  requiresNoCredentials: false,
  showDialNativeHint: false,
  ...overrides,
});

const apiKeyRow = (overrides: Partial<SigninInterruptDialogRow> = {}) =>
  makeRow({
    authenticationType: ToolsetAuthenticationType.ApiKey,
    requiresApiKey: true,
    canSubmitLogin: false,
    ...overrides,
  });

const oauthRow = (overrides: Partial<SigninInterruptDialogRow> = {}) =>
  makeRow({
    authenticationType: ToolsetAuthenticationType.OAuth,
    oauthProviderName: 'Microsoft',
    ...overrides,
  });

const onApiKeyChange = vi.fn();
const onLogin = vi.fn();
const onDecline = vi.fn();
const onDeclineAll = vi.fn();
const onOfflineUsageConsentChange = vi.fn();

const baseProps = (
  props: Partial<SigninInterruptDialogProps> = {},
): SigninInterruptDialogProps => ({
  rows: [makeRow()],
  offlineUsageConsent: true,
  onOfflineUsageConsentChange,
  onApiKeyChange,
  onLogin,
  onDecline,
  onDeclineAll,
  ...props,
});

const renderDialog = (props: Partial<SigninInterruptDialogProps> = {}) =>
  render(<SigninInterruptDialog {...baseProps(props)} />);

/* Focus is a document-level fact; no Testing Library query reports it. */
const focusedElement = (): Element | null =>
  // eslint-disable-next-line testing-library/no-node-access
  document.activeElement;

/* The kit popup moves focus to itself after opening; typing earlier would land in the dialog, not the field. */
const waitForPopupFocus = () =>
  waitFor(() =>
    expect(screen.getByRole('dialog').matches(':focus')).toBe(true),
  );

describe('SigninInterruptDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps an empty announcement region without opening a dialog when there are no rows', () => {
    renderDialog({ rows: [] });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  const consentRow: SigninConsentRow = {
    id: 'applications/b/app',
    displayName: 'Research assistant',
    isLoading: false,
    isProcessing: false,
    isReportRetry: false,
  };

  it('renders a single consent with its own title and kit-managed footer actions', () => {
    const onAllowConsent = vi.fn();
    const onRefuseConsent = vi.fn();
    renderDialog({
      rows: [],
      consentRows: [consentRow],
      onAllowConsent,
      onRefuseConsent,
    });
    expect(
      screen.getByRole('dialog', {
        name: 'Research assistant wants access to your data',
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('group', { name: consentRow.displayName }),
    ).toBeTruthy();
    expect(screen.queryByText(consentRow.id)).toBeNull();
    expect(screen.queryByText('Your application')).toBeNull();
    expect(
      screen.getByText(
        'The application will have access to your AI Factory Files, including:',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Files within the project')).toBeTruthy();
    expect(
      screen.getByText(
        'Files uploaded or generated in chats outside of this project',
      ),
    ).toBeTruthy();
    const popupProps = vi.mocked(Popup).mock.lastCall?.[0];
    expect(popupProps?.footer).toBeUndefined();
    expect(popupProps?.mainButtons).toEqual([
      expect.objectContaining({ label: 'Decline' }),
      expect.objectContaining({ label: 'Allow' }),
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(onAllowConsent).toHaveBeenCalledWith(consentRow.id);
    expect(onRefuseConsent).toHaveBeenCalledWith(consentRow.id);
    expect(screen.queryByRole('button', { name: 'Skip the rest' })).toBeNull();
  });

  it('keeps the same announcement region after the final consent row closes', () => {
    const { rerender } = renderDialog({
      rows: [],
      consentRows: [consentRow],
    });
    const liveRegion = screen.getByRole('status');
    rerender(
      <SigninInterruptDialog
        {...baseProps({
          rows: [],
          statusMessage: 'Access allowed for Research assistant.',
        })}
      />,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status')).toBe(liveRegion);
    expect(liveRegion.textContent).toBe(
      'Access allowed for Research assistant.',
    );
  });

  it('lists mixed requests with the mixed title and Skip the rest', () => {
    renderDialog({
      consentRows: [consentRow],
      onAllowConsent: vi.fn(),
      onRefuseConsent: vi.fn(),
    });
    expect(
      screen.getByRole('dialog', { name: '2 requests need your answer' }),
    ).toBeTruthy();
    expect(screen.getByRole('group', { name: 'My Toolset' })).toBeTruthy();
    expect(
      screen.getByRole('group', { name: consentRow.displayName }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip the rest' }));
    expect(onDeclineAll).toHaveBeenCalledOnce();
  });

  it('does not let Skip the rest reverse an in-flight or granted consent decision', () => {
    renderDialog({
      consentRows: [
        {
          ...consentRow,
          isReportRetry: true,
          errorMessage: 'Confirmation failed',
        },
      ],
    });
    expect(
      screen
        .getByRole('button', { name: 'Skip the rest' })
        .hasAttribute('disabled'),
    ).toBe(true);
  });

  it('keeps one report retry in the single-consent footer', () => {
    const onRetryConsentReport = vi.fn();
    renderDialog({
      rows: [],
      consentRows: [
        {
          ...consentRow,
          isReportRetry: true,
          errorMessage: 'Confirmation failed',
        },
      ],
      onRetryConsentReport,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetryConsentReport).toHaveBeenCalledWith(consentRow.id);
    expect(
      screen.getByRole('button', { name: 'Decline' }).hasAttribute('disabled'),
    ).toBe(true);
  });

  describe('single API-key request', () => {
    it('names the toolset, says why and shows the API key badge, version and privacy note', () => {
      renderDialog({ rows: [apiKeyRow({ displayVersion: '1.0' })] });

      expect(
        screen.getByRole('dialog', { name: 'Connect My Toolset' }),
      ).toBeTruthy();
      expect(
        screen.getByText(
          'The agent needs tools from this server to answer your request. Enter your API key to continue.',
        ),
      ).toBeTruthy();
      expect(screen.getByText('1.0')).toBeTruthy();
      expect(screen.getAllByText('API key').length).toBeGreaterThan(0);
      expect(
        screen.getByText(/Saved encrypted for your account only/),
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    });

    it('reports key changes and keeps Save and continue disabled until the host allows it', async () => {
      const user = userEvent.setup();
      const { rerender } = renderDialog({ rows: [apiKeyRow()] });

      expect(
        screen
          .getByRole('button', { name: 'Save and continue' })
          .hasAttribute('disabled'),
      ).toBe(true);
      await waitForPopupFocus();
      await user.type(screen.getByLabelText('API key'), 'k');
      expect(onApiKeyChange).toHaveBeenCalledWith('evt-1', 'k');

      rerender(
        <SigninInterruptDialog
          {...baseProps({
            rows: [apiKeyRow({ apiKey: 'k', canSubmitLogin: true })],
          })}
        />,
      );
      await user.click(
        screen.getByRole('button', { name: 'Save and continue' }),
      );
      expect(onLogin).toHaveBeenCalledWith('evt-1');
    });

    it('reveals the key with the labelled toggle', async () => {
      const user = userEvent.setup();
      renderDialog({ rows: [apiKeyRow({ apiKey: 'secret' })] });

      await user.click(screen.getByRole('button', { name: 'Show API key' }));

      expect(screen.getByLabelText('API key').getAttribute('type')).toBe(
        'text',
      );
    });

    it('submits with Enter only while the primary action is enabled', async () => {
      const user = userEvent.setup();
      const { unmount } = renderDialog({
        rows: [apiKeyRow({ apiKey: 'k', canSubmitLogin: true })],
      });
      await waitForPopupFocus();
      await user.type(screen.getByLabelText('API key'), '{Enter}');
      expect(onLogin).toHaveBeenCalledWith('evt-1');
      unmount();
      onLogin.mockClear();

      renderDialog({ rows: [apiKeyRow()] });
      await waitForPopupFocus();
      await user.type(screen.getByLabelText('API key'), '{Enter}');
      expect(onLogin).not.toHaveBeenCalled();
    });

    it('keeps the typed key focused, with its caret, when a second request turns the dialog into a list', async () => {
      const user = userEvent.setup();
      const { rerender } = renderDialog({
        rows: [apiKeyRow({ apiKey: 'sk-123' })],
      });
      await waitForPopupFocus();
      const input = screen.getByLabelText<HTMLInputElement>('API key');
      await user.click(input);
      input.setSelectionRange(2, 4);

      rerender(
        <SigninInterruptDialog
          {...baseProps({
            rows: [
              apiKeyRow({ apiKey: 'sk-123' }),
              apiKeyRow({ id: 'evt-2', displayName: 'Jira' }),
            ],
          })}
        />,
      );

      const [replacement] =
        screen.getAllByLabelText<HTMLInputElement>('API key');
      expect(replacement).not.toBe(input);
      // Focus is a document-level fact; no Testing Library query reports it.
      // eslint-disable-next-line testing-library/no-node-access
      expect(document.activeElement).toBe(replacement);
      expect([replacement.selectionStart, replacement.selectionEnd]).toEqual([
        2, 4,
      ]);
    });

    it('does not move focus to a key field the user was not typing in', () => {
      const { rerender } = renderDialog({ rows: [apiKeyRow()] });
      const skip = screen.getByRole('button', { name: 'Skip toolset' });
      skip.focus();

      rerender(
        <SigninInterruptDialog
          {...baseProps({
            rows: [
              apiKeyRow(),
              apiKeyRow({ id: 'evt-2', displayName: 'Jira' }),
            ],
          })}
        />,
      );

      // Focus is a document-level fact; no Testing Library query reports it.
      // eslint-disable-next-line testing-library/no-node-access
      const focused = document.activeElement;
      expect(screen.getAllByLabelText('API key')).not.toContain(focused);
    });

    it('marks a rejected key invalid, announces the error and offers Retry', async () => {
      const user = userEvent.setup();
      renderDialog({
        rows: [
          apiKeyRow({
            apiKey: 'k',
            canSubmitLogin: true,
            errorMessage: 'Rejected',
          }),
        ],
      });

      const field = screen.getByLabelText('API key');
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(screen.getByRole('alert').textContent).toContain('Rejected');
      await user.click(screen.getByRole('button', { name: 'Retry' }));
      expect(onLogin).toHaveBeenCalledWith('evt-1');
    });

    it('skips the request with the ghost Skip toolset action', async () => {
      const user = userEvent.setup();
      renderDialog({ rows: [apiKeyRow()] });

      await user.click(screen.getByRole('button', { name: 'Skip toolset' }));

      expect(onDecline).toHaveBeenCalledWith('evt-1');
    });

    it('marks a processing request busy and disables both actions', () => {
      renderDialog({
        rows: [
          apiKeyRow({ apiKey: 'k', canSubmitLogin: true, isProcessing: true }),
        ],
      });

      expect(
        screen
          .getByRole('group', { name: 'My Toolset' })
          .getAttribute('aria-busy'),
      ).toBe('true');
      expect(
        screen
          .getByRole('button', { name: 'Signing in…' })
          .hasAttribute('disabled'),
      ).toBe(true);
      expect(
        screen
          .getByRole('button', { name: 'Skip toolset' })
          .hasAttribute('disabled'),
      ).toBe(true);
    });
  });

  describe('single OAuth request', () => {
    it('names the provider in the heading, badge, steps and primary action', () => {
      renderDialog({ rows: [oauthRow({ oauthScopes: ['Files.Read'] })] });

      expect(
        screen.getByRole('dialog', { name: 'Sign in to My Toolset' }),
      ).toBeTruthy();
      expect(screen.getByText('OAuth · Microsoft')).toBeTruthy();
      expect(
        screen.getByText('A Microsoft sign-in window opens.'),
      ).toBeTruthy();
      expect(screen.getByText('You allow My Toolset to use:')).toBeTruthy();
      expect(screen.getByText('Files.Read')).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'Sign in with Microsoft' }),
      ).toBeTruthy();
      expect(
        screen.getByText(/Your sign-in is kept for your account only/),
      ).toBeTruthy();
    });

    it('falls back to generic copy without a provider or scopes', () => {
      renderDialog({ rows: [oauthRow({ oauthProviderName: undefined })] });

      expect(screen.getByText('OAuth')).toBeTruthy();
      expect(
        screen.getByText('You allow My Toolset to access your account.'),
      ).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    });

    it('shows the waiting panel while a login is in flight, not a decline or a report retry', () => {
      const { rerender } = renderDialog({
        rows: [oauthRow({ isProcessing: true, isLoggingIn: true })],
      });
      expect(
        screen.getByText('Finish signing in in the Microsoft window'),
      ).toBeTruthy();
      expect(screen.queryByText('What happens next')).toBeNull();

      rerender(
        <SigninInterruptDialog
          {...baseProps({ rows: [oauthRow({ isProcessing: true })] })}
        />,
      );
      expect(
        screen.queryByText('Finish signing in in the Microsoft window'),
      ).toBeNull();

      rerender(
        <SigninInterruptDialog
          {...baseProps({
            rows: [
              oauthRow({
                isProcessing: true,
                isLoggingIn: true,
                isReportRetry: true,
              }),
            ],
            onRetryReport: vi.fn(),
          })}
        />,
      );
      expect(
        screen.queryByText('Finish signing in in the Microsoft window'),
      ).toBeNull();
    });

    it('keeps Skip toolset enabled while a login that can be stopped waits for its window', async () => {
      const user = userEvent.setup();
      const { rerender } = renderDialog({
        rows: [
          oauthRow({
            isProcessing: true,
            isLoggingIn: true,
            canStopLogin: true,
          }),
        ],
      });

      await user.click(screen.getByRole('button', { name: 'Skip toolset' }));
      expect(onDecline).toHaveBeenCalledWith('evt-1');
      expect(
        screen
          .getByRole('button', { name: 'Signing in…' })
          .hasAttribute('disabled'),
      ).toBe(true);

      rerender(
        <SigninInterruptDialog
          {...baseProps({
            rows: [oauthRow({ isProcessing: true, isLoggingIn: true })],
          })}
        />,
      );
      expect(
        screen
          .getByRole('button', { name: 'Skip toolset' })
          .hasAttribute('disabled'),
      ).toBe(true);
    });

    it('shows a blocked window as an announced warning with Retry', () => {
      renderDialog({
        rows: [oauthRow({ isPopupBlocked: true, errorMessage: 'Blocked' })],
      });

      const alert = screen.getByRole('alert');
      expect(alert.textContent).toContain(
        'Your browser blocked the sign-in window',
      );
      expect(alert.textContent).not.toContain('Blocked.');
      expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    });
  });

  it('shows the DIAL-native hint and the no-credentials label', () => {
    const { unmount } = renderDialog({
      rows: [oauthRow({ showDialNativeHint: true })],
    });
    expect(
      screen.getByText(
        "Connect your account for offline access. An administrator must separately approve this application's access.",
      ),
    ).toBeTruthy();
    unmount();

    renderDialog({ rows: [makeRow({ requiresNoCredentials: true })] });
    expect(screen.getByText('No credentials required')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Skip toolset' })).toBeNull();
  });

  describe('several requests', () => {
    const rows = [
      apiKeyRow({ id: 'key-1', displayName: 'Entity' }),
      oauthRow({
        id: 'docs-1',
        displayName: 'Docs',
        errorMessage: 'Approval needed',
      }),
    ];
    const resolvedRows = [
      {
        id: '1',
        displayName: 'Jira',
        resolution: SigninInterruptResolution.Connected,
      },
    ];

    it('counts every request, lists resolved ones with their outcome and shows progress', () => {
      renderDialog({ rows, resolvedRows });

      expect(
        screen.getByRole('dialog', { name: 'Connect 3 toolsets' }),
      ).toBeTruthy();
      expect(screen.getByText('1 of 3 done')).toBeTruthy();
      expect(screen.getByRole('group', { name: 'Jira' }).textContent).toContain(
        'Connected',
      );
      expect(screen.getByText('OAuth · Microsoft')).toBeTruthy();
      expect(screen.getByText('Approval needed')).toBeTruthy();
    });

    it('gives each request its own primary and Skip actions', async () => {
      const user = userEvent.setup();
      renderDialog({ rows });

      await user.click(screen.getByRole('button', { name: 'Retry' }));
      expect(onLogin).toHaveBeenCalledWith('docs-1');
      expect(
        screen
          .getByRole('button', { name: 'Connect' })
          .hasAttribute('disabled'),
      ).toBe(true);
      await user.click(
        screen.getAllByRole('button', { name: 'Skip this toolset' })[0],
      );
      expect(onDecline).toHaveBeenCalledWith('key-1');
    });

    it('lets Skip this toolset stop a request that waits for its window, but not one still processing otherwise', async () => {
      const user = userEvent.setup();
      renderDialog({
        rows: [
          oauthRow({
            id: 'notion-1',
            displayName: 'Notion',
            isProcessing: true,
            isLoggingIn: true,
            canStopLogin: true,
          }),
          apiKeyRow({
            id: 'key-1',
            displayName: 'Entity',
            apiKey: 'k',
            isProcessing: true,
            isLoggingIn: true,
          }),
        ],
      });

      const [notionSkip, entitySkip] = screen.getAllByRole('button', {
        name: 'Skip this toolset',
      });
      expect(entitySkip.hasAttribute('disabled')).toBe(true);
      await user.click(notionSkip);
      expect(onDecline).toHaveBeenCalledWith('notion-1');
    });

    it('skips the rest from the footer only while several requests are pending', async () => {
      const user = userEvent.setup();
      const { rerender } = renderDialog({ rows });

      await user.click(screen.getByRole('button', { name: 'Skip the rest' }));
      expect(onDeclineAll).toHaveBeenCalledOnce();

      rerender(
        <SigninInterruptDialog
          {...baseProps({ rows: [rows[0]], resolvedRows })}
        />,
      );
      expect(
        screen.queryByRole('button', { name: 'Skip the rest' }),
      ).toBeNull();
    });
  });

  it('renders the offline-use consent only when asked and reports changes', async () => {
    const user = userEvent.setup();
    const { unmount } = renderDialog();
    expect(
      screen.queryByRole('checkbox', { name: 'Allow offline use' }),
    ).toBeNull();
    unmount();

    renderDialog({
      isOfflineUsageConsentShown: true,
      offlineUsageConsent: false,
    });
    await user.click(
      screen.getByRole('checkbox', { name: 'Allow offline use' }),
    );
    expect(onOfflineUsageConsentChange).toHaveBeenCalledWith(true);
  });

  it('announces the status message in a polite region', () => {
    renderDialog({ statusMessage: 'Login succeeded for Jira.' });

    expect(
      screen
        .getAllByRole('status')
        .some((region) => region.textContent === 'Login succeeded for Jira.'),
    ).toBe(true);
  });

  it('uses host labels, typography classes and color variables', () => {
    renderDialog({
      rows: [apiKeyRow()],
      labels: {
        connectTitle: (name) => `${name} verbinden`,
        saveAndContinue: 'Speichern',
        skip: 'Überspringen',
      },
      nameClassName: 'host-name',
      colors: {
        nameText: 'red',
        cardBorder: 'navy',
        cardBackground: 'ivory',
        successText: 'green',
        waitingBackground: 'beige',
        progressTrackBackground: 'silver',
        progressBarBackground: 'teal',
      },
    });

    expect(
      screen.getByRole('dialog', { name: 'My Toolset verbinden' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Überspringen' })).toBeTruthy();
    expect(screen.getByText('My Toolset').className).toContain('host-name');
    const { style } = screen.getByRole('group', { name: 'My Toolset' });
    expect(style.getPropertyValue('--cat-signin-name-text')).toBe('red');
    expect(style.getPropertyValue('--cat-signin-card-border')).toBe('navy');
    expect(style.getPropertyValue('--cat-signin-card-background')).toBe(
      'ivory',
    );
    expect(style.getPropertyValue('--cat-signin-success-text')).toBe('green');
    expect(style.getPropertyValue('--cat-signin-waiting-background')).toBe(
      'beige',
    );
    expect(
      style.getPropertyValue('--cat-signin-progress-track-background'),
    ).toBe('silver');
    expect(style.getPropertyValue('--cat-signin-progress-bar-background')).toBe(
      'teal',
    );
  });

  it('applies host typography classes to the OAuth steps, privacy note, waiting heading and progress', () => {
    const typography = {
      stepsHeadingClassName: 'host-steps',
      waitingTitleClassName: 'host-waiting',
      privacyClassName: 'host-privacy',
      progressClassName: 'host-progress',
    };
    const { rerender } = renderDialog({ rows: [oauthRow()], ...typography });

    expect(
      screen.getByRole('heading', { name: 'What happens next' }).className,
    ).toContain('host-steps');
    /* The note's text sits in a span next to the lock icon; the class is on the paragraph around both. */
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'P' &&
          /Your sign-in is kept for your account only/.test(
            element.textContent ?? '',
          ),
      ).className,
    ).toContain('host-privacy');

    rerender(
      <SigninInterruptDialog
        {...baseProps({
          rows: [oauthRow({ isProcessing: true, isLoggingIn: true })],
          ...typography,
        })}
      />,
    );
    expect(
      screen.getByText('Finish signing in in the Microsoft window').className,
    ).toContain('host-waiting');

    rerender(
      <SigninInterruptDialog
        {...baseProps({
          rows: [oauthRow(), apiKeyRow({ id: 'evt-2', displayName: 'Jira' })],
          ...typography,
        })}
      />,
    );
    expect(screen.getByText('0 of 2 done').className).toContain(
      'host-progress',
    );
  });

  describe('Log in all', () => {
    const twoRows = [
      oauthRow({ id: 'jira-1', displayName: 'Jira' }),
      oauthRow({ id: 'docs-1', displayName: 'Docs' }),
    ];
    const onLogInAll = vi.fn();
    const onContinueRun = vi.fn();
    const onStopRun = vi.fn();
    const onRetryReport = vi.fn();
    const run = { isPaused: false, name: 'Jira', position: 1, total: 2 };

    const bulkProps = (
      props: Partial<SigninInterruptDialogProps> = {},
    ): SigninInterruptDialogProps =>
      baseProps({
        rows: twoRows,
        onLogInAll,
        onContinueRun,
        onStopRun,
        onRetryReport,
        ...props,
      });

    /** Opens the dialog, lets the popup take its initial focus, then applies the update, as on an already open dialog. */
    const renderThenUpdate = async (
      initial: Partial<SigninInterruptDialogProps>,
      next: Partial<SigninInterruptDialogProps>,
    ) => {
      const view = render(<SigninInterruptDialog {...bulkProps(initial)} />);
      await waitFor(() =>
        expect(focusedElement()?.getAttribute('role')).toBe('dialog'),
      );
      view.rerender(<SigninInterruptDialog {...bulkProps(next)} />);
      return view;
    };

    it('offers Log in all when it can start, and not otherwise', async () => {
      const user = userEvent.setup();
      const { unmount } = render(
        <SigninInterruptDialog {...bulkProps({ canLogInAll: true })} />,
      );
      await user.click(screen.getByRole('button', { name: 'Log in all' }));
      expect(onLogInAll).toHaveBeenCalledOnce();
      unmount();

      render(<SigninInterruptDialog {...bulkProps({ canLogInAll: false })} />);
      expect(screen.queryByRole('button', { name: 'Log in all' })).toBeNull();
    });

    it('never offers Log in all for a single request', () => {
      renderDialog({ onLogInAll, canLogInAll: true });

      expect(screen.queryByRole('button', { name: 'Log in all' })).toBeNull();
    });

    it('shows the run progress with Stop, announces it, and moves focus to Stop when a run starts', async () => {
      const user = userEvent.setup();
      await renderThenUpdate(
        { canLogInAll: true },
        {
          run,
          rows: twoRows.map((row) => ({ ...row, isLoginDisabled: true })),
        },
      );

      const stop = screen.getByRole('button', { name: 'Stop' });
      await waitFor(() => expect(focusedElement()).toBe(stop));
      expect(
        screen
          .getAllByRole('status')
          .some(
            (region) => region.textContent === 'Signing in to Jira (1 of 2)',
          ),
      ).toBe(true);
      expect(screen.queryByRole('button', { name: 'Log in all' })).toBeNull();
      expect(
        screen
          .getAllByRole('button', { name: 'Sign in with Microsoft' })
          .every((button) => button.hasAttribute('disabled')),
      ).toBe(true);

      await user.click(stop);
      expect(onStopRun).toHaveBeenCalledOnce();
    });

    it('moves focus to Continue when the run pauses, and continues by keyboard', async () => {
      const user = userEvent.setup();
      await renderThenUpdate({ run }, { run: { ...run, isPaused: true } });

      const continueButton = screen.getByRole('button', {
        name: 'Continue with Jira',
      });
      await waitFor(() => expect(focusedElement()).toBe(continueButton));
      await user.keyboard('{Enter}');

      expect(onContinueRun).toHaveBeenCalledOnce();
    });

    it('locks the offline-use consent during a run', () => {
      render(
        <SigninInterruptDialog
          {...bulkProps({ run, isOfflineUsageConsentShown: true })}
        />,
      );

      expect(
        screen
          .getByRole('checkbox', { name: 'Allow offline use' })
          .hasAttribute('disabled'),
      ).toBe(true);
    });

    it('focuses the requested API key field', async () => {
      const rows = [
        oauthRow({ id: 'jira-1', displayName: 'Jira' }),
        apiKeyRow({ id: 'key-1', displayName: 'Keys' }),
      ];
      await renderThenUpdate(
        { rows },
        { rows, apiKeyFocusRequest: { rowId: 'key-1', requestId: 1 } },
      );

      await waitFor(() =>
        expect(focusedElement()).toBe(screen.getByLabelText('API key')),
      );
    });

    it('offers a report retry on a request whose login succeeded', async () => {
      const user = userEvent.setup();
      render(
        <SigninInterruptDialog
          {...bulkProps({
            rows: [
              oauthRow({
                id: 'jira-1',
                displayName: 'Jira',
                isReportRetry: true,
                errorMessage: 'Not confirmed',
              }),
              twoRows[1],
            ],
          })}
        />,
      );

      await user.click(
        screen.getByRole('button', { name: 'Retry confirmation' }),
      );

      expect(onRetryReport).toHaveBeenCalledWith('jira-1');
      expect(onLogin).not.toHaveBeenCalled();
    });
  });
});
