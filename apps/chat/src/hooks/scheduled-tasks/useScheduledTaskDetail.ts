import type { ScheduledTaskDto } from '@epam/ai-dial-chat-api-client';
import { getApiErrorStatus } from '@epam/ai-dial-chat-hooks/utils';
import {
  type Dispatch,
  type SetStateAction,
  useEffect,
  useRef,
  useState,
} from 'react';
import { getScheduledTask } from '../../server-api/scheduled-tasks.api';

/** Inputs of `useScheduledTaskDetail`. */
export interface ScheduledTaskDetailOptions {
  /** Whether scheduled tasks are enabled; nothing loads while they are off. */
  isEnabled: boolean;
  /** The task to load; nothing loads while it is empty. */
  scheduleId: string;
  /** Bump to load the task again (retry). */
  fetchToken: number;
  /** Called synchronously when a load starts, before any state of it is set. */
  onLoadStart?: () => void;
  /** Called with the task a load returned, unless the load was superseded. */
  onLoaded?: (task: ScheduledTaskDto) => void;
}

/** The loaded task and the state of its request. */
export interface ScheduledTaskDetail {
  /** The loaded task; `null` until a load succeeds. */
  task: ScheduledTaskDto | null;
  /** Replaces the task, e.g. after a pause, resume or optimistic update. */
  setTask: Dispatch<SetStateAction<ScheduledTaskDto | null>>;
  /** Whether a load is in flight. Starts `true`. */
  isTaskLoading: boolean;
  /** The last load failure other than 404. */
  taskError: Error | null;
  /** Whether the last load answered 404. */
  isNotFound: boolean;
  /** Marks the task as not found, e.g. when a save answers 404. */
  setIsNotFound: Dispatch<SetStateAction<boolean>>;
}

/**
 * Loads one scheduled task for its detail and edit pages, so the page never imports
 * `server-api`. A load starts on mount and whenever the feature flag, the
 * schedule or `fetchToken` changes; a superseded load never writes state.
 * Callbacks are read when they fire, so new identities never reload.
 */
export const useScheduledTaskDetail = ({
  isEnabled,
  scheduleId,
  fetchToken,
  onLoadStart,
  onLoaded,
}: ScheduledTaskDetailOptions): ScheduledTaskDetail => {
  const [task, setTask] = useState<ScheduledTaskDto | null>(null);
  const [isTaskLoading, setIsTaskLoading] = useState(true);
  const [taskError, setTaskError] = useState<Error | null>(null);
  const [isNotFound, setIsNotFound] = useState(false);
  const callbacksRef = useRef({ onLoadStart, onLoaded });
  useEffect(() => {
    callbacksRef.current = { onLoadStart, onLoaded };
  });

  useEffect(() => {
    if (!isEnabled || !scheduleId) {
      setIsTaskLoading(false);
      return;
    }

    callbacksRef.current.onLoadStart?.();

    const cancelled = { value: false };

    const load = async () => {
      setIsTaskLoading(true);
      setTaskError(null);
      setIsNotFound(false);
      try {
        const result = await getScheduledTask(scheduleId);
        if (!cancelled.value) {
          setTask(result);
          callbacksRef.current.onLoaded?.(result);
        }
      } catch (err) {
        if (!cancelled.value) {
          if (getApiErrorStatus(err) === 404) {
            setIsNotFound(true);
          } else {
            setTaskError(
              err instanceof Error
                ? err
                : new Error('Failed to load the scheduled task'),
            );
          }
        }
      } finally {
        if (!cancelled.value) {
          setIsTaskLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled.value = true;
    };
  }, [isEnabled, scheduleId, fetchToken]);

  return { task, setTask, isTaskLoading, taskError, isNotFound, setIsNotFound };
};
