import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OverlayAuthUiMode,
  OverlayEventType,
  OverlayFeature,
  OverlayPayloadIssueReason,
  OverlayRequestErrorCode,
  type OverlayAppearance,
  type OverlayMessageRequest,
  OverlayRequestType,
  type ChatOverlayOptions,
  type SetOverlayOptionsPayload,
} from '../../protocol';
import { ChatOverlay, ChatOverlayRequestError } from '../ChatOverlay';
import { OverlayClassName } from '../internal/overlay-styles';

const DOMAIN = 'https://chat.example.com/embed';

interface TestHandle {
  overlay: ChatOverlay;
  root: HTMLElement;
  iframe: HTMLIFrameElement;
}

const createOverlay = (
  options: Partial<ChatOverlayOptions> = {},
): TestHandle => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const overlay = new ChatOverlay(root, { domain: DOMAIN, ...options });
  const iframe = root.querySelector('iframe');
  if (!iframe) {
    throw new Error('test setup: iframe was not created');
  }
  return { overlay, root, iframe };
};

const dispatchFromApp = (iframe: HTMLIFrameElement, data: unknown): void => {
  window.dispatchEvent(
    new MessageEvent('message', {
      data,
      source: iframe.contentWindow,
      origin: 'https://chat.example.com',
    }),
  );
};

const dispatchFromOther = (data: unknown): void => {
  window.dispatchEvent(new MessageEvent('message', { data, source: null }));
};

const advanceHandshakeToReadyToInteract = (
  iframe: HTMLIFrameElement,
  requestId: string,
): void => {
  dispatchFromApp(iframe, { type: OverlayEventType.InitReady });
  dispatchFromApp(iframe, { type: OverlayEventType.Ready });
  dispatchFromApp(iframe, {
    type: `${OverlayRequestType.SetOverlayOptions}/RESPONSE`,
    requestId,
    payload: { applied: true },
  });
  dispatchFromApp(iframe, { type: OverlayEventType.ReadyToInteract });
};

describe('ChatOverlay', () => {
  let handles: TestHandle[] = [];

  beforeEach(() => {
    handles = [];
  });

  afterEach(() => {
    handles.forEach(({ overlay, root }) => {
      overlay.destroy();
      root.remove();
    });
    handles = [];
    vi.useRealTimers();
  });

  const setup = (options?: Partial<ChatOverlayOptions>): TestHandle => {
    const handle = createOverlay(options);
    handles.push(handle);
    return handle;
  };

  it('throws a descriptive error when the root selector matches nothing', () => {
    expect(
      () => new ChatOverlay('#does-not-exist', { domain: DOMAIN }),
    ).toThrow(/ChatOverlay.*#does-not-exist/);
  });

  it('creates an iframe with a non-empty accessible name', () => {
    const { iframe } = setup();
    expect(iframe.getAttribute('aria-label')).toBeTruthy();
  });

  it('allows auth popups to open outside the iframe sandbox', () => {
    const { iframe } = setup();
    const sandbox = iframe.getAttribute('sandbox') ?? '';

    expect(sandbox).toContain('allow-popups');
    expect(sandbox).toContain('allow-popups-to-escape-sandbox');
  });

  it('styles the root, iframe, and loader from an injected stylesheet instead of inline styles', () => {
    const { root, iframe } = setup();
    const loader = root.querySelector(
      '[data-dial-overlay-loader]',
    ) as HTMLElement;
    const styleSheet = document.getElementById('dial-overlay-styles');

    expect(styleSheet?.textContent).toContain(`.${OverlayClassName.Loader} {`);
    expect(root.classList.contains(OverlayClassName.Root)).toBe(true);
    expect(iframe.classList.contains(OverlayClassName.Iframe)).toBe(true);
    expect(loader.classList.contains(OverlayClassName.Loader)).toBe(true);
    expect(root.getAttribute('style')).toBeNull();
    expect(iframe.getAttribute('style')).toBeNull();
    expect(loader.getAttribute('style')).toBeNull();
  });

  it('injects the stylesheet once per document', () => {
    setup();
    setup();

    expect(document.querySelectorAll('#dial-overlay-styles')).toHaveLength(1);
  });

  it('keeps a host loaderClass alongside the default loader class', () => {
    const { root } = setup({ loaderClass: 'host-loader' });
    const loader = root.querySelector(
      '[data-dial-overlay-loader]',
    ) as HTMLElement;

    expect(loader.classList.contains(OverlayClassName.Loader)).toBe(true);
    expect(loader.classList.contains('host-loader')).toBe(true);
  });

  it('does not add the positioning class to a root with existing non-static positioning', () => {
    const root = document.createElement('div');
    root.style.position = 'fixed';
    document.body.appendChild(root);

    const overlay = new ChatOverlay(root, { domain: DOMAIN });
    handles.push({
      overlay,
      root,
      iframe: root.querySelector('iframe') as HTMLIFrameElement,
    });

    expect(root.classList.contains(OverlayClassName.Root)).toBe(false);
    expect(root.style.position).toBe('fixed');
  });

  it('does not request microphone permission by default', () => {
    const { iframe } = setup();
    expect(iframe.getAttribute('allow')).not.toContain('microphone');
  });

  it('requests microphone permission when voice input is enabled', () => {
    const { iframe } = setup({ enabledFeatures: [OverlayFeature.VoiceInput] });
    expect(iframe.getAttribute('allow')).toContain('microphone');
  });

  it('hides the default loader on READY when loaderHideEvent is unset', () => {
    const { root, iframe } = setup();
    const loader = root.querySelector(
      '[data-dial-overlay-loader]',
    ) as HTMLElement;
    expect(loader.classList.contains(OverlayClassName.LoaderHidden)).toBe(
      false,
    );
    dispatchFromApp(iframe, { type: OverlayEventType.InitReady });
    dispatchFromApp(iframe, { type: OverlayEventType.Ready });
    expect(loader.classList.contains(OverlayClassName.LoaderHidden)).toBe(true);
  });

  it('keeps the loader visible until the configured loaderHideEvent', () => {
    const { root, iframe } = setup({
      loaderHideEvent: OverlayEventType.ReadyToInteract,
    });
    const loader = root.querySelector(
      '[data-dial-overlay-loader]',
    ) as HTMLElement;
    dispatchFromApp(iframe, { type: OverlayEventType.InitReady });
    dispatchFromApp(iframe, { type: OverlayEventType.Ready });
    expect(loader.classList.contains(OverlayClassName.LoaderHidden)).toBe(
      false,
    );
    dispatchFromApp(iframe, {
      type: `${OverlayRequestType.SetOverlayOptions}/RESPONSE`,
      requestId: 'irrelevant',
      payload: {},
    });
    dispatchFromApp(iframe, { type: OverlayEventType.ReadyToInteract });
    expect(loader.classList.contains(OverlayClassName.LoaderHidden)).toBe(true);
  });

  it('hides the loader even when loaderStyles pins an inline display', () => {
    const { root, iframe } = setup({
      loaderStyles: { display: 'flex' },
      loaderHideEvent: OverlayEventType.ReadyToInteract,
    });
    const loader = root.querySelector(
      '[data-dial-overlay-loader]',
    ) as HTMLElement;
    expect(loader.style.display).toBe('flex');

    dispatchFromApp(iframe, { type: OverlayEventType.InitReady });
    dispatchFromApp(iframe, { type: OverlayEventType.Ready });
    expect(loader.style.display).toBe('flex');

    dispatchFromApp(iframe, { type: OverlayEventType.ReadyToInteract });
    expect(loader.classList.contains(OverlayClassName.LoaderHidden)).toBe(true);
    expect(loader.style.display).toBe('');
  });

  it('keeps non-display loaderStyles entries after the loader hides', () => {
    const { root, iframe } = setup({
      loaderStyles: { display: 'flex', backgroundColor: 'rgb(1, 2, 3)' },
    });
    const loader = root.querySelector(
      '[data-dial-overlay-loader]',
    ) as HTMLElement;

    dispatchFromApp(iframe, { type: OverlayEventType.InitReady });
    dispatchFromApp(iframe, { type: OverlayEventType.Ready });

    expect(loader.style.display).toBe('');
    expect(loader.style.backgroundColor).toBe('rgb(1, 2, 3)');
  });

  it('reads the loader palette from themable custom properties', () => {
    setup();
    const styleSheet = document.getElementById('dial-overlay-styles');

    expect(styleSheet?.textContent).toContain(
      'background: var(--dial-overlay-loader-background, #ffffff);',
    );
    expect(styleSheet?.textContent).toContain(
      'color: var(--dial-overlay-loader-color, #2764d9);',
    );
  });

  it('does not resolve ready() on READY alone', async () => {
    const { overlay, iframe } = setup();
    let resolved = false;
    void overlay.ready().then(
      () => {
        resolved = true;
      },
      () => undefined,
    );
    dispatchFromApp(iframe, { type: OverlayEventType.InitReady });
    dispatchFromApp(iframe, { type: OverlayEventType.Ready });
    await Promise.resolve();
    expect(resolved).toBe(false);
  });

  it('resolves ready() to true after the full handshake', async () => {
    const { overlay, iframe } = setup();
    const readyPromise = overlay.ready();
    dispatchFromApp(iframe, { type: OverlayEventType.InitReady });
    dispatchFromApp(iframe, { type: OverlayEventType.Ready });
    dispatchFromApp(iframe, {
      type: `${OverlayRequestType.SetOverlayOptions}/RESPONSE`,
      requestId: 'irrelevant',
      payload: { applied: true },
    });
    dispatchFromApp(iframe, { type: OverlayEventType.ReadyToInteract });
    await expect(readyPromise).resolves.toBe(true);
  });

  it('does not post a request until ready() resolves', () => {
    const { overlay, iframe } = setup();
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );
    void overlay.sendMessage('Hello').catch(() => undefined);
    expect(postMessageSpy).not.toHaveBeenCalled();
  });

  it('starts request timeout only after ready() resolves', async () => {
    vi.useFakeTimers();
    const { overlay, iframe } = setup({ requestTimeout: 50 });
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );
    const responsePromise = overlay.sendMessage('Hello');
    let rejected = false;
    void responsePromise.catch(() => {
      rejected = true;
    });

    await vi.advanceTimersByTimeAsync(50);
    await Promise.resolve();

    expect(rejected).toBe(false);
    expect(postMessageSpy).not.toHaveBeenCalled();

    dispatchFromApp(iframe, { type: OverlayEventType.ReadyToInteract });
    await Promise.resolve();

    expect(postMessageSpy).toHaveBeenCalledTimes(1);
    const sentMessage = postMessageSpy.mock.calls[0][0] as {
      requestId: string;
      expiresAt?: number;
    };
    expect(sentMessage.expiresAt).toBeGreaterThan(Date.now());

    dispatchFromApp(iframe, {
      type: `${OverlayRequestType.SendMessage}/RESPONSE`,
      requestId: sentMessage.requestId,
      payload: { messages: [] },
    });

    await expect(responsePromise).resolves.toEqual({ messages: [] });
  });

  it('resolves sendMessage with the response payload once ready', async () => {
    const { overlay, iframe } = setup();
    dispatchFromApp(iframe, { type: OverlayEventType.InitReady });
    dispatchFromApp(iframe, { type: OverlayEventType.Ready });
    dispatchFromApp(iframe, {
      type: `${OverlayRequestType.SetOverlayOptions}/RESPONSE`,
      requestId: 'irrelevant',
      payload: { applied: true },
    });
    dispatchFromApp(iframe, { type: OverlayEventType.ReadyToInteract });
    await overlay.ready();

    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );
    const responsePromise = overlay.sendMessage('Hello');
    await Promise.resolve();
    const sentMessage = postMessageSpy.mock.calls[0][0] as {
      requestId: string;
      expiresAt?: number;
    };
    expect(sentMessage.expiresAt).toBeGreaterThan(Date.now());

    dispatchFromApp(iframe, {
      type: `${OverlayRequestType.SendMessage}/RESPONSE`,
      requestId: sentMessage.requestId,
      payload: { messages: [{ id: '1', role: 'user', content: 'Hello' }] },
    });

    await expect(responsePromise).resolves.toEqual({
      messages: [{ id: '1', role: 'user', content: 'Hello' }],
    });
  });

  it('targets postMessage calls at the origin derived from options.domain', () => {
    const { overlay, iframe } = setup({
      domain: 'https://chat.example.com/some/path',
    });
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );
    void overlay.setOverlayOptions({ theme: 'dark' }).catch(() => undefined);
    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.anything(),
      'https://chat.example.com',
    );
  });

  it('omits undefined optional fields from initial SET_OVERLAY_OPTIONS', () => {
    const { iframe } = setup();
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );

    dispatchFromApp(iframe, { type: OverlayEventType.Ready });

    const sentMessage = postMessageSpy.mock.calls[0][0] as
      OverlayMessageRequest | undefined;
    expect(sentMessage?.type).toBe(OverlayRequestType.SetOverlayOptions);
    expect(sentMessage?.payload).toEqual({
      hostDomain: window.location.origin,
    });
    expect(Object.hasOwn(sentMessage?.payload as object, 'theme')).toBe(false);
    expect(Object.hasOwn(sentMessage?.payload as object, 'modelId')).toBe(
      false,
    );
    expect(
      Object.hasOwn(sentMessage?.payload as object, 'overlayConversationId'),
    ).toBe(false);
    expect(
      Object.hasOwn(sentMessage?.payload as object, 'enabledFeatures'),
    ).toBe(false);
    expect(
      Object.hasOwn(sentMessage?.payload as object, 'authProviderUiModes'),
    ).toBe(false);
  });

  it('includes non-empty auth provider UI modes in the initial handshake', () => {
    const { iframe } = setup({
      auth: {
        providerUiModes: {
          keycloak: OverlayAuthUiMode.SameWindow,
          entra: OverlayAuthUiMode.External,
        },
      },
    });
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );

    dispatchFromApp(iframe, { type: OverlayEventType.Ready });

    const sentMessage = postMessageSpy.mock
      .calls[0][0] as OverlayMessageRequest<{
      authProviderUiModes?: Record<string, string>;
    }>;
    expect(sentMessage.payload?.authProviderUiModes).toEqual({
      keycloak: 'sameWindow',
      entra: 'external',
    });
  });

  it('omits an empty auth provider UI modes map from the handshake', () => {
    const { iframe } = setup({ auth: { providerUiModes: {} } });
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );

    dispatchFromApp(iframe, { type: OverlayEventType.Ready });

    const sentMessage = postMessageSpy.mock.calls[0][0] as
      OverlayMessageRequest | undefined;
    expect(
      Object.hasOwn(sentMessage?.payload as object, 'authProviderUiModes'),
    ).toBe(false);
  });

  it('includes the auto-sign-in provider in the initial handshake', () => {
    const { iframe } = setup({
      auth: {
        providerUiModes: { keycloak: OverlayAuthUiMode.SameWindow },
        autoSignInProvider: 'keycloak',
      },
    });
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );

    dispatchFromApp(iframe, { type: OverlayEventType.Ready });

    const sentMessage = postMessageSpy.mock
      .calls[0][0] as OverlayMessageRequest<{
      authProviderUiModes?: Record<string, string>;
      authAutoSignInProvider?: string;
    }>;
    expect(sentMessage.payload?.authAutoSignInProvider).toBe('keycloak');
    expect(sentMessage.payload?.authProviderUiModes).toEqual({
      keycloak: 'sameWindow',
    });
  });

  it('omits the auto-sign-in provider when no auth option is given', () => {
    const { iframe } = setup();
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );

    dispatchFromApp(iframe, { type: OverlayEventType.Ready });

    const sentMessage = postMessageSpy.mock.calls[0][0] as
      OverlayMessageRequest | undefined;
    expect(
      Object.hasOwn(sentMessage?.payload as object, 'authAutoSignInProvider'),
    ).toBe(false);
  });

  it('omits a whitespace-only auto-sign-in provider', () => {
    const { iframe } = setup({ auth: { autoSignInProvider: '   ' } });
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );

    dispatchFromApp(iframe, { type: OverlayEventType.Ready });

    const sentMessage = postMessageSpy.mock.calls[0][0] as
      OverlayMessageRequest | undefined;
    expect(
      Object.hasOwn(sentMessage?.payload as object, 'authAutoSignInProvider'),
    ).toBe(false);
  });

  it('includes enabledFeatures from constructor options in the initial handshake send', () => {
    const { iframe } = setup({
      enabledFeatures: [OverlayFeature.VoiceInput, OverlayFeature.Header],
    });
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );

    dispatchFromApp(iframe, { type: OverlayEventType.Ready });

    const sentMessage = postMessageSpy.mock
      .calls[0][0] as OverlayMessageRequest<{
      enabledFeatures?: string[];
    }>;
    expect(sentMessage.payload?.enabledFeatures).toEqual([
      'voice-input',
      'header',
    ]);
  });

  it('replaces enabledFeatures and resends when setOverlayOptions is called', async () => {
    const { overlay, iframe } = setup();
    advanceHandshakeToReadyToInteract(iframe, 'irrelevant');
    await overlay.ready();

    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );
    void overlay
      .setOverlayOptions({
        enabledFeatures: [OverlayFeature.Header, OverlayFeature.Likes],
      })
      .catch(() => undefined);

    const sentMessage = postMessageSpy.mock
      .calls[0][0] as OverlayMessageRequest<{
      enabledFeatures?: string[];
    }>;
    expect(sentMessage.payload?.enabledFeatures).toEqual(['header', 'likes']);
  });

  it('preserves the previous enabledFeatures value when a later call omits it', async () => {
    const { overlay, iframe } = setup();
    advanceHandshakeToReadyToInteract(iframe, 'irrelevant');
    await overlay.ready();

    void overlay
      .setOverlayOptions({ enabledFeatures: [OverlayFeature.Header] })
      .catch(() => undefined);

    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );
    void overlay.setOverlayOptions({ theme: 'dark' }).catch(() => undefined);

    const sentMessage = postMessageSpy.mock
      .calls[0][0] as OverlayMessageRequest<{
      theme?: string;
      enabledFeatures?: string[];
    }>;
    expect(sentMessage.payload?.theme).toBe('dark');
    expect(sentMessage.payload?.enabledFeatures).toEqual(['header']);
  });

  it('replaces auth provider UI modes when auth is provided', async () => {
    const { overlay, iframe } = setup({
      auth: {
        providerUiModes: { keycloak: OverlayAuthUiMode.SameWindow },
      },
    });
    advanceHandshakeToReadyToInteract(iframe, 'irrelevant');
    await overlay.ready();
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );

    void overlay
      .setOverlayOptions({
        auth: {
          providerUiModes: { entra: OverlayAuthUiMode.External },
        },
      })
      .catch(() => undefined);

    const sentMessage = postMessageSpy.mock
      .calls[0][0] as OverlayMessageRequest<{
      authProviderUiModes?: Record<string, string>;
    }>;
    expect(sentMessage.payload?.authProviderUiModes).toEqual({
      entra: 'external',
    });
  });

  it('adds the auto-sign-in provider through setOverlayOptions', async () => {
    const { overlay, iframe } = setup();
    advanceHandshakeToReadyToInteract(iframe, 'irrelevant');
    await overlay.ready();
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );

    void overlay
      .setOverlayOptions({
        auth: {
          providerUiModes: { keycloak: OverlayAuthUiMode.SameWindow },
          autoSignInProvider: 'keycloak',
        },
      })
      .catch(() => undefined);

    const sentMessage = postMessageSpy.mock
      .calls[0][0] as OverlayMessageRequest<{
      authAutoSignInProvider?: string;
    }>;
    expect(sentMessage.payload?.authAutoSignInProvider).toBe('keycloak');
  });

  it('drops the auto-sign-in provider when a later auth update omits it', async () => {
    const { overlay, iframe } = setup({
      auth: {
        providerUiModes: { keycloak: OverlayAuthUiMode.SameWindow },
        autoSignInProvider: 'keycloak',
      },
    });
    advanceHandshakeToReadyToInteract(iframe, 'irrelevant');
    await overlay.ready();
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );

    void overlay
      .setOverlayOptions({
        auth: {
          providerUiModes: { keycloak: OverlayAuthUiMode.SameWindow },
        },
      })
      .catch(() => undefined);

    const sentMessage = postMessageSpy.mock.calls[0][0] as
      OverlayMessageRequest | undefined;
    expect(
      Object.hasOwn(sentMessage?.payload as object, 'authAutoSignInProvider'),
    ).toBe(false);
  });

  it('preserves auth provider UI modes when an update omits auth', async () => {
    const { overlay, iframe } = setup({
      auth: {
        providerUiModes: { keycloak: OverlayAuthUiMode.SameWindow },
      },
    });
    advanceHandshakeToReadyToInteract(iframe, 'irrelevant');
    await overlay.ready();
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );

    void overlay.setOverlayOptions({ theme: 'dark' }).catch(() => undefined);

    const sentMessage = postMessageSpy.mock
      .calls[0][0] as OverlayMessageRequest<{
      authProviderUiModes?: Record<string, string>;
    }>;
    expect(sentMessage.payload?.authProviderUiModes).toEqual({
      keycloak: 'sameWindow',
    });
  });

  it('does not retroactively change iframe allow permissions when enabledFeatures is set later', async () => {
    const { overlay, iframe } = setup();
    advanceHandshakeToReadyToInteract(iframe, 'irrelevant');
    await overlay.ready();
    expect(iframe.getAttribute('allow')).not.toContain('microphone');

    void overlay
      .setOverlayOptions({ enabledFeatures: [OverlayFeature.VoiceInput] })
      .catch(() => undefined);

    expect(iframe.getAttribute('allow')).not.toContain('microphone');
  });

  it('rejects a timed-out request with an error naming the type and timeout', async () => {
    const { overlay, iframe } = setup({ requestTimeout: 50 });
    dispatchFromApp(iframe, { type: OverlayEventType.InitReady });
    dispatchFromApp(iframe, { type: OverlayEventType.Ready });
    dispatchFromApp(iframe, {
      type: `${OverlayRequestType.SetOverlayOptions}/RESPONSE`,
      requestId: 'irrelevant',
      payload: { applied: true },
    });
    dispatchFromApp(iframe, { type: OverlayEventType.ReadyToInteract });

    await expect(overlay.getMessages()).rejects.toThrow(/GET_MESSAGES.*50/);
  });

  it('rejects immediately with the structured error returned by the embedded chat', async () => {
    const { overlay, iframe } = setup();
    advanceHandshakeToReadyToInteract(iframe, 'irrelevant');
    await overlay.ready();
    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );

    const responsePromise = overlay.getMessages();
    await Promise.resolve();
    const sent = postMessageSpy.mock.calls[0][0] as OverlayMessageRequest;
    dispatchFromApp(iframe, {
      type: `${OverlayRequestType.GetMessages}/RESPONSE`,
      requestId: sent.requestId,
      error: {
        code: OverlayRequestErrorCode.ActiveConversationUnavailable,
        message: 'No active conversation is open.',
      },
    });

    await expect(responsePromise).rejects.toMatchObject({
      name: ChatOverlayRequestError.name,
      code: OverlayRequestErrorCode.ActiveConversationUnavailable,
      requestType: OverlayRequestType.GetMessages,
      message: expect.stringContaining('No active conversation is open.'),
    });
  });

  it('ignores a response whose requestId matches no pending request', () => {
    const { iframe } = setup();
    expect(() =>
      dispatchFromApp(iframe, {
        type: `${OverlayRequestType.SendMessage}/RESPONSE`,
        requestId: 'unknown-id',
        payload: {},
      }),
    ).not.toThrow();
  });

  it('ignores a response whose type does not match the pending request type', async () => {
    const { overlay, iframe } = setup();
    advanceHandshakeToReadyToInteract(iframe, 'irrelevant');
    await overlay.ready();

    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );
    const responsePromise = overlay.getMessages();
    await Promise.resolve();
    const { requestId } = postMessageSpy.mock.calls[0][0] as {
      requestId: string;
    };
    let resolved = false;
    void responsePromise.then(() => {
      resolved = true;
    });

    dispatchFromApp(iframe, {
      type: `${OverlayRequestType.SendMessage}/RESPONSE`,
      requestId,
      payload: { messages: [{ id: 'wrong', role: 'user', content: 'wrong' }] },
    });
    await Promise.resolve();
    expect(resolved).toBe(false);

    dispatchFromApp(iframe, {
      type: `${OverlayRequestType.GetMessages}/RESPONSE`,
      requestId,
      payload: { messages: [] },
    });

    await expect(responsePromise).resolves.toEqual({ messages: [] });
  });

  it('does not resolve or reject a later message reusing an already-consumed requestId', async () => {
    const { overlay, iframe } = setup();
    advanceHandshakeToReadyToInteract(iframe, 'irrelevant');
    await overlay.ready();

    const postMessageSpy = vi.spyOn(
      iframe.contentWindow as Window,
      'postMessage',
    );
    const firstCall = overlay.getMessages();
    await Promise.resolve();
    const { requestId } = postMessageSpy.mock.calls[0][0] as {
      requestId: string;
    };

    dispatchFromApp(iframe, {
      type: `${OverlayRequestType.GetMessages}/RESPONSE`,
      requestId,
      payload: { messages: [] },
    });
    await expect(firstCall).resolves.toEqual({ messages: [] });

    // Reusing the same requestId should be a no-op now.
    expect(() =>
      dispatchFromApp(iframe, {
        type: `${OverlayRequestType.GetMessages}/RESPONSE`,
        requestId,
        payload: { messages: [{ id: 'x', role: 'user', content: 'stale' }] },
      }),
    ).not.toThrow();
  });

  it('invokes only the remaining subscriber after one unsubscribes', () => {
    const { iframe } = setup();
    const first = vi.fn();
    const second = vi.fn();
    const overlay = handles[handles.length - 1].overlay;
    const unsubscribeFirst = overlay.subscribe(
      OverlayEventType.GptStartGenerating,
      first,
    );
    overlay.subscribe(OverlayEventType.GptStartGenerating, second);

    unsubscribeFirst();
    dispatchFromApp(iframe, { type: OverlayEventType.GptStartGenerating });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });

  it('invokes a subscriber once per repeated identical event', () => {
    const { overlay, iframe } = setup();
    const callback = vi.fn();
    overlay.subscribe(OverlayEventType.ConversationsUpdated, callback);

    dispatchFromApp(iframe, { type: OverlayEventType.ConversationsUpdated });
    dispatchFromApp(iframe, { type: OverlayEventType.ConversationsUpdated });

    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('discards a message event whose source is not the created iframe', () => {
    const { overlay } = setup();
    const callback = vi.fn();
    overlay.subscribe(OverlayEventType.Ready, callback);

    dispatchFromOther({ type: OverlayEventType.Ready });

    expect(callback).not.toHaveBeenCalled();
  });

  it('removes the message listener and rejects pending requests on destroy', async () => {
    const { overlay, iframe } = setup();
    const pending = overlay.getMessages();
    overlay.destroy();

    await expect(pending).rejects.toThrow();

    // Dispatching a matching message after destroy must not throw or resolve anything.
    expect(() =>
      dispatchFromApp(iframe, {
        type: `${OverlayRequestType.GetMessages}/RESPONSE`,
        requestId: 'whatever',
        payload: { messages: [] },
      }),
    ).not.toThrow();
  });

  it('does not throw when destroy is called twice', () => {
    const { overlay } = setup();
    overlay.destroy();
    expect(() => overlay.destroy()).not.toThrow();
  });

  describe('conversation-list methods', () => {
    const readyOverlay = (): TestHandle => {
      const handle = setup();
      advanceHandshakeToReadyToInteract(handle.iframe, 'irrelevant');
      return handle;
    };

    const captureRequest = (
      iframe: HTMLIFrameElement,
    ): { spy: ReturnType<typeof vi.spyOn> } => {
      const spy = vi.spyOn(iframe.contentWindow as Window, 'postMessage');
      return { spy };
    };

    it('dispatches GET_CONVERSATIONS and resolves with the response payload', async () => {
      const { overlay, iframe } = readyOverlay();
      await overlay.ready();
      const { spy } = captureRequest(iframe);

      const responsePromise = overlay.getConversations();
      await Promise.resolve();
      const sent = spy.mock.calls[0][0] as OverlayMessageRequest;
      expect(sent.type).toBe(OverlayRequestType.GetConversations);

      dispatchFromApp(iframe, {
        type: `${OverlayRequestType.GetConversations}/RESPONSE`,
        requestId: sent.requestId,
        payload: { conversations: [] },
      });
      await expect(responsePromise).resolves.toEqual({ conversations: [] });
    });

    it('dispatches GET_SELECTED_CONVERSATIONS and resolves with the response payload', async () => {
      const { overlay, iframe } = readyOverlay();
      await overlay.ready();
      const { spy } = captureRequest(iframe);

      const responsePromise = overlay.getSelectedConversations();
      await Promise.resolve();
      const sent = spy.mock.calls[0][0] as OverlayMessageRequest;
      expect(sent.type).toBe(OverlayRequestType.GetSelectedConversations);

      dispatchFromApp(iframe, {
        type: `${OverlayRequestType.GetSelectedConversations}/RESPONSE`,
        requestId: sent.requestId,
        payload: { conversations: [] },
      });
      await expect(responsePromise).resolves.toEqual({ conversations: [] });
    });

    it('dispatches SELECT_CONVERSATION with the given id', async () => {
      const { overlay, iframe } = readyOverlay();
      await overlay.ready();
      const { spy } = captureRequest(iframe);

      const responsePromise = overlay.selectConversation('conv-1');
      await Promise.resolve();
      const sent = spy.mock.calls[0][0] as OverlayMessageRequest;
      expect(sent.type).toBe(OverlayRequestType.SelectConversation);
      expect(sent.payload).toEqual({ id: 'conv-1' });

      dispatchFromApp(iframe, {
        type: `${OverlayRequestType.SelectConversation}/RESPONSE`,
        requestId: sent.requestId,
        payload: { conversation: { id: 'conv-1' } },
      });
      await expect(responsePromise).resolves.toEqual({
        conversation: { id: 'conv-1' },
      });
    });

    it('dispatches DELETE_CONVERSATION with the given id', async () => {
      const { overlay, iframe } = readyOverlay();
      await overlay.ready();
      const { spy } = captureRequest(iframe);

      const responsePromise = overlay.deleteConversation('conv-1');
      await Promise.resolve();
      const sent = spy.mock.calls[0][0] as OverlayMessageRequest;
      expect(sent.type).toBe(OverlayRequestType.DeleteConversation);
      expect(sent.payload).toEqual({ id: 'conv-1' });

      dispatchFromApp(iframe, {
        type: `${OverlayRequestType.DeleteConversation}/RESPONSE`,
        requestId: sent.requestId,
        payload: {},
      });
      await expect(responsePromise).resolves.toEqual({});
    });

    it('dispatches RENAME_CONVERSATION with the given id and newName', async () => {
      const { overlay, iframe } = readyOverlay();
      await overlay.ready();
      const { spy } = captureRequest(iframe);

      const responsePromise = overlay.renameConversation('conv-1', 'New name');
      await Promise.resolve();
      const sent = spy.mock.calls[0][0] as OverlayMessageRequest;
      expect(sent.type).toBe(OverlayRequestType.RenameConversation);
      expect(sent.payload).toEqual({ id: 'conv-1', newName: 'New name' });

      dispatchFromApp(iframe, {
        type: `${OverlayRequestType.RenameConversation}/RESPONSE`,
        requestId: sent.requestId,
        payload: { conversation: { id: 'conv-1', title: 'New name' } },
      });
      await expect(responsePromise).resolves.toEqual({
        conversation: { id: 'conv-1', title: 'New name' },
      });
    });

    it('dispatches CREATE_CONVERSATION with deploymentId and firstMessage', async () => {
      const { overlay, iframe } = readyOverlay();
      await overlay.ready();
      const { spy } = captureRequest(iframe);

      const responsePromise = overlay.createConversation({
        deploymentId: 'gpt-4o',
        firstMessage: 'Hello',
      });
      await Promise.resolve();
      const sent = spy.mock.calls[0][0] as OverlayMessageRequest;
      expect(sent.type).toBe(OverlayRequestType.CreateConversation);
      expect(sent.payload).toEqual({
        deploymentId: 'gpt-4o',
        firstMessage: 'Hello',
      });

      dispatchFromApp(iframe, {
        type: `${OverlayRequestType.CreateConversation}/RESPONSE`,
        requestId: sent.requestId,
        payload: { conversation: { id: 'conv-2' } },
      });
      await expect(responsePromise).resolves.toEqual({
        conversation: { id: 'conv-2' },
      });
    });

    it('posts a payload with no firstMessage for createConversation() and createLocalConversation()', async () => {
      const { overlay, iframe } = readyOverlay();
      await overlay.ready();
      const { spy } = captureRequest(iframe);

      const createPromise = overlay.createConversation();
      await Promise.resolve();
      const createSent = spy.mock.calls[0][0] as OverlayMessageRequest;
      expect(createSent.type).toBe(OverlayRequestType.CreateConversation);
      expect(createSent.payload).toEqual({});
      dispatchFromApp(iframe, {
        type: `${OverlayRequestType.CreateConversation}/RESPONSE`,
        requestId: createSent.requestId,
        payload: { conversation: null },
      });
      await createPromise;

      const localPromise = overlay.createLocalConversation();
      await Promise.resolve();
      const localSent = spy.mock.calls[1][0] as OverlayMessageRequest;
      expect(localSent.type).toBe(OverlayRequestType.CreateLocalConversation);
      expect(localSent.payload).toBeUndefined();
      dispatchFromApp(iframe, {
        type: `${OverlayRequestType.CreateLocalConversation}/RESPONSE`,
        requestId: localSent.requestId,
        payload: { conversation: null },
      });

      await expect(createPromise).resolves.toEqual({ conversation: null });
      await expect(localPromise).resolves.toEqual({ conversation: null });
    });

    it('waits for ready() before sending getConversations', () => {
      const { overlay, iframe } = setup();
      const postMessageSpy = vi.spyOn(
        iframe.contentWindow as Window,
        'postMessage',
      );
      void overlay.getConversations().catch(() => undefined);
      expect(postMessageSpy).not.toHaveBeenCalled();
    });

    it('rejects createConversation with a timeout error naming the type and timeout', async () => {
      const { overlay, iframe } = setup({ requestTimeout: 50 });
      advanceHandshakeToReadyToInteract(iframe, 'irrelevant');

      await expect(
        overlay.createConversation({ firstMessage: 'Hi' }),
      ).rejects.toThrow(/CREATE_CONVERSATION.*50/);
    });
  });
});

describe('ChatOverlay — appearance', () => {
  let handles: TestHandle[] = [];

  afterEach(() => {
    handles.forEach(({ overlay, root }) => {
      overlay.destroy();
      root.remove();
    });
    handles = [];
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const setup = (options?: Partial<ChatOverlayOptions>): TestHandle => {
    const handle = createOverlay(options);
    handles.push(handle);
    return handle;
  };

  const spyOnPosts = (iframe: HTMLIFrameElement) =>
    vi.spyOn(iframe.contentWindow as Window, 'postMessage');

  const sentOptions = (
    spy: ReturnType<typeof spyOnPosts>,
  ): OverlayMessageRequest<SetOverlayOptionsPayload>[] =>
    spy.mock.calls
      .map(
        ([message]) =>
          message as OverlayMessageRequest<SetOverlayOptionsPayload>,
      )
      .filter(({ type }) => type === OverlayRequestType.SetOverlayOptions);

  const lastSent = (
    spy: ReturnType<typeof spyOnPosts>,
  ): OverlayMessageRequest<SetOverlayOptionsPayload> => {
    const sent = sentOptions(spy).at(-1);
    if (!sent) {
      throw new Error('test: no SET_OVERLAY_OPTIONS was posted');
    }
    return sent;
  };

  const respond = (
    iframe: HTMLIFrameElement,
    request: OverlayMessageRequest,
    payload: unknown = { applied: true },
  ): void => {
    dispatchFromApp(iframe, {
      type: `${OverlayRequestType.SetOverlayOptions}/RESPONSE`,
      requestId: request.requestId,
      payload,
    });
  };

  const rejectWith = (
    iframe: HTMLIFrameElement,
    request: OverlayMessageRequest,
    issues: unknown,
  ): void => {
    dispatchFromApp(iframe, {
      type: `${OverlayRequestType.SetOverlayOptions}/RESPONSE`,
      requestId: request.requestId,
      error: {
        code: OverlayRequestErrorCode.InvalidPayload,
        message: 'appearance rejected',
        issues,
      },
    });
  };

  const flush = (): Promise<void> =>
    new Promise((resolve) => {
      setTimeout(resolve, 0);
    });

  const colourIssue = {
    path: 'appearance.tokens.bg-layer-base',
    reason: OverlayPayloadIssueReason.InvalidColor,
  };

  describe('structured rejections', () => {
    it('exposes only the well-formed issues of a rejection', async () => {
      const { overlay, iframe } = setup();
      const spy = spyOnPosts(iframe);
      const promise = overlay.setOverlayOptions({ theme: 'dark' });
      rejectWith(iframe, lastSent(spy), [
        colourIssue,
        { path: 42 },
        { path: 'appearance.tokens', reason: 'NOT_A_REASON' },
      ]);

      await expect(promise).rejects.toMatchObject({
        name: 'ChatOverlayRequestError',
        code: OverlayRequestErrorCode.InvalidPayload,
        requestType: OverlayRequestType.SetOverlayOptions,
        issues: [colourIssue],
      });
    });

    it('exposes no issues for a request error without them', async () => {
      const { overlay, iframe } = setup();
      advanceHandshakeToReadyToInteract(iframe, 'irrelevant');
      await overlay.ready();
      const spy = spyOnPosts(iframe);
      const promise = overlay.getMessages();
      await Promise.resolve();
      const sent = spy.mock.calls[0][0] as OverlayMessageRequest;
      dispatchFromApp(iframe, {
        type: `${OverlayRequestType.GetMessages}/RESPONSE`,
        requestId: sent.requestId,
        error: {
          code: OverlayRequestErrorCode.ActiveConversationUnavailable,
          message: 'Open a conversation first.',
        },
      });

      const error = await promise.catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(ChatOverlayRequestError);
      expect((error as ChatOverlayRequestError).issues).toEqual([]);
    });
  });

  describe('validation before any effect', () => {
    it('rejects an invalid multi-field update without storing or posting anything', async () => {
      const { overlay, iframe } = setup({ theme: 'light' });
      const spy = spyOnPosts(iframe);

      await expect(
        overlay.setOverlayOptions({
          theme: 'dark',
          modelId: 'gpt-4o',
          appearance: { tokens: { 'shadow-md': '#000' } },
        }),
      ).rejects.toMatchObject({
        code: OverlayRequestErrorCode.InvalidPayload,
        requestType: OverlayRequestType.SetOverlayOptions,
        issues: [
          {
            path: 'appearance.tokens.shadow-md',
            reason: OverlayPayloadIssueReason.TokenNotAllowed,
          },
        ],
      });
      expect(spy).not.toHaveBeenCalled();

      dispatchFromApp(iframe, { type: OverlayEventType.Ready });
      const handshake = lastSent(spy).payload;
      expect(handshake?.theme).toBe('light');
      expect(handshake).not.toHaveProperty('modelId');
      expect(handshake).not.toHaveProperty('appearance');
    });

    it('throws for an invalid constructor appearance before creating the iframe', () => {
      const root = document.createElement('div');
      document.body.appendChild(root);

      expect(
        () =>
          new ChatOverlay(root, {
            domain: DOMAIN,
            appearance: {
              tokens: { 'bg-layer-base': 7 },
            } as unknown as OverlayAppearance,
          }),
      ).toThrow(ChatOverlayRequestError);
      expect(root.children).toHaveLength(0);
      root.remove();
    });
  });

  describe('omitted, null and object', () => {
    const appearance: OverlayAppearance = {
      tokens: { 'bg-layer-base': '#f7f9fc', 'text-accent': '#2764d9' },
    };

    it('omits appearance from the handshake when it was never set', () => {
      const { iframe } = setup({ theme: 'dark' });
      const spy = spyOnPosts(iframe);
      dispatchFromApp(iframe, { type: OverlayEventType.Ready });

      expect(lastSent(spy).payload).toEqual({
        hostDomain: window.location.origin,
        theme: 'dark',
      });
    });

    it('sends the constructor appearance next to the legacy theme in the handshake', () => {
      const { iframe } = setup({ theme: 'dark', appearance });
      const spy = spyOnPosts(iframe);
      dispatchFromApp(iframe, { type: OverlayEventType.Ready });

      expect(lastSent(spy).payload).toMatchObject({
        theme: 'dark',
        appearance,
      });
    });

    it('keeps the stored appearance when an update omits it', () => {
      const { overlay, iframe } = setup({ appearance });
      const spy = spyOnPosts(iframe);
      void overlay.setOverlayOptions({ theme: 'dark' }).catch(() => undefined);

      expect(lastSent(spy).payload).toMatchObject({
        theme: 'dark',
        appearance,
      });
    });

    it('sends null to clear and keeps sending it on later updates', () => {
      const { overlay, iframe } = setup({ appearance });
      const spy = spyOnPosts(iframe);
      void overlay
        .setOverlayOptions({ appearance: null })
        .catch(() => undefined);
      expect(lastSent(spy).payload).toHaveProperty('appearance', null);

      void overlay.setOverlayOptions({ theme: 'dark' }).catch(() => undefined);
      expect(lastSent(spy).payload).toHaveProperty('appearance', null);
    });

    it('replaces the stored appearance with a new object instead of merging', () => {
      const { overlay, iframe } = setup({ appearance });
      const spy = spyOnPosts(iframe);
      void overlay
        .setOverlayOptions({
          appearance: { tokens: { 'text-accent': '#1d4fb8' } },
        })
        .catch(() => undefined);

      expect(lastSent(spy).payload?.appearance).toEqual({
        tokens: { 'text-accent': '#1d4fb8' },
      });
    });

    it('ignores host mutations made after the call', () => {
      const { overlay, iframe } = setup();
      const spy = spyOnPosts(iframe);
      const hostAppearance = { tokens: { 'bg-layer-base': '#ffffff' } };
      void overlay
        .setOverlayOptions({ appearance: hostAppearance })
        .catch(() => undefined);
      hostAppearance.tokens['bg-layer-base'] = 'url(x)';
      void overlay.setOverlayOptions({ theme: 'dark' }).catch(() => undefined);

      expect(lastSent(spy).payload?.appearance).toEqual({
        tokens: { 'bg-layer-base': '#ffffff' },
      });
    });
  });

  describe('restore after a rejection', () => {
    it('restores every option the rejected call changed', async () => {
      const { overlay, iframe } = setup({ theme: 'light' });
      const spy = spyOnPosts(iframe);
      const promise = overlay.setOverlayOptions({
        theme: 'dark',
        appearance: { tokens: { 'bg-layer-base': 'notacolor' } },
      });
      rejectWith(iframe, lastSent(spy), [colourIssue]);
      await expect(promise).rejects.toBeInstanceOf(ChatOverlayRequestError);

      void overlay
        .setOverlayOptions({ modelId: 'gpt-4o' })
        .catch(() => undefined);
      const payload = lastSent(spy).payload;
      expect(payload?.theme).toBe('light');
      expect(payload?.modelId).toBe('gpt-4o');
      expect(payload).not.toHaveProperty('appearance');
    });

    it('restores nothing when a newer call started before the rejection', async () => {
      const { overlay, iframe } = setup({ theme: 'light' });
      const spy = spyOnPosts(iframe);
      const older = overlay.setOverlayOptions({ theme: 'dark' });
      const olderRequest = lastSent(spy);
      void overlay.setOverlayOptions({ theme: 'blue' }).catch(() => undefined);
      rejectWith(iframe, olderRequest, [colourIssue]);
      await expect(older).rejects.toBeInstanceOf(ChatOverlayRequestError);

      void overlay.setOverlayOptions({}).catch(() => undefined);
      expect(lastSent(spy).payload?.theme).toBe('blue');
    });

    it('keeps the values of a timed-out call and resends them on READY', async () => {
      vi.useFakeTimers();
      const { overlay, iframe } = setup({ theme: 'light', requestTimeout: 50 });
      const spy = spyOnPosts(iframe);
      const promise = overlay.setOverlayOptions({ theme: 'dark' });
      const settled = expect(promise).rejects.toThrow(/timed out after 50ms/);
      await vi.advanceTimersByTimeAsync(50);
      await settled;

      dispatchFromApp(iframe, { type: OverlayEventType.Ready });
      expect(lastSent(spy).payload?.theme).toBe('dark');
    });
  });

  describe('capabilities', () => {
    it('reports no capabilities before any options response', () => {
      const { overlay } = setup();

      expect(overlay.getCapabilities()).toBeUndefined();
    });

    it('reports the appearance version a capable app advertises', async () => {
      const { overlay, iframe } = setup();
      const spy = spyOnPosts(iframe);
      dispatchFromApp(iframe, { type: OverlayEventType.Ready });
      respond(iframe, lastSent(spy), {
        applied: true,
        capabilities: { appearance: 1 },
      });
      await flush();

      expect(overlay.getCapabilities()).toEqual({ appearance: 1 });
    });

    it('reports no appearance support for an older app and still sent the legacy theme', async () => {
      const { overlay, iframe } = setup({
        theme: 'dark',
        appearance: { tokens: { 'bg-layer-base': '#101828' } },
      });
      const spy = spyOnPosts(iframe);
      dispatchFromApp(iframe, { type: OverlayEventType.Ready });
      const handshake = lastSent(spy);
      respond(iframe, handshake, { applied: true });
      await flush();

      expect(overlay.getCapabilities()).toEqual({});
      expect(handshake.payload?.theme).toBe('dark');
    });

    it.each([
      ['a string version', { appearance: '1' }],
      ['a fractional version', { appearance: 1.5 }],
      ['zero', { appearance: 0 }],
      ['a list', ['appearance']],
    ])('ignores %s as a capability', async (_label, capabilities) => {
      const { overlay, iframe } = setup();
      const spy = spyOnPosts(iframe);
      const promise = overlay.setOverlayOptions({ theme: 'dark' });
      respond(iframe, lastSent(spy), { applied: true, capabilities });
      await promise;

      expect(overlay.getCapabilities()).toEqual({});
    });

    it('ignores capability and rejection responses forged by another window', async () => {
      const { overlay, iframe } = setup({ theme: 'light' });
      const spy = spyOnPosts(iframe);
      let isSettled = false;
      const promise = overlay.setOverlayOptions({ theme: 'dark' });
      void promise.then(
        () => {
          isSettled = true;
        },
        () => {
          isSettled = true;
        },
      );
      const request = lastSent(spy);

      dispatchFromOther({
        type: `${OverlayRequestType.SetOverlayOptions}/RESPONSE`,
        requestId: request.requestId,
        payload: { applied: true, capabilities: { appearance: 1 } },
      });
      dispatchFromOther({
        type: `${OverlayRequestType.SetOverlayOptions}/RESPONSE`,
        requestId: request.requestId,
        error: {
          code: OverlayRequestErrorCode.InvalidPayload,
          message: 'forged',
          issues: [colourIssue],
        },
      });
      await flush();

      expect(isSettled).toBe(false);
      expect(overlay.getCapabilities()).toBeUndefined();
      void overlay.setOverlayOptions({}).catch(() => undefined);
      expect(lastSent(spy).payload?.theme).toBe('dark');
    });
  });

  describe('handshake retry', () => {
    const invalidColour: OverlayAppearance = {
      tokens: { 'bg-layer-base': 'notacolor' },
    };

    it('resends the handshake once without appearance and reports the rejection', async () => {
      const onAppearanceRejected = vi.fn();
      const { overlay, iframe } = setup({
        theme: 'dark',
        appearance: invalidColour,
        onAppearanceRejected,
      });
      const spy = spyOnPosts(iframe);
      dispatchFromApp(iframe, { type: OverlayEventType.Ready });
      const first = lastSent(spy);
      expect(first.payload?.appearance).toEqual(invalidColour);

      rejectWith(iframe, first, [colourIssue]);
      await flush();

      const retry = lastSent(spy);
      expect(sentOptions(spy)).toHaveLength(2);
      expect(retry.payload?.theme).toBe('dark');
      expect(retry.payload).not.toHaveProperty('appearance');
      expect(onAppearanceRejected).toHaveBeenCalledOnce();
      expect(onAppearanceRejected).toHaveBeenCalledWith(
        expect.objectContaining({
          code: OverlayRequestErrorCode.InvalidPayload,
          issues: [colourIssue],
        }),
      );

      respond(iframe, retry);
      dispatchFromApp(iframe, { type: OverlayEventType.ReadyToInteract });
      await expect(overlay.ready()).resolves.toBe(true);
    });

    it('does not retry a rejection that names a non-appearance field', async () => {
      const onAppearanceRejected = vi.fn();
      const { iframe } = setup({
        appearance: invalidColour,
        onAppearanceRejected,
      });
      const spy = spyOnPosts(iframe);
      dispatchFromApp(iframe, { type: OverlayEventType.Ready });
      rejectWith(iframe, lastSent(spy), [
        colourIssue,
        { path: 'theme', reason: OverlayPayloadIssueReason.UnknownField },
      ]);
      await flush();

      expect(sentOptions(spy)).toHaveLength(1);
      expect(onAppearanceRejected).not.toHaveBeenCalled();
    });

    it('keeps an appearance set by a READY subscriber when the handshake is rejected', async () => {
      const onAppearanceRejected = vi.fn();
      const hostAppearance: OverlayAppearance = {
        tokens: { 'bg-layer-base': '#101828' },
      };
      const { overlay, iframe } = setup({
        appearance: invalidColour,
        onAppearanceRejected,
      });
      overlay.subscribe(OverlayEventType.Ready, () => {
        void overlay
          .setOverlayOptions({ appearance: hostAppearance })
          .catch(() => undefined);
      });
      const spy = spyOnPosts(iframe);
      dispatchFromApp(iframe, { type: OverlayEventType.Ready });
      const [handshake, hostUpdate] = sentOptions(spy);
      respond(iframe, hostUpdate, {
        applied: true,
        capabilities: { appearance: 1 },
      });
      rejectWith(iframe, handshake, [colourIssue]);
      await flush();

      expect(sentOptions(spy)).toHaveLength(2);
      expect(onAppearanceRejected).not.toHaveBeenCalled();
      void overlay.setOverlayOptions({ theme: 'dark' }).catch(() => undefined);
      expect(lastSent(spy).payload?.appearance).toEqual(hostAppearance);
    });

    it('does not apply the theme of a concurrently rejected call through the retry', async () => {
      const { overlay, iframe } = setup({
        theme: 'light',
        appearance: invalidColour,
      });
      let hostUpdate: Promise<unknown> = Promise.resolve();
      overlay.subscribe(OverlayEventType.Ready, () => {
        hostUpdate = overlay.setOverlayOptions({
          theme: 'dark',
          appearance: { tokens: { 'text-accent': 'notacolor' } },
        });
      });
      const spy = spyOnPosts(iframe);
      dispatchFromApp(iframe, { type: OverlayEventType.Ready });
      const [handshake, update] = sentOptions(spy);
      rejectWith(iframe, handshake, [colourIssue]);
      await flush();
      rejectWith(iframe, update, [
        {
          path: 'appearance.tokens.text-accent',
          reason: OverlayPayloadIssueReason.InvalidColor,
        },
      ]);
      await expect(hostUpdate).rejects.toBeInstanceOf(ChatOverlayRequestError);

      expect(sentOptions(spy)).toHaveLength(2);
      void overlay.setOverlayOptions({}).catch(() => undefined);
      expect(lastSent(spy).payload?.theme).toBe('light');
    });

    it('retries only once when the retry is rejected too', async () => {
      const { iframe } = setup({ appearance: invalidColour });
      const spy = spyOnPosts(iframe);
      dispatchFromApp(iframe, { type: OverlayEventType.Ready });
      rejectWith(iframe, lastSent(spy), [colourIssue]);
      await flush();
      rejectWith(iframe, lastSent(spy), [colourIssue]);
      await flush();

      expect(sentOptions(spy)).toHaveLength(2);
    });

    it('still retries when the rejection callback throws', async () => {
      const warn = vi
        .spyOn(console, 'warn')
        .mockImplementation(() => undefined);
      const { iframe } = setup({
        appearance: invalidColour,
        onAppearanceRejected: () => {
          throw new Error('host bug');
        },
      });
      const spy = spyOnPosts(iframe);
      dispatchFromApp(iframe, { type: OverlayEventType.Ready });
      rejectWith(iframe, lastSent(spy), [colourIssue]);
      await flush();

      expect(sentOptions(spy)).toHaveLength(2);
      expect(warn).toHaveBeenCalledOnce();
    });
  });
});
