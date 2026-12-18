import type { ScheduledTaskBudgetSummaryDto } from '@epam/ai-dial-chat-api-client';
import { useEffect, useRef } from 'react';
import { saveScheduledTaskBudgets } from '../../server-api/scheduled-tasks.api';
import { useScheduledTaskBudgetSummary } from './useScheduledTaskBudgetSummary';

/** Inputs of `useScheduledTaskBudgetRepair`. */
export interface ScheduledTaskBudgetRepairOptions {
  /** Whether the repair may run: the scheduler can be written and the user holds two or more budgets. Nothing is requested while `false`. */
  isEnabled: boolean;
  /** Called once a repair has rewritten at least one schedule, so the host can read its list again. */
  onRepaired: () => void;
}

/**
 * Reads the light budget summary each time `isEnabled` turns on and, when it reports Default tasks
 * left pending, sends the empty save that moves them. It shows nothing and ignores any failure.
 */
export const useScheduledTaskBudgetRepair = ({
  isEnabled,
  onRepaired,
}: ScheduledTaskBudgetRepairOptions): void => {
  const { summary } = useScheduledTaskBudgetSummary({ isEnabled });
  const handledSummaryRef = useRef<ScheduledTaskBudgetSummaryDto | undefined>(
    undefined,
  );
  const onRepairedRef = useRef(onRepaired);
  onRepairedRef.current = onRepaired;

  useEffect(() => {
    if (
      !isEnabled ||
      !summary?.syncPending ||
      handledSummaryRef.current === summary
    ) {
      return;
    }
    handledSummaryRef.current = summary;

    const repair = async () => {
      try {
        const result = await saveScheduledTaskBudgets({});
        if (result.updated.length > 0) onRepairedRef.current();
      } catch {
        /* A failed repair stays pending for the next entry. */
      }
    };
    void repair();
  }, [isEnabled, summary]);
};
