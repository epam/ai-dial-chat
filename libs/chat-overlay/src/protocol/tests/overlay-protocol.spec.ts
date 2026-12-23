import { describe, expect, it } from 'vitest';
import type {
  ChatOverlayOptions,
  SetOverlayOptionsPayload,
} from '../overlay-protocol';
import {
  DEPRECATED_OVERLAY_FEATURE_ALIASES,
  OVERLAY_APPEARANCE_CAPABILITY_VERSION,
  OverlayAppearanceTokenFamily,
  OverlayAuthUiMode,
  OverlayPayloadIssueReason,
  OverlayEventType,
  OverlayFeature,
  OverlayRequestErrorCode,
  OverlayRequestType,
  OverlayStageStatus,
  isOverlayMessageEvent,
  isOverlayMessageRequest,
  isOverlayMessageResponse,
  resolveOverlayFeature,
} from '../overlay-protocol';

describe('OverlayAuthUiMode', () => {
  it('contains exactly the external and same-window modes', () => {
    expect(Object.values(OverlayAuthUiMode)).toEqual([
      'external',
      'sameWindow',
    ]);
  });
});

describe('auto sign-in fields', () => {
  it('leaves auth.autoSignInProvider optional on ChatOverlayOptions', () => {
    const withoutAutoSignIn: ChatOverlayOptions = {
      domain: 'https://chat.example.com',
      auth: {
        providerUiModes: { keycloak: OverlayAuthUiMode.SameWindow },
      },
    };

    expect(withoutAutoSignIn.auth?.autoSignInProvider).toBeUndefined();
  });

  it('accepts a provider id alongside providerUiModes', () => {
    const withAutoSignIn: ChatOverlayOptions = {
      domain: 'https://chat.example.com',
      auth: {
        providerUiModes: { keycloak: OverlayAuthUiMode.SameWindow },
        autoSignInProvider: 'keycloak',
      },
    };

    expect(withAutoSignIn.auth?.autoSignInProvider).toBe('keycloak');
  });

  it('leaves authAutoSignInProvider optional on SetOverlayOptionsPayload', () => {
    const withoutField: SetOverlayOptionsPayload = {
      hostDomain: 'https://portal.example.com',
    };
    const withField: SetOverlayOptionsPayload = {
      hostDomain: 'https://portal.example.com',
      authAutoSignInProvider: 'keycloak',
    };

    expect(withoutField.authAutoSignInProvider).toBeUndefined();
    expect(withField.authAutoSignInProvider).toBe('keycloak');
  });
});

describe('OverlayStageStatus', () => {
  it('contains exactly the settled stage outcomes', () => {
    expect(Object.values(OverlayStageStatus)).toEqual(['completed', 'failed']);
  });
});

describe('isOverlayMessageRequest', () => {
  it('accepts a well-formed request', () => {
    expect(
      isOverlayMessageRequest({
        type: OverlayRequestType.GetMessages,
        requestId: 'abc',
        expiresAt: 1000,
      }),
    ).toBe(true);
  });

  it('rejects a response type', () => {
    expect(
      isOverlayMessageRequest({
        type: `${OverlayRequestType.GetMessages}/RESPONSE`,
        requestId: 'abc',
      }),
    ).toBe(false);
  });

  it('rejects a missing requestId', () => {
    expect(
      isOverlayMessageRequest({ type: OverlayRequestType.GetMessages }),
    ).toBe(false);
  });

  it('rejects a non-numeric expiresAt', () => {
    expect(
      isOverlayMessageRequest({
        type: OverlayRequestType.GetMessages,
        requestId: 'abc',
        expiresAt: '1000',
      }),
    ).toBe(false);
  });

  it('rejects non-objects', () => {
    expect(isOverlayMessageRequest(null)).toBe(false);
    expect(isOverlayMessageRequest('nope')).toBe(false);
  });
});

describe('isOverlayMessageResponse', () => {
  it('accepts a well-formed response', () => {
    expect(
      isOverlayMessageResponse({
        type: `${OverlayRequestType.SendMessage}/RESPONSE`,
        requestId: 'abc',
      }),
    ).toBe(true);
  });

  it('rejects a bare request type', () => {
    expect(
      isOverlayMessageResponse({
        type: OverlayRequestType.SendMessage,
        requestId: 'abc',
      }),
    ).toBe(false);
  });

  it('rejects an unknown request type response', () => {
    expect(
      isOverlayMessageResponse({
        type: '@DIAL_OVERLAY/NOT_A_REQUEST/RESPONSE',
        requestId: 'abc',
      }),
    ).toBe(false);
  });

  it('accepts a response with a structured request error', () => {
    expect(
      isOverlayMessageResponse({
        type: `${OverlayRequestType.GetMessages}/RESPONSE`,
        requestId: 'abc',
        error: {
          code: OverlayRequestErrorCode.ActiveConversationUnavailable,
          message: 'No active conversation is open.',
        },
      }),
    ).toBe(true);
  });

  it('rejects a response with an unknown request error code', () => {
    expect(
      isOverlayMessageResponse({
        type: `${OverlayRequestType.GetMessages}/RESPONSE`,
        requestId: 'abc',
        error: { code: 'UNKNOWN', message: 'No active conversation is open.' },
      }),
    ).toBe(false);
  });

  it('accepts an INVALID_PAYLOAD rejection that lists its issues', () => {
    expect(
      isOverlayMessageResponse({
        type: `${OverlayRequestType.SetOverlayOptions}/RESPONSE`,
        requestId: 'r-7',
        error: {
          code: OverlayRequestErrorCode.InvalidPayload,
          message: 'appearance rejected: 1 issue',
          issues: [
            {
              path: 'appearance.tokens.bg-layer-base',
              reason: OverlayPayloadIssueReason.InvalidColor,
            },
          ],
        },
      }),
    ).toBe(true);
  });

  it('still accepts a rejection whose issues are malformed', () => {
    expect(
      isOverlayMessageResponse({
        type: `${OverlayRequestType.SetOverlayOptions}/RESPONSE`,
        requestId: 'r-7',
        error: {
          code: OverlayRequestErrorCode.InvalidPayload,
          message: 'appearance rejected',
          issues: 'not-a-list',
        },
      }),
    ).toBe(true);
  });

  it('accepts an options response that advertises capabilities', () => {
    expect(
      isOverlayMessageResponse({
        type: `${OverlayRequestType.SetOverlayOptions}/RESPONSE`,
        requestId: 'r-1',
        payload: {
          applied: true,
          capabilities: { appearance: OVERLAY_APPEARANCE_CAPABILITY_VERSION },
        },
      }),
    ).toBe(true);
  });
});

describe('appearance protocol types', () => {
  it('declares appearance version 1', () => {
    expect(OVERLAY_APPEARANCE_CAPABILITY_VERSION).toBe(1);
  });

  it('limits overridable tokens to the bg, text and stroke families', () => {
    expect(Object.values(OverlayAppearanceTokenFamily)).toEqual([
      'bg-',
      'text-',
      'stroke-',
    ]);
  });

  it('defines the seven payload issue reasons', () => {
    expect(Object.values(OverlayPayloadIssueReason)).toEqual([
      'NOT_AN_OBJECT',
      'UNKNOWN_FIELD',
      'TOO_LARGE',
      'TOO_MANY_ENTRIES',
      'TOKEN_NOT_ALLOWED',
      'INVALID_COLOR',
      'INVALID_PACK_REF',
    ]);
  });

  it('carries appearance next to the legacy theme in options and payloads', () => {
    const options: ChatOverlayOptions = {
      domain: 'https://chat.example.com',
      theme: 'light',
      appearance: {
        tokens: { 'bg-layer-base': '#f7f9fc' },
        celebrationPacks: {
          'new-year': { packId: 'acme-new-year', version: '1.0.0' },
        },
      },
    };
    const cleared: SetOverlayOptionsPayload = {
      hostDomain: 'https://portal.example.com',
      theme: 'dark',
      appearance: null,
    };

    expect(options.appearance?.tokens).toEqual({ 'bg-layer-base': '#f7f9fc' });
    expect(cleared.appearance).toBeNull();
  });
});

describe('OverlayFeature', () => {
  it('has exactly 59 unique members', () => {
    const values = Object.values(OverlayFeature);
    expect(values).toHaveLength(59);
    expect(new Set(values).size).toBe(59);
  });

  it.each([
    'hide-user-menu-identity',
    'hide-keyboard-shortcuts',
    'hide-conversations-filter',
    'hide-change-agent',
    'prompts',
    'skills',
    'file-manager',
    'show-all-starters',
    'starters-below-greeting',
    'hide-greeting',
    'hide-footer-version',
    'show-agent-description',
    'disable-input-history-navigation',
    'hide-conversation-export',
    'hide-conversation-import',
    'hide-settings-page',
    'hide-usage-page',
    'show-header-logo',
    'show-welcome-icon',
    'conversation-drafts',
    'hide-starter-icon',
    'show-mobile-header-full-logo',
    'always-show-citation-card',
    'removable-tools',
  ])('includes the %s feature key', (key) => {
    expect(Object.values(OverlayFeature)).toContain(key);
  });

  it('includes the schema-apps feature key, not its renamed predecessor', () => {
    const values = Object.values(OverlayFeature) as string[];
    expect(values).toContain('schema-apps');
    expect(values).not.toContain('custom-applications');
  });

  it('does not include the renamed marketplace keys', () => {
    const values = Object.values(OverlayFeature) as string[];
    [
      'marketplace',
      'marketplace-hide-my-apps',
      'marketplace-table-view',
    ].forEach((key) => {
      expect(values).not.toContain(key);
    });
  });

  it('does not include keys whose behavior became unconditional', () => {
    const values = Object.values(OverlayFeature) as string[];
    [
      'custom-logo',
      'show-layout-dividers',
      'top-settings',
      'top-chat-model-settings',
      'chat-header-border',
      'chat-input-border',
    ].forEach((key) => {
      expect(values).not.toContain(key);
    });
  });

  it('includes the pre-existing and newly-added transferable keys', () => {
    const values = Object.values(OverlayFeature);
    expect(values).toContain('voice-input');
    expect(values).toContain('header');
    expect(values).toContain('likes');
    expect(values).toContain('hide-new-conversation');
    expect(values).toContain('live-chat-interaction');
  });

  it('does not include any of the 19 missing-status legacy keys', () => {
    const values = Object.values(OverlayFeature) as string[];
    const missingKeys = [
      'code-interpreter',
      'compare-mode-disabled',
      'input-links',
      'message-templates',
      'hide-top-context-menu',
      'top-chat-info',
      'top-clear-conversation',
      'chat-full-width-by-default',
      'footer',
      'prompts-panel-toggle',
      'prompts-section',
      'showPromptsSectionByDefault',
      'edit-all-assistant-message',
      'edit-last-assistant-message',
      'disabled-playback-controls',
      'prompts-publishing',
      'prompts-sharing',
      'report-an-issue',
      'request-api-key',
    ];
    missingKeys.forEach((key) => {
      expect(values).not.toContain(key);
    });
  });
});

describe('isOverlayMessageEvent', () => {
  it('accepts a well-formed event', () => {
    expect(isOverlayMessageEvent({ type: OverlayEventType.Ready })).toBe(true);
  });

  it('rejects an event-shaped object carrying a requestId', () => {
    expect(
      isOverlayMessageEvent({ type: OverlayEventType.Ready, requestId: 'abc' }),
    ).toBe(false);
  });

  it('rejects an unknown type', () => {
    expect(isOverlayMessageEvent({ type: '@DIAL_OVERLAY/NOT_AN_EVENT' })).toBe(
      false,
    );
  });
});

describe('resolveOverlayFeature', () => {
  it('resolves every current wire value to itself', () => {
    Object.values(OverlayFeature).forEach((feature) => {
      expect(resolveOverlayFeature(feature)).toBe(feature);
    });
  });

  it('resolves a deprecated alias to its replacement', () => {
    expect(resolveOverlayFeature('custom-applications')).toBe(
      OverlayFeature.SchemaApps,
    );
  });

  it('returns undefined for an unrecognized value', () => {
    expect(resolveOverlayFeature('not-a-real-feature')).toBeUndefined();
  });
});

describe('DEPRECATED_OVERLAY_FEATURE_ALIASES', () => {
  it('maps every deprecated value onto a current OverlayFeature member', () => {
    const values = Object.values(OverlayFeature) as string[];
    Object.entries(DEPRECATED_OVERLAY_FEATURE_ALIASES).forEach(
      ([deprecated, replacement]) => {
        expect(values).not.toContain(deprecated);
        expect(values).toContain(replacement);
      },
    );
  });
});
