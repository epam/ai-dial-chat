import type {
  UserBudgetDto,
  UserBudgetWindowStatsDto,
} from '@epam/ai-dial-chat-api-client';
import { UsagePeriod } from '../usage/usage-period';

/** One window of the picked package that the composer banner may report on. */
export interface PackageBannerRow {
  /** `Day` or `Month`: a package has no week window. */
  period: UsagePeriod.Day | UsagePeriod.Month;
  /** The window's spend and limit, as DIAL Core sent them. */
  stat: UserBudgetWindowStatsDto;
}

/**
 * Picks the day and month windows of the picked package that apply to the selected deployment. A
 * package with `windows` applies to every deployment; one with `slices` contributes the windows of the
 * slice whose id equals the deployment id, and nothing for a deployment with no slice (an agent, or a
 * model nothing has been spent on).
 * @param budgets - the user's packages, as DIAL Core listed them
 * @param selectedBudget - the `budget` id of the pick, or `null` when none is picked
 * @param deploymentId - id of the selected deployment
 * @returns the day row then the month row, or an empty array when no row applies
 */
export const selectPackageBannerRows = (
  budgets: readonly UserBudgetDto[],
  selectedBudget: string | null,
  deploymentId: string | undefined,
): PackageBannerRow[] => {
  if (selectedBudget === null) return [];
  const picked = budgets.find((entry) => entry.budget === selectedBudget);
  if (!picked) return [];

  const windows =
    picked.windows ??
    picked.slices?.find((slice) => slice.slice === deploymentId)?.windows;
  if (!windows) return [];

  return [
    { period: UsagePeriod.Day, stat: windows.day },
    { period: UsagePeriod.Month, stat: windows.month },
  ];
};
