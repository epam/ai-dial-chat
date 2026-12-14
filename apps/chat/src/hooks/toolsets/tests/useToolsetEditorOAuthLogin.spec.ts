import {
  getToolsetOAuthChannelName,
  TOOLSET_REDIRECT_STATE_KEY,
  ToolsetAuthTypes,
  ToolsetCredentialsLevel,
  ToolsetOAuthResultType,
  WithLogin,
  type ToolsetRedirectState,
} from '@epam/ai-dial-chat-hooks/oauth';
import { waitForToolsetOAuthResult } from '@epam/ai-dial-chat-hooks/oauth';
import {
  decodeJsonFromBase64,
  encodeJsonToBase64,
} from '@epam/ai-dial-chat-shared';
import {
  ToolsetOAuthLoginStatus,
  type ToolsetAuthFormData,
} from '@epam/ai-dial-toolset-editor';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUTES } from '../../../types/routes';
import { fetchToolsetAuthSettings } from '../../../utils/toolsets';
import { useToolsetEditorOAuthLogin } from '../useToolsetEditorOAuthLogin';

vi.mock('@epam/ai-dial-chat-hooks/oauth', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-chat-hooks/oauth')>();
  return {
    ...actual,
    waitForToolsetOAuthResult: vi.fn(actual.waitForToolsetOAuthResult),
  };
});

vi.mock('../../../utils/toolsets', () => ({
  fetchToolsetAuthSettings: vi.fn(),
}));

const TOOLSET_ID = 'toolsets/b/my__1.0.0';
const PUBLIC_TOOLSET_ID = 'toolsets/public/my__1.0.0';

/** Minimal fake popup `Window` — enough surface for the OAuth helpers. */
const makeFakePopup = () => {
  const store = new Map<string, string>();
  return {
    sessionStorage: {
      setItem: (key: string, value: string) => store.set(key, value),
      getItem: (key: string) => store.get(key) ?? null,
    },
    location: { href: '' },
    opener: window,
    closed: false,
    close: vi.fn(),
  };
};

let capturedPopup: ReturnType<typeof makeFakePopup> | undefined;

const readFlowId = () =>
  decodeJsonFromBase64<ToolsetRedirectState>(
    capturedPopup?.sessionStorage.getItem(TOOLSET_REDIRECT_STATE_KEY) ??
      encodeJsonToBase64({}),
  ).state as string;

const readRedirectState = () =>
  decodeJsonFromBase64<ToolsetRedirectState>(
    capturedPopup?.sessionStorage.getItem(TOOLSET_REDIRECT_STATE_KEY) ??
      encodeJsonToBase64({}),
  );

const postOAuthResult = (flowId: string, message: Record<string, unknown>) => {
  const channel = new BroadcastChannel(getToolsetOAuthChannelName(flowId));
  channel.postMessage(message);
  channel.close();
};

const configuredAuth = (): ToolsetAuthFormData => ({
  authenticationType: ToolsetAuthTypes.OAuth,
  withLogin: WithLogin.WithConfig,
  isLoggedIn: false,
  clientId: 'client-id',
  clientSecret: 'secret',
  authorizationEndpoint: 'https://auth.example.com/authorize',
  tokenEndpoint: 'https://auth.example.com/token',
  scopes: [],
  resource: 'https://mcp.example.com/mcp',
});

/** OAuth "With Login" with no configured client — relies on Core's dynamic client registration. */
const dynamicAuth = (): ToolsetAuthFormData => ({
  authenticationType: ToolsetAuthTypes.OAuth,
  withLogin: WithLogin.WithLogin,
  isLoggedIn: false,
});

const runLogin = (
  auth: ToolsetAuthFormData,
  ensureSaved = vi.fn().mockResolvedValue(TOOLSET_ID),
) => {
  const { result } = renderHook(() => useToolsetEditorOAuthLogin());
  return { promise: result.current({ auth, ensureSaved }), ensureSaved };
};

describe('useToolsetEditorOAuthLogin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedPopup = undefined;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { origin: 'http://localhost', href: 'http://localhost/' },
    });
    Object.defineProperty(window, 'open', {
      configurable: true,
      value: vi.fn(() => {
        capturedPopup = makeFakePopup();
        return capturedPopup;
      }),
    });
  });

  describe('useToolsetEditorOAuthLogin — configured client', () => {
    it('opens a popup carrying the redirect state and navigates it to the authorize URL', async () => {
      const { promise } = runLogin(configuredAuth());
      await vi.waitFor(() => expect(capturedPopup).toBeDefined());

      const state = decodeJsonFromBase64<ToolsetRedirectState>(
        capturedPopup?.sessionStorage.getItem(TOOLSET_REDIRECT_STATE_KEY) ??
          encodeJsonToBase64({}),
      );
      expect(state.toolsetId).toBe(TOOLSET_ID);
      expect(state.credentialsLevel).toBe(ToolsetCredentialsLevel.Global);
      expect(capturedPopup?.location.href).toContain(
        'https://auth.example.com/authorize',
      );

      postOAuthResult(readFlowId(), {
        type: ToolsetOAuthResultType.Success,
        toolsetId: TOOLSET_ID,
        credentialsLevel: ToolsetCredentialsLevel.Global,
      });
      await expect(promise).resolves.toEqual({
        status: ToolsetOAuthLoginStatus.Success,
      });
      expect(waitForToolsetOAuthResult).toHaveBeenCalledOnce();
      expect(waitForToolsetOAuthResult).toHaveBeenCalledWith(
        capturedPopup,
        expect.any(String),
        expect.objectContaining({
          toolsetId: TOOLSET_ID,
          credentialsLevel: ToolsetCredentialsLevel.Global,
          callbackPath: ROUTES.ToolsetSignIn,
        }),
      );
    });

    it('keeps the user level for a toolset in the public bucket', async () => {
      const { promise } = runLogin(
        configuredAuth(),
        vi.fn().mockResolvedValue(PUBLIC_TOOLSET_ID),
      );
      await vi.waitFor(() => expect(capturedPopup).toBeDefined());

      expect(readRedirectState().credentialsLevel).toBe(
        ToolsetCredentialsLevel.User,
      );

      postOAuthResult(readFlowId(), {
        type: ToolsetOAuthResultType.Success,
        toolsetId: PUBLIC_TOOLSET_ID,
        credentialsLevel: ToolsetCredentialsLevel.User,
      });
      await promise;
      expect(waitForToolsetOAuthResult).toHaveBeenCalledWith(
        capturedPopup,
        expect.any(String),
        expect.objectContaining({
          toolsetId: PUBLIC_TOOLSET_ID,
          credentialsLevel: ToolsetCredentialsLevel.User,
        }),
      );
    });

    it('reports a cancel without opening a popup when the save was abandoned', async () => {
      const { promise } = runLogin(
        configuredAuth(),
        vi.fn().mockResolvedValue(false),
      );

      await expect(promise).resolves.toEqual({
        status: ToolsetOAuthLoginStatus.Cancelled,
      });
      expect(window.open).not.toHaveBeenCalled();
    });

    it('reports an unusable configuration when the authorization endpoint is missing', async () => {
      const { promise } = runLogin({
        ...configuredAuth(),
        authorizationEndpoint: '',
      });

      await expect(promise).resolves.toEqual({
        status: ToolsetOAuthLoginStatus.InvalidConfig,
      });
      expect(window.open).not.toHaveBeenCalled();
    });

    it('reports a blocked popup', async () => {
      vi.mocked(window.open).mockReturnValueOnce(null);

      const { promise } = runLogin(configuredAuth());

      await expect(promise).resolves.toEqual({
        status: ToolsetOAuthLoginStatus.PopupBlocked,
      });
    });

    it('reports a failed authorization', async () => {
      const { promise } = runLogin(configuredAuth());
      await vi.waitFor(() => expect(capturedPopup).toBeDefined());

      postOAuthResult(readFlowId(), {
        type: ToolsetOAuthResultType.Failure,
        toolsetId: TOOLSET_ID,
        credentialsLevel: ToolsetCredentialsLevel.Global,
      });

      await expect(promise).resolves.toEqual({
        status: ToolsetOAuthLoginStatus.Failed,
      });
    });

    it('recovers a login that completed server-side but was reported as cancelled', async () => {
      vi.mocked(fetchToolsetAuthSettings).mockResolvedValue({
        ...configuredAuth(),
        isLoggedIn: true,
      });

      const { promise } = runLogin(configuredAuth());
      await vi.waitFor(() => expect(capturedPopup).toBeDefined());
      if (capturedPopup) capturedPopup.closed = true;
      /* A closed popup is noticed when the opener regains focus, not by polling. */
      window.dispatchEvent(new Event('focus'));

      await expect(promise).resolves.toEqual({
        status: ToolsetOAuthLoginStatus.Success,
      });
    });

    it('reports a genuine cancel when the backend confirms no session', async () => {
      vi.mocked(fetchToolsetAuthSettings).mockResolvedValue(configuredAuth());

      const { promise } = runLogin(configuredAuth());
      await vi.waitFor(() => expect(capturedPopup).toBeDefined());
      if (capturedPopup) capturedPopup.closed = true;
      /* A closed popup is noticed when the opener regains focus, not by polling. */
      window.dispatchEvent(new Event('focus'));

      await expect(promise).resolves.toEqual({
        status: ToolsetOAuthLoginStatus.Cancelled,
      });
    });
  });

  describe('useToolsetEditorOAuthLogin — configured client without a resource', () => {
    const STORED_RESOURCE = 'https://mcp.example.com/mcp';
    const blankResourceAuth = (): ToolsetAuthFormData => ({
      ...configuredAuth(),
      resource: '',
    });

    it('opens the popup before saving, then authorizes with the resource Core stored', async () => {
      let releaseSave: (id: string) => void = () => {
        /* replaced synchronously below */
      };
      const ensureSaved = vi.fn(
        () =>
          new Promise<string>((resolve) => {
            releaseSave = resolve;
          }),
      );
      vi.mocked(fetchToolsetAuthSettings).mockResolvedValue({
        ...blankResourceAuth(),
        clientSecret: undefined,
        resource: STORED_RESOURCE,
      });

      const { result } = renderHook(() => useToolsetEditorOAuthLogin());
      const promise = result.current({
        auth: blankResourceAuth(),
        ensureSaved,
      });

      expect(capturedPopup).toBeDefined();
      expect(capturedPopup?.location.href).toBe('');

      releaseSave(TOOLSET_ID);
      await vi.waitFor(() =>
        expect(capturedPopup?.location.href).toContain('client_id=client-id'),
      );
      expect(fetchToolsetAuthSettings).toHaveBeenCalledWith(TOOLSET_ID);
      expect(
        new URL(capturedPopup?.location.href ?? '').searchParams.get(
          'resource',
        ),
      ).toBe(STORED_RESOURCE);
      expect(readRedirectState().credentialsLevel).toBe(
        ToolsetCredentialsLevel.Global,
      );

      postOAuthResult(readFlowId(), {
        type: ToolsetOAuthResultType.Success,
        toolsetId: TOOLSET_ID,
        credentialsLevel: ToolsetCredentialsLevel.Global,
      });

      /* Only the resource comes back, so the typed client secret survives. */
      await expect(promise).resolves.toEqual({
        status: ToolsetOAuthLoginStatus.Success,
        auth: { resource: STORED_RESOURCE },
      });
      expect(waitForToolsetOAuthResult).toHaveBeenCalledWith(
        capturedPopup,
        expect.any(String),
        expect.objectContaining({
          toolsetId: TOOLSET_ID,
          credentialsLevel: ToolsetCredentialsLevel.Global,
        }),
      );
    });

    it('authorizes without a resource when Core stored none', async () => {
      vi.mocked(fetchToolsetAuthSettings).mockResolvedValue({
        ...blankResourceAuth(),
        resource: '',
      });

      const { promise } = runLogin(blankResourceAuth());
      await vi.waitFor(() =>
        expect(capturedPopup?.location.href).toContain('client_id=client-id'),
      );
      expect(
        new URL(capturedPopup?.location.href ?? '').searchParams.has(
          'resource',
        ),
      ).toBe(false);

      postOAuthResult(readFlowId(), {
        type: ToolsetOAuthResultType.Failure,
        reason: 'denied',
      });
      await expect(promise).resolves.toMatchObject({
        status: ToolsetOAuthLoginStatus.Failed,
      });
    });

    it('closes the popup and reports the trace id when the stored settings cannot be read', async () => {
      vi.mocked(fetchToolsetAuthSettings).mockRejectedValue(new Error('boom'));

      const { promise } = runLogin(blankResourceAuth());

      await expect(promise).resolves.toMatchObject({
        status: ToolsetOAuthLoginStatus.Failed,
      });
      expect(capturedPopup?.close).toHaveBeenCalledOnce();
    });

    it('skips the extra read when the resource field is filled', async () => {
      const { promise } = runLogin(configuredAuth());
      await vi.waitFor(() =>
        expect(capturedPopup?.location.href).toContain(
          'resource=https%3A%2F%2Fmcp.example.com%2Fmcp',
        ),
      );
      expect(fetchToolsetAuthSettings).not.toHaveBeenCalled();

      postOAuthResult(readFlowId(), {
        type: ToolsetOAuthResultType.Success,
        toolsetId: TOOLSET_ID,
        credentialsLevel: ToolsetCredentialsLevel.Global,
      });
      await expect(promise).resolves.toEqual({
        status: ToolsetOAuthLoginStatus.Success,
      });
    });
  });

  describe('useToolsetEditorOAuthLogin — dynamic client registration', () => {
    it('opens the popup before the save resolves, then authorizes with the Core-issued client', async () => {
      let releaseSave: (id: string) => void = () => {
        /* replaced synchronously below */
      };
      const ensureSaved = vi.fn(
        () =>
          new Promise<string>((resolve) => {
            releaseSave = resolve;
          }),
      );
      const registeredAuth = {
        ...configuredAuth(),
        clientId: 'dcr-client-id',
      };
      vi.mocked(fetchToolsetAuthSettings).mockResolvedValue(registeredAuth);

      const { result } = renderHook(() => useToolsetEditorOAuthLogin());
      const promise = result.current({ auth: dynamicAuth(), ensureSaved });

      /* The popup must already exist while the persist call is still pending. */
      expect(capturedPopup).toBeDefined();
      expect(capturedPopup?.location.href).toBe('');

      releaseSave(TOOLSET_ID);
      await vi.waitFor(() =>
        expect(capturedPopup?.location.href).toContain(
          'client_id=dcr-client-id',
        ),
      );

      postOAuthResult(readFlowId(), {
        type: ToolsetOAuthResultType.Success,
        toolsetId: TOOLSET_ID,
        credentialsLevel: ToolsetCredentialsLevel.Global,
      });

      await expect(promise).resolves.toEqual({
        status: ToolsetOAuthLoginStatus.Success,
        auth: registeredAuth,
      });
    });

    it('stores the resolved level and waits at it for a private toolset', async () => {
      vi.mocked(fetchToolsetAuthSettings).mockResolvedValue({
        ...configuredAuth(),
        clientId: 'dcr-client-id',
      });
      const { promise } = runLogin(dynamicAuth());
      await vi.waitFor(() =>
        expect(capturedPopup?.location.href).toContain('client_id='),
      );

      expect(readRedirectState().credentialsLevel).toBe(
        ToolsetCredentialsLevel.Global,
      );

      postOAuthResult(readFlowId(), {
        type: ToolsetOAuthResultType.Success,
        toolsetId: TOOLSET_ID,
        credentialsLevel: ToolsetCredentialsLevel.Global,
      });
      await promise;
      expect(waitForToolsetOAuthResult).toHaveBeenCalledWith(
        capturedPopup,
        expect.any(String),
        expect.objectContaining({
          toolsetId: TOOLSET_ID,
          credentialsLevel: ToolsetCredentialsLevel.Global,
        }),
      );
    });

    it('stores and waits at the user level for a public toolset', async () => {
      vi.mocked(fetchToolsetAuthSettings).mockResolvedValue({
        ...configuredAuth(),
        clientId: 'dcr-client-id',
      });
      const { promise } = runLogin(
        dynamicAuth(),
        vi.fn().mockResolvedValue(PUBLIC_TOOLSET_ID),
      );
      await vi.waitFor(() =>
        expect(capturedPopup?.location.href).toContain('client_id='),
      );

      expect(readRedirectState().credentialsLevel).toBe(
        ToolsetCredentialsLevel.User,
      );

      postOAuthResult(readFlowId(), {
        type: ToolsetOAuthResultType.Success,
        toolsetId: PUBLIC_TOOLSET_ID,
        credentialsLevel: ToolsetCredentialsLevel.User,
      });
      await promise;
      expect(waitForToolsetOAuthResult).toHaveBeenCalledWith(
        capturedPopup,
        expect.any(String),
        expect.objectContaining({
          credentialsLevel: ToolsetCredentialsLevel.User,
        }),
      );
    });

    it('closes the popup and reports a cancel when persisting is abandoned', async () => {
      const { promise } = runLogin(
        dynamicAuth(),
        vi.fn().mockResolvedValue(false),
      );

      await expect(promise).resolves.toEqual({
        status: ToolsetOAuthLoginStatus.Cancelled,
      });
      expect(capturedPopup?.close).toHaveBeenCalledOnce();
    });

    it('closes the popup and reports a failure when the client cannot be read back', async () => {
      vi.mocked(fetchToolsetAuthSettings).mockRejectedValue(new Error('boom'));

      const { promise } = runLogin(dynamicAuth());

      await expect(promise).resolves.toMatchObject({
        status: ToolsetOAuthLoginStatus.Failed,
      });
      expect(capturedPopup?.close).toHaveBeenCalledOnce();
    });

    it('never opens the flow when the popup is blocked, leaving the toolset unsaved', async () => {
      vi.mocked(window.open).mockReturnValueOnce(null);
      const ensureSaved = vi.fn();

      const { promise } = runLogin(dynamicAuth(), ensureSaved);

      await expect(promise).resolves.toEqual({
        status: ToolsetOAuthLoginStatus.PopupBlocked,
      });
      expect(ensureSaved).not.toHaveBeenCalled();
    });

    it('skips the extra read and reuses an already-known client', async () => {
      const { promise } = runLogin({
        ...configuredAuth(),
        withLogin: WithLogin.WithLogin,
      });
      await vi.waitFor(() => expect(capturedPopup).toBeDefined());

      expect(fetchToolsetAuthSettings).not.toHaveBeenCalled();
      expect(capturedPopup?.location.href).toContain(
        'https://auth.example.com/authorize',
      );

      postOAuthResult(readFlowId(), {
        type: ToolsetOAuthResultType.Success,
        toolsetId: TOOLSET_ID,
        credentialsLevel: ToolsetCredentialsLevel.Global,
      });
      await promise;
    });
  });

  describe('useToolsetEditorOAuthLogin — callback route', () => {
    it('authorizes against the app-owned callback route', async () => {
      const { promise } = runLogin(configuredAuth());
      await vi.waitFor(() => expect(capturedPopup).toBeDefined());

      expect(capturedPopup?.location.href).toContain(
        encodeURIComponent(ROUTES.ToolsetSignIn),
      );

      postOAuthResult(readFlowId(), {
        type: ToolsetOAuthResultType.Success,
        toolsetId: TOOLSET_ID,
        credentialsLevel: ToolsetCredentialsLevel.Global,
      });
      await promise;
    });
  });
});
