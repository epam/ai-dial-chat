import type { ScheduledTaskRunDto } from '@epam/ai-dial-chat-api-client';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { UseScheduledTaskRunsResult } from '../../../../hooks/scheduled-tasks/useScheduledTaskRuns';
import TaskHistorySection from '../TaskHistorySection';

const mockNavigate = vi.fn();
vi.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
}));

const mockConversations: { id: string; isUnread?: boolean }[] = [];
vi.mock('../../../../context/ConversationsContext', () => ({
  useConversations: () => ({ conversations: mockConversations }),
}));

const makeHistory = (
  items: ScheduledTaskRunDto[] = [],
): UseScheduledTaskRunsResult =>
  ({
    items,
    isLoading: false,
    isLoadingMore: false,
    error: null,
    hasMore: false,
    loadMore: vi.fn(),
    refetch: vi.fn(),
  }) as unknown as UseScheduledTaskRunsResult;

const renderSection = (
  scheduleId = 'schedule-1',
  items: ScheduledTaskRunDto[] = [],
) =>
  render(
    <TaskHistorySection
      history={makeHistory(items)}
      currentRunId="run-1"
      scheduleId={scheduleId}
    />,
  );

describe('TaskHistorySection', () => {
  it('renders the History accordion expanded with its run rows by default', () => {
    renderSection('schedule-1', [
      { id: 'run-1', status: 'Success', startTime: new Date().toISOString() },
    ]);

    const historyButton = screen.getByRole('button', {
      name: 'scheduledTasks.detail.historyTitle',
    });
    expect(historyButton.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('listitem')).toBeTruthy();
  });

  it('resets to expanded when the schedule changes while collapsed', async () => {
    const user = userEvent.setup();
    const { rerender } = renderSection('schedule-1');

    const historyButton = screen.getByRole('button', {
      name: 'scheduledTasks.detail.historyTitle',
    });
    await user.click(historyButton);
    expect(historyButton.getAttribute('aria-expanded')).toBe('false');

    rerender(
      <TaskHistorySection
        history={makeHistory()}
        currentRunId="run-1"
        scheduleId="schedule-2"
      />,
    );
    expect(historyButton.getAttribute('aria-expanded')).toBe('true');
  });

  it('opens a failed run conversation from the translated link in its expanded details', async () => {
    const user = userEvent.setup();
    renderSection('schedule-1', [
      {
        id: 'run-2',
        status: 'Error',
        startTime: new Date().toISOString(),
        errorText: 'connection timeout',
        conversationId: 'conversations/bucket/run-2',
      },
    ]);

    await user.click(
      screen.getByRole('button', {
        name: /^scheduledTasks\.detail\.statusError /,
      }),
    );
    expect(mockNavigate).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole('button', {
        name: 'scheduledTasks.detail.historyOpenConversationLabel',
      }),
    );
    expect(mockNavigate).toHaveBeenCalledOnce();
  });

  it('opens a run conversation whose title holds literal percent escapes at its encoded route', async () => {
    const user = userEvent.setup();
    renderSection('s1', [
      {
        id: 'r1',
        status: 'Error',
        startTime: new Date().toISOString(),
        errorText: 'connection timeout',
        conversationId:
          'conversations/bkt/.scheduler/s1/gpt-4o__50%2525%20done%252FQ1__r1',
      },
    ]);

    await user.click(
      screen.getByRole('button', {
        name: /^scheduledTasks\.detail\.statusError /,
      }),
    );
    await user.click(
      screen.getByRole('button', {
        name: 'scheduledTasks.detail.historyOpenConversationLabel',
      }),
    );

    expect(mockNavigate).toHaveBeenLastCalledWith(
      '/conversations/bkt/.scheduler/s1/gpt-4o__50%2525%20done%252FQ1__r1',
    );
  });

  it('shows the unavailable message without a retry action when the task is unavailable', () => {
    render(
      <TaskHistorySection
        history={{
          ...makeHistory(),
          error: new Error('Not found'),
        }}
        currentRunId="run-1"
        scheduleId="schedule-1"
        isUnavailable
      />,
    );

    expect(
      screen.getByText(
        'scheduledTasks.conversationPanel.historyUnavailableLabel',
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText('scheduledTasks.detail.historyErrorLabel'),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: 'buttons.retry' })).toBeNull();
  });
});
