import { SKELETON_DELAY_MS } from '@epam/ai-dial-ui-kit';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  advancePastSkeletonDelay,
  advancePastSkeletonMinDuration,
  advanceSkeletonTime,
  expectFastLoadWithoutSkeleton,
  queryBusyRegion,
} from '../../../../../../tools/testing/skeleton.mjs';
import type { SigninConsentRow as ConsentRow } from '../../../models/signin-interrupt-dialog';
import { SigninConsentRow } from '../SigninConsentRow';

const row: ConsentRow = {
  id: 'applications/public/research__1.0',
  displayName: 'Research assistant',
  isLoading: false,
  isProcessing: false,
  isReportRetry: false,
};
const renderRow = (overrides: Partial<ConsentRow> = {}) => {
  const callbacks = {
    onAllowConsent: vi.fn(),
    onRefuseConsent: vi.fn(),
    onRetryConsentLoad: vi.fn(),
    onRetryConsentReport: vi.fn(),
  };
  return {
    ...render(
      <SigninConsentRow row={{ ...row, ...overrides }} {...callbacks} />,
    ),
    callbacks,
  };
};

describe('SigninConsentRow', () => {
  afterEach(() => vi.useRealTimers());

  it('shows the avatar name and permissions inside the card without a resource path or origin', () => {
    renderRow();
    const group = screen.getByRole('group', { name: row.displayName });
    expect(within(group).getByText(row.displayName)).toBeTruthy();
    expect(within(group).queryByText(row.id)).toBeNull();
    expect(within(group).queryByText('Your application')).toBeNull();
    expect(within(group).getByRole('separator')).toBeTruthy();
    expect(
      within(group).getByText(
        'The application will have access to your AI Factory Files, including:',
      ),
    ).toBeTruthy();
    const permissions = within(within(group).getByRole('list')).getAllByRole(
      'listitem',
    );
    expect(permissions).toHaveLength(2);
    expect(permissions[0].textContent).toBe('Files within the project');
    expect(permissions[1].textContent).toBe(
      'Files uploaded or generated in chats outside of this project',
    );
  });

  it('omits the former generic access and administrator-rights descriptions', () => {
    renderRow();
    expect(
      screen.queryByText('Access to all your data in DIAL with your rights'),
    ).toBeNull();
    expect(screen.queryByText('Read only')).toBeNull();
    expect(screen.queryByText('Including administrator rights')).toBeNull();
    expect(screen.getByRole('paragraph').textContent).toBe(
      'The application will have access to your AI Factory Files, including:',
    );
    expect(screen.getByRole('button', { name: 'Allow' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Decline' })).toBeTruthy();
  });

  it('allows or refuses the displayed application', () => {
    const { callbacks } = renderRow();
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(callbacks.onAllowConsent).toHaveBeenCalledWith(row.id);
    expect(callbacks.onRefuseConsent).toHaveBeenCalledWith(row.id);
  });

  it('keeps refusal available during a load and retries only the failed read', () => {
    const { callbacks } = renderRow({
      loadErrorMessage: 'Access details failed',
    });
    expect(screen.getAllByText('Access details failed').length).toBeGreaterThan(
      0,
    );
    expect(
      screen.getByRole('button', { name: 'Allow' }).hasAttribute('disabled'),
    ).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Decline' }).hasAttribute('disabled'),
    ).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(callbacks.onRetryConsentLoad).toHaveBeenCalledWith(row.id);
    expect(callbacks.onRetryConsentReport).not.toHaveBeenCalled();
  });

  it('retries only the decision report and cannot reverse that decision', () => {
    const { callbacks } = renderRow({
      isReportRetry: true,
      errorMessage: 'Confirmation failed',
    });
    expect(screen.getAllByText('Confirmation failed').length).toBeGreaterThan(
      0,
    );
    expect(
      screen.getByRole('button', { name: 'Decline' }).hasAttribute('disabled'),
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(callbacks.onRetryConsentReport).toHaveBeenCalledWith(row.id);
    expect(callbacks.onAllowConsent).not.toHaveBeenCalled();
  });

  it('marks a processing row busy and disables all its actions', () => {
    renderRow({ isProcessing: true });
    expect(
      screen
        .getByRole('group', { name: row.displayName })
        .getAttribute('aria-busy'),
    ).toBe('true');
    screen
      .getAllByRole('button')
      .forEach((button) => expect(button.hasAttribute('disabled')).toBe(true));
  });

  it('keeps identity and refusal real without a placeholder while consent loads', () => {
    renderRow({ isLoading: true });
    expect(screen.getByText(row.displayName)).toBeTruthy();
    expect(screen.getByText('Files within the project')).toBeTruthy();
    expect(
      screen.getByText(
        'Files uploaded or generated in chats outside of this project',
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Decline' }).hasAttribute('disabled'),
    ).toBe(false);
    expect(
      screen.getByRole('button', { name: 'Allow' }).hasAttribute('disabled'),
    ).toBe(true);
    expect(
      screen.queryByText('Access to all your data in DIAL with your rights'),
    ).toBeNull();
    expect(queryBusyRegion()).toBeNull();
  });

  it('announces a slow consent check without reserving space before or after loading', () => {
    vi.useFakeTimers();
    const { rerender, callbacks } = renderRow({ isLoading: true });
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('');
    expect(queryBusyRegion()).toBeNull();
    advancePastSkeletonDelay();
    expect(screen.getByRole('status')).toBe(status);
    expect(status.textContent).toBe(
      `Loading access details for ${row.displayName}`,
    );
    expect(queryBusyRegion()).toBeNull();
    rerender(<SigninConsentRow row={row} {...callbacks} />);
    expect(status.textContent).toBe('');
    expect(queryBusyRegion()).toBeNull();
    advancePastSkeletonMinDuration();
    expect(queryBusyRegion()).toBeNull();
    expect(screen.getByRole('paragraph').textContent).toBe(
      'The application will have access to your AI Factory Files, including:',
    );
    expect(
      screen.getByRole('button', { name: 'Allow' }).hasAttribute('disabled'),
    ).toBe(false);
  });

  it('shows a load failure and retry immediately after the consent check ends', () => {
    vi.useFakeTimers();
    const { rerender } = renderRow({ isLoading: true });
    advancePastSkeletonDelay();
    rerender(
      <SigninConsentRow
        row={{ ...row, loadErrorMessage: 'Access details failed' }}
        onRetryConsentLoad={vi.fn()}
      />,
    );
    expect(screen.getByRole('status').textContent).toBe(
      'Access details failed',
    );
    expect(screen.getAllByText('Access details failed').length).toBeGreaterThan(
      0,
    );
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    expect(queryBusyRegion()).toBeNull();
  });

  it.each([false, true])(
    'restarts the announcement delay after an immediate retry, slow retry=%s',
    (isSlowRetry) => {
      vi.useFakeTimers();
      const { rerender, callbacks } = renderRow({ isLoading: true });
      const status = screen.getByRole('status');
      const loadingLabel = `Loading access details for ${row.displayName}`;
      advancePastSkeletonDelay();
      expect(status.textContent).toBe(loadingLabel);
      rerender(
        <SigninConsentRow
          row={{ ...row, loadErrorMessage: 'Access details failed' }}
          {...callbacks}
        />,
      );
      expect(status.textContent).toBe('Access details failed');
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      expect(callbacks.onRetryConsentLoad).toHaveBeenCalledWith(row.id);
      rerender(
        <SigninConsentRow row={{ ...row, isLoading: true }} {...callbacks} />,
      );
      expect(status.textContent).toBe('');
      if (isSlowRetry) {
        advanceSkeletonTime(SKELETON_DELAY_MS - 1);
        expect(status.textContent).toBe('');
        advanceSkeletonTime(1);
        expect(status.textContent).toBe(loadingLabel);
      } else {
        advanceSkeletonTime(SKELETON_DELAY_MS / 2);
        expect(status.textContent).toBe('');
      }
      rerender(<SigninConsentRow row={row} {...callbacks} />);
      expect(status.textContent).toBe('');
      advancePastSkeletonDelay();
      expect(status.textContent).toBe('');
      expect(queryBusyRegion()).toBeNull();
    },
  );

  it('does not draw or announce a skeleton for a fast load', () => {
    vi.useFakeTimers();
    expectFastLoadWithoutSkeleton({
      renderLoading: () =>
        render(<SigninConsentRow row={{ ...row, isLoading: true }} />),
      settle: ({ rerender }) => rerender(<SigninConsentRow row={row} />),
      loadingLabel: `Loading access details for ${row.displayName}`,
      querySettled: () => screen.queryByRole('button', { name: 'Allow' }),
    });
    expect(screen.getByRole('paragraph').textContent).toBe(
      'The application will have access to your AI Factory Files, including:',
    );
    expect(screen.queryByText('Including administrator rights')).toBeNull();
  });

  it('supports translated labels, typography overrides and RTL actions', () => {
    const onAllowConsent = vi.fn();
    render(
      <div dir="rtl">
        <SigninConsentRow
          row={row}
          labels={{
            allow: 'السماح',
            refuse: 'رفض',
            permissionsDescription: 'سيتمكن التطبيق من الوصول إلى:',
            projectFilesPermission: 'ملفات المشروع',
            personalChatFilesPermission: 'ملفات المحادثات الشخصية',
          }}
          onAllowConsent={onAllowConsent}
          onRefuseConsent={vi.fn()}
          nameClassName="host-name"
          hintClassName="host-hint"
          consentPermissionClassName="host-permission"
        />
      </div>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'السماح' }));
    expect(onAllowConsent).toHaveBeenCalledWith(row.id);
    expect(screen.getByRole('button', { name: 'رفض' })).toBeTruthy();
    expect(
      screen
        .getByText('سيتمكن التطبيق من الوصول إلى:')
        .classList.contains('host-hint'),
    ).toBe(true);
    expect(screen.getByText('ملفات المشروع')).toBeTruthy();
    expect(screen.getByText('ملفات المحادثات الشخصية')).toBeTruthy();
    screen
      .getAllByRole('listitem')
      .forEach((item) =>
        expect(item.classList.contains('host-permission')).toBe(true),
      );
    expect(
      screen.getByText(row.displayName).classList.contains('host-name'),
    ).toBe(true);
  });
});
