import { useCallback } from 'react';
import { useNotification } from '../../context/NotificationContext';

/**
 * Returns the project form's `onContextFilesRejected`: one error toast per
 * rejected file, naming the file and the reason. A plain toast dismisses
 * itself, so the form keeps no error for a file that never joined the list.
 */
export const useProjectFileRejectionNotifications = (): ((
  messages: string[],
) => void) => {
  const { showErrorNotification } = useNotification();

  return useCallback(
    (messages: string[]) => {
      messages.forEach((message) => showErrorNotification({ message }));
    },
    [showErrorNotification],
  );
};
