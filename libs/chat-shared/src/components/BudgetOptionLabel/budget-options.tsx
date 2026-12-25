import type { SelectOption } from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';
import type { AvatarColorEntry } from '../../utils/avatar-color';
import {
  BudgetOptionIcon,
  BudgetOptionLabel,
  type BudgetOptionLabelColors,
  type BudgetOptionLabelProps,
} from './BudgetOptionLabel';

/** Value of the Default option in a budget selector; budget ids always hold a `/`, so none can equal it. */
export const BUDGET_DEFAULT_OPTION_VALUE = '__default__';

/** One budget the user holds, as a selector lists it; every value is prepared by the host. */
export interface BudgetChoice {
  /** The budget id: the option value and what the callbacks receive. */
  id: string;
  /** Title of the budget. */
  title: string;
  /** Cost object of the budget, shown after the title in secondary text. */
  costObject: string;
  /** Tile colors of the budget's package icon. */
  iconTint: AvatarColorEntry;
}

/** The Default option of a budget selector: the host's wording around the budget it stands for. */
export interface BudgetDefaultOption {
  /** Text before the Default budget's name, such as `'Default ('`. */
  prefix: string;
  /** Text after the Default budget's cost object, such as `')'`. */
  suffix: string;
  /** Text of the option when no Default budget resolves, such as `'Default'`. */
  noneLabel: string;
  /** The budget the option stands for; omitted shows `noneLabel`. */
  budget?: BudgetChoice;
}

/** Colors and typography the budget labels are built with. */
export interface BudgetLabelStyle {
  /** Color overrides of the labels. */
  colors?: BudgetOptionLabelColors;
  /** Typography class of the budget title and the Default wording. */
  titleClassName?: string;
  /** Typography class of the cost object. */
  costObjectClassName?: string;
}

/** Inputs of {@link buildBudgetSelectOptions}. */
export interface BuildBudgetSelectOptionsInput extends BudgetLabelStyle {
  /** The budgets the user holds, in the order they are listed after the Default option. */
  options: readonly BudgetChoice[];
  /** Adds the Default option as the first option; omitted offers none. */
  defaultOption?: BudgetDefaultOption;
}

/** Inputs of {@link getBudgetLabelProps}. */
export interface BudgetLabelInput extends BudgetLabelStyle {
  /** The budget id to show; `null` shows the Default option's text. */
  value: string | null;
  /** The budgets the user holds. */
  options: readonly BudgetChoice[];
  /** The host's Default option wording and the budget it stands for. */
  defaultOption?: BudgetDefaultOption;
}

const toPlainLabel = ({ title, costObject }: BudgetChoice): string =>
  `${title} ${costObject}`;

const heldLabelProps = (
  budget: BudgetChoice,
  { colors, titleClassName, costObjectClassName }: BudgetLabelStyle,
): BudgetOptionLabelProps => ({
  title: budget.title,
  costObject: budget.costObject,
  icon: BudgetOptionIcon.Tinted,
  iconTint: budget.iconTint,
  colors,
  titleClassName,
  costObjectClassName,
});

const defaultLabelProps = (
  { budget, prefix, suffix, noneLabel }: BudgetDefaultOption,
  { colors, titleClassName, costObjectClassName }: BudgetLabelStyle,
): BudgetOptionLabelProps =>
  budget
    ? {
        title: budget.title,
        costObject: budget.costObject,
        icon: BudgetOptionIcon.Neutral,
        prefix,
        suffix,
        colors,
        titleClassName,
        costObjectClassName,
      }
    : {
        title: noneLabel,
        icon: BudgetOptionIcon.Neutral,
        colors,
        titleClassName,
      };

/**
 * Builds the props of the label that shows one budget value: a held budget with its tinted icon, an
 * id the user no longer holds as its raw id with no icon, and `null` as the Default option's wording
 * with the neutral icon.
 * @param input - the value, the held budgets, the Default wording and the label style
 * @returns the label props, or `null` for a `null` value when there is no Default option
 */
export const getBudgetLabelProps = ({
  value,
  options,
  defaultOption,
  ...style
}: BudgetLabelInput): BudgetOptionLabelProps | null => {
  if (value == null) {
    return defaultOption ? defaultLabelProps(defaultOption, style) : null;
  }
  const held = options.find((option) => option.id === value);
  if (held) return heldLabelProps(held, style);
  return {
    title: value,
    icon: BudgetOptionIcon.None,
    colors: style.colors,
    titleClassName: style.titleClassName,
    costObjectClassName: style.costObjectClassName,
  };
};

/**
 * Builds the options of a budget selector: the optional Default option first, then one tinted option
 * per held budget. The Default option's value is {@link BUDGET_DEFAULT_OPTION_VALUE}.
 * @param input - the held budgets, the optional Default option and the label style
 */
export const buildBudgetSelectOptions = ({
  options,
  defaultOption,
  ...style
}: BuildBudgetSelectOptionsInput): SelectOption[] => {
  const budgetOptions = options.map((option): SelectOption => ({
    value: option.id,
    label: toPlainLabel(option),
    labelNode: <BudgetOptionLabel {...heldLabelProps(option, style)} />,
  }));
  if (!defaultOption) return budgetOptions;
  const { budget, prefix, suffix, noneLabel } = defaultOption;
  const defaultEntry: SelectOption = {
    value: BUDGET_DEFAULT_OPTION_VALUE,
    label: budget ? `${prefix}${toPlainLabel(budget)}${suffix}` : noneLabel,
    labelNode: (
      <BudgetOptionLabel {...defaultLabelProps(defaultOption, style)} />
    ),
  };
  return [defaultEntry, ...budgetOptions];
};

/**
 * Maps a budget id to the `value` and `customSelectedValue` of a kit `Select` built from
 * {@link buildBudgetSelectOptions}. An id the user no longer holds has no option, so it is shown as
 * its raw id through `customSelectedValue`.
 * @param value - the picked budget id, or `null` for the Default option
 * @param options - the budgets the user holds
 * @param hasDefaultOption - whether the selector offers the Default option
 */
export const getBudgetSelectValue = (
  value: string | null | undefined,
  options: readonly BudgetChoice[],
  hasDefaultOption: boolean,
): { value: string | undefined; customSelectedValue: string | undefined } => {
  const isUnheld =
    value != null && !options.some((option) => option.id === value);
  return {
    value:
      value ?? (hasDefaultOption ? BUDGET_DEFAULT_OPTION_VALUE : undefined),
    customSelectedValue: isUnheld ? value : undefined,
  };
};

/**
 * Maps the value a budget selector reports back to a budget id.
 * @param selected - the option value the selector reported
 * @returns the budget id, or `null` for the Default option
 */
export const toBudgetId = (selected: string): string | null =>
  selected === BUDGET_DEFAULT_OPTION_VALUE ? null : selected;

/**
 * A budget value as read-only text, built by {@link getBudgetLabelProps}. Renders nothing for a `null`
 * value when there is no Default option.
 */
export const BudgetValueLabel: FC<BudgetLabelInput> = (input) => {
  const props = getBudgetLabelProps(input);
  return props ? <BudgetOptionLabel {...props} /> : null;
};
