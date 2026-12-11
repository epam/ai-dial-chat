import {
  BadGatewayException,
  ForbiddenException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { DialClientService } from '../../dial/dial-client.service';
import { getBearerAuthHeaders } from '../utils/auth-header';
import { buildBudgetHeaders } from '../utils/header-value';

export interface DialModelCallOptions {
  model: string;
  messages: { role: 'system' | 'user'; content: string }[];
  token: string;
  budget?: string;
  signal: AbortSignal;
}

/**
 * Sends one non-streaming chat completion with the caller's bearer token and
 * the optional budget header. The SDK schema marks optional sampling controls
 * as required, so the body is cast and model defaults are left intact.
 * @param dialClient - shared DIAL Core client
 * @param options - model, messages, caller token, optional budget and signal
 */
export const callDialModel = (
  dialClient: DialClientService,
  { model, messages, token, budget, signal }: DialModelCallOptions,
) =>
  dialClient.client.sendChatCompletionRequest(model, {
    body: { messages, stream: false } as Parameters<
      DialClientService['client']['sendChatCompletionRequest']
    >[1]['body'],
    headers: { ...getBearerAuthHeaders(token), ...buildBudgetHeaders(budget) },
    params: { query: { 'api-version': dialClient.dialApiVersion } },
    signal,
  });

/**
 * Maps a failed upstream completion to a typed HTTP exception: 403 stays 403,
 * 429 stays 429, anything else not successful is 502. Does nothing on success.
 * @param result - completion result with its HTTP response and optional error
 * @param subject - capitalized name of the feature used in the messages
 */
export const assertUpstreamCompletion = (
  result: { response: { status: number; ok: boolean }; error?: unknown },
  subject: string,
): void => {
  if (result.response.status === 403)
    throw new ForbiddenException(`${subject} is not permitted`);
  if (result.response.status === 429)
    throw new HttpException(
      {
        statusCode: 429,
        error: 'Too Many Requests',
        message: `${subject} quota exceeded`,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  if (!result.response.ok || result.error != null)
    throw new BadGatewayException(`${subject} failed`);
};

/* The first choice of a completion body as an untrusted object, or `undefined`. */
const readFirstChoiceObject = (
  data: unknown,
): { finish_reason?: unknown; message?: unknown } | undefined => {
  const choices =
    typeof data === 'object' && data !== null && 'choices' in data
      ? data.choices
      : undefined;
  const choice: unknown = Array.isArray(choices) ? choices[0] : undefined;
  return typeof choice === 'object' && choice !== null
    ? (choice as { finish_reason?: unknown; message?: unknown })
    : undefined;
};

/**
 * Returns the first choice's `message` object of a chat completion body, for
 * callers that read more than its text, such as image attachments. The value is
 * untrusted and must be shape-checked by the caller.
 * @param data - parsed completion body
 */
export const readFirstChoiceMessage = (data: unknown): unknown =>
  readFirstChoiceObject(data)?.message;

/**
 * Reads the first choice of a chat completion body without trusting its shape.
 * @param data - parsed completion body
 */
export const readFirstChoice = (
  data: unknown,
): { finishReason: unknown; content: unknown } => {
  const choice = readFirstChoiceObject(data);
  const message = choice?.message;
  return {
    finishReason: choice?.finish_reason,
    content:
      typeof message === 'object' && message !== null
        ? (message as { content?: unknown }).content
        : undefined,
  };
};
