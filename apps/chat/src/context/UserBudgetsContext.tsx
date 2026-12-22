import {
  resolveChatsBudget,
  resolveTasksDefaultBudget,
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
import { getUserBudgets } from '../server-api/user-budgets.api';
import { useUserConfig } from './UserConfigContext';

/** The user's DIAL Core budgets (packages) and the budgets assigned to Chats and Scheduled tasks, as shared by the whole app. */
export type UserBudgetsContextValue = Pick<
  UseUserBudgetsResult,
  | 'budgets'
  | 'defaultBudget'
  | 'budgetMandatory'
  | 'costObject'
  | 'hasLoaded'
  | 'loadError'
  | 'reload'
  | 'notifyGenerationCompleted'
> & {
  /**
   * The Chats budget: `chat.budget` of the user config while the user holds it, else DIAL Core's default.
   * `null` while the assignments are pending, so no call carries `X-DIAL-BUDGET` before it is known.
   */
  selectedBudget: string | null;
  /**
   * The budget a task on Default is shown with: `scheduler.budget` while the user holds it, else DIAL Core's default
   * while the user holds it, else `null`. `null` while the assignments are pending.
   */
  tasksDefaultBudget: string | null;
  /** `true` until the budget list has loaded; `selectedBudget` and `tasksDefaultBudget` are not final before. */
  isAssignmentsPending: boolean;
};

const UserBudgetsContext = createContext<UserBudgetsContextValue | undefined>(
  undefined,
);

interface Props {
  children: ReactNode;
}

/**
 * Loads the signed-in user's budgets once, derives the Chats budget and the Scheduled tasks default
 * from them and the user config, and is the only writer of the Chats budget that transports read
 * outside React (`setSelectedBudget`). It mounts only after the user config has loaded (`UserConfigProvider`
 * renders a spinner instead of its children until then), so the user config is always ready here.
 */
export const UserBudgetsProvider: FC<Props> = ({ children }) => {
  const {
    budgets,
    defaultBudget,
    budgetMandatory,
    costObject,
    hasLoaded,
    loadError,
    reload,
    notifyGenerationCompleted,
  } = useUserBudgets({ getUserBudgets });
  const { chatBudget, schedulerBudget } = useUserConfig();

  const isAssignmentsPending = !hasLoaded;

  const selectedBudget = useMemo(
    () =>
      isAssignmentsPending
        ? null
        : resolveChatsBudget({ chatBudget, defaultBudget, budgets }),
    [isAssignmentsPending, chatBudget, defaultBudget, budgets],
  );
  const tasksDefaultBudget = useMemo(
    () =>
      isAssignmentsPending
        ? null
        : resolveTasksDefaultBudget({
            schedulerBudget,
            defaultBudget,
            budgets,
          }),
    [isAssignmentsPending, schedulerBudget, defaultBudget, budgets],
  );

  useEffect(() => {
    setSelectedBudget(selectedBudget);
  }, [selectedBudget]);

  useEffect(() => () => setSelectedBudget(null), []);

  const value = useMemo(
    (): UserBudgetsContextValue => ({
      budgets,
      defaultBudget,
      selectedBudget,
      tasksDefaultBudget,
      isAssignmentsPending,
      budgetMandatory,
      costObject,
      hasLoaded,
      loadError,
      reload,
      notifyGenerationCompleted,
    }),
    [
      budgets,
      defaultBudget,
      selectedBudget,
      tasksDefaultBudget,
      isAssignmentsPending,
      budgetMandatory,
      costObject,
      hasLoaded,
      loadError,
      reload,
      notifyGenerationCompleted,
    ],
  );

  return (
    <UserBudgetsContext.Provider value={value}>
      {children}
    </UserBudgetsContext.Provider>
  );
};

/** The user's budgets and their assignments; throws outside `UserBudgetsProvider`. */
export const useUserBudgetsContext = (): UserBudgetsContextValue => {
  const context = useContext(UserBudgetsContext);
  if (context == null) {
    throw new Error(
      'useUserBudgetsContext must be used within a UserBudgetsProvider',
    );
  }
  return context;
};
