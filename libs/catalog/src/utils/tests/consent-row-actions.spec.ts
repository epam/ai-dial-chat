import { describe, expect, it, vi } from 'vitest';
import {
  ResourceConsentOrigin,
  type SigninConsentRow,
} from '../../models/signin-interrupt-dialog';
import { getConsentRowActions } from '../consent-row-actions';
import { resolveSigninInterruptLabels } from '../signin-interrupt';

const row: SigninConsentRow = {
  id: 'applications/b/app',
  displayName: 'Application',
  applicationId: 'applications/b/app',
  origin: ResourceConsentOrigin.Own,
  isReadOnly: false,
  hasAdminRights: false,
  isLoading: false,
  isProcessing: false,
  isReportRetry: false,
};
const labels = resolveSigninInterruptLabels();

describe('getConsentRowActions', () => {
  it('uses the supplied labels, typography and callbacks', () => {
    const onAllowConsent = vi.fn();
    const onRefuseConsent = vi.fn();
    const [refuse, allow] = getConsentRowActions(row, labels, {
      onAllowConsent,
      onRefuseConsent,
      textClassName: 'consent-actions',
    });
    expect(refuse.label).toBe(labels.refuse);
    expect(allow.label).toBe(labels.allow);
    expect(refuse.textClassName).toBe('consent-actions');
    expect(allow.textClassName).toBe('consent-actions');
    expect(refuse.disabled).toBe(false);
    expect(allow.disabled).toBe(false);
    refuse.onClick?.(undefined as never);
    allow.onClick?.(undefined as never);
    expect(onRefuseConsent).toHaveBeenCalledWith(row.id);
    expect(onAllowConsent).toHaveBeenCalledWith(row.id);
  });

  it.each([{ isLoading: true }, { loadErrorMessage: 'Load failed' }])(
    'keeps refusal available while disabling Allow during %s',
    (state) => {
      const [refuse, allow] = getConsentRowActions(
        { ...row, ...state },
        labels,
        { onAllowConsent: vi.fn(), onRefuseConsent: vi.fn() },
      );
      expect(refuse.disabled).toBe(false);
      expect(allow.disabled).toBe(true);
    },
  );

  it('retries only the report and never allows changing the decision', () => {
    const onAllowConsent = vi.fn();
    const onRetryConsentReport = vi.fn();
    const [refuse, retry] = getConsentRowActions(
      { ...row, isReportRetry: true },
      labels,
      { onAllowConsent, onRefuseConsent: vi.fn(), onRetryConsentReport },
    );
    expect(refuse.disabled).toBe(true);
    expect(retry.disabled).toBe(false);
    expect(retry.label).toBe(labels.retry);
    retry.onClick?.(undefined as never);
    expect(onRetryConsentReport).toHaveBeenCalledWith(row.id);
    expect(onAllowConsent).not.toHaveBeenCalled();
  });

  it('disables actions without their handlers or during processing', () => {
    expect(
      getConsentRowActions(row, labels, {}).every((action) => action.disabled),
    ).toBe(true);
    expect(
      getConsentRowActions({ ...row, isProcessing: true }, labels, {
        onAllowConsent: vi.fn(),
        onRefuseConsent: vi.fn(),
      }).every((action) => action.disabled),
    ).toBe(true);
    expect(
      getConsentRowActions({ ...row, isReportRetry: true }, labels, {})[1]
        .disabled,
    ).toBe(true);
  });
});
