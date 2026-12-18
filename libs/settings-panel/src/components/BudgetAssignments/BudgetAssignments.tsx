import {
  BudgetOptionIcon,
  BudgetOptionLabel,
  buildCssVars,
  mergeClasses,
  type BudgetOptionLabelColors,
} from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  LinkButton,
  Select,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  useSkeletonTiming,
  type SelectOption,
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
import styles from './BudgetAssignments.module.scss';

const DEFAULT_LABELS: Required<BudgetAssignmentsLabels> = {
  title: 'Assignments',
  chats: 'Chats',
  scheduledTasks: 'Scheduled tasks',
  changeForEachTask: 'Change for each task',
  selectBudget: 'Select budget',
  loadingLabel: 'Loading scheduled tasks budget',
};

const DEFAULT_TYPOGRAPHY: Required<BudgetAssignmentsTypography> = {
  headingClassName: 'dial-h3-text',
  rowLabelClassName: 'dial-small-text',
  valueClassName: 'dial-small-text',
  costObjectClassName: 'dial-small-text',
  captionClassName: 'dial-tiny-text',
};

interface RowProps {
  label: string;
  value: string | null;
  isReadOnly: boolean;
  options: BudgetOption[];
  selectOptions: SelectOption[];
  labelColors: BudgetOptionLabelColors;
  typography: Required<BudgetAssignmentsTypography>;
  selectBudgetLabel: string;
  onChange: (budgetId: string) => void;
  /** Content between the label and the value on desktop, such as the link. */
  beforeValue?: ReactNode;
  /** Replaces the value, such as the loading bar. */
  valueSlot?: ReactNode;
  caption?: string;
}

const AssignmentRow: FC<RowProps> = ({
  label,
  value,
  isReadOnly,
  options,
  selectOptions,
  labelColors,
  typography,
  selectBudgetLabel,
  onChange,
  beforeValue,
  valueSlot,
  caption,
}) => {
  const labelId = useId();
  const held = value == null ? undefined : options.find((o) => o.id === value);

  const renderValue = (): ReactNode => {
    if (valueSlot) return valueSlot;
    if (isReadOnly) {
      if (value == null) return null;
      return (
        <BudgetOptionLabel
          title={held?.title ?? value}
          costObject={held?.costObject}
          icon={held ? BudgetOptionIcon.Tinted : BudgetOptionIcon.None}
          iconTint={held?.iconTint}
          colors={labelColors}
          titleClassName={typography.valueClassName}
          costObjectClassName={typography.costObjectClassName}
        />
      );
    }
    return (
      <Select
        ariaLabel={label}
        size={ElementSize.Small}
        options={selectOptions}
        value={value ?? undefined}
        customSelectedValue={value != null && !held ? value : undefined}
        placeholder={selectBudgetLabel}
        onChange={(next) => onChange(next as string)}
        className="w-auto min-w-0"
        fieldClassName={styles.selector}
      />
    );
  };

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className={mergeClasses(
        'flex min-w-0 flex-col gap-2 border-b px-3 py-4 desktop:flex-row desktop:items-center desktop:justify-between desktop:gap-4',
        styles.row,
        BUDGET_ASSIGNMENTS_CLASS.assignmentRow,
      )}
    >
      <span
        id={labelId}
        className={mergeClasses(typography.rowLabelClassName, styles.rowLabel)}
      >
        {label}
      </span>
      <div className="flex min-w-0 flex-col gap-2 desktop:items-end">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 desktop:justify-end">
          {beforeValue}
          {renderValue()}
        </div>
        {caption && (
          <span
            className={mergeClasses(
              'wrap-break-word',
              typography.captionClassName,
              styles.caption,
              'desktop:text-end',
            )}
          >
            {caption}
          </span>
        )}
      </div>
    </div>
  );
};

const BudgetAssignmentsView: FC<BudgetAssignmentsProps> = ({
  options,
  chats,
  scheduledTasks,
  onChatsChange,
  onScheduledTasksChange,
  onOpenTaskList,
  banner,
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
  const { valueClassName, costObjectClassName } = typography;

  const selectOptions = useMemo(
    (): SelectOption[] =>
      options.map((option) => ({
        value: option.id,
        label: `${option.title} ${option.costObject}`,
        labelNode: (
          <BudgetOptionLabel
            title={option.title}
            costObject={option.costObject}
            icon={BudgetOptionIcon.Tinted}
            iconTint={option.iconTint}
            colors={labelColors}
            titleClassName={valueClassName}
            costObjectClassName={costObjectClassName}
          />
        ),
      })),
    [options, labelColors, valueClassName, costObjectClassName],
  );

  const { showPlaceholder, showSkeleton, placeholderClassName } =
    useSkeletonTiming(Boolean(scheduledTasks?.isLoading));
  const isTasksBusy = showPlaceholder;
  const tasksValueSlot = showPlaceholder ? (
    <SkeletonShimmer
      label={showSkeleton ? labels.loadingLabel : undefined}
      className={mergeClasses(
        'flex min-h-6 items-center',
        placeholderClassName,
      )}
    >
      <Skeleton
        variant={SkeletonVariant.Text}
        width={SKELETON_BAR_WIDTHS[1]}
        height={SKELETON_BAR_HEIGHT}
        tone={SkeletonTone.Sunken}
        className={mergeClasses('w-40', SKELETON_BAR_CLASS_NAME)}
      />
    </SkeletonShimmer>
  ) : undefined;

  const cssVars = buildCssVars({
    '--sp-budget-assignments-title': colors?.titleColor,
    '--sp-budget-assignments-caption': colors?.captionColor,
    '--sp-budget-assignments-divider': colors?.rowDivider,
    '--sp-budget-assignments-open': colors?.selectorOpenBackground,
  });

  const link =
    scheduledTasks?.isChangeForEachTaskVisible &&
    !scheduledTasks.isReadOnly &&
    !isTasksBusy ? (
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
      {banner}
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
          selectOptions={selectOptions}
          labelColors={labelColors}
          typography={typography}
          selectBudgetLabel={labels.selectBudget}
          onChange={onChatsChange}
        />
        {scheduledTasks && (
          <AssignmentRow
            label={labels.scheduledTasks}
            value={scheduledTasks.value}
            isReadOnly={Boolean(scheduledTasks.isReadOnly)}
            options={options}
            selectOptions={selectOptions}
            labelColors={labelColors}
            typography={typography}
            selectBudgetLabel={labels.selectBudget}
            onChange={onScheduledTasksChange}
            beforeValue={link}
            valueSlot={tasksValueSlot}
            caption={isTasksBusy ? undefined : scheduledTasks.caption}
          />
        )}
      </div>
    </section>
  );
};

/** Assignments of the user's budgets to Chats and Scheduled tasks: one row each with a compact selector, read-only text, a link to the per-task view and a loading bar. */
export const BudgetAssignments: FC<BudgetAssignmentsProps> = memo(
  BudgetAssignmentsView,
);
