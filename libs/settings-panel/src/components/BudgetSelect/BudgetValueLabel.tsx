import {
  BudgetOptionIcon,
  BudgetOptionLabel,
  type BudgetOptionLabelColors,
} from '@epam/ai-dial-chat-shared';
import type { FC } from 'react';
import type { BudgetOption } from '../../models/budget-assignments-props';
import type { BudgetSelectDefaultOption } from '../../models/budget-select-props';

interface Props {
  /** The budget id to show; `null` shows the Default option's text. */
  value: string | null;
  /** The budgets the user holds. */
  options: BudgetOption[];
  /** The host's Default option wording and the budget it stands for. */
  defaultOption?: BudgetSelectDefaultOption;
  labelColors?: BudgetOptionLabelColors;
  valueClassName?: string;
  costObjectClassName?: string;
}

/**
 * A budget value as read-only text: a held budget with its tinted icon, a budget that is no longer
 * held as its raw id, and `null` as the Default option's wording with the neutral icon.
 */
export const BudgetValueLabel: FC<Props> = ({
  value,
  options,
  defaultOption,
  labelColors,
  valueClassName,
  costObjectClassName,
}) => {
  if (value == null) {
    if (!defaultOption) return null;
    const { budget, prefix, suffix, noneLabel } = defaultOption;
    return budget ? (
      <BudgetOptionLabel
        title={budget.title}
        costObject={budget.costObject}
        icon={BudgetOptionIcon.Neutral}
        prefix={prefix}
        suffix={suffix}
        colors={labelColors}
        titleClassName={valueClassName}
        costObjectClassName={costObjectClassName}
      />
    ) : (
      <BudgetOptionLabel
        title={noneLabel}
        icon={BudgetOptionIcon.Neutral}
        colors={labelColors}
        titleClassName={valueClassName}
      />
    );
  }
  const held = options.find((option) => option.id === value);
  return (
    <BudgetOptionLabel
      title={held?.title ?? value}
      costObject={held?.costObject}
      icon={held ? BudgetOptionIcon.Tinted : BudgetOptionIcon.None}
      iconTint={held?.iconTint}
      colors={labelColors}
      titleClassName={valueClassName}
      costObjectClassName={costObjectClassName}
    />
  );
};
