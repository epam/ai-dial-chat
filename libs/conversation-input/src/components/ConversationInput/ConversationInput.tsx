import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import type { FC } from 'react';
import type { ConversationInputProps } from '../../models/ConversationInput';
import { Input } from '../Input/Input';
import styles from './ConversationInput.module.scss';

/** Root conversation input: wraps the `Input` component with a welcome message and style override support. */
export const ConversationInput: FC<ConversationInputProps> = ({
  isStreaming = false,
  placeholder = 'Type a prompt or use "/" to select one',
  welcomeText,
  descriptionText,
  belowWelcomeSlot,
  aboveInputSlot,
  styles: stylesProp,
  className,
  inputClassName,
  isInputDisabled = false,
  ...inputProps
}) => {
  const { colors, typography, attachmentTray, modelMenu } = stylesProp ?? {};

  const cssVars = buildCssVars({
    '--ci-welcome-color': colors?.welcomeText,
    '--ci-description-color': colors?.descriptionText,
  });

  return (
    <div
      style={cssVars}
      className={mergeClasses(
        'relative flex w-full flex-col items-center gap-9 px-4 py-5 desktop:p-5',
        className,
      )}
    >
      {welcomeText && (
        <div className="flex max-w-full flex-col items-center gap-4 text-center">
          {/* `overflow-wrap: anywhere` breaks a name with no spaces, such as
              an e-mail address, instead of letting it run off both edges. */}
          <h1
            className={mergeClasses(
              styles.welcome,
              'm-0 max-w-full wrap-anywhere',
              typography?.welcomeClassName || 'dial-display2-text',
            )}
          >
            {welcomeText}
          </h1>
          {descriptionText && (
            <p
              className={mergeClasses(
                styles.description,
                'm-0 max-w-[540px]',
                typography?.descriptionClassName || 'dial-body-paragraph-text',
              )}
            >
              {descriptionText}
            </p>
          )}
        </div>
      )}
      {belowWelcomeSlot != null && (
        /* `empty:hidden` drops the flex gap when the slot renders nothing,
           e.g. a starters component with no starters. */
        <div className="flex w-full max-w-[700px] flex-col items-center empty:hidden">
          {belowWelcomeSlot}
        </div>
      )}
      <div
        className={mergeClasses(
          'relative w-full',
          /* Narrower composer on the welcome screen only; the active-chat
           * input keeps the 748px width shared with `Input`/`VoiceBar`. */
          welcomeText ? 'max-w-[700px]' : 'max-w-[748px]',
        )}
      >
        {aboveInputSlot != null && (
          <div className="mb-2 empty:hidden">{aboveInputSlot}</div>
        )}
        <Input
          placeholder={placeholder}
          isStreaming={isStreaming}
          isInputDisabled={isInputDisabled}
          {...inputProps}
          className={inputClassName}
          colors={colors?.input}
          typography={typography?.input}
          attachmentTray={attachmentTray}
          modelMenu={modelMenu}
        />
      </div>
    </div>
  );
};
