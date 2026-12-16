import {
  useSigninInterrupt as useSigninInterruptState,
  type UseSigninInterruptOptions,
  type UseSigninInterruptResult,
} from '@epam/ai-dial-chat-hooks/external-services';
import { getExternalService } from '../../server-api/external-services';
import { getToolset } from '../../server-api/toolsets';

/** Options of the app's `useSigninInterrupt`: the lib's, without the two reads. */
export type SigninInterruptOptions = Omit<
  UseSigninInterruptOptions,
  'getToolset' | 'getExternalService'
>;

/**
 * App-edge wrapper around the lib's `useSigninInterrupt`: supplies the app's
 * toolset and external-service reads, so the sign-in dialog never imports
 * `server-api`.
 */
export const useSigninInterrupt = (
  options: SigninInterruptOptions,
): UseSigninInterruptResult =>
  useSigninInterruptState({ ...options, getToolset, getExternalService });
