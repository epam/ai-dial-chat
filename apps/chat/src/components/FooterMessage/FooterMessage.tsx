import {
  formatAppVersion,
  sanitizeFooterHtml,
} from '@epam/ai-dial-chat-hooks/conversation';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { mergeClasses } from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { FooterMessageI18nKeys } from '../../constants/translation-keys';
import { useAppConfig, useFeatureFlag } from '../../context/AppConfigContext';
import { useUiFeature } from '../../hooks/useUiFeature';
import { UserConfigStatus } from '../../types/user-config-status';

const FooterMessage: FC = () => {
  const { t } = useTranslation();
  const {
    status,
    config: { footerHtmlMessage, appVersion },
  } = useAppConfig();
  const isFooterEnabled = useFeatureFlag('footer');
  const isVersionHidden = useUiFeature(OverlayFeature.HideFooterVersion);

  const sanitizedHtml = useMemo(
    () =>
      isFooterEnabled && footerHtmlMessage
        ? sanitizeFooterHtml(footerHtmlMessage)
        : '',
    [isFooterEnabled, footerHtmlMessage],
  );

  /*
   * Defensive `?.`: this renders on every conversation route, so a config
   * payload missing the field must degrade to "no label", never crash the route
   * over cosmetic chrome.
   */
  const version = appVersion?.trim() ?? '';
  const isReady = status === UserConfigStatus.Ready;
  const isMessageVisible = isReady && isFooterEnabled && !!sanitizedHtml;
  /*
   * Deliberately not gated by the `footer` flag: the version is diagnostic
   * chrome, not operator marketing copy. An embedding host hides it with the
   * `hide-footer-version` UI feature instead.
   */
  const isVersionVisible = isReady && !!version && !isVersionHidden;

  if (!isMessageVisible && !isVersionVisible) {
    return null;
  }

  return (
    <section
      aria-label={t(FooterMessageI18nKeys.RegionAriaLabel)}
      className="dial-tiny-text relative w-full px-4 pt-1 pb-4 text-center text-secondary desktop:px-8"
    >
      {isMessageVisible && (
        <div
          className="[&_a]:text-primary [&_a]:underline [&_a:hover]:opacity-75"
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
        />
      )}
      {isVersionVisible && (
        <p
          className={mergeClasses(
            'pointer-events-none text-end',
            /*
             * On a phone the message wraps under the version's corner, so the
             * version gets its own line instead of floating over the text
             * ([#9618](https://github.com/epam/ai-dial-chat/issues/9618)).
             */
            isMessageVisible &&
              'mt-1 desktop:absolute desktop:inset-e-8 desktop:bottom-4 desktop:mt-0',
          )}
        >
          <span className="sr-only">
            {t(FooterMessageI18nKeys.VersionAriaLabel, { version })}
          </span>
          <span dir="ltr" aria-hidden>
            {formatAppVersion(version)}
          </span>
        </p>
      )}
    </section>
  );
};

export default memo(FooterMessage);
