import type {
  AvatarColorEntry,
  BudgetOptionIcon,
  BudgetOptionLabelColors,
} from '@epam/ai-dial-chat-shared';

/** One budget the user holds, as the form's Budget selector lists it. */
export interface ScheduledTaskBudgetOption {
  /** The budget id, the option value and what the host sends as `budget`. */
  id: string;
  /** Title of the budget. */
  title: string;
  /** Cost object of the budget, shown as secondary text. */
  costObject: string;
  /** Tile colors of the budget's package icon. */
  iconTint: AvatarColorEntry;
}

/** Localized strings of the Budget field; every one has an English default. */
export interface ScheduledTaskBudgetLabels {
  /** Visible label of the field. Defaults to `'Budget'`. */
  label?: string;
  /** Text before the Default budget's name in the Default option. Defaults to `'Default ('`. */
  defaultOptionPrefix?: string;
  /** Text after the Default budget's name in the Default option. Defaults to `')'`. */
  defaultOptionSuffix?: string;
  /** Text of the Default option when no default budget resolves. Defaults to `'Default'`. */
  defaultOptionNone?: string;
  /** Announced while the field's skeleton is shown (`isLoading`). Defaults to `'Loading budgets'`. */
  loadingLabel?: string;
}

/** Color overrides of the Budget field, applied as CSS custom properties. */
export type ScheduledTaskBudgetColors = BudgetOptionLabelColors;

/** Typography overrides of the Budget field; each value is a kit `dial-*-text` class. */
export interface ScheduledTaskBudgetClassNames {
  /** Class of the budget title and the Default option's wording. Defaults to inheriting the surrounding text. */
  titleClassName?: string;
  /** Class of the cost object. Defaults to inheriting the surrounding text. */
  costObjectClassName?: string;
  /** Class of the read-only value. Defaults to `'dial-small-text'`. */
  readOnlyValueClassName?: string;
}

/** What the host supplies so the form can offer a Budget field. */
export interface ScheduledTaskCreateFormBudget {
  /** The budgets the user holds, in the order they are listed after the Default option. */
  options: ScheduledTaskBudgetOption[];
  /** The budget the Default option stands for; omit it and the Default option reads `labels.defaultOptionNone`. */
  defaultBudget?: ScheduledTaskBudgetOption;
  /** When `true` the field shows `readOnlyDisplay` as text instead of a selector. Defaults to `false`. */
  isReadOnly?: boolean;
  /** The budget shown as read-only text while `isReadOnly` is `true`. */
  readOnlyDisplay?: ScheduledTaskBudgetOption;
  /** When `true` the field shows a placeholder bar in place of the selector while the host is still preparing the budgets and the Default option. Defaults to `false`. */
  isLoading?: boolean;
  /** Localized strings, each with an English default. */
  labels?: ScheduledTaskBudgetLabels;
  /** Color overrides. */
  colors?: ScheduledTaskBudgetColors;
  /** Typography class overrides. */
  classNames?: ScheduledTaskBudgetClassNames;
}

/** A budget the details section shows, already prepared by the host. */
export interface ScheduledTaskBudgetDisplay {
  /** Title of the budget, or its raw id when the user no longer holds it. */
  title: string;
  /** Cost object shown after the title in secondary text; omit it for a raw id. */
  costObject?: string;
  /** Which icon leads the value. Defaults to no icon. */
  icon?: BudgetOptionIcon;
  /** Tile colors of the tinted icon. */
  iconTint?: AvatarColorEntry;
  /** Text before the title, such as `'Default ('`. */
  prefix?: string;
  /** Text after the cost object, such as `')'`. */
  suffix?: string;
}
