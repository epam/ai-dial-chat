import { UsageLimitBannerView } from '@epam/ai-dial-conversation-input';
import { LiveRegion } from '@epam/ai-dial-ui-kit';
import { type FC, memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppConfig } from '../../context/AppConfigContext';
import { useUserBudgetsContext } from '../../context/UserBudgetsContext';
import { useLanguage } from '../../hooks/language/useLanguage';
import { useUsageLimitBanner } from '../../hooks/usage/useUsageLimitBanner';

interface Props {
  /** ID of the currently selected deployment. */
  deploymentId: string | undefined;
  /** Whether the selected deployment is currently generating a response. */
  isGenerationInProgress?: boolean;
}

const UsageLimitBanner: FC<Props> = ({
  deploymentId,
  isGenerationInProgress = false,
}) => {
  /* Widened to the plain key/params signature the hook's `t` takes,
     matching `UsageLimitsControl`'s own cast. */
  const { t } = useTranslation() as {
    t: (key: string, params?: Record<string, unknown>) => string;
  };
  const { language: activeLocale } = useLanguage();
  const {
    config: { usageLimitsWarningThresholdPercent, spendingLimitsMode },
  } = useAppConfig();

  const { budgets, selectedBudget, budgetMandatory, isAssignmentsPending } =
    useUserBudgetsContext();
  /* No package input while the assignments are pending: the Chats budget is not known yet, so a missing pick must not be reported. */
  const packageBanner = useMemo(
    () =>
      isAssignmentsPending
        ? undefined
        : { budgets, selectedBudget, budgetMandatory },
    [isAssignmentsPending, budgets, selectedBudget, budgetMandatory],
  );

  const { banner } = useUsageLimitBanner({
    deploymentId,
    isGenerationInProgress,
    warningThresholdPercent: usageLimitsWarningThresholdPercent,
    activeLocale,
    t,
    spendingLimitsMode,
    packageBanner,
  });

  /* Always mounted, so a banner that appears after streaming is announced; empty, it takes no space. */
  return (
    <LiveRegion>
      {banner != null && (
        <UsageLimitBannerView
          {...banner}
          isLiveRegion={false}
          className="mb-2"
        />
      )}
    </LiveRegion>
  );
};

export default memo(UsageLimitBanner);
