import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';
import { vi } from 'vitest';
import type { UserBudgetsContextValue } from '../UserBudgetsContext';

/**
 * Builds a context value around the given budgets, with inert callbacks.
 * @param budgets - the budgets the user holds, in DIAL Core's order
 * @param selectedBudget - the Chats budget
 * @param overrides - any other field of the value, such as `tasksDefaultBudget` or `defaultBudget`
 */
export const buildUserBudgetsValue = (
  budgets: UserBudgetDto[],
  selectedBudget: string | null = null,
  overrides: Partial<UserBudgetsContextValue> = {},
): UserBudgetsContextValue => ({
  budgets,
  defaultBudget: null,
  selectedBudget,
  tasksDefaultBudget: null,
  isAssignmentsPending: false,
  budgetMandatory: false,
  costObject: undefined,
  hasLoaded: true,
  loadError: undefined,
  reload: vi.fn(),
  notifyGenerationCompleted: vi.fn(),
  ...overrides,
});

/*
 * Shared mock surface for `context/UserBudgetsContext`. A spec mocks the real module with this one:
 *
 *   vi.mock('<relative>/context/UserBudgetsContext', async () =>
 *     import('<relative>/context/tests/user-budgets-context-mock'),
 *   );
 *
 * The hook is a module-level spy, so a spec that renders a component reading the budgets states the
 * budgets it wants with `holdBudgets`. The default is a user who holds none.
 */
const NO_BUDGETS_VALUE = buildUserBudgetsValue([]);

export const useUserBudgetsContext = vi.fn(
  (): UserBudgetsContextValue => NO_BUDGETS_VALUE,
);

/**
 * Makes the mocked hook answer with a user who holds the given budgets.
 * @param budgets - the budgets the user holds, in DIAL Core's order
 */
export const holdBudgets = (budgets: UserBudgetDto[]): void => {
  useUserBudgetsContext.mockReturnValue(buildUserBudgetsValue(budgets));
};

/**
 * Builds a budget entry for specs, with placeholder names only.
 * @param id - the `budget` id, `<costObject>/<name>`
 * @param displayName - the human-readable name, if any
 */
export const makeBudget = (id: string, displayName?: string): UserBudgetDto =>
  ({
    budget: id,
    costObject: id.split('/')[0],
    displayName,
    default: false,
  }) as UserBudgetDto;
