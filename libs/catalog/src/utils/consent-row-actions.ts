import {
  ButtonAppearance,
  type ButtonProps,
  ButtonVariant,
} from '@epam/ai-dial-ui-kit';
import type {
  SigninConsentRow,
  SigninInterruptDialogProps,
} from '../models/signin-interrupt-dialog';
import type { ResolvedSigninInterruptLabels } from './signin-interrupt';

interface ConsentRowActionHandlers extends Pick<
  SigninInterruptDialogProps,
  'onAllowConsent' | 'onRefuseConsent' | 'onRetryConsentReport'
> {
  textClassName?: string;
}

/** Allow, refusal and report-retry actions shared by consent layouts. */
export const getConsentRowActions = (
  row: SigninConsentRow,
  labels: Pick<ResolvedSigninInterruptLabels, 'refuse' | 'allow' | 'retry'>,
  handlers: ConsentRowActionHandlers,
): ButtonProps[] => [
  {
    label: labels.refuse,
    variant: ButtonVariant.Neutral,
    appearance: ButtonAppearance.Outlined,
    disabled:
      row.isProcessing || row.isReportRetry || !handlers.onRefuseConsent,
    onClick: () => handlers.onRefuseConsent?.(row.id),
    textClassName: handlers.textClassName,
  },
  {
    label: row.isReportRetry ? labels.retry : labels.allow,
    variant: ButtonVariant.Primary,
    disabled:
      row.isProcessing ||
      (row.isReportRetry
        ? !handlers.onRetryConsentReport
        : row.isLoading || !!row.loadErrorMessage || !handlers.onAllowConsent),
    onClick: () =>
      row.isReportRetry
        ? handlers.onRetryConsentReport?.(row.id)
        : handlers.onAllowConsent?.(row.id),
    textClassName: handlers.textClassName,
  },
];
