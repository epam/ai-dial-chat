import { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatI18nKeys } from '../../../constants/translation-keys';
import * as ThemeContext from '../../../context/ThemeContext';
import { useUiFeature } from '../../../hooks/useUiFeature';
import Logo from '../Logo';

const celebration = vi.hoisted(() => ({
  event: null as { iconUrl: string } | null,
}));
vi.mock('@epam/ai-dial-celebrations', () => ({
  useCelebration: () => celebration,
}));

vi.mock('../../../context/ThemeContext');
vi.mock('../../../hooks/useUiFeature');

describe('Logo', () => {
  const mockUseTheme = vi.mocked(ThemeContext.useTheme);

  beforeEach(() => {
    vi.clearAllMocks();
    celebration.event = null;
    vi.mocked(useUiFeature).mockReturnValue(false);
  });

  it('should render logo with correct theme', () => {
    const mockIconPath = '/api/themes/icon?iconName=chat-logo-dark.svg';

    mockUseTheme.mockReturnValue({
      currentTheme: 'dark',
      selectedTheme: 'dark',
      currentThemeLogoUrl: mockIconPath,
      themes: [],
      setTheme: vi.fn(),
      isLoading: false,
      colorScheme: ColorScheme.Dark,
      systemThemePair: null,
    });

    const { container } = render(<Logo />);

    const logo = screen.getByLabelText(ChatI18nKeys.Logo);
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    const logoImage = container.querySelector('span.desktop\\:block');
    expect(logo).toBeTruthy();
    expect(logoImage).toBeTruthy();
    expect((logoImage as HTMLElement).style.backgroundImage).toContain(
      mockIconPath,
    );
  });

  it('replaces the existing mobile icon and restores it when the event is disabled', () => {
    mockUseTheme.mockReturnValue({
      currentTheme: 'dark',
      selectedTheme: 'dark',
      currentThemeFaviconUrl: '/theme/favicon.svg',
      themes: [],
      setTheme: vi.fn(),
      isLoading: false,
      colorScheme: ColorScheme.Dark,
      systemThemePair: null,
    });
    celebration.event = { iconUrl: '/events/test-icon.svg' };
    const { rerender } = render(<Logo />);
    /* The existing icon is a decorative CSS background inside the logo link. */
    // eslint-disable-next-line testing-library/no-node-access
    const icon = screen.getByRole('link').firstElementChild as HTMLElement;
    expect(icon.style.backgroundImage).toContain('/events/test-icon.svg');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    celebration.event = null;
    /* The mocked hook has no React subscription; remount to apply its value. */
    rerender(<Logo key="normal" />);
    const restoredLink = screen.getByRole('link');
    // eslint-disable-next-line testing-library/no-node-access
    const restoredIcon = restoredLink.firstElementChild as HTMLElement;
    expect(restoredIcon.style.backgroundImage).toContain('/theme/favicon.svg');
  });

  it('hides the full logo below desktop when the theme has a favicon', () => {
    mockUseTheme.mockReturnValue({
      currentTheme: 'dark',
      selectedTheme: 'dark',
      currentThemeLogoUrl: '/api/themes/icon?iconName=logo.svg',
      currentThemeFaviconUrl: '/theme/favicon.svg',
      themes: [],
      setTheme: vi.fn(),
      isLoading: false,
      colorScheme: ColorScheme.Dark,
      systemThemePair: null,
    });
    const { container } = render(<Logo />);
    /* Breakpoint visibility is CSS-level behavior with no semantic query. */
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    const logoImage = container.querySelector('span.desktop\\:block');
    expect(logoImage?.classList.contains('hidden')).toBe(true);
  });

  it('shows the full logo below desktop when the theme has no favicon', () => {
    mockUseTheme.mockReturnValue({
      currentTheme: 'dark',
      selectedTheme: 'dark',
      currentThemeLogoUrl: '/api/themes/icon?iconName=logo.svg',
      themes: [],
      setTheme: vi.fn(),
      isLoading: false,
      colorScheme: ColorScheme.Dark,
      systemThemePair: null,
    });
    const { container } = render(<Logo />);
    /* Breakpoint visibility is CSS-level behavior with no semantic query. */
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    const logoImage = container.querySelector('span.desktop\\:block');
    expect(logoImage?.classList.contains('hidden')).toBe(false);
    expect(logoImage?.classList.contains('block')).toBe(true);
  });

  describe('with show-mobile-header-full-logo', () => {
    const enableFlag = () =>
      vi
        .mocked(useUiFeature)
        .mockImplementation(
          (feature) => feature === OverlayFeature.ShowMobileHeaderFullLogo,
        );

    it('shows the full logo below desktop and drops the favicon when the theme has both', () => {
      enableFlag();
      mockUseTheme.mockReturnValue({
        currentTheme: 'dark',
        selectedTheme: 'dark',
        currentThemeLogoUrl: '/api/themes/icon?iconName=logo.svg',
        currentThemeFaviconUrl: '/theme/favicon.svg',
        themes: [],
        setTheme: vi.fn(),
        isLoading: false,
        colorScheme: ColorScheme.Dark,
        systemThemePair: null,
      });
      const { container } = render(<Logo />);
      /* Breakpoint visibility is CSS-level behavior with no semantic query. */
      // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
      const logoImage = container.querySelector('span.desktop\\:block');
      expect(logoImage?.classList.contains('hidden')).toBe(false);
      expect(logoImage?.classList.contains('block')).toBe(true);
      // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
      expect(container.querySelector('span.desktop\\:hidden')).toBeNull();
    });

    it('keeps the favicon below desktop when the theme defines no logo', () => {
      enableFlag();
      mockUseTheme.mockReturnValue({
        currentTheme: 'dark',
        selectedTheme: 'dark',
        currentThemeFaviconUrl: '/theme/favicon.svg',
        themes: [],
        setTheme: vi.fn(),
        isLoading: false,
        colorScheme: ColorScheme.Dark,
        systemThemePair: null,
      });
      const { container } = render(<Logo />);
      // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
      expect(container.querySelector('span.desktop\\:hidden')).toBeTruthy();
    });
  });

  it('should return null when logo is not available', () => {
    mockUseTheme.mockReturnValue({
      currentTheme: 'dark',
      selectedTheme: 'dark',
      currentThemeLogoUrl: undefined,
      themes: [],
      setTheme: vi.fn(),
      isLoading: false,
      colorScheme: ColorScheme.Dark,
      systemThemePair: null,
    });

    const { container } = render(<Logo />);
    expect(container.innerHTML).toBe('');
  });

  it('should update logo when theme changes', () => {
    const mockLightPath = '/api/themes/icon?iconName=chat-logo-light.svg';

    mockUseTheme.mockReturnValue({
      currentTheme: 'light',
      selectedTheme: 'light',
      currentThemeLogoUrl: mockLightPath,
      themes: [],
      setTheme: vi.fn(),
      isLoading: false,
      colorScheme: ColorScheme.Dark,
      systemThemePair: null,
    });

    const { container } = render(<Logo />);

    /*
     * This is a decorative background-image span with no accessible role
     * or text; asserting its inline style/class is CSS-level behavior with
     * no semantic query equivalent.
     */
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    const logoImage = container.querySelector('span.desktop\\:block');
    expect(logoImage).toBeTruthy();
    expect((logoImage as HTMLElement).style.backgroundImage).toContain(
      mockLightPath,
    );
  });

  it('should render as a link with correct href', () => {
    mockUseTheme.mockReturnValue({
      currentTheme: 'dark',
      selectedTheme: 'dark',
      currentThemeLogoUrl: '/api/themes/icon?iconName=logo.svg',
      themes: [],
      setTheme: vi.fn(),
      isLoading: false,
      colorScheme: ColorScheme.Dark,
      systemThemePair: null,
    });

    render(<Logo />);

    const logo = screen.getByLabelText(ChatI18nKeys.Logo);
    expect((logo as HTMLElement).getAttribute('href')).toBe('/');
  });

  it('should apply correct CSS classes', () => {
    mockUseTheme.mockReturnValue({
      currentTheme: 'dark',
      selectedTheme: 'dark',
      currentThemeLogoUrl: '/api/themes/icon?iconName=logo.svg',
      themes: [],
      setTheme: vi.fn(),
      isLoading: false,
      colorScheme: ColorScheme.Dark,
      systemThemePair: null,
    });

    const { container } = render(<Logo />);

    /*
     * This is a decorative background-image span with no accessible role
     * or text; asserting its inline style/class is CSS-level behavior with
     * no semantic query equivalent.
     */
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    const logoImage = container.querySelector('span.desktop\\:block');
    expect(logoImage).toBeTruthy();
    expect((logoImage as HTMLElement).classList.contains('min-w-[125px]')).toBe(
      true,
    );
    expect((logoImage as HTMLElement).classList.contains('bg-contain')).toBe(
      true,
    );
    expect((logoImage as HTMLElement).classList.contains('bg-center')).toBe(
      true,
    );
    expect((logoImage as HTMLElement).classList.contains('bg-no-repeat')).toBe(
      true,
    );
  });
});
