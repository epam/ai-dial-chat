import { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthI18nKeys } from '../../../constants/translation-keys';
import * as UserContextModule from '../../../context/auth/UserContext';
import * as ThemeContextModule from '../../../context/ThemeContext';
import * as useAuthRedirectModule from '../../../hooks/auth/useAuthRedirect';
import * as authApi from '../../../server-api/auth.api';
import { AuthStatus } from '../../../types/auth-status';
import { ThemeId } from '../../../types/theme-id';
import LoginPage from '../Login';

vi.mock('../../../context/auth/UserContext');
vi.mock('../../../context/ThemeContext');
vi.mock('../../../hooks/auth/useAuthRedirect');
vi.mock('../../../server-api/auth.api');

const renderLogin = (initialPath = '/login') =>
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <LoginPage />
    </MemoryRouter>,
  );

describe('LoginPage', () => {
  const mockUseUser = vi.mocked(UserContextModule.useUser);
  const mockUseTheme = vi.mocked(ThemeContextModule.useTheme);
  const mockUseAuthRedirect = vi.mocked(useAuthRedirectModule.useAuthRedirect);
  const mockGetProviders = vi.mocked(authApi.getProviders);
  const neverResolvingProviders = new Promise<never>(() => undefined);

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseUser.mockReturnValue({
      status: AuthStatus.Unauthenticated,
      user: null,
      refresh: vi.fn(),
      reset: vi.fn(),
    });
    mockUseTheme.mockReturnValue({
      currentTheme: ThemeId.Light,
      selectedTheme: ThemeId.Light,
      setTheme: vi.fn(),
      isLoading: false,
      colorScheme: ColorScheme.Light,
      systemThemePair: null,
    });
    mockUseAuthRedirect.mockReturnValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('navigates to BFF login with callbackUrl forwarded when a provider button is clicked', async () => {
    mockGetProviders.mockResolvedValue([
      { id: 'keycloak', label: 'Keycloak' },
      { id: 'auth0', label: 'Auth0' },
    ]);

    vi.stubGlobal('location', {
      ...window.location,
      origin: 'http://localhost:4207',
    });

    renderLogin(
      '/login?callbackUrl=http%3A%2F%2Flocalhost%3A4207%2Fconversation%3Fx%3D1',
    );

    const keycloakAnchor = await screen.findByRole('link', {
      name: 'Keycloak',
    });
    expect(keycloakAnchor.getAttribute('href')).toBe(
      '/api/v1/auth/login/keycloak?callbackUrl=http%3A%2F%2Flocalhost%3A4207%2Fconversation%3Fx%3D1',
    );

    const auth0Anchor = screen.getByRole('link', { name: 'Auth0' });
    expect(auth0Anchor?.getAttribute('href')).toBe(
      '/api/v1/auth/login/auth0?callbackUrl=http%3A%2F%2Flocalhost%3A4207%2Fconversation%3Fx%3D1',
    );
  });

  it('defaults callbackUrl to application root when it is absent', async () => {
    mockGetProviders.mockResolvedValue([{ id: 'keycloak', label: 'Keycloak' }]);

    vi.stubGlobal('location', {
      ...window.location,
      origin: 'http://localhost',
    });

    renderLogin();

    const keycloakAnchor = await screen.findByRole('link', {
      name: 'Keycloak',
    });
    expect(keycloakAnchor.getAttribute('href')).toBe(
      `/api/v1/auth/login/keycloak?callbackUrl=${encodeURIComponent('http://localhost/')}`,
    );
  });

  it('renders loading state while providers are loading', () => {
    mockGetProviders.mockReturnValue(new Promise(() => undefined));

    renderLogin();

    expect(screen.getByText(AuthI18nKeys.Loading)).toBeTruthy();
  });

  it('renders error message when getProviders rejects', async () => {
    mockGetProviders.mockRejectedValue(new Error('network error'));

    renderLogin();

    expect(await screen.findByText(AuthI18nKeys.ProvidersError)).toBeTruthy();
  });

  it('announces the error in the same live region that showed the loading text', async () => {
    let rejectProviders: (reason: Error) => void = () => undefined;
    mockGetProviders.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectProviders = reject;
      }),
    );

    renderLogin();

    const region = screen.getByRole('status');
    expect(region.textContent).toBe(AuthI18nKeys.Loading);

    rejectProviders(new Error('network error'));

    expect(await screen.findByText(AuthI18nKeys.ProvidersError)).toBe(region);
  });

  it('replaces an external callbackUrl with the app root', async () => {
    mockGetProviders.mockResolvedValue([{ id: 'keycloak', label: 'Keycloak' }]);

    vi.stubGlobal('location', {
      ...window.location,
      origin: 'http://localhost',
    });

    renderLogin('/login?callbackUrl=https%3A%2F%2Fevil.example.com%2Fsteal');

    const keycloakAnchor = await screen.findByRole('link', {
      name: 'Keycloak',
    });
    const href = keycloakAnchor.getAttribute('href') ?? '';

    expect(href).toContain(
      `callbackUrl=${encodeURIComponent('http://localhost/')}`,
    );
    expect(href).not.toContain('evil.example.com');
  });

  it('calls useAuthRedirect with no arguments, preserving the default (non-disabled) redirect policy', () => {
    mockGetProviders.mockReturnValue(neverResolvingProviders);

    renderLogin();

    expect(mockUseAuthRedirect).toHaveBeenCalledWith();
  });

  it('renders the sign-in screen as a section named by the login title', () => {
    mockGetProviders.mockReturnValue(neverResolvingProviders);

    renderLogin();

    expect(
      screen.getByRole('region', { name: AuthI18nKeys.LoginTitle }),
    ).toBeTruthy();
  });

  it('lists providers under the localised provider-list label', async () => {
    mockGetProviders.mockResolvedValue([{ id: 'keycloak', label: 'Keycloak' }]);

    renderLogin();

    expect(
      await screen.findByRole('list', {
        name: AuthI18nKeys.LoginProvidersLabel,
      }),
    ).toBeTruthy();
  });

  it('renders theme favicon when currentThemeFaviconUrl is set', () => {
    mockUseTheme.mockReturnValue({
      currentTheme: ThemeId.Light,
      selectedTheme: ThemeId.Light,
      currentThemeFaviconUrl: '/favicon.png',
      setTheme: vi.fn(),
      isLoading: false,
      colorScheme: ColorScheme.Light,
      systemThemePair: null,
    });
    mockGetProviders.mockReturnValue(neverResolvingProviders);

    const { container } = renderLogin();

    /*
     * The logo is a decorative `aria-hidden` image with empty alt, so it has
     * no role or name to query by.
     */
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    const faviconEl = container.querySelector('img[src*="favicon.png"]');
    expect(faviconEl).toBeTruthy();
  });
});
