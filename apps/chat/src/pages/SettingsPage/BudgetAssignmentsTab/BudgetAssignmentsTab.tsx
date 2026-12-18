import {
  formatUsageResetDate,
  mapUserBudgetToPackageCard,
  PackageCardState,
  projectMonthSpend,
  type PackageCardData,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import { mapBudgetsToOptions } from '@epam/ai-dial-chat-hooks/usage-limits';
import { formatCost, pickAvatarColor } from '@epam/ai-dial-chat-shared';
import {
  BudgetAssignments,
  BudgetCardList,
  type BudgetAssignmentRow,
  type BudgetAssignmentsLabels,
  type BudgetCardItem,
  type BudgetCardListLabels,
  type BudgetScheduledTasksRow,
} from '@epam/ai-dial-settings-panel';
import { LiveRegion, LiveRegionElement } from '@epam/ai-dial-ui-kit';
import { memo, useMemo, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import ScheduledTasksAccessBanner from '../../../components/ScheduledTasksAccessBanner/ScheduledTasksAccessBanner';
import {
  SettingsI18nKeys,
  UsageI18nKeys,
} from '../../../constants/translation-keys';
import { useUserBudgetsContext } from '../../../context/UserBudgetsContext';
import type { ScheduledTasksBudgetAssignment } from '../../../hooks/budgets/useScheduledTasksBudgetAssignment';
import { useModelNameResolver } from '../../../hooks/catalog/useModelNameResolver';
import { useLanguage } from '../../../hooks/language/useLanguage';
import { ScheduledTasksRowAccess } from '../../../types/budget-assignments';

interface Props {
  /** The drafted Chats budget id, or `null` when none is picked. */
  chatsValue: string | null;
  /** Called with the budget id picked in the Chats selector. */
  onChatsChange: (budget: string) => void;
  /** Whether the Chats draft differs from the saved pick. */
  isChatsChanged: boolean;
  /** Whether the Scheduled Tasks feature is on for the user; the Scheduled tasks row exists only then. */
  isScheduledTasksEnabled: boolean;
  /** The scheduler access and summary of the Scheduled tasks row. */
  scheduledTasks: ScheduledTasksBudgetAssignment;
  /** The budget id the Scheduled tasks row shows. */
  scheduledTasksValue: string | null;
  /** Called with the budget id picked in the Scheduled tasks selector. */
  onScheduledTasksChange: (budget: string) => void;
  /** Called when the user activates "Change for each task". */
  onOpenTaskList?: () => void;
}

/**
 * The Budget Assignments tab: a read-only card per DIAL Core budget the user holds, and the rows
 * assigning a budget to Chats and to Scheduled tasks. The drafts are owned by the caller; saving
 * them is the Settings dialog's job.
 */
const BudgetAssignmentsTab: FC<Props> = ({
  chatsValue,
  onChatsChange,
  isChatsChanged,
  isScheduledTasksEnabled,
  scheduledTasks,
  scheduledTasksValue,
  onScheduledTasksChange,
  onOpenTaskList,
}) => {
  const { t } = useTranslation() as {
    t: (key: string, params?: Record<string, unknown>) => string;
  };
  const { budgets } = useUserBudgetsContext();
  const { language: activeLocale } = useLanguage();

  const resolveModelName = useModelNameResolver();

  const items = useMemo((): BudgetCardItem[] => {
    const now = new Date();
    const formatResetDate = (date: Date) =>
      formatUsageResetDate(date, activeLocale, now);

    return budgets.map((budget): BudgetCardItem => {
      const card: PackageCardData = mapUserBudgetToPackageCard(budget, {
        formatResetDate,
      });
      const base = {
        id: card.id,
        title: card.title,
        subtitle: card.subtitle,
        iconTint: pickAvatarColor(card.id),
      };

      if (card.state === PackageCardState.NoSpend) {
        return { ...base, hasNoSpend: true };
      }

      const resetLabel =
        card.resetDateLabel === undefined
          ? undefined
          : t(
              card.isPerModel
                ? SettingsI18nKeys.PackagesResetsPerModel
                : SettingsI18nKeys.PackagesResets,
              { date: card.resetDateLabel },
            );
      const sliceLines = card.slices.map((slice) => {
        const model = resolveModelName(slice.id) ?? slice.id;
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
        status: card.status,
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

  const options = useMemo(() => mapBudgetsToOptions(budgets), [budgets]);

  const cardLabels = useMemo(
    (): BudgetCardListLabels => ({
      title: t(SettingsI18nKeys.BudgetsTitle),
      listLabel: t(SettingsI18nKeys.BudgetsListLabel),
      perModelInfo: t(SettingsI18nKeys.PackagesPerModelInfo),
      noSpend: t(SettingsI18nKeys.PackagesNoSpendPerModel),
    }),
    [t],
  );

  const assignmentLabels = useMemo(
    (): BudgetAssignmentsLabels => ({
      title: t(SettingsI18nKeys.BudgetsAssignmentsTitle),
      chats: t(SettingsI18nKeys.BudgetsChats),
      scheduledTasks: t(SettingsI18nKeys.BudgetsScheduledTasks),
      changeForEachTask: t(SettingsI18nKeys.BudgetsChangeForEachTask),
      selectBudget: t(SettingsI18nKeys.BudgetsSelectBudget),
      loadingLabel: t(SettingsI18nKeys.BudgetsAssignmentsLoading),
    }),
    [t],
  );

  const isSingleBudget = budgets.length === 1;
  const singleBudgetId = isSingleBudget ? budgets[0].budget : null;
  const { access } = scheduledTasks;

  const chats = useMemo(
    (): BudgetAssignmentRow => ({
      value: isSingleBudget ? singleBudgetId : chatsValue,
      isReadOnly: isSingleBudget,
    }),
    [isSingleBudget, singleBudgetId, chatsValue],
  );

  const isTasksRowShown =
    isScheduledTasksEnabled &&
    (isSingleBudget || access !== ScheduledTasksRowAccess.Hidden);
  const isEditable =
    !isSingleBudget && access === ScheduledTasksRowAccess.Editable;
  const hasLoadError = access === ScheduledTasksRowAccess.ReadOnlyLoadError;
  const hasBanner =
    !isSingleBudget &&
    (access === ScheduledTasksRowAccess.ReadOnlyLimitedAccess ||
      access === ScheduledTasksRowAccess.ReadOnlyLogin);
  const isReadOnlyWithPendingMove =
    !isSingleBudget &&
    !isEditable &&
    access !== ScheduledTasksRowAccess.Loading &&
    isChatsChanged;

  const caption = [
    hasLoadError ? t(SettingsI18nKeys.BudgetsSummaryLoadError) : undefined,
    isReadOnlyWithPendingMove
      ? t(SettingsI18nKeys.BudgetsFollowersPendingCaption)
      : undefined,
  ]
    .filter(Boolean)
    .join(' ');

  const scheduledTasksRow = useMemo(
    (): BudgetScheduledTasksRow | undefined =>
      isTasksRowShown
        ? {
            value: isSingleBudget ? singleBudgetId : scheduledTasksValue,
            isReadOnly: isSingleBudget || !isEditable,
            isLoading:
              !isSingleBudget && access === ScheduledTasksRowAccess.Loading,
            isChangeForEachTaskVisible:
              isEditable && scheduledTasks.taskCount > 0,
            caption: caption || undefined,
          }
        : undefined,
    [
      isTasksRowShown,
      isSingleBudget,
      singleBudgetId,
      scheduledTasksValue,
      isEditable,
      access,
      scheduledTasks.taskCount,
      caption,
    ],
  );

  const banner = hasBanner ? (
    <ScheduledTasksAccessBanner
      isLimitedAccess={access === ScheduledTasksRowAccess.ReadOnlyLimitedAccess}
      loginBannerState={
        access === ScheduledTasksRowAccess.ReadOnlyLogin
          ? scheduledTasks.loginBannerState
          : undefined
      }
      liveAnnouncement={scheduledTasks.liveAnnouncement}
      onLogIn={scheduledTasks.onLogIn}
    />
  ) : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-8">
      {!isSingleBudget && (
        <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
          {hasBanner ? '' : scheduledTasks.liveAnnouncement}
        </LiveRegion>
      )}
      <BudgetCardList items={items} labels={cardLabels} />
      <BudgetAssignments
        options={options}
        chats={chats}
        scheduledTasks={scheduledTasksRow}
        onChatsChange={onChatsChange}
        onScheduledTasksChange={onScheduledTasksChange}
        onOpenTaskList={onOpenTaskList}
        banner={banner}
        labels={assignmentLabels}
      />
    </div>
  );
};

export default memo(BudgetAssignmentsTab);
