import { useRefreshUsageAfterGeneration } from '@epam/ai-dial-chat-hooks/usage-limits';
import { useUserBudgetsContext } from '../../context/UserBudgetsContext';

/**
 * Tells `UserBudgetsContext` that a response finished when a surface's
 * streaming flag goes from on to off, so the package figures are re-read once.
 * @param isStreaming - whether the surface is currently streaming a response
 */
export const useNotifyBudgetsAfterGeneration = (isStreaming: boolean): void => {
  const { notifyGenerationCompleted } = useUserBudgetsContext();

  // The context coalesces overlapping reads itself, so nothing waits on a load here.
  useRefreshUsageAfterGeneration({
    isGenerationInProgress: isStreaming,
    isLoading: false,
    refresh: notifyGenerationCompleted,
  });
};
