import type {
  UserBudgetDto,
  UserBudgetsResponseDto,
} from '@epam/ai-dial-chat-api-client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const NO_BUDGETS: UserBudgetDto[] = [];

/** Host-supplied calls {@link useUserBudgets} loads and saves through. */
export interface UserBudgetsApi {
  /** Reads the budgets (packages) the caller holds and the caller's default pick. */
  getUserBudgets: () => Promise<UserBudgetsResponseDto>;
  /** Saves the pick as the caller's default budget; `null` clears it. Resolves with the stored value. */
  putUserDefaultBudget: (
    budget: string | null,
  ) => Promise<{ budget?: string | null }>;
}

/** State and actions returned by {@link useUserBudgets}. */
export interface UseUserBudgetsResult {
  /** DIAL Core's entries in Core's order; empty until the first load succeeds. */
  budgets: UserBudgetDto[];
  /** The `budget` id of the pick (the Core default), or `null` when none is picked or nothing is loaded. */
  selectedBudget: string | null;
  /** Whether DIAL Core refuses model calls that declare no budget. `false` until the first load succeeds. */
  budgetMandatory: boolean;
  /** Whether DIAL Core picks a budget itself when a call declares none. `false` until the first load succeeds. */
  autoBudgetSelection: boolean;
  /** `true` while a read is in flight, the first one included. */
  isLoading: boolean;
  /** Reads the budgets again. The last value stays in use while the read runs and if it fails. */
  reload: () => void;
  /**
   * Saves the pick as the default budget, then reloads. The stored value replaces `selectedBudget`
   * only when the save succeeds; a failed save rejects and leaves the state unchanged.
   * @param budget - the `budget` id to pick, or `null` to clear the pick
   */
  saveDefaultBudget: (budget: string | null) => Promise<void>;
  /**
   * Reports that a model response finished, so the spend is read again. Reports that overlap share one
   * read; one that arrives while a read is in flight adds a single read after it, so its spend is not missed.
   */
  notifyGenerationCompleted: () => void;
}

/**
 * Loads the caller's DIAL Core budgets (packages) on mount and on every `reload()`, and saves the pick
 * as the default budget. A newer read supersedes an older one, so a slow reply never overwrites fresher
 * data. A failed read keeps the last value; a failed first read leaves the list empty.
 * @param api - the host-supplied `getUserBudgets` and `putUserDefaultBudget` calls
 */
export const useUserBudgets = (api: UserBudgetsApi): UseUserBudgetsResult => {
  const [data, setData] = useState<UserBudgetsResponseDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [reloadToken, setReloadToken] = useState(0);
  const apiRef = useRef(api);
  apiRef.current = api;

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setIsLoading(true);
      try {
        const response = await apiRef.current.getUserBudgets();
        if (!cancelled) setData(response);
      } catch {
        // A failed read keeps the last value and shows no error state, as the spec requires.
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  const isGenerationReloadScheduledRef = useRef(false);
  const isGenerationReloadInFlightRef = useRef(false);
  const isTrailingReloadPendingRef = useRef(false);

  useEffect(() => {
    if (isLoading) {
      if (isGenerationReloadScheduledRef.current) {
        isGenerationReloadInFlightRef.current = true;
      }
      return;
    }
    isGenerationReloadScheduledRef.current = false;
    isGenerationReloadInFlightRef.current = false;
    if (isTrailingReloadPendingRef.current) {
      isTrailingReloadPendingRef.current = false;
      isGenerationReloadScheduledRef.current = true;
      reload();
    }
  }, [isLoading, reload]);

  const notifyGenerationCompleted = useCallback(() => {
    if (isGenerationReloadScheduledRef.current) {
      // A report before the scheduled read starts is covered by that read.
      if (isGenerationReloadInFlightRef.current) {
        isTrailingReloadPendingRef.current = true;
      }
      return;
    }
    isGenerationReloadScheduledRef.current = true;
    reload();
  }, [reload]);

  const saveDefaultBudget = useCallback(
    async (budget: string | null): Promise<void> => {
      const stored = await apiRef.current.putUserDefaultBudget(budget);
      setData((previous) =>
        previous
          ? { ...previous, defaultBudget: stored.budget ?? null }
          : previous,
      );
      reload();
    },
    [reload],
  );

  return useMemo(
    () => ({
      budgets: data?.budgets ?? NO_BUDGETS,
      selectedBudget: data?.defaultBudget == null ? null : data.defaultBudget,
      budgetMandatory: data?.budgetMandatory ?? false,
      autoBudgetSelection: data?.autoBudgetSelection ?? false,
      isLoading,
      reload,
      saveDefaultBudget,
      notifyGenerationCompleted,
    }),
    [data, isLoading, reload, saveDefaultBudget, notifyGenerationCompleted],
  );
};
