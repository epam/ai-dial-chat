import {
  MarkdownImagePolicyProvider,
  type MarkdownImagePolicy,
} from '@epam/ai-dial-chat-shared';
import { FC, ReactNode, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ChatI18nKeys } from '../constants/translation-keys';
import { normalizeAllowedOrigins } from '../utils/allowed-origins';
import { isMarkdownImageAllowed } from '../utils/markdown-image-policy';
import { useAppConfig } from './AppConfigContext';

interface Props {
  children: ReactNode;
}

/**
 * Mounts the shared `MarkdownImagePolicyProvider` with the app's image
 * policy and the translated placeholder label: same-origin images only from
 * the app's own image endpoints, cross-origin ones only from the deployment's
 * `MARKDOWN_IMAGE_ALLOWED_ORIGINS`. Until client config loads, the origin
 * list is empty and every cross-origin Markdown image stays blocked.
 */
export const MarkdownImagePolicyHost: FC<Props> = ({ children }) => {
  const { t } = useTranslation();
  const { config } = useAppConfig();
  const allowedOrigins = useMemo(
    () => normalizeAllowedOrigins(config.markdownImageAllowedOrigins ?? []),
    [config.markdownImageAllowedOrigins],
  );
  const policy = useMemo<MarkdownImagePolicy>(
    () => ({
      isImageAllowed: (url, context) =>
        isMarkdownImageAllowed(url, context, allowedOrigins),
      labels: { blockedImage: t(ChatI18nKeys.BlockedExternalImage) },
    }),
    [allowedOrigins, t],
  );

  return (
    <MarkdownImagePolicyProvider policy={policy}>
      {children}
    </MarkdownImagePolicyProvider>
  );
};
