import {
  useUserBudgets,
  type UseUserBudgetsResult,
} from '@epam/ai-dial-chat-hooks';
import {
  createContext,
  FC,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { setSelectedBudget } from '../server-api/budget-header';
import {
  getUserBudgets,
  putUserDefaultBudget,
} from '../server-api/user-budgets.api';

/** The user's DIAL Core budgets (packages) and pick, as shared by the whole app. */
export interface UserBudgetsContextValue extends Pick<
  UseUserBudgetsResult,
  | 'budgets'
  | 'selectedBudget'
  | 'budgetMandatory'
  | 'autoBudgetSelection'
  | 'reload'
  | 'saveDefaultBudget'
> {
  /**
   * Reports that a model response finished. Reloads the budgets, and overlapping
   * notifications cause one reload: later ones are ignored until it settles.
   */
  notifyGenerationCompleted: () => void;
}

const UserBudgetsContext = createContext<UserBudgetsContextValue | undefined>(
  undefined,
);

interface Props {
  children: ReactNode;
}

/**
 * Loads the signed-in user's packages and pick once, and is the only writer of
 * the picked package that transports read outside React (`setSelectedBudget`).
 */
export const UserBudgetsProvider: FC<Props> = ({ children }) => {
  const {
    budgets,
    selectedBudget,
    budgetMandatory,
    autoBudgetSelection,
    isLoading,
    reload,
    saveDefaultBudget,
  } = useUserBudgets({ getUserBudgets, putUserDefaultBudget });
  const isReloadScheduledRef = useRef(false);
  const isReloadInFlightRef = useRef(false);
  const isTrailingReloadPendingRef = useRef(false);

  useEffect(() => {
    setSelectedBudget(selectedBudget);
  }, [selectedBudget]);

  useEffect(() => () => setSelectedBudget(null), []);

  useEffect(() => {
    if (isLoading) {
      if (isReloadScheduledRef.current) isReloadInFlightRef.current = true;
      return;
    }
    isReloadScheduledRef.current = false;
    isReloadInFlightRef.current = false;
    /*
     * A generation that finished while the read was in flight may not be in its
     * figures, so one more read follows; any number of such signals share it.
     */
    if (isTrailingReloadPendingRef.current) {
      isTrailingReloadPendingRef.current = false;
      isReloadScheduledRef.current = true;
      reload();
    }
  }, [isLoading, reload]);

  const notifyGenerationCompleted = useCallback(() => {
    if (isReloadScheduledRef.current) {
      // A signal before the scheduled read starts is covered by that read.
      if (isReloadInFlightRef.current) {
        isTrailingReloadPendingRef.current = true;
      }
      return;
    }
    isReloadScheduledRef.current = true;
    reload();
  }, [reload]);

  const value = useMemo(
    (): UserBudgetsContextValue => ({
      budgets,
      selectedBudget,
      budgetMandatory,
      autoBudgetSelection,
      reload,
      saveDefaultBudget,
      notifyGenerationCompleted,
    }),
    [
      budgets,
      selectedBudget,
      budgetMandatory,
      autoBudgetSelection,
      reload,
      saveDefaultBudget,
      notifyGenerationCompleted,
    ],
  );

  return (
    <UserBudgetsContext.Provider value={value}>
      {children}
    </UserBudgetsContext.Provider>
  );
};

/** The user's packages and pick; throws outside `UserBudgetsProvider`. */
export const useUserBudgetsContext = (): UserBudgetsContextValue => {
  const context = useContext(UserBudgetsContext);
  if (context == null) {
    throw new Error(
      'useUserBudgetsContext must be used within a UserBudgetsProvider',
    );
  }
  return context;
};
