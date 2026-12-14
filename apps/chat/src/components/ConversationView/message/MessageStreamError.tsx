import type { StarterOption } from '@epam/ai-dial-chat-shared';
import {
  Button,
  ButtonAppearance,
  ButtonVariant,
  ElementSize,
  ErrorMessageNotification,
} from '@epam/ai-dial-ui-kit';
import { FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ButtonsI18nKeys,
  ChatI18nKeys,
} from '../../../constants/translation-keys';
import type { ConversationMessageItemProps } from '../ConversationMessageItem';

interface MessageStreamErrorProps extends Pick<
  ConversationMessageItemProps,
  'msg' | 'isAssistantTyping'
> {
  isStreamErrorRetryShown: boolean;
  handleStreamErrorRetry: () => void;
  /** Schema buttons flagged `isErrorAction`, drawn next to the retry button. */
  errorActions?: StarterOption[];
  onSelectErrorAction?: (starter: StarterOption) => void;
  isErrorActionDisabled?: boolean;
}

/**
 * The stream-error banner under an assistant message, with a retry button
 * while retrying is possible. Presentational and private to
 * `ConversationMessageItem`.
 */
const MessageStreamError: FC<MessageStreamErrorProps> = ({
  msg,
  isAssistantTyping,
  isStreamErrorRetryShown,
  handleStreamErrorRetry,
  errorActions,
  onSelectErrorAction,
  isErrorActionDisabled,
}) => {
  const { t } = useTranslation();

  return (
    <div className="w-full">
      <ErrorMessageNotification
        title={t(ChatI18nKeys.StreamErrorTitle)}
        message={
          <span className="flex flex-wrap items-center justify-between gap-2 text-start">
            <span className="min-w-0 wrap-anywhere">
              {msg.streamErrorMessage || t(ChatI18nKeys.StreamError)}
            </span>
            {(isStreamErrorRetryShown || errorActions != null) && (
              <span className="flex flex-wrap items-center gap-2">
                {isStreamErrorRetryShown && (
                  <Button
                    variant={ButtonVariant.Neutral}
                    appearance={ButtonAppearance.Outlined}
                    size={ElementSize.Small}
                    label={t(ButtonsI18nKeys.TryAgain)}
                    disabled={isAssistantTyping}
                    onClick={handleStreamErrorRetry}
                  />
                )}
                {errorActions?.map((action) => (
                  <Button
                    key={action.const}
                    variant={ButtonVariant.Neutral}
                    appearance={ButtonAppearance.Outlined}
                    size={ElementSize.Small}
                    label={action.title}
                    disabled={isAssistantTyping || isErrorActionDisabled}
                    onClick={() => onSelectErrorAction?.(action)}
                  />
                ))}
              </span>
            )}
          </span>
        }
      />
    </div>
  );
};

export default MessageStreamError;
