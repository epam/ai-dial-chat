import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  SigninInterruptDialogProps,
  SigninInterruptDialogRow,
} from '../../../models/signin-interrupt-dialog';
import { SigninInterruptDialog } from '../SigninInterruptDialog';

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

const onApiKeyChange = vi.fn();
const onLogin = vi.fn();
const onDecline = vi.fn();
const onDeclineAll = vi.fn();
const onOfflineUsageConsentChange = vi.fn();

const renderDialog = (props: Partial<SigninInterruptDialogProps> = {}) =>
  render(
    <SigninInterruptDialog
      rows={[makeRow()]}
      offlineUsageConsent
      onOfflineUsageConsentChange={onOfflineUsageConsentChange}
      onApiKeyChange={onApiKeyChange}
      onLogin={onLogin}
      onDecline={onDecline}
      onDeclineAll={onDeclineAll}
      {...props}
    />,
  );

describe('SigninInterruptDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders nothing when there are no rows', () => {
    const { container } = renderDialog({ rows: [] });
    expect(container.innerHTML).toBe('');
  });

  it('renders the heading, description and the row name with its version', () => {
    renderDialog({ rows: [makeRow({ displayVersion: '1.0' })] });

    expect(
      screen.getByRole('dialog', { name: 'Sign-in required' }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'One or more tools or services need you to sign in before the conversation can continue.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('My Toolset')).toBeTruthy();
    expect(screen.getByText('1.0')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'My Toolset' })).toBeTruthy();
  });

  it('shows the pending count next to the heading only while more than one row is listed', () => {
    const { rerender } = renderDialog();
    expect(screen.queryByText('1')).toBeNull();

    rerender(
      <SigninInterruptDialog
        rows={[makeRow(), makeRow({ id: 'evt-2' }), makeRow({ id: 'evt-3' })]}
        offlineUsageConsent
        onOfflineUsageConsentChange={onOfflineUsageConsentChange}
        onApiKeyChange={onApiKeyChange}
        onLogin={onLogin}
        onDecline={onDecline}
        onDeclineAll={onDeclineAll}
      />,
    );

    expect(screen.getByText('3')).toBeTruthy();
  });

  it('reports API key changes and disables Log in until the host allows submitting', async () => {
    const user = userEvent.setup();
    renderDialog({
      rows: [makeRow({ requiresApiKey: true, canSubmitLogin: false })],
    });

    expect(
      screen.getByRole('button', { name: 'Log in' }).hasAttribute('disabled'),
    ).toBe(true);
    /* The kit popup moves focus to itself after opening; typing earlier would land in the dialog, not the field. */
    await waitFor(() =>
      expect(screen.getByRole('dialog').matches(':focus')).toBe(true),
    );
    await user.type(screen.getByLabelText('API key'), 'k');

    expect(onApiKeyChange).toHaveBeenCalledWith('evt-1', 'k');
  });

  it('logs in when Enter is pressed in the API key field of a submittable row', async () => {
    const user = userEvent.setup();
    renderDialog({
      rows: [makeRow({ requiresApiKey: true, apiKey: 'k' })],
    });
    await waitFor(() =>
      expect(screen.getByRole('dialog').matches(':focus')).toBe(true),
    );

    await user.type(screen.getByLabelText('API key'), '{Enter}');

    expect(onLogin).toHaveBeenCalledOnce();
    expect(onLogin).toHaveBeenCalledWith('evt-1');
  });

  it('does not log in when Enter is pressed in the API key field of a row the host blocks', async () => {
    const user = userEvent.setup();
    renderDialog({
      rows: [makeRow({ requiresApiKey: true, canSubmitLogin: false })],
    });
    await waitFor(() =>
      expect(screen.getByRole('dialog').matches(':focus')).toBe(true),
    );

    await user.type(screen.getByLabelText('API key'), '{Enter}');

    expect(onLogin).not.toHaveBeenCalled();
  });

  it('retries the report instead of logging in when Enter is pressed on a report-retry row', async () => {
    const user = userEvent.setup();
    const onRetryReport = vi.fn();
    renderDialog({
      rows: [
        makeRow({
          requiresApiKey: true,
          canSubmitLogin: false,
          isReportRetry: true,
        }),
      ],
      onRetryReport,
    });
    await waitFor(() =>
      expect(screen.getByRole('dialog').matches(':focus')).toBe(true),
    );

    await user.type(screen.getByLabelText('API key'), '{Enter}');

    expect(onRetryReport).toHaveBeenCalledWith('evt-1');
    expect(onLogin).not.toHaveBeenCalled();
  });

  it('calls onLogin and onDecline with the row id', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole('button', { name: 'Log in' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onLogin).toHaveBeenCalledWith('evt-1');
    expect(onDecline).toHaveBeenCalledWith('evt-1');
  });

  it('marks a processing row busy and disables its actions', () => {
    renderDialog({ rows: [makeRow({ isProcessing: true })] });

    expect(
      screen
        .getByRole('group', { name: 'My Toolset' })
        .getAttribute('aria-busy'),
    ).toBe('true');
    expect(
      screen.getByRole('button', { name: 'Cancel' }).hasAttribute('disabled'),
    ).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Log in' }).hasAttribute('disabled'),
    ).toBe(true);
  });

  it('announces a row error in its always-mounted alert region and retries the login', async () => {
    const user = userEvent.setup();
    const { rerender } = renderDialog();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('');

    rerender(
      <SigninInterruptDialog
        rows={[makeRow({ errorMessage: 'Failed to log in.' })]}
        offlineUsageConsent
        onOfflineUsageConsentChange={onOfflineUsageConsentChange}
        onApiKeyChange={onApiKeyChange}
        onLogin={onLogin}
        onDecline={onDecline}
        onDeclineAll={onDeclineAll}
      />,
    );

    expect(screen.getByRole('alert')).toBe(alert);
    expect(alert.textContent).toContain('Failed to log in.');
    expect(screen.queryByRole('button', { name: 'Log in' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onLogin).toHaveBeenCalledWith('evt-1');
  });

  it('shows the DIAL-native hint and the no-credentials label', () => {
    renderDialog({
      rows: [
        makeRow({ showDialNativeHint: true }),
        makeRow({ id: 'evt-2', requiresNoCredentials: true }),
      ],
    });

    expect(
      screen.getByText(
        "Connect your account for offline access. An administrator must separately approve this application's access.",
      ),
    ).toBeTruthy();
    expect(screen.getByText('No credentials required')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Cancel' })).toHaveLength(1);
  });

  it('cancels a row with its labelled Cancel action and hides the close icon', async () => {
    const user = userEvent.setup();
    renderDialog({ labels: { cancel: 'Abort' } });

    expect(screen.queryByRole('button', { name: /close/i })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Abort' }));

    expect(onDecline).toHaveBeenCalledWith('evt-1');
    expect(onDeclineAll).not.toHaveBeenCalled();
  });

  it('renders Decline all and Log in to … only while more than one row is listed', async () => {
    const user = userEvent.setup();
    const { rerender } = renderDialog();
    expect(screen.queryByRole('button', { name: 'Decline all' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Log in to My Toolset' }),
    ).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Cancel' })).toHaveLength(1);

    rerender(
      <SigninInterruptDialog
        rows={[makeRow(), makeRow({ id: 'evt-2' })]}
        offlineUsageConsent
        onOfflineUsageConsentChange={onOfflineUsageConsentChange}
        onApiKeyChange={onApiKeyChange}
        onLogin={onLogin}
        onDecline={onDecline}
        onDeclineAll={onDeclineAll}
      />,
    );
    // One Cancel per row; the footer adds none.
    expect(screen.getAllByRole('button', { name: 'Cancel' })).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Decline all' }));

    expect(onDeclineAll).toHaveBeenCalledOnce();
  });

  it('logs in to the first idle, submittable row needing credentials from the footer', async () => {
    const user = userEvent.setup();
    renderDialog({
      rows: [
        makeRow({ id: 'evt-1', displayName: 'Busy', isProcessing: true }),
        makeRow({
          id: 'evt-2',
          displayName: 'Free',
          requiresNoCredentials: true,
        }),
        makeRow({ id: 'evt-3', displayName: 'Keyless', canSubmitLogin: false }),
        makeRow({ id: 'evt-4', displayName: 'Jira' }),
      ],
      labels: { logInTo: (name) => `Sign in: ${name}` },
    });

    await user.click(screen.getByRole('button', { name: 'Sign in: Jira' }));

    expect(onLogin).toHaveBeenCalledWith('evt-4');
  });

  it('omits the footer login when no row can be submitted', () => {
    renderDialog({
      rows: [
        makeRow({ canSubmitLogin: false }),
        makeRow({ id: 'evt-2', isProcessing: true }),
      ],
    });

    expect(screen.getByRole('button', { name: 'Decline all' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Log in to/ })).toBeNull();
  });

  it('renders the offline-use consent only when asked and reports changes', async () => {
    const user = userEvent.setup();
    const { rerender } = renderDialog();
    expect(screen.queryByRole('checkbox')).toBeNull();

    rerender(
      <SigninInterruptDialog
        rows={[makeRow()]}
        isOfflineUsageConsentShown
        offlineUsageConsent
        onOfflineUsageConsentChange={onOfflineUsageConsentChange}
        onApiKeyChange={onApiKeyChange}
        onLogin={onLogin}
        onDecline={onDecline}
        onDeclineAll={onDeclineAll}
      />,
    );
    await user.click(
      screen.getByRole('checkbox', { name: 'Allow offline use' }),
    );

    expect(onOfflineUsageConsentChange).toHaveBeenCalledWith(false);
  });

  it('announces the status message in a polite region', () => {
    renderDialog({ statusMessage: 'Login succeeded for My Toolset.' });

    expect(screen.getByRole('status').textContent).toBe(
      'Login succeeded for My Toolset.',
    );
  });

  it('uses host labels, typography classes and color variables', () => {
    renderDialog({
      labels: { title: 'Anmelden', logIn: 'Einloggen' },
      nameClassName: 'dial-h3-text',
      colors: { nameText: 'red', rowHoverBackground: 'blue' },
    });

    expect(screen.getByRole('dialog', { name: 'Anmelden' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Einloggen' })).toBeTruthy();
    const name = screen.getByText('My Toolset');
    expect(name.className).toContain('dial-h3-text');
    expect(name.className).toMatch(/name/);
    // The vars sit on the unnamed content wrapper inside the portalled popup; no semantic query reaches it.
    // eslint-disable-next-line testing-library/no-node-access
    const vars = name.closest<HTMLElement>('[style]');
    expect(vars?.style.getPropertyValue('--cat-signin-name-text')).toBe('red');
    expect(
      vars?.style.getPropertyValue('--cat-signin-row-hover-background'),
    ).toBe('blue');
    expect(screen.getByRole('group', { name: 'My Toolset' }).className).toMatch(
      /row/,
    );
  });

  describe('Log in all', () => {
    const twoRows = [
      makeRow({ id: 'jira-1', displayName: 'Jira' }),
      makeRow({ id: 'docs-1', displayName: 'Docs' }),
    ];
    const onLogInAll = vi.fn();
    const onContinueRun = vi.fn();
    const onStopRun = vi.fn();
    const onRetryReport = vi.fn();
    const run = { isPaused: false, name: 'Jira', position: 1, total: 2 };

    const renderBulk = (props: Partial<SigninInterruptDialogProps> = {}) =>
      renderDialog({
        rows: twoRows,
        onLogInAll,
        onContinueRun,
        onStopRun,
        onRetryReport,
        ...props,
      });

    /* Focus is a document-level fact; no Testing Library query reports it. */
    const focusedElement = (): Element | null =>
      // eslint-disable-next-line testing-library/no-node-access
      document.activeElement;

    const bulkProps = (
      props: Partial<SigninInterruptDialogProps> = {},
    ): SigninInterruptDialogProps => ({
      rows: twoRows,
      offlineUsageConsent: true,
      onOfflineUsageConsentChange,
      onApiKeyChange,
      onLogin,
      onDecline,
      onDeclineAll,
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

    it('offers Log in all instead of Log in to … when it can start', async () => {
      const user = userEvent.setup();
      renderBulk({ canLogInAll: true });

      expect(
        screen.queryByRole('button', { name: 'Log in to Jira' }),
      ).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Log in all' }));

      expect(onLogInAll).toHaveBeenCalledOnce();
    });

    it('keeps Log in to … while Log in all cannot start, and when the host offers no Log in all', () => {
      const { unmount } = renderBulk({ canLogInAll: false });
      expect(screen.queryByRole('button', { name: 'Log in all' })).toBeNull();
      expect(
        screen.getByRole('button', { name: 'Log in to Jira' }),
      ).toBeTruthy();
      unmount();

      renderDialog({ rows: twoRows, canLogInAll: true });
      expect(screen.queryByRole('button', { name: 'Log in all' })).toBeNull();
      expect(
        screen.getByRole('button', { name: 'Log in to Jira' }),
      ).toBeTruthy();
    });

    it('never offers Log in all for a single row', () => {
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
          statusMessage: 'Login succeeded for Jira.',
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
        screen.queryByRole('button', { name: 'Log in to Jira' }),
      ).toBeNull();
      expect(
        screen
          .getAllByRole('button', { name: 'Log in' })
          .every((button) => button.hasAttribute('disabled')),
      ).toBe(true);
      expect(
        screen
          .getAllByRole('button', { name: 'Cancel' })
          .every((button) => !button.hasAttribute('disabled')),
      ).toBe(true);

      await user.click(stop);
      expect(onStopRun).toHaveBeenCalledOnce();
    });

    it('keeps the live region mounted when a run starts', () => {
      const { rerender } = render(
        <SigninInterruptDialog {...bulkProps({ statusMessage: '' })} />,
      );
      const region = screen
        .getAllByRole('status')
        .find((element) => element.textContent === '');

      rerender(<SigninInterruptDialog {...bulkProps({ run })} />);

      expect(region?.isConnected).toBe(true);
      expect(region?.textContent).toBe('Signing in to Jira (1 of 2)');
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

    it('returns focus to an actionable row control after the run ends', async () => {
      const view = await renderThenUpdate({}, { run });
      await waitFor(() =>
        expect(focusedElement()).toBe(
          screen.getByRole('button', { name: 'Stop' }),
        ),
      );

      view.rerender(
        <SigninInterruptDialog {...bulkProps({ rows: [twoRows[1]] })} />,
      );

      await waitFor(() =>
        expect(focusedElement()).toBe(
          screen.getByRole('button', { name: 'Cancel' }),
        ),
      );
    });

    it('locks the offline-use consent during a run', () => {
      renderBulk({ run, isOfflineUsageConsentShown: true });

      expect(
        screen
          .getByRole('checkbox', { name: 'Allow offline use' })
          .hasAttribute('disabled'),
      ).toBe(true);
    });

    it('focuses the requested API key field', async () => {
      const rows = [
        makeRow({ id: 'jira-1', displayName: 'Jira' }),
        makeRow({
          id: 'key-1',
          displayName: 'Keys',
          requiresApiKey: true,
          canSubmitLogin: false,
        }),
      ];
      await renderThenUpdate(
        { rows },
        {
          rows: rows.map((row) =>
            row.id === 'key-1'
              ? { ...row, errorMessage: 'Enter the API key' }
              : row,
          ),
          apiKeyFocusRequest: { rowId: 'key-1', requestId: 1 },
        },
      );

      await waitFor(() =>
        expect(focusedElement()).toBe(screen.getByLabelText('API key')),
      );
    });

    it('offers a report retry on a row whose login succeeded', async () => {
      const user = userEvent.setup();
      renderBulk({
        rows: [
          makeRow({
            id: 'jira-1',
            displayName: 'Jira',
            isReportRetry: true,
            errorMessage: 'Not confirmed',
          }),
          twoRows[1],
        ],
      });

      await user.click(
        screen.getByRole('button', { name: 'Retry confirmation' }),
      );

      expect(onRetryReport).toHaveBeenCalledWith('jira-1');
      expect(onLogin).not.toHaveBeenCalled();
    });

    it('uses host labels for the run controls', () => {
      renderBulk({
        run: { ...run, isPaused: true },
        labels: {
          queueProgress: (name, position, total) =>
            `${name}: ${position}/${total}`,
          continueWith: (name) => `Weiter mit ${name}`,
          stopQueue: 'Anhalten',
        },
      });

      expect(
        screen.getByRole('button', { name: 'Weiter mit Jira' }),
      ).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Anhalten' })).toBeTruthy();
      expect(
        screen
          .getAllByRole('status')
          .some((region) => region.textContent === 'Jira: 1/2'),
      ).toBe(true);
    });
  });
});
