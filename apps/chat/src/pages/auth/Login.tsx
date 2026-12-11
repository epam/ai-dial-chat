import {
  LiveRegion,
  LiveRegionElement,
  LoginScreen,
} from '@epam/ai-dial-ui-kit';
import { memo, useMemo, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { AuthI18nKeys } from '../../constants/translation-keys';
import { useUser } from '../../context/auth/UserContext';
import { useTheme } from '../../context/ThemeContext';
import { useAuthRedirect } from '../../hooks/auth/useAuthRedirect';
import { useLoginProviders } from '../../hooks/auth/useLoginProviders';
import { toLoginScreenProviders } from '../../utils/auth';

const LoginPage: FC = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const callbackUrl = useMemo(() => {
    const raw = searchParams.get('callbackUrl');
    if (raw) {
      if (raw.startsWith('//')) return `${window.location.origin}/`;
      try {
        const parsed = new URL(raw);
        if (parsed.origin === window.location.origin) return raw;
      } catch {
        // fall through to default
      }
    }
    return `${window.location.origin}/`;
  }, [searchParams]);
  useUser(); // subscribes to auth state so useAuthRedirect can redirect authenticated users away from /login
  useAuthRedirect();

  const { currentThemeFaviconUrl } = useTheme();
  const { providers, hasError } = useLoginProviders();

  const loginProviders = useMemo(
    () =>
      !hasError && providers
        ? toLoginScreenProviders(providers, callbackUrl)
        : [],
    [callbackUrl, hasError, providers],
  );

  return (
    <LoginScreen
      className="min-h-screen"
      logoSrc={currentThemeFaviconUrl}
      title={t(AuthI18nKeys.LoginTitle)}
      description={t(AuthI18nKeys.LoginDescription)}
      providersLabel={t(AuthI18nKeys.LoginProvidersLabel)}
      providers={loginProviders}
    >
      <LiveRegion
        as={LiveRegionElement.P}
        className="dial-body-text text-center text-primary"
      >
        {hasError && t(AuthI18nKeys.ProvidersError)}
        {!hasError && !providers && t(AuthI18nKeys.Loading)}
      </LiveRegion>
    </LoginScreen>
  );
};

export default memo(LoginPage);
