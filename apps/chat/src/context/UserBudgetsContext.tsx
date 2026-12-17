import {
  useUserBudgets,
  type UseUserBudgetsResult,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import {
  createContext,
  FC,
  ReactNode,
  useContext,
  useEffect,
  useMemo,
} from 'react';
import { setSelectedBudget } from '../server-api/budget-header';
import {
  getUserBudgets,
  putUserDefaultBudget,
} from '../server-api/user-budgets.api';

/** The user's DIAL Core budgets (packages) and pick, as shared by the whole app. */
export type UserBudgetsContextValue = Pick<
  UseUserBudgetsResult,
  | 'budgets'
  | 'selectedBudget'
  | 'budgetMandatory'
  | 'costObject'
  | 'hasLoaded'
  | 'loadError'
  | 'reload'
  | 'saveDefaultBudget'
  | 'notifyGenerationCompleted'
>;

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
    costObject,
    hasLoaded,
    loadError,
    reload,
    saveDefaultBudget,
    notifyGenerationCompleted,
  } = useUserBudgets({ getUserBudgets, putUserDefaultBudget });

  useEffect(() => {
    setSelectedBudget(selectedBudget);
  }, [selectedBudget]);

  useEffect(() => () => setSelectedBudget(null), []);

  const value = useMemo(
    (): UserBudgetsContextValue => ({
      budgets,
      selectedBudget,
      budgetMandatory,
      costObject,
      hasLoaded,
      loadError,
      reload,
      saveDefaultBudget,
      notifyGenerationCompleted,
    }),
    [
      budgets,
      selectedBudget,
      budgetMandatory,
      costObject,
      hasLoaded,
      loadError,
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
