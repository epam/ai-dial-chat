import {
  useConversationHandlers as useConversationHandlersState,
  type UseConversationHandlersParams,
  type UseConversationHandlersResult,
} from '@epam/ai-dial-chat-hooks/conversation';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ConversationI18nKeys } from '../../constants/translation-keys';
import {
  conversationsApi as configuredConversationsApi,
  filesApi,
  rateApi,
} from '../../server-api/api-client';

/** Parameters of the app's `useConversationHandlers`: the lib's, without the files and rate clients; `conversationsApi` defaults to the app's configured client. */
export type ConversationHandlersParams = Omit<
  UseConversationHandlersParams,
  'filesApi' | 'rateApi' | 'conversationsApi'
> &
  Partial<Pick<UseConversationHandlersParams, 'conversationsApi'>> & {
    /** Blocks generation before message state changes. Defaults to false. */
    isGenerationDisabled?: boolean;
  };

/**
 * App-edge wrapper around the lib's `useConversationHandlers`: supplies the
 * app's configured files and rate clients, and its conversations client
 * unless the caller passes one (a regular conversation passes its data
 * source's), so conversation views never import `server-api`. The host can
 * block every generation entry point without disabling non-generating actions.
 */
export const useConversationHandlers = ({
  conversationsApi = configuredConversationsApi,
  isGenerationDisabled = false,
  ...params
}: ConversationHandlersParams): UseConversationHandlersResult => {
  const { t } = useTranslation();
  const handlers = useConversationHandlersState({
    ...params,
    conversationsApi,
    filesApi,
    rateApi,
  });
  const {
    handleSend,
    handleRegenerateMessage,
    handleButtonSelect,
    handleConfirmStarter,
    handleEditMessage,
  } = handlers;
  const generationHandlers = useMemo<
    Pick<
      UseConversationHandlersResult,
      | 'handleSend'
      | 'handleRegenerateMessage'
      | 'handleButtonSelect'
      | 'handleConfirmStarter'
      | 'handleEditMessage'
    >
  >(() => {
    if (!isGenerationDisabled) {
      return {
        handleSend,
        handleRegenerateMessage,
        handleButtonSelect,
        handleConfirmStarter,
        handleEditMessage,
      };
    }
    return {
      /* A rejected send lets the composer restore its draft and attachments. */
      handleSend: async () => {
        throw new Error(t(ConversationI18nKeys.ModelUnavailableNotice));
      },
      handleRegenerateMessage: () => undefined,
      handleButtonSelect: () => undefined,
      handleConfirmStarter: () => undefined,
      handleEditMessage: async () => undefined,
    };
  }, [
    isGenerationDisabled,
    handleSend,
    handleRegenerateMessage,
    handleButtonSelect,
    handleConfirmStarter,
    handleEditMessage,
    t,
  ]);
  return { ...handlers, ...generationHandlers };
};
