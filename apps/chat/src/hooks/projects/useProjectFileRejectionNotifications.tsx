import { useCallback } from 'react';
import { useNotification } from '../../context/NotificationContext';

/**
 * Returns the project form's `onContextFilesRejected`: one error toast per add,
 * with one line per rejected file naming the file and the reason. One toast keeps
 * a large drop to a single alert instead of a stack of them. A plain toast
 * dismisses itself, so the form keeps no error for a file that never joined the list.
 */
export const useProjectFileRejectionNotifications = (): ((
  messages: string[],
) => void) => {
  const { showErrorNotification } = useNotification();

  return useCallback(
    (messages: string[]) => {
      if (messages.length === 0) return;
      showErrorNotification({
        message:
          messages.length === 1 ? (
            messages[0]
          ) : (
            <ul>
              {messages.map((message, index) => (
                <li key={index}>{message}</li>
              ))}
            </ul>
          ),
      });
    },
    [showErrorNotification],
  );
};
