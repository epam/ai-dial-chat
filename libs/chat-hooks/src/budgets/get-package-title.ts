import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';

/**
 * The name shown for a package: its `displayName` when that is non-blank, otherwise its `budget` id.
 * One rule for the card title, the radio name and the user-menu caption.
 * @param budget - the package entry, or just the fields the title needs
 */
export const getPackageTitle = (
  budget: Pick<UserBudgetDto, 'budget' | 'displayName'>,
): string => {
  const displayName = budget.displayName?.trim();
  return displayName ? displayName : budget.budget;
};
