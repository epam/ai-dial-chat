import type { ScheduledTaskDto } from '@epam/ai-dial-chat-api-client';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getScheduledTask } from '../../../server-api/scheduled-tasks.api';
import { useScheduledTaskDetail } from '../useScheduledTaskDetail';

vi.mock('../../../server-api/scheduled-tasks.api', () => ({
  getScheduledTask: vi.fn(),
}));

const TASK = { id: 'task-1', isActive: true } as unknown as ScheduledTaskDto;

const notFound = () =>
  Object.assign(new Error('Not found'), {
    response: { status: 404, json: () => Promise.resolve({}) },
  });

describe('useScheduledTaskDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads the task, reports it and clears the loading flag', async () => {
    vi.mocked(getScheduledTask).mockResolvedValue(TASK);
    const onLoadStart = vi.fn();
    const onLoaded = vi.fn();

    const { result } = renderHook(() =>
      useScheduledTaskDetail({
        isEnabled: true,
        scheduleId: 'task-1',
        fetchToken: 0,
        onLoadStart,
        onLoaded,
      }),
    );

    expect(result.current.isTaskLoading).toBe(true);
    expect(onLoadStart).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.isTaskLoading).toBe(false));
    expect(result.current.task).toBe(TASK);
    expect(onLoaded).toHaveBeenCalledWith(TASK);
    expect(getScheduledTask).toHaveBeenCalledWith('task-1');
  });

  it('loads nothing while scheduled tasks are disabled', () => {
    const onLoadStart = vi.fn();

    const { result } = renderHook(() =>
      useScheduledTaskDetail({
        isEnabled: false,
        scheduleId: 'task-1',
        fetchToken: 0,
        onLoadStart,
      }),
    );

    expect(result.current.isTaskLoading).toBe(false);
    expect(getScheduledTask).not.toHaveBeenCalled();
    expect(onLoadStart).not.toHaveBeenCalled();
  });

  it('marks a 404 as not found', async () => {
    vi.mocked(getScheduledTask).mockRejectedValue(notFound());

    const { result } = renderHook(() =>
      useScheduledTaskDetail({
        isEnabled: true,
        scheduleId: 'gone',
        fetchToken: 0,
      }),
    );

    await waitFor(() => expect(result.current.isNotFound).toBe(true));
    expect(result.current.taskError).toBeNull();
  });

  it('keeps any other failure as the task error', async () => {
    const failure = new Error('boom');
    vi.mocked(getScheduledTask).mockRejectedValue(failure);

    const { result } = renderHook(() =>
      useScheduledTaskDetail({
        isEnabled: true,
        scheduleId: 'task-1',
        fetchToken: 0,
      }),
    );

    await waitFor(() => expect(result.current.taskError).toBe(failure));
    expect(result.current.isNotFound).toBe(false);
  });

  it('loads again when the fetch token changes and ignores a superseded load', async () => {
    let resolveFirst: (task: ScheduledTaskDto) => void = () => undefined;
    const second = { ...TASK, id: 'task-2' } as ScheduledTaskDto;
    vi.mocked(getScheduledTask)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockResolvedValueOnce(second);
    const onLoaded = vi.fn();

    const { result, rerender } = renderHook(
      ({ fetchToken }) =>
        useScheduledTaskDetail({
          isEnabled: true,
          scheduleId: 'task-1',
          fetchToken,
          onLoaded,
        }),
      { initialProps: { fetchToken: 0 } },
    );
    rerender({ fetchToken: 1 });
    await waitFor(() => expect(result.current.task).toBe(second));
    await act(async () => {
      resolveFirst(TASK);
    });

    expect(result.current.task).toBe(second);
    expect(onLoaded).toHaveBeenCalledTimes(1);
  });

  it('lets the page mark the task as not found after a save', async () => {
    vi.mocked(getScheduledTask).mockResolvedValue(TASK);

    const { result } = renderHook(() =>
      useScheduledTaskDetail({
        isEnabled: true,
        scheduleId: 'task-1',
        fetchToken: 0,
      }),
    );
    await waitFor(() => expect(result.current.isTaskLoading).toBe(false));
    act(() => result.current.setIsNotFound(true));

    expect(result.current.isNotFound).toBe(true);
  });
  it('neither reloads on new callback identities nor reports to a stale callback', async () => {
    let resolveTask: (task: ScheduledTaskDto) => void = () => undefined;
    vi.mocked(getScheduledTask).mockImplementation(
      () =>
        new Promise<ScheduledTaskDto>((resolve) => {
          resolveTask = resolve;
        }),
    );
    const firstOnLoaded = vi.fn();
    const latestOnLoaded = vi.fn();
    const options = {
      isEnabled: true,
      scheduleId: 'task-1',
      fetchToken: 0,
    };

    const { result, rerender } = renderHook(
      ({ onLoadStart, onLoaded }) =>
        useScheduledTaskDetail({ ...options, onLoadStart, onLoaded }),
      { initialProps: { onLoadStart: vi.fn(), onLoaded: firstOnLoaded } },
    );
    /* An edit page passes inline closures, so every render brings new ones. */
    rerender({ onLoadStart: vi.fn(), onLoaded: vi.fn() });
    rerender({ onLoadStart: vi.fn(), onLoaded: latestOnLoaded });

    await act(async () => {
      resolveTask(TASK);
    });
    await waitFor(() => expect(result.current.task).toBe(TASK));
    rerender({ onLoadStart: vi.fn(), onLoaded: vi.fn() });

    expect(getScheduledTask).toHaveBeenCalledTimes(1);
    expect(latestOnLoaded).toHaveBeenCalledWith(TASK);
    expect(firstOnLoaded).not.toHaveBeenCalled();
  });
});
