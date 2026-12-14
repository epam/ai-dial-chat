import { PublishTargetTakenError } from '@epam/ai-dial-chat-hooks/catalog';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useNotification } from '../../../context/NotificationContext';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import { EntityOperation } from '../../../types/entity-notification';
import { usePublishErrorNotification } from '../usePublishErrorNotification';

vi.mock('../../../context/NotificationContext');

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mockShowNotification = vi.fn();

const setOnLine = (isOnLine: boolean) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(isOnLine);
};

/** Shapes an error the way the generated API client does, so `getApiErrorDetails` can read it. */
const apiError = (body: unknown, status = 500) => ({
  response: {
    status,
    clone: () => ({ json: async () => body }),
    json: async () => body,
    headers: { get: () => null },
  },
});

describe('usePublishErrorNotification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    setOnLine(true);
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(mockShowNotification),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the rename-or-choose-another-folder text for a taken path, not the raw message', async () => {
    const { result } = renderHook(() => usePublishErrorNotification());

    result.current(
      new PublishTargetTakenError(
        apiError({ message: 'Target resource already exists: x' }, 409),
      ),
    );

    await waitFor(() =>
      expect(mockShowNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        title: 'publish.failedTitle',
        message: 'publish.targetTakenMessage',
      }),
    );
  });

  it('adds the version part to the taken-path text for a versioned resource', async () => {
    const { result } = renderHook(() => usePublishErrorNotification());

    result.current(
      new PublishTargetTakenError(apiError({ message: 'x' }, 409)),
      undefined,
      { isVersioned: true },
    );

    await waitFor(() =>
      expect(mockShowNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        title: 'publish.failedTitle',
        message: 'publish.targetTakenVersionedMessage',
      }),
    );
  });

  it('shows the taken-path text even while offline is reported', async () => {
    setOnLine(false);
    const { result } = renderHook(() => usePublishErrorNotification());

    result.current(
      new PublishTargetTakenError(apiError({ message: 'x' }, 409)),
    );

    await waitFor(() =>
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'publish.targetTakenMessage' }),
      ),
    );
  });

  it('shows the translated in-progress text for a publish that is already running, not the raw message', async () => {
    const { result } = renderHook(() => usePublishErrorNotification());

    result.current(
      apiError(
        {
          statusCode: 409,
          message: 'This application is already being published',
          code: 'publish-in-progress',
        },
        409,
      ),
    );

    await waitFor(() =>
      expect(mockShowNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        title: 'publish.failedTitle',
        message: 'publish.inProgressMessage',
      }),
    );
  });

  it('shows a connection-specific error notification without a request ID while offline', async () => {
    setOnLine(false);
    const { result } = renderHook(() => usePublishErrorNotification());

    result.current(new TypeError('Failed to fetch'));

    await waitFor(() =>
      expect(mockShowNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        title: 'publish.failedTitle',
        message: 'publish.networkErrorMessage',
      }),
    );
  });

  it('shows the server-provided error message with the trace ID for a backend error', async () => {
    const { result } = renderHook(() => usePublishErrorNotification());

    result.current(
      apiError({
        message: 'Upstream rejected the request',
        traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01',
      }),
    );

    await waitFor(() =>
      expect(mockShowNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        title: 'publish.failedTitle',
        message: 'Upstream rejected the request',
        requestId: '4bf92f3577b34da6a3ce929d0e0e4736',
      }),
    );
  });

  it.each([
    [409, 'This application is already being published'],
    [502, "Failed to read the application's dependencies"],
  ])(
    'shows the server message of an application publish answered %i',
    async (status, message) => {
      const { result } = renderHook(() => usePublishErrorNotification());

      result.current(apiError({ message, statusCode: status }, status));

      await waitFor(() =>
        expect(mockShowNotification).toHaveBeenCalledWith({
          variant: NotificationVariant.Error,
          title: 'publish.failedTitle',
          message,
          requestId: undefined,
        }),
      );
    },
  );

  it('names the missing attachment files when publish is refused with conversationAttachmentMissing', async () => {
    const { result } = renderHook(() => usePublishErrorNotification());

    result.current(
      apiError(
        {
          statusCode: 422,
          code: 'conversationAttachmentMissing',
          message:
            'The conversation references attachment files that no longer exist: files/bucket-123/old.pdf',
          missingFiles: ['files/bucket-123/old.pdf'],
        },
        422,
      ),
    );

    await waitFor(() =>
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: NotificationVariant.Error,
          title: 'publish.failedTitle',
          message: expect.stringContaining('files/bucket-123/old.pdf'),
        }),
      ),
    );
  });

  it('falls back to the generic message when the error carries no server message', async () => {
    const { result } = renderHook(() => usePublishErrorNotification());

    result.current({});

    await waitFor(() =>
      expect(mockShowNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        title: 'publish.failedTitle',
        message: 'publish.failedMessage',
        requestId: undefined,
      }),
    );
  });

  it('shows the notification without a request ID when the error carries no trace ID', async () => {
    const { result } = renderHook(() => usePublishErrorNotification());

    result.current(new Error('boom'));

    await waitFor(() =>
      expect(mockShowNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        title: 'publish.failedTitle',
        message: 'boom',
        requestId: undefined,
      }),
    );
  });

  it('logs the underlying error for diagnostics', async () => {
    const { result } = renderHook(() => usePublishErrorNotification());
    const error = new Error('boom');

    result.current(error);

    expect(console.error).toHaveBeenCalledWith('Publish request failed', error);
  });

  /*
   * [#8445](https://github.com/epam/ai-dial-chat/issues/8445): a failed Unpublish was reported as "Publish failed", which is
   * what the user saw in the notification after clicking Unpublish.
   */
  describe('for an unpublish request', () => {
    it('titles the notification after the operation that failed', async () => {
      const { result } = renderHook(() => usePublishErrorNotification());

      result.current(new Error('boom'), EntityOperation.UnpublishRequested);

      await waitFor(() =>
        expect(mockShowNotification).toHaveBeenCalledWith({
          variant: NotificationVariant.Error,
          title: 'publish.unpublishFailedTitle',
          message: 'boom',
          requestId: undefined,
        }),
      );
    });

    it('falls back to the unpublish-specific generic message', async () => {
      const { result } = renderHook(() => usePublishErrorNotification());

      result.current({}, EntityOperation.UnpublishRequested);

      await waitFor(() =>
        expect(mockShowNotification).toHaveBeenCalledWith({
          variant: NotificationVariant.Error,
          title: 'publish.unpublishFailedTitle',
          message: 'publish.unpublishFailedMessage',
          requestId: undefined,
        }),
      );
    });

    it('shows the unpublish-specific connection message while offline', async () => {
      setOnLine(false);
      const { result } = renderHook(() => usePublishErrorNotification());

      result.current(
        new TypeError('Failed to fetch'),
        EntityOperation.UnpublishRequested,
      );

      await waitFor(() =>
        expect(mockShowNotification).toHaveBeenCalledWith({
          variant: NotificationVariant.Error,
          title: 'publish.unpublishFailedTitle',
          message: 'publish.unpublishNetworkErrorMessage',
        }),
      );
    });

    it('logs the operation that failed', () => {
      const { result } = renderHook(() => usePublishErrorNotification());
      const error = new Error('boom');

      result.current(error, EntityOperation.UnpublishRequested);

      expect(console.error).toHaveBeenCalledWith(
        'Unpublish request failed',
        error,
      );
    });
  });

  it('keeps the publish copy for any other operation', async () => {
    const { result } = renderHook(() => usePublishErrorNotification());

    result.current(new Error('boom'), EntityOperation.PublishRequested);

    await waitFor(() =>
      expect(mockShowNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        title: 'publish.failedTitle',
        message: 'boom',
        requestId: undefined,
      }),
    );
  });
});
