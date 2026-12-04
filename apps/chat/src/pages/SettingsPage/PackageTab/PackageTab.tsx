import {
  mapUserBudgetToPackageCard,
  normalizeDeploymentId,
  PackageCardState,
  PackageCardStatus,
  projectMonthSpend,
  type PackageCardData,
} from '@epam/ai-dial-chat-hooks';
import { formatCost, pickAvatarColor } from '@epam/ai-dial-chat-shared';
import {
  PackageSelector,
  PackageStatus,
  type PackageCardItem,
  type PackageSelectorLabels,
} from '@epam/ai-dial-settings-panel';
import { memo, useCallback, useMemo, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SettingsI18nKeys,
  UsageI18nKeys,
} from '../../../constants/translation-keys';
import { useDeployments } from '../../../context/DeploymentsContext';
import { useUserBudgetsContext } from '../../../context/UserBudgetsContext';
import { useLanguage } from '../../../hooks/language/useLanguage';
import { resolveLocalizedText } from '../../../utils/locale';

interface Props {
  /** The `budget` id of the drafted pick, or `null` when none is picked. */
  value: string | null;
  /** Called with the `budget` id of the card the user picks. */
  onChange: (budget: string) => void;
}

const STATUS_BY_CARD_STATUS: Record<PackageCardStatus, PackageStatus> = {
  [PackageCardStatus.WithinLimits]: PackageStatus.WithinLimits,
  [PackageCardStatus.RunningLow]: PackageStatus.RunningLow,
  [PackageCardStatus.LimitReached]: PackageStatus.LimitReached,
};

/**
 * The Package tab: one selectable card per DIAL Core package the user holds. The pick is a draft owned by
 * the caller; saving it is the Settings dialog's job.
 */
const PackageTab: FC<Props> = ({ value, onChange }) => {
  const { t } = useTranslation() as {
    t: (key: string, params?: Record<string, unknown>) => string;
  };
  const { budgets } = useUserBudgetsContext();
  const { language: activeLocale } = useLanguage();
  const { items: deploymentItems } = useDeployments();

  const resolveModelName = useMemo(() => {
    const names = new Map(
      deploymentItems.map((item) => [
        normalizeDeploymentId(item.id),
        resolveLocalizedText(item.displayName, activeLocale) || item.id,
      ]),
    );
    return (deploymentId: string) =>
      names.get(normalizeDeploymentId(deploymentId)) ?? deploymentId;
  }, [deploymentItems, activeLocale]);

  const items = useMemo((): PackageCardItem[] => {
    const now = new Date();
    const dateFormat = new Intl.DateTimeFormat(activeLocale, {
      month: 'short',
      day: 'numeric',
    });
    const formatResetDate = (date: Date) => dateFormat.format(date);

    return budgets.map((budget): PackageCardItem => {
      const card: PackageCardData = mapUserBudgetToPackageCard(budget, {
        formatResetDate,
      });
      const base = {
        id: card.id,
        title: card.title,
        subtitle: card.subtitle,
        iconTint: pickAvatarColor(card.id),
        isPerModel: card.isPerModel,
      };

      if (card.state === PackageCardState.NoSpend) {
        return { ...base, hasNoSpend: true };
      }

      const resetLabel =
        card.resetDateLabel === undefined
          ? undefined
          : t(SettingsI18nKeys.PackagesResets, { date: card.resetDateLabel });
      const sliceLines = card.slices.map((slice) => {
        const model = resolveModelName(slice.id);
        if (slice.totalLabel === undefined) {
          return t(SettingsI18nKeys.PackagesSliceLineUnlimited, {
            model,
            used: slice.usedLabel,
          });
        }
        return t(SettingsI18nKeys.PackagesSliceLine, {
          model,
          used: slice.usedLabel,
          total: slice.totalLabel,
        });
      });

      if (card.state === PackageCardState.Unlimited) {
        return {
          ...base,
          amountLabel: card.usedLabel,
          amountCaption: t(SettingsI18nKeys.PackagesSpentThisMonth),
          resetLabel,
          sliceLines,
        };
      }

      const projected =
        card.monthWindow === undefined || card.resetDateLabel === undefined
          ? undefined
          : projectMonthSpend(card.monthWindow, now);
      const percent = card.percent ?? 0;

      return {
        ...base,
        amountLabel: card.usedLabel,
        amountCaption: t(SettingsI18nKeys.PackagesUsedOfTotal, {
          total: card.totalLabel,
        }),
        percentLabel: t(UsageI18nKeys.UsedPercentLabel, { percent }),
        progress: {
          fillPercent: card.fillPercent ?? 0,
          valueText: t(SettingsI18nKeys.PackagesProgressLabel, {
            used: card.usedLabel,
            total: card.totalLabel,
            percent,
          }),
        },
        status: STATUS_BY_CARD_STATUS[card.status],
        onPaceLabel:
          projected === undefined
            ? undefined
            : t(SettingsI18nKeys.PackagesOnPace, {
                amount: formatCost(projected),
                date: card.resetDateLabel,
              }),
        resetLabel,
        sliceLines,
      };
    });
  }, [budgets, activeLocale, resolveModelName, t]);

  const labels = useMemo(
    (): PackageSelectorLabels => ({
      listLabel: t(SettingsI18nKeys.PackagesListLabel),
      perModelInfo: t(SettingsI18nKeys.PackagesPerModelInfo),
      perModel: t(SettingsI18nKeys.PackagesPerModel),
      noSpend: t(SettingsI18nKeys.PackagesNoSpendPerModel),
    }),
    [t],
  );

  const handleChange = useCallback(
    (budget: string) => onChange(budget),
    [onChange],
  );

  return (
    <PackageSelector
      items={items}
      value={value}
      onChange={handleChange}
      labels={labels}
    />
  );
};

export default memo(PackageTab);
