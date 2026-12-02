import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import type { FC } from 'react';
import type { SettingsFieldGroupProps } from '../../models/settings-dialog-props';
import styles from './SettingsFieldGroup.module.scss';

/** Titled column of settings fields. */
export const SettingsFieldGroup: FC<SettingsFieldGroupProps> = ({
  title,
  children,
  titleClassName = 'dial-small-semi-text',
  colors,
}) => (
  <>
    <h3
      className={mergeClasses('m-0', titleClassName, styles.title)}
      style={buildCssVars({ '--sfg-title': colors?.titleColor })}
    >
      {title}
    </h3>
    <div className="flex w-[400px] max-w-full min-w-0 flex-col gap-5">
      {children}
    </div>
  </>
);
