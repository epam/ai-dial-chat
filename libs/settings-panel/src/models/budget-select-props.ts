import type {
  BudgetDefaultOption,
  BudgetOptionLabelColors,
} from '@epam/ai-dial-chat-shared';
import type { BudgetOption } from './budget-assignments-props';

/** The Default option of a {@link BudgetSelectProps} selector: the host's wording (`prefix`, `suffix`, `noneLabel`) around the budget it stands for. Alias of the shared `BudgetDefaultOption`. */
export type BudgetSelectDefaultOption = BudgetDefaultOption;

/** Props for `BudgetSelect`. */
export interface BudgetSelectProps {
  /** Accessible name of the selector. */
  ariaLabel: string;
  /** The budgets the user holds, in the order they are listed. */
  options: BudgetOption[];
  /** The picked budget id; `null` shows the Default option when `defaultOption` is given, else the placeholder. */
  value: string | null;
  /** Called with the budget id the user picked, or `null` for the Default option. */
  onChange: (budgetId: string | null) => void;
  /** Adds the Default option as the first option; omitted offers none. */
  defaultOption?: BudgetSelectDefaultOption;
  /** Text shown while nothing is picked and there is no Default option. */
  placeholder?: string;
  /** Colour overrides of the budget labels. */
  labelColors?: BudgetOptionLabelColors;
  /** Typography class of the budget title and the Default wording. */
  valueClassName?: string;
  /** Typography class of the cost object. */
  costObjectClassName?: string;
  /** Extra classes on the selector root. Defaults to `'w-auto min-w-0'`. */
  className?: string;
}
