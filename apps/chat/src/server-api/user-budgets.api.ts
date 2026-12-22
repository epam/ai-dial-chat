import type { UserBudgetsResponseDto } from '@epam/ai-dial-chat-api-client';
import { userApi } from './api-client';

/** The DIAL Core budgets (packages) the current user holds, with DIAL Core's default budget. */
export const getUserBudgets = (): Promise<UserBudgetsResponseDto> =>
  userApi.getUserBudgets();
