import {
  CatalogCreationType,
  CelebrationDeliveryMode,
} from '@epam/ai-dial-chat-api-client';
import { SpendingLimitsMode } from '@epam/ai-dial-chat-hooks/usage-limits';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ENABLED_UI_FEATURES } from '../../constants/ui-features';
import { UserConfigStatus } from '../../types/user-config-status';
import { AppConfigState, useAppConfig } from '../AppConfigContext';
import { UiFeaturesProvider, useUiFeatures } from '../UiFeaturesContext';

vi.mock('../AppConfigContext', async () => import('./app-config-context-mock'));

const mockUseAppConfig = vi.mocked(useAppConfig);

const mockAppConfig = (enabledUiFeatures: string[] | null = null) =>
  mockUseAppConfig.mockReturnValue({
    status: UserConfigStatus.Ready,
    features: {},
    catalogCreationStatus: UserConfigStatus.Loading,
    catalogCreationPermissions: null,
    config: {
      activeEventId: null,
      appVersion: '0.0.1',
      asrModelId: null,
      transcribeSizeLimitBytes: 5 * 1024 * 1024,
      additionalContentLocales: [],
      defaultDeploymentId: null,
      dialCoreExternalUrl: null,
      mcpAppSandboxUrl: null,
      mcpAppTheme: null,
      mcpAppUserAgent: null,
      mcpAppHostName: null,
      themesBaseUrl: null,
      fileManagerTabs: [],
      overlayEnabled: false,
      overlayAllowedOrigins: [],
      allowedConnectOrigins: [],
      markdownImageAllowedOrigins: [],
      announcementHtml: null,
      announcementTitle: null,
      announcementDescription: null,
      announcements: [],
      onboardingHints: [],
      enabledUiFeatures,
      welcomeScreenDescription: null,
      footerHtmlMessage: '',
      customVisualizers: [],
      applicationVisualizers: {},
      publicationFilterSources: ['title', 'role', 'dial_roles'],
      maxAttachmentFileSizeBytes: 536_870_912,
      usageLimitsWarningThresholdPercent: 75,
      spendingLimitsMode: SpendingLimitsMode.Off,
      celebrationsEnabledByDefault: true,
      celebrationDelivery: {
        mode: CelebrationDeliveryMode.Bundled,
        revision: '0',
        externalScenes: [],
        externalEvents: [],
      },
      projectContextFileMaxBytes: 1_048_576,
      projectContextTotalMaxBytes: 10_485_760,
      projectContextAllowedExtensions: ['csv', 'pdf', 'xlsx'],
      accountMenuSections: [],
    },
  } satisfies AppConfigState);

const wrapper = ({ children }: { children: ReactNode }) => (
  <UiFeaturesProvider>{children}</UiFeaturesProvider>
);

describe('UiFeaturesContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('default baseline', () => {
    it('enables exactly the compiled-in default-on features', () => {
      mockAppConfig();
      const { result } = renderHook(() => useUiFeatures(), { wrapper });

      /*
       * Compared against the constant rather than a hardcoded count: the
       * baseline grows every time a feature ships default-on, and a literal
       * here only ever records how many there were the last time someone
       * edited this line.
       */
      expect([...result.current.enabledFeatures].sort()).toEqual(
        [...DEFAULT_ENABLED_UI_FEATURES].sort(),
      );
      expect(result.current.isEnabled(OverlayFeature.Header)).toBe(true);
      expect(
        result.current.isEnabled(OverlayFeature.ConversationsSection),
      ).toBe(true);
      expect(result.current.isEnabled(OverlayFeature.Likes)).toBe(true);
      expect(result.current.isEnabled(OverlayFeature.Prompts)).toBe(true);
      expect(result.current.isEnabled(OverlayFeature.FileManager)).toBe(true);
      expect(
        result.current.isEnabled(OverlayFeature.ConversationsSharing),
      ).toBe(true);
      expect(result.current.isEnabled(OverlayFeature.ConversationDrafts)).toBe(
        true,
      );
    });

    it('leaves every non-default (modifier) feature disabled', () => {
      mockAppConfig();
      const { result } = renderHook(() => useUiFeatures(), { wrapper });

      const enabledModifiers = Object.values(OverlayFeature)
        .filter((feature) => !DEFAULT_ENABLED_UI_FEATURES.has(feature))
        .filter((feature) => result.current.isEnabled(feature));
      expect(enabledModifiers).toEqual([]);

      expect(result.current.isEnabled(OverlayFeature.HideNewConversation)).toBe(
        false,
      );
      expect(result.current.isEnabled(OverlayFeature.DisabledSend)).toBe(false);
      expect(result.current.isEnabled(OverlayFeature.HideUserMenu)).toBe(false);
    });
  });

  describe('server-provided baseline', () => {
    it('replaces the default baseline when enabledUiFeatures is set', () => {
      mockAppConfig(['header', 'likes']);
      const { result } = renderHook(() => useUiFeatures(), { wrapper });

      expect(result.current.enabledFeatures.size).toBe(2);
      expect(result.current.isEnabled(OverlayFeature.Header)).toBe(true);
      expect(result.current.isEnabled(OverlayFeature.Likes)).toBe(true);
      expect(
        result.current.isEnabled(OverlayFeature.ConversationsSharing),
      ).toBe(false);
    });

    it('can enable a Hide* modifier flag via the provided list', () => {
      mockAppConfig(['header', 'hide-new-conversation']);
      const { result } = renderHook(() => useUiFeatures(), { wrapper });

      expect(result.current.isEnabled(OverlayFeature.HideNewConversation)).toBe(
        true,
      );
    });

    it('uses the compiled-in defaults when enabledUiFeatures is null', () => {
      mockAppConfig(null);
      const { result } = renderHook(() => useUiFeatures(), { wrapper });

      expect([...result.current.enabledFeatures].sort()).toEqual(
        [...DEFAULT_ENABLED_UI_FEATURES].sort(),
      );
      expect(result.current.isEnabled(OverlayFeature.Header)).toBe(true);
    });
  });

  describe('overlay override', () => {
    it('drops unknown values while applying the recognized subset', () => {
      mockAppConfig(['likes']);
      const { result } = renderHook(() => useUiFeatures(), { wrapper });

      act(() => {
        result.current.applyOverlayOverride(['header', 'not-a-real-feature']);
      });

      expect(result.current.enabledFeatures.size).toBe(1);
      expect(result.current.isEnabled(OverlayFeature.Header)).toBe(true);
      expect(result.current.isEnabled(OverlayFeature.Likes)).toBe(false);
    });
  });

  describe('isolated-view override', () => {
    it('takes precedence over an active overlay override', () => {
      mockAppConfig(null);
      const { result } = renderHook(() => useUiFeatures(), { wrapper });

      act(() => {
        result.current.applyOverlayOverride(['header', 'likes']);
      });
      act(() => {
        result.current.applyIsolatedViewOverride(
          new Set([OverlayFeature.HideNavigationMenu]),
        );
      });

      expect([...result.current.enabledFeatures]).toEqual([
        OverlayFeature.HideNavigationMenu,
      ]);
      expect(result.current.isEnabled(OverlayFeature.Header)).toBe(false);
      expect(result.current.isEnabled(OverlayFeature.Likes)).toBe(false);
    });

    it('takes precedence over the server baseline', () => {
      mockAppConfig(['conversations-section', 'prompts']);
      const { result } = renderHook(() => useUiFeatures(), { wrapper });

      act(() => {
        result.current.applyIsolatedViewOverride(
          new Set([OverlayFeature.HideChangeAgent]),
        );
      });

      expect([...result.current.enabledFeatures]).toEqual([
        OverlayFeature.HideChangeAgent,
      ]);
      expect(
        result.current.isEnabled(OverlayFeature.ConversationsSection),
      ).toBe(false);
      expect(result.current.isEnabled(OverlayFeature.Prompts)).toBe(false);
    });

    it('restores the prior priority chain when cleared with null', () => {
      mockAppConfig(['header', 'likes']);
      const { result } = renderHook(() => useUiFeatures(), { wrapper });

      act(() => {
        result.current.applyIsolatedViewOverride(
          new Set([OverlayFeature.HideChangeAgent]),
        );
      });
      act(() => {
        result.current.applyIsolatedViewOverride(null);
      });

      expect([...result.current.enabledFeatures].sort()).toEqual(
        ['header', 'likes'].sort(),
      );
    });
  });

  describe('catalog creation permissions', () => {
    /* Same global configuration, different creation permissions. */
    const renderWithPermissions = (
      enabledUiFeatures: string[] | null,
      catalogCreationPermissions: AppConfigState['catalogCreationPermissions'],
    ) => {
      mockAppConfig(enabledUiFeatures);
      mockUseAppConfig.mockReturnValue({
        ...mockUseAppConfig(),
        catalogCreationStatus: UserConfigStatus.Ready,
        catalogCreationPermissions,
      });
      return renderHook(() => useUiFeatures(), { wrapper });
    };

    it.each([
      ['the null default baseline', null],
      ['an explicit baseline', ['header', 'custom-apps']],
    ])(
      'yields the same features for allowed and denied creation with %s',
      (_label, enabledUiFeatures) => {
        const { result: allowed } = renderWithPermissions(enabledUiFeatures, {
          allowedTypes: Object.values(CatalogCreationType),
          restrictedSchemaIds: [],
        });
        const { result: denied } = renderWithPermissions(enabledUiFeatures, {
          allowedTypes: [],
          restrictedSchemaIds: ['schema-A'],
        });

        expect([...denied.current.enabledFeatures].sort()).toEqual(
          [...allowed.current.enabledFeatures].sort(),
        );
        expect(denied.current.isEnabled(OverlayFeature.CustomApps)).toBe(true);
      },
    );

    it('keeps an overlay override that enables custom apps when creation is denied', () => {
      const { result } = renderWithPermissions(['header'], {
        allowedTypes: [],
        restrictedSchemaIds: [],
      });

      act(() => {
        result.current.applyOverlayOverride(['custom-apps']);
      });

      expect([...result.current.enabledFeatures]).toEqual([
        OverlayFeature.CustomApps,
      ]);
    });
  });

  describe('deprecated aliases', () => {
    it('resolves a deprecated value from the server baseline to its replacement', () => {
      const warnSpy = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined);
      mockAppConfig(['header', 'custom-applications']);
      const { result } = renderHook(() => useUiFeatures(), { wrapper });

      expect(result.current.isEnabled(OverlayFeature.SchemaApps)).toBe(true);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('custom-applications'),
      );
      warnSpy.mockRestore();
    });

    it('resolves a deprecated value in an overlay override to its replacement', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      mockAppConfig(['likes']);
      const { result } = renderHook(() => useUiFeatures(), { wrapper });

      act(() => {
        result.current.applyOverlayOverride(['custom-applications']);
      });

      expect([...result.current.enabledFeatures]).toEqual([
        OverlayFeature.SchemaApps,
      ]);
    });

    it('collapses a value supplied under both its deprecated alias and its current name', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      mockAppConfig(['schema-apps', 'custom-applications']);
      const { result } = renderHook(() => useUiFeatures(), { wrapper });

      expect([...result.current.enabledFeatures]).toEqual([
        OverlayFeature.SchemaApps,
      ]);
    });
  });

  describe('useUiFeatures outside the provider', () => {
    it('throws a descriptive error', () => {
      expect(() => renderHook(() => useUiFeatures())).toThrow(
        'useUiFeatures must be used within UiFeaturesProvider',
      );
    });
  });

  describe('memoization', () => {
    it('keeps the same value reference across an unrelated re-render', () => {
      mockAppConfig(null);
      const { result, rerender } = renderHook(() => useUiFeatures(), {
        wrapper,
      });
      const firstValue = result.current;

      rerender();

      expect(result.current).toBe(firstValue);
    });
  });
});
