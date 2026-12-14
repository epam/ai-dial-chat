import {
  MarkdownImagePolicyProvider,
  type MarkdownImagePolicy,
} from '@epam/ai-dial-chat-shared';
import { FC, ReactNode, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ChatI18nKeys } from '../constants/translation-keys';
import { normalizeAllowedOrigins } from '../utils/allowed-origins';
import { matchesAllowedOrigin } from '../utils/overlay-origin';
import { useAppConfig } from './AppConfigContext';

interface Props {
  children: ReactNode;
}

/**
 * Mounts the shared `MarkdownImagePolicyProvider` with the deployment's
 * `MARKDOWN_IMAGE_ALLOWED_ORIGINS` from client config and the translated
 * placeholder label. Until client config loads, the list is empty and every
 * cross-origin Markdown image stays blocked.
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
      isExternalImageAllowed: (url) =>
        matchesAllowedOrigin(url.origin, allowedOrigins),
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
