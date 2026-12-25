import { SendCompletionDtoModeEnum } from '@epam/ai-dial-chat-api-client';
import { createChatStreamApi } from '@epam/ai-dial-chat-hooks/conversation';
import { getBrowserTimezone } from '@epam/ai-dial-chat-hooks/utils';
import { getUiLanguage } from '../i18n/get-ui-language';
import {
  ApiEndpoints,
  chatStreamCsrfRecovery,
  getCsrfToken,
  setCsrfToken,
} from './base';
import { getSelectedBudget } from './budget-header';

export { SendCompletionDtoModeEnum as CompletionMode };

const chatStreamApi = createChatStreamApi({
  getCsrfToken,
  setCsrfToken,
  completionsBasePath: ApiEndpoints.CONVERSATIONS,
  getTimezone: getBrowserTimezone,
  getLanguage: getUiLanguage,
  getBudget: getSelectedBudget,
  csrfRecovery: chatStreamCsrfRecovery,
});

export const { streamCompletion, stopCompletion } = chatStreamApi;
