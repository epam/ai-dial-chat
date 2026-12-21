import {
  buildCssVars,
  mergeClasses,
  type BudgetOptionLabelColors,
} from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  LinkButton,
} from '@epam/ai-dial-ui-kit';
import { IconPencil } from '@tabler/icons-react';
import { memo, useId, useMemo, type FC, type ReactNode } from 'react';
import { BUDGET_ASSIGNMENTS_CLASS } from '../../constants/public-class-names';
import type {
  BudgetAssignmentsLabels,
  BudgetAssignmentsProps,
  BudgetAssignmentsTypography,
  BudgetOption,
} from '../../models/budget-assignments-props';
import type { BudgetSelectDefaultOption } from '../../models/budget-select-props';
import { BudgetSelect } from '../BudgetSelect/BudgetSelect';
import { BudgetValueLabel } from '../BudgetSelect/BudgetValueLabel';
import styles from './BudgetAssignments.module.scss';

const DEFAULT_LABELS: Required<BudgetAssignmentsLabels> = {
  title: 'Assignments',
  chats: 'Chats',
  scheduledTasks: 'Scheduled tasks',
  changeForEachTask: 'Change for each task',
  defaultOptionPrefix: 'Default (',
  defaultOptionSuffix: ')',
  defaultOptionNone: 'Default',
};

const DEFAULT_TYPOGRAPHY: Required<BudgetAssignmentsTypography> = {
  headingClassName: 'dial-h3-text',
  rowLabelClassName: 'dial-small-text',
  valueClassName: 'dial-small-text',
  costObjectClassName: 'dial-small-text',
};

interface RowProps {
  label: string;
  value: string | null;
  isReadOnly: boolean;
  options: BudgetOption[];
  defaultOption: BudgetSelectDefaultOption;
  labelColors: BudgetOptionLabelColors;
  typography: Required<BudgetAssignmentsTypography>;
  onChange: (budgetId: string | null) => void;
  /** Content between the label and the value on desktop, such as the link. */
  beforeValue?: ReactNode;
}

const AssignmentRow: FC<RowProps> = ({
  label,
  value,
  isReadOnly,
  options,
  defaultOption,
  labelColors,
  typography,
  onChange,
  beforeValue,
}) => {
  const labelId = useId();

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className={mergeClasses(
        'flex min-w-0 flex-col gap-2 border-b px-3 py-3 desktop:flex-row desktop:items-center desktop:gap-4',
        styles.row,
        BUDGET_ASSIGNMENTS_CLASS.assignmentRow,
      )}
    >
      <span
        id={labelId}
        className={mergeClasses(
          'whitespace-nowrap desktop:shrink-0',
          typography.rowLabelClassName,
          styles.rowLabel,
        )}
      >
        {label}
      </span>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 desktop:flex-1 desktop:flex-nowrap desktop:justify-end">
        {beforeValue}
        {isReadOnly ? (
          <BudgetValueLabel
            value={value}
            options={options}
            defaultOption={defaultOption}
            labelColors={labelColors}
            valueClassName={typography.valueClassName}
            costObjectClassName={typography.costObjectClassName}
          />
        ) : (
          <BudgetSelect
            ariaLabel={label}
            options={options}
            value={value}
            onChange={onChange}
            defaultOption={defaultOption}
            labelColors={labelColors}
            valueClassName={typography.valueClassName}
            costObjectClassName={typography.costObjectClassName}
          />
        )}
      </div>
    </div>
  );
};

const BudgetAssignmentsView: FC<BudgetAssignmentsProps> = ({
  options,
  defaultBudget,
  chats,
  scheduledTasks,
  onChatsChange,
  onScheduledTasksChange,
  onOpenTaskList,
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
    (): BudgetSelectDefaultOption => ({
      prefix: labels.defaultOptionPrefix,
      suffix: labels.defaultOptionSuffix,
      noneLabel: labels.defaultOptionNone,
      budget: defaultBudget,
    }),
    [labels, defaultBudget],
  );

  const cssVars = buildCssVars({
    '--sp-budget-assignments-title': colors?.titleColor,
    '--sp-budget-assignments-divider': colors?.rowDivider,
    '--sp-budget-select-open': colors?.selectorOpenBackground,
  });

  const link =
    scheduledTasks?.isChangeForEachTaskVisible && !scheduledTasks.isReadOnly ? (
      <span className="shrink-0 whitespace-nowrap">
        <LinkButton
          size={ElementSize.Small}
          label={labels.changeForEachTask}
          iconBefore={
            <IconPencil
              size={DIAL_ICON_SIZE.SM}
              stroke={DIAL_KIT_ICON_STROKE}
              aria-hidden
            />
          }
          onClick={onOpenTaskList}
        />
      </span>
    ) : undefined;

  return (
    <section
      className={mergeClasses(
        'flex min-w-0 flex-col gap-3',
        className,
        BUDGET_ASSIGNMENTS_CLASS.assignments,
      )}
      style={cssVars}
    >
      <h3
        className={mergeClasses(
          'm-0',
          typography.headingClassName,
          styles.heading,
        )}
      >
        {labels.title}
      </h3>
      <div className="flex flex-col">
        <AssignmentRow
          label={labels.chats}
          value={chats.value}
          isReadOnly={Boolean(chats.isReadOnly)}
          options={options}
          defaultOption={defaultOption}
          labelColors={labelColors}
          typography={typography}
          onChange={onChatsChange}
        />
        {scheduledTasks && (
          <AssignmentRow
            label={labels.scheduledTasks}
            value={scheduledTasks.value}
            isReadOnly={Boolean(scheduledTasks.isReadOnly)}
            options={options}
            defaultOption={defaultOption}
            labelColors={labelColors}
            typography={typography}
            onChange={onScheduledTasksChange}
            beforeValue={link}
          />
        )}
      </div>
    </section>
  );
};

/** Assignments of the user's budgets to Chats and Scheduled tasks: one row each with a selector, read-only text, and a link to the per-task view. */
export const BudgetAssignments: FC<BudgetAssignmentsProps> = memo(
  BudgetAssignmentsView,
);
