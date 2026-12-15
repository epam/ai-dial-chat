import {
  ReportClientChannelDto,
  ReportClientChannelDtoResultEnum,
} from '@epam/ai-dial-chat-api-client';
import { JSON_HEADERS } from '../constants/http';
import {
  describeClientChannelDebugError,
  logClientChannelDebug,
} from '../utils/client-channel-debug';
import { clientChannelApi } from './api-client';
import {
  ApiEndpoints,
  ApiRequestError,
  getCsrfToken,
  setCsrfToken,
} from './base';

export { ReportClientChannelDtoResultEnum as ClientChannelReportResult };

const CHANNEL_ID_HEADER = 'X-DIAL-CLIENT-CHANNEL-ID';

export interface ClientChannelSubscription {
  /** SSE response body — the caller owns reading and cancelling it. */
  body: ReadableStream<Uint8Array>;
  /** Channel id assigned or resumed by DIAL Core for this subscription. */
  channelId: string;
}

/**
 * Opens the client-channel SSE subscription with a raw `fetch` — the
 * generated client cannot stream a `ReadableStream` response body, so this
 * mirrors `chat-stream.api.ts`'s `streamCompletion` precedent instead of
 * going through `clientChannelApi`.
 */
export const subscribeClientChannel = async (
  reconnectChannelId: string | undefined,
  signal: AbortSignal,
): Promise<ClientChannelSubscription> => {
  logClientChannelDebug('subscribe requested', { reconnectChannelId });
  const response = await fetch(`${ApiEndpoints.CLIENT_CHANNEL}/subscribe`, {
    method: 'POST',
    credentials: 'include',
    signal,
    headers: {
      ...JSON_HEADERS,
      ...(getCsrfToken() != null
        ? { 'X-CSRF-Token': getCsrfToken() as string }
        : {}),
      ...(reconnectChannelId
        ? { [CHANNEL_ID_HEADER]: reconnectChannelId }
        : {}),
    },
  });

  logClientChannelDebug('subscribe response', {
    status: response.status,
    channelId: response.headers.get(CHANNEL_ID_HEADER.toLowerCase()),
    hasBody: response.body != null,
  });

  const rotatedCsrf = response.headers.get('x-csrf-token');
  if (rotatedCsrf) setCsrfToken(rotatedCsrf);

  if (!response.ok) {
    throw new ApiRequestError(
      `subscribeClientChannel failed: ${response.status}`,
      response,
    );
  }
  if (!response.body) {
    throw new Error('subscribeClientChannel response has no body');
  }

  const channelId = response.headers.get(CHANNEL_ID_HEADER.toLowerCase());
  if (!channelId) {
    throw new Error('subscribeClientChannel response is missing channel id');
  }

  return { body: response.body, channelId };
};

export const reportClientChannel = (
  channelId: string,
  body: ReportClientChannelDto,
): Promise<void> => {
  logClientChannelDebug('report requested', {
    channelId,
    eventId: body.id,
    result: body.result,
  });
  return clientChannelApi.reportClientChannel({
    xDialClientChannelId: channelId,
    reportClientChannelDto: body,
  });
};

export const unsubscribeClientChannel = async (
  channelId: string,
): Promise<void> => {
  logClientChannelDebug('unsubscribe requested', { channelId });
  try {
    await clientChannelApi.unsubscribeClientChannel({
      xDialClientChannelId: channelId,
    });
    logClientChannelDebug('unsubscribe completed', { channelId });
  } catch (error) {
    logClientChannelDebug('unsubscribe failed', {
      channelId,
      ...describeClientChannelDebugError(error),
    });
    throw error;
  }
};
