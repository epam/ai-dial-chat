import {
  buildCssVars,
  mergeClasses,
  type BudgetOptionLabelColors,
} from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  EllipsisTooltip,
  ErrorText,
  GhostButton,
  GhostIconButton,
  LinkButton,
  LiveRegion,
  LiveRegionElement,
  SkeletonListRows,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import {
  IconArrowLeft,
  IconExternalLink,
  IconRestore,
} from '@tabler/icons-react';
import { memo, useMemo, type FC } from 'react';
import type { BudgetSelectDefaultOption } from '../../models/budget-select-props';
import type {
  TaskBudgetListLabels,
  TaskBudgetListProps,
  TaskBudgetListTypography,
  TaskBudgetRow,
} from '../../models/task-budget-list-props';
import { BudgetSelect } from '../BudgetSelect/BudgetSelect';
import { BudgetValueLabel } from '../BudgetSelect/BudgetValueLabel';
import styles from './TaskBudgetList.module.scss';

const DEFAULT_LABELS: Required<TaskBudgetListLabels> = {
  title: 'Budget for each task',
  back: 'Back to budget assignments',
  changedCount: (changed, total) => `${changed}/${total} changed`,
  resetToDefault: 'Reset to default',
  openTask: (name) => `Open ${name} in a new tab`,
  defaultOptionPrefix: 'Default (',
  defaultOptionSuffix: ')',
  defaultOptionNone: 'Default',
  loadingLabel: 'Loading scheduled tasks',
  errorText: 'Could not load scheduled tasks.',
  retry: 'Retry',
  emptyText: 'No scheduled tasks to assign.',
};

const DEFAULT_TYPOGRAPHY: Required<TaskBudgetListTypography> = {
  titleClassName: 'dial-h3-text',
  counterClassName: 'dial-small-text',
  taskNameClassName: 'dial-small-text',
  valueClassName: 'dial-small-text',
  costObjectClassName: 'dial-small-text',
};

const SKELETON_ROW_COUNT = 5;

interface TaskRowProps {
  task: TaskBudgetRow;
  options: TaskBudgetListProps['options'];
  defaultOption: BudgetSelectDefaultOption;
  labelColors: BudgetOptionLabelColors;
  labels: Required<TaskBudgetListLabels>;
  typography: Required<TaskBudgetListTypography>;
  isReadOnly: boolean;
  onTaskChange: TaskBudgetListProps['onTaskChange'];
}

const TaskRow: FC<TaskRowProps> = ({
  task,
  options,
  defaultOption,
  labelColors,
  labels,
  typography,
  isReadOnly,
  onTaskChange,
}) => (
  <li
    className={mergeClasses(
      'group flex min-w-0 flex-col gap-2 border-b px-3 py-2 desktop:flex-row desktop:items-center desktop:gap-4',
      styles.row,
    )}
  >
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <span className="flex min-w-0 shrink">
        <EllipsisTooltip
          text={task.name}
          className={mergeClasses(
            typography.taskNameClassName,
            styles.taskName,
          )}
        />
      </span>
      <GhostButton
        size={ElementSize.Small}
        href={task.taskHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={labels.openTask(task.name)}
        iconBefore={
          <IconExternalLink
            size={DIAL_ICON_SIZE.SM}
            stroke={DIAL_KIT_ICON_STROKE}
            aria-hidden
          />
        }
        className="shrink-0 desktop:opacity-0 desktop:group-focus-within:opacity-100 desktop:group-hover:opacity-100"
      />
    </span>
    <div className="flex min-w-0 justify-end desktop:max-w-1/2">
      {isReadOnly ? (
        <BudgetValueLabel
          value={task.value}
          options={options}
          defaultOption={defaultOption}
          labelColors={labelColors}
          valueClassName={typography.valueClassName}
          costObjectClassName={typography.costObjectClassName}
        />
      ) : (
        <BudgetSelect
          ariaLabel={task.name}
          options={options}
          value={task.value}
          onChange={(budgetId) => onTaskChange(task.id, budgetId)}
          defaultOption={defaultOption}
          labelColors={labelColors}
          valueClassName={typography.valueClassName}
          costObjectClassName={typography.costObjectClassName}
        />
      )}
    </div>
  </li>
);

const TaskBudgetListView: FC<TaskBudgetListProps> = ({
  options,
  defaultBudget,
  tasks,
  isLoading = false,
  hasError = false,
  isReadOnly = false,
  banner,
  onTaskChange,
  onResetToDefault,
  onBack,
  onRetry,
  labels: labelsProp,
  styles: stylesProp,
  className,
}) => {
  const labels = useMemo(
    () => ({ ...DEFAULT_LABELS, ...labelsProp }),
    [labelsProp],
  );
  const typography = useMemo(
    () => ({ ...DEFAULT_TYPOGRAPHY, ...stylesProp?.typography }),
    [stylesProp?.typography],
  );
  const colors = stylesProp?.colors;
  const valueColor = colors?.valueColor;
  const costObjectColor = colors?.costObjectColor;
  const labelColors = useMemo(
    (): BudgetOptionLabelColors => ({
      title: valueColor,
      costObject: costObjectColor,
    }),
    [valueColor, costObjectColor],
  );
  const defaultOption = useMemo(
    () => ({
      prefix: labels.defaultOptionPrefix,
      suffix: labels.defaultOptionSuffix,
      noneLabel: labels.defaultOptionNone,
      budget: defaultBudget,
    }),
    [labels, defaultBudget],
  );
  const { showPlaceholder, showSkeleton, placeholderClassName, showContent } =
    useSkeletonTiming(isLoading);

  const changed = tasks.filter((task) => task.value !== null).length;
  const hasTasks = tasks.length > 0;
  const isListShown = showContent && !hasError && hasTasks;

  const cssVars = buildCssVars({
    '--sp-task-budget-title': colors?.titleColor,
    '--sp-task-budget-counter': colors?.counterColor,
    '--sp-task-budget-name': colors?.taskNameColor,
    '--sp-task-budget-divider': colors?.rowDivider,
    '--sp-task-budget-row-hover': colors?.rowHoverBackground,
    '--sp-budget-select-open': colors?.selectorOpenBackground,
  });

  let statusText: string | undefined;
  if (showContent && hasError) statusText = labels.errorText;
  else if (showContent && !hasTasks) statusText = labels.emptyText;

  let body = null;
  if (showPlaceholder) {
    body = (
      <SkeletonListRows
        rowCount={SKELETON_ROW_COUNT}
        className={mergeClasses('px-3 py-4', placeholderClassName)}
        label={showSkeleton ? labels.loadingLabel : undefined}
      />
    );
  } else if (showContent && hasError) {
    body = (
      <div className="flex flex-col items-start gap-3 px-3 py-4">
        <div aria-hidden>
          <ErrorText text={labels.errorText} />
        </div>
        <GhostButton label={labels.retry} onClick={onRetry} />
      </div>
    );
  } else if (showContent && !hasTasks) {
    body = (
      <span
        aria-hidden
        className={mergeClasses(
          'px-3 py-4',
          typography.counterClassName,
          styles.counter,
        )}
      >
        {labels.emptyText}
      </span>
    );
  } else if (isListShown) {
    body = (
      <ul className="m-0 flex list-none flex-col p-0">
        {tasks.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            options={options}
            defaultOption={defaultOption}
            labelColors={labelColors}
            labels={labels}
            typography={typography}
            isReadOnly={isReadOnly}
            onTaskChange={onTaskChange}
          />
        ))}
      </ul>
    );
  }

  return (
    <section
      className={mergeClasses('flex min-w-0 flex-col gap-3', className)}
      style={cssVars}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-3">
        <GhostIconButton
          size={ElementSize.Small}
          aria-label={labels.back}
          icon={
            <IconArrowLeft
              size={DIAL_ICON_SIZE.MD}
              stroke={DIAL_KIT_ICON_STROKE}
              aria-hidden
              className="rtl:scale-x-[-1]"
            />
          }
          onClick={onBack}
        />
        <h3
          className={mergeClasses(
            'm-0 min-w-0 wrap-break-word',
            typography.titleClassName,
            styles.title,
          )}
        >
          {labels.title}
        </h3>
        <LiveRegion
          as={LiveRegionElement.Span}
          className={mergeClasses(typography.counterClassName, styles.counter)}
        >
          {isListShown ? labels.changedCount(changed, tasks.length) : ''}
        </LiveRegion>
        {isListShown && !isReadOnly && (
          <LinkButton
            size={ElementSize.Small}
            label={labels.resetToDefault}
            iconBefore={
              <IconRestore
                size={DIAL_ICON_SIZE.SM}
                stroke={DIAL_KIT_ICON_STROKE}
                aria-hidden
              />
            }
            disabled={changed === 0}
            onClick={onResetToDefault}
            className="ms-auto"
          />
        )}
      </div>
      {banner}
      <LiveRegion>{statusText}</LiveRegion>
      {body}
    </section>
  );
};

/** The "Budget for each task" view: a header with back, counter and reset, and one row per task with a link to the task and a budget selector whose first option is Default. */
export const TaskBudgetList: FC<TaskBudgetListProps> = memo(TaskBudgetListView);
