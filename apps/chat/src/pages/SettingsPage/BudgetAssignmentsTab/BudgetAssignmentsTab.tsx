import type { ScheduledTasksLoginBannerState } from '@epam/ai-dial-chat-hooks/offline-credentials';
import {
  formatUsageResetDate,
  mapUserBudgetToPackageCard,
  PackageCardState,
  projectMonthSpend,
  type PackageCardData,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import {
  DEFAULT_OPTION_NAME_PLACEHOLDER,
  mapBudgetsToOptions,
  splitDefaultOptionTemplate,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import { formatCost, pickAvatarColor } from '@epam/ai-dial-chat-shared';
import {
  BudgetAssignments,
  BudgetCardList,
  type BudgetAssignmentRow,
  type BudgetAssignmentsLabels,
  type BudgetCardItem,
  type BudgetCardListLabels,
  type BudgetScheduledTasksRow,
  type TaskBudgetListLabels,
  type TaskBudgetRow,
  TaskBudgetList,
} from '@epam/ai-dial-settings-panel';
import { memo, useMemo, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { useHref } from 'react-router';
import ScheduledTasksAccessBanner from '../../../components/ScheduledTasksAccessBanner/ScheduledTasksAccessBanner';
import { getScheduledTaskDetailRoute } from '../../../constants/routes';
import {
  ButtonsI18nKeys,
  SettingsI18nKeys,
  UsageI18nKeys,
} from '../../../constants/translation-keys';
import { useUserBudgetsContext } from '../../../context/UserBudgetsContext';
import { useModelNameResolver } from '../../../hooks/catalog/useModelNameResolver';
import { useLanguage } from '../../../hooks/language/useLanguage';

/** A scheduled task of the per-task view, with its drafted budget. */
export interface TaskBudgetDraftRow {
  /** The task id. */
  id: string;
  /** The task name. */
  name: string;
  /** The drafted budget id, or `null` for Default. */
  value: string | null;
}

/** How the scheduler access shows in the per-task view. */
export interface TaskListAccess {
  /** Whether the administrator's consent for the scheduler is missing. */
  isLimitedAccess: boolean;
  /** What the sign-in banner shows, or `undefined` when no sign-in is required. */
  loginBannerState: ScheduledTasksLoginBannerState | undefined;
  /** Transient status the sign-in banner announces. */
  liveAnnouncement: string;
  /** Starts the sign-in; `undefined` when no offline OAuth client is available. */
  onLogIn: (() => void) | undefined;
}

/** What the per-task view shows and reports. */
export interface TaskListView {
  /** Whether the view replaces the Assignments view. */
  isOpen: boolean;
  /** The tasks with their drafts. */
  tasks: TaskBudgetDraftRow[];
  /** The budget id the Default option stands for, or `null` when none resolves. */
  defaultBudgetId: string | null;
  /** Whether the list or the scheduler access is still loading. */
  isLoading: boolean;
  /** Whether the tasks are shown as text because saving them needs a consent or a sign-in the user lacks. */
  isReadOnly: boolean;
  /** The scheduler access, shown as a banner above the tasks while the view is read-only. */
  access: TaskListAccess;
  /** Whether the last load failed. */
  hasError: boolean;
  /** Called with the task id and the picked budget id, `null` meaning Default. */
  onTaskChange: (taskId: string, budgetId: string | null) => void;
  /** Called when the user resets every task to Default. */
  onResetToDefault: () => void;
  /** Called when the user goes back to the Assignments view. */
  onBack: () => void;
  /** Called when the user asks for the list again after a failure. */
  onRetry: () => void;
}

/** Stands in for the task id while the router builds the detail route, so one `useHref` serves every row. */
const TASK_ID_PLACEHOLDER = 'task-id-placeholder';

interface Props {
  /** The drafted Chats budget id, or `null` for the Default option. */
  chatsValue: string | null;
  /** Called with the budget id picked in the Chats selector, or `null` for the Default option. */
  onChatsChange: (budget: string | null) => void;
  /** Whether the Scheduled Tasks feature and the scheduled-task budgets feature are both on for the user; the Scheduled tasks row, its link and the per-task view exist only then. */
  isScheduledTasksEnabled: boolean;
  /** The budget id the Scheduled tasks row shows, `null` for the Default option. */
  scheduledTasksValue: string | null;
  /** Called with the budget id picked in the Scheduled tasks selector, or `null` for the Default option. */
  onScheduledTasksChange: (budget: string | null) => void;
  /** Called when the user activates "Change for each task". */
  onOpenTaskList?: () => void;
  /** The per-task view. */
  taskList: TaskListView;
}

/**
 * The Budget Assignments tab: a read-only card per DIAL Core budget the user holds, and the rows
 * assigning a budget to Chats and to Scheduled tasks, built from data the app already holds. With one
 * budget the rows are text. The drafts are owned by the caller; saving them is the Settings dialog's job.
 */
const BudgetAssignmentsTab: FC<Props> = ({
  chatsValue,
  onChatsChange,
  isScheduledTasksEnabled,
  scheduledTasksValue,
  onScheduledTasksChange,
  onOpenTaskList,
  taskList,
}) => {
  const { t } = useTranslation() as {
    t: (key: string, params?: Record<string, unknown>) => string;
  };
  const { budgets, defaultBudget } = useUserBudgetsContext();
  const { language: activeLocale } = useLanguage();
  const detailHref = useHref(getScheduledTaskDetailRoute(TASK_ID_PLACEHOLDER));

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

  const defaultOptionAffixes = useMemo(
    () =>
      splitDefaultOptionTemplate(
        t(SettingsI18nKeys.BudgetsDefaultOption, {
          name: DEFAULT_OPTION_NAME_PLACEHOLDER,
        }),
      ),
    [t],
  );

  const assignmentLabels = useMemo(
    (): BudgetAssignmentsLabels => ({
      title: t(SettingsI18nKeys.BudgetsAssignmentsTitle),
      chats: t(SettingsI18nKeys.BudgetsChats),
      scheduledTasks: t(SettingsI18nKeys.BudgetsScheduledTasks),
      changeForEachTask: t(SettingsI18nKeys.BudgetsChangeForEachTask),
      defaultOptionPrefix: defaultOptionAffixes.prefix,
      defaultOptionSuffix: defaultOptionAffixes.suffix,
      defaultOptionNone: t(SettingsI18nKeys.BudgetsDefaultOptionNone),
    }),
    [t, defaultOptionAffixes],
  );

  const isSingleBudget = budgets.length === 1;
  const singleBudgetId = isSingleBudget ? budgets[0].budget : null;
  const coreDefaultOption = useMemo(
    () => options.find((option) => option.id === defaultBudget),
    [options, defaultBudget],
  );

  const chats = useMemo(
    (): BudgetAssignmentRow => ({
      value: isSingleBudget ? singleBudgetId : chatsValue,
      isReadOnly: isSingleBudget,
    }),
    [isSingleBudget, singleBudgetId, chatsValue],
  );

  const scheduledTasksRow = useMemo(
    (): BudgetScheduledTasksRow | undefined =>
      isScheduledTasksEnabled
        ? {
            value: isSingleBudget ? singleBudgetId : scheduledTasksValue,
            isReadOnly: isSingleBudget,
            isChangeForEachTaskVisible: !isSingleBudget,
          }
        : undefined,
    [
      isScheduledTasksEnabled,
      isSingleBudget,
      singleBudgetId,
      scheduledTasksValue,
    ],
  );

  const taskRows = useMemo(
    (): TaskBudgetRow[] =>
      taskList.tasks.map((task) => ({
        id: task.id,
        name: task.name,
        value: task.value,
        taskHref: new URL(
          detailHref.replace(TASK_ID_PLACEHOLDER, encodeURIComponent(task.id)),
          window.location.origin,
        ).href,
      })),
    [taskList.tasks, detailHref],
  );
  const taskListDefaultOption = useMemo(
    () => options.find((option) => option.id === taskList.defaultBudgetId),
    [options, taskList.defaultBudgetId],
  );
  const taskListLabels = useMemo(
    (): TaskBudgetListLabels => ({
      title: t(SettingsI18nKeys.BudgetsBudgetForEachTask),
      back: t(SettingsI18nKeys.BudgetsBackToAssignments),
      changedCount: (changed, total) =>
        t(SettingsI18nKeys.BudgetsChangedCount, { changed, total }),
      resetToDefault: t(SettingsI18nKeys.BudgetsResetToDefault),
      openTask: (name) => t(SettingsI18nKeys.BudgetsOpenTask, { name }),
      defaultOptionPrefix: defaultOptionAffixes.prefix,
      defaultOptionSuffix: defaultOptionAffixes.suffix,
      defaultOptionNone: t(SettingsI18nKeys.BudgetsDefaultOptionNone),
      loadingLabel: t(SettingsI18nKeys.BudgetsTasksLoading),
      errorText: t(SettingsI18nKeys.BudgetsTasksLoadError),
      retry: t(ButtonsI18nKeys.Retry),
      emptyText: t(SettingsI18nKeys.BudgetsTasksEmpty),
    }),
    [t, defaultOptionAffixes],
  );

  if (taskList.isOpen && !isSingleBudget) {
    const { access } = taskList;
    return (
      <TaskBudgetList
        options={options}
        defaultBudget={taskListDefaultOption}
        tasks={taskRows}
        isLoading={taskList.isLoading}
        hasError={taskList.hasError}
        isReadOnly={taskList.isReadOnly}
        banner={
          taskList.isReadOnly ? (
            <ScheduledTasksAccessBanner
              isLimitedAccess={access.isLimitedAccess}
              loginBannerState={access.loginBannerState}
              liveAnnouncement={access.liveAnnouncement}
              onLogIn={access.onLogIn}
            />
          ) : undefined
        }
        onTaskChange={taskList.onTaskChange}
        onResetToDefault={taskList.onResetToDefault}
        onBack={taskList.onBack}
        onRetry={taskList.onRetry}
        labels={taskListLabels}
      />
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <BudgetCardList items={items} labels={cardLabels} />
      <BudgetAssignments
        options={options}
        defaultBudget={coreDefaultOption}
        chats={chats}
        scheduledTasks={scheduledTasksRow}
        onChatsChange={onChatsChange}
        onScheduledTasksChange={onScheduledTasksChange}
        onOpenTaskList={onOpenTaskList}
        labels={assignmentLabels}
      />
    </div>
  );
};

export default memo(BudgetAssignmentsTab);
