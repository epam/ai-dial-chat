import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DETAILS_PADDING_INLINE_CLASS } from '../../../constants/catalog-layout';
import type {
  ApplicationCredential,
  ApplicationCredentialsProps,
} from '../../../models/application-credentials';
import {
  CredentialStatus,
  ToolsetAuthenticationType,
} from '../../../types/toolset-auth';
import { ApplicationCredentials } from '../ApplicationCredentials';

const service: ApplicationCredential = {
  id: 'finance',
  name: 'Finance',
  authenticationType: ToolsetAuthenticationType.ApiKey,
  status: CredentialStatus.SignedOut,
  canLogout: true,
  canConsentToOfflineUsage: true,
};
/* The kit shimmer marks the loading region `aria-busy`; it has no role or text of its own. */
const getBusyRegions = () => document.querySelectorAll('[aria-busy="true"]'); // eslint-disable-line testing-library/no-node-access

const props = (): ApplicationCredentialsProps => ({
  services: [service],
  onRetry: vi.fn(),
  onLogin: vi.fn().mockResolvedValue(true),
  onLogout: vi.fn().mockResolvedValue(undefined),
});

describe('ApplicationCredentials', () => {
  describe('initial metadata loading', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('reserves space with the row skeleton under its title from the first render, announcing nothing and drawing no spinner during the delay', () => {
      render(<ApplicationCredentials {...props()} services={[]} isLoading />);

      expect(getBusyRegions()).toHaveLength(1);
      expect(screen.getByRole('heading', { name: 'Credentials' })).toBeTruthy();
      expect(
        screen.getAllByRole('status').map((region) => region.textContent),
      ).not.toContain('Loading credentials');
      expect(
        screen.queryByRole('img', { name: 'Loading credentials' }),
      ).toBeNull();
      expect(screen.queryByText('Loading credentials')).toBeNull();
    });

    it('mirrors one service row under the real title once the skeleton is drawn', () => {
      render(<ApplicationCredentials {...props()} services={[]} isLoading />);
      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

      expect(
        screen.getByRole('heading', { level: 2, name: 'Credentials' }),
      ).toBeTruthy();
      expect(getBusyRegions()).toHaveLength(1);
      expect(screen.queryByRole('group')).toBeNull();
    });

    it('announces localized loading only after the skeleton delay using the same live region', () => {
      render(
        <ApplicationCredentials
          {...props()}
          services={[]}
          isLoading
          texts={{ loading: 'Chargement des identifiants' }}
        />,
      );
      const region = screen.getAllByRole('status')[0];
      expect(region.textContent).toBe('');

      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
      expect(screen.getByText('Chargement des identifiants')).toBe(region);
      expect(
        screen.queryByRole('img', { name: 'Chargement des identifiants' }),
      ).toBeNull();
    });

    it('crossfades the skeleton into the service forms, hiding the leaving copy of the title', () => {
      const options = props();
      const { rerender } = render(
        <ApplicationCredentials {...options} services={[]} isLoading />,
      );
      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
      rerender(<ApplicationCredentials {...options} />);
      act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));

      /* Both are mounted while the skeleton fades out over the forms. */
      expect(screen.getByRole('group', { name: 'Finance' })).toBeTruthy();
      expect(getBusyRegions()).toHaveLength(1);
      expect(
        screen.getAllByRole('heading', { name: 'Credentials' }),
      ).toHaveLength(1);

      act(() => vi.advanceTimersByTime(SKELETON_REVEAL_DURATION_MS));
      expect(getBusyRegions()).toHaveLength(0);
      expect(screen.getByRole('group', { name: 'Finance' })).toBeTruthy();
    });

    it('removes the skeleton at once when an agent has no credentials to show', () => {
      const options = props();
      const { rerender } = render(
        <ApplicationCredentials {...options} services={[]} isLoading />,
      );
      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
      rerender(<ApplicationCredentials {...options} services={[]} />);
      act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));

      expect(getBusyRegions()).toHaveLength(0);
      expect(screen.queryByRole('heading', { name: 'Credentials' })).toBeNull();
      expect(screen.getAllByRole('status')[0].textContent).toBe('');
    });

    it('reveals metadata that arrives quickly without a loading announcement', () => {
      const options = props();
      const { rerender } = render(
        <ApplicationCredentials {...options} services={[]} isLoading />,
      );
      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS - 1));
      rerender(<ApplicationCredentials {...options} />);

      expect(screen.queryByText('Loading credentials')).toBeNull();
      expect(screen.getByRole('group', { name: 'Finance' })).toBeTruthy();
    });

    it('keeps a shown skeleton for its minimum duration before revealing the service forms', () => {
      const options = props();
      const { rerender } = render(
        <ApplicationCredentials {...options} services={[]} isLoading />,
      );
      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
      rerender(<ApplicationCredentials {...options} />);

      act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1));
      expect(screen.queryByRole('group', { name: 'Finance' })).toBeNull();
      expect(screen.getByText('Loading credentials')).toBeTruthy();
      act(() => vi.advanceTimersByTime(1));
      expect(screen.getByRole('group', { name: 'Finance' })).toBeTruthy();
      expect(screen.queryByText('Loading credentials')).toBeNull();
    });

    it('defers a load error until the minimum skeleton duration ends', () => {
      const options = props();
      const { rerender } = render(
        <ApplicationCredentials {...options} services={[]} isLoading />,
      );
      const region = screen.getAllByRole('status')[0];
      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
      rerender(<ApplicationCredentials {...options} services={[]} hasError />);

      expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
      expect(region.textContent).toBe('Loading credentials');
      act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
      expect(region.textContent).toBe('Unable to load credentials');
      expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    });

    it('defers the explicit empty state until the minimum skeleton duration ends', () => {
      const options = props();
      const { rerender } = render(
        <ApplicationCredentials
          {...options}
          services={[]}
          isLoading
          showEmptyState
        />,
      );
      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
      rerender(
        <ApplicationCredentials {...options} services={[]} showEmptyState />,
      );

      expect(screen.queryByText('No credentials required')).toBeNull();
      act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
      expect(screen.getAllByRole('status')[0].textContent).toBe(
        'No credentials required',
      );
      expect(screen.queryByText('Loading credentials')).toBeNull();
    });

    it('keeps loaded service controls mounted and usable during a background refresh', () => {
      const options = props();
      const { rerender } = render(<ApplicationCredentials {...options} />);
      const input = screen.getByLabelText('API key');
      const addButton = screen.getByRole('button', { name: 'Add' });
      rerender(<ApplicationCredentials {...options} isLoading />);
      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

      expect(screen.getByLabelText('API key')).toBe(input);
      expect(screen.getByRole('button', { name: 'Add' })).toBe(addButton);
      expect(addButton).toHaveProperty('disabled', false);
      expect(screen.queryByText('Loading credentials')).toBeNull();
    });
  });

  it('uses the toolset API-key Add action, validates empty input, and submits unchecked consent by default', async () => {
    const user = userEvent.setup();
    const options = props();
    render(<ApplicationCredentials {...options} />);
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByText('API key is required.')).toBeTruthy();
    expect(options.onLogin).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('API key'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(options.onLogin).toHaveBeenCalledWith('finance', {
      apiKey: 'secret',
      offlineUsageConsent: false,
    });
    expect(screen.getByLabelText('API key')).toHaveProperty('value', '');
  });

  it('keeps cancelled and failed drafts, displays the supplied error, and allows retry', async () => {
    const user = userEvent.setup();
    const options = props();
    vi.mocked(options.onLogin)
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error('Access denied'));
    render(<ApplicationCredentials {...options} />);
    const input = screen.getByLabelText('API key');
    await user.type(input, 'secret');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(input).toHaveProperty('value', 'secret');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByText('Access denied')).toBeTruthy();
    expect(input).toHaveProperty('value', 'secret');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.queryByText('Access denied')).toBeNull();
  });

  it('requires confirmation to delete a configured key and supports cancelling removal', async () => {
    const user = userEvent.setup();
    const options = props();
    render(
      <ApplicationCredentials
        {...options}
        services={[{ ...service, status: CredentialStatus.SignedIn }]}
      />,
    );
    expect(screen.getByText('Key has been configured')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(options.onLogout).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(options.onLogout).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const confirm = screen
      .getAllByRole('button', { name: 'Delete' })
      .find((button) => !button.hasAttribute('disabled'));
    if (!confirm) throw new Error('Missing delete confirmation');
    await user.click(confirm);
    expect(options.onLogout).toHaveBeenCalledWith('finance');
  });

  it('keeps other service drafts and actions available while one redirect login is pending', async () => {
    const user = userEvent.setup();
    let resolveLogin!: (success: boolean) => void;
    const options = props();
    vi.mocked(options.onLogin).mockReturnValue(
      new Promise((resolve) => {
        resolveLogin = resolve;
      }),
    );
    render(
      <ApplicationCredentials
        {...options}
        services={[
          service,
          {
            ...service,
            id: 'git',
            name: 'Git',
            authenticationType: ToolsetAuthenticationType.OAuth,
          },
        ]}
      />,
    );
    await user.type(screen.getByLabelText('API key'), 'draft');
    const git = within(screen.getByRole('group', { name: 'Git' }));
    await user.click(git.getByRole('button', { name: 'Log in' }));
    expect(git.getByRole('button', { name: 'Log in' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(git.getByRole('checkbox')).toHaveProperty('disabled', true);
    expect(screen.getByLabelText('API key')).toHaveProperty('value', 'draft');
    expect(screen.getByRole('button', { name: 'Add' })).toHaveProperty(
      'disabled',
      false,
    );
    await act(async () => resolveLogin(false));
  });

  it('renders shared credentials as informational and never offers removal for a non-removable connection', () => {
    render(
      <ApplicationCredentials
        {...props()}
        services={[
          { ...service, hasSharedCredentials: true },
          {
            ...service,
            id: 'native',
            name: 'Native',
            authenticationType: ToolsetAuthenticationType.OAuth,
            status: CredentialStatus.SignedIn,
            canLogout: false,
            canConsentToOfflineUsage: false,
          },
        ]}
      />,
    );
    expect(
      screen.getByText('Shared credentials are available for this service.'),
    ).toBeTruthy();
    const native = within(screen.getByRole('group', { name: 'Native' }));
    expect(native.queryByRole('button')).toBeNull();
    expect(native.getByRole('status').textContent).toBe('Signed in');
  });

  it('takes its inline padding from the details panel variable when loaded, loading and failed', () => {
    const { rerender } = render(<ApplicationCredentials {...props()} />);
    const section = screen.getByRole('region', { name: 'Credentials' });
    expect(section.className).toContain(DETAILS_PADDING_INLINE_CLASS);
    expect(section.classList).not.toContain('px-6');

    rerender(<ApplicationCredentials {...props()} services={[]} isLoading />);
    const heading = screen.getByRole('heading', { name: 'Credentials' });
    // The skeleton box has no role or name of its own; its padding is a class.
    // eslint-disable-next-line testing-library/no-node-access
    const skeletonBox = heading.parentElement;
    expect(skeletonBox?.className).toContain(DETAILS_PADDING_INLINE_CLASS);

    rerender(<ApplicationCredentials {...props()} services={[]} hasError />);
    const retry = screen.getByRole('button', { name: 'Retry' });
    // The error box has no role or name of its own; its padding is a class.
    // eslint-disable-next-line testing-library/no-node-access
    const errorBox = retry.parentElement;
    expect(errorBox?.className).toContain(DETAILS_PADDING_INLINE_CLASS);
  });

  it('announces a load failure through the status region mounted while loading', () => {
    const { rerender } = render(
      <ApplicationCredentials {...props()} services={[]} isLoading />,
    );
    const region = screen
      .getAllByRole('status')
      .find((node) => node.textContent === '');
    expect(region).toBeTruthy();
    rerender(<ApplicationCredentials {...props()} services={[]} hasError />);
    expect(region?.isConnected).toBe(true);
    expect(region?.textContent).toBe('Unable to load credentials');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('announces a failed removal through an alert region mounted with the confirmation', async () => {
    const user = userEvent.setup();
    const options = props();
    vi.mocked(options.onLogout).mockRejectedValueOnce(
      new Error('Removal failed'),
    );
    render(
      <ApplicationCredentials
        {...options}
        services={[{ ...service, status: CredentialStatus.SignedIn }]}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const regions = screen.getAllByRole('alert');
    regions.forEach((region) => expect(region.textContent).toBe(''));
    const confirm = screen
      .getAllByRole('button', { name: 'Delete' })
      .find((button) => !button.hasAttribute('disabled'));
    if (!confirm) throw new Error('Missing delete confirmation');
    await user.click(confirm);
    expect(
      regions.some((region) => region.textContent === 'Removal failed'),
    ).toBe(true);
  });
});
