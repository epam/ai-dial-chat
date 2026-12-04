import type {
  DefaultBudgetResponseDto,
  UserBudgetsResponseDto,
} from '@epam/ai-dial-chat-api-client';
import { userApi } from './api-client';

/** The DIAL Core budgets (packages) the current user holds, with the user's default pick. */
export const getUserBudgets = (): Promise<UserBudgetsResponseDto> =>
  userApi.getUserBudgets();

/**
 * Saves the pick as the user's DIAL Core default budget.
 * @param budget - the `budget` id of the package, or `null` to clear the default
 */
export const putUserDefaultBudget = (
  budget: string | null,
): Promise<DefaultBudgetResponseDto> =>
  userApi.putUserDefaultBudget({ updateDefaultBudgetRequestDto: { budget } });
