import type {
  SaveScheduledTaskBudgetsRequestDto,
  SaveScheduledTaskBudgetsResponseDto,
  ScheduledTaskBudgetFailureDto,
} from '@epam/ai-dial-chat-api-client';

/** What a run of save requests achieved, even when one of them threw. */
export interface TaskBudgetSaveOutcome {
  /** Ids of the tasks the BFF rewrote, across every request. */
  updated: string[];
  /** Tasks the BFF could not rewrite, across every request. */
  failed: ScheduledTaskBudgetFailureDto[];
  /** The stored scheduled-tasks default the last answer reported; `undefined` when no request was answered. */
  defaultBudget: string | null | undefined;
  /** The error of the request that threw, which stopped the run; `undefined` when every request was answered. */
  error?: unknown;
}

/**
 * Sends the save requests one after another and collects what they achieved; the first request that throws stops the run and is reported in `error`.
 * @param save - sends one request
 * @param payloads - the request bodies, in order
 */
export const sendTaskBudgetPayloads = async (
  save: (
    body: SaveScheduledTaskBudgetsRequestDto,
  ) => Promise<SaveScheduledTaskBudgetsResponseDto>,
  payloads: readonly SaveScheduledTaskBudgetsRequestDto[],
): Promise<TaskBudgetSaveOutcome> => {
  const outcome: TaskBudgetSaveOutcome = {
    updated: [],
    failed: [],
    defaultBudget: undefined,
  };
  for (const payload of payloads) {
    try {
      const response = await save(payload);
      outcome.updated.push(...response.updated);
      outcome.failed.push(...response.failed);
      outcome.defaultBudget = response.defaultBudget;
    } catch (error) {
      outcome.error = error;
      break;
    }
  }
  return outcome;
};
