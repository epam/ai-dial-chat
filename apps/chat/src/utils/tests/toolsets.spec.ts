import type { DialToolsetDto } from '@epam/ai-dial-chat-api-client';
import { ResponseError } from '@epam/ai-dial-chat-api-client';
import {
  ToolsetAuthStatus,
  ToolsetAuthTypes,
  ToolsetCredentialsLevel,
  ToolsetOAuthBatchWindowPhase,
  ToolsetOAuthFailureReason,
  WithLogin,
} from '@epam/ai-dial-chat-hooks/oauth';
import type { ToolsetFormData } from '@epam/ai-dial-toolset-editor';
import { ToolsetTransportType } from '@epam/ai-dial-toolset-editor';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolsetSigninI18nKeys } from '../../constants/translation-keys';
import * as toolsetsApi from '../../server-api/toolsets';
import {
  buildPostSaveLoginBody,
  extractToolsetApiErrorMessage,
  fetchToolsetAuthSettings,
  formToToolsetBody,
  getToolsetOAuthBatchWindowMessageKey,
  getToolsetOAuthFailureMessageKey,
  toolsetDtoToForm,
} from '../toolsets';

vi.mock('../../server-api/toolsets', () => ({
  getToolset: vi.fn(),
}));

const baseForm = (): ToolsetFormData => ({
  name: 'My toolset',
  version: '0.0.1',
  iconUrl: '',
  description: '',
  topics: [],
  otherLocales: [],
  endpoint: 'https://my-toolset.example.com/mcp',
  protocol: ToolsetTransportType.Http,
  allowedTools: [],
  auth: {
    authenticationType: ToolsetAuthTypes.None,
    withLogin: WithLogin.WithoutLogin,
    isLoggedIn: false,
  },
});

describe('formToToolsetBody', () => {
  it('never sends the saved client secret hint, and sends no secret when none was typed', () => {
    const form = baseForm();
    form.auth = {
      authenticationType: ToolsetAuthTypes.OAuth,
      withLogin: WithLogin.WithConfig,
      isLoggedIn: false,
      clientId: 'client',
      clientSecret: '',
      clientSecretHint: 'd4c6',
    };

    const body = formToToolsetBody(form);

    expect(body.authSettings.clientSecret).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain('d4c6');
  });

  it('sends exactly the typed client secret even when a hint is present', () => {
    const form = baseForm();
    form.auth = {
      authenticationType: ToolsetAuthTypes.OAuth,
      withLogin: WithLogin.WithConfig,
      isLoggedIn: false,
      clientId: 'client',
      clientSecret: 'new-secret',
      clientSecretHint: 'd4c6',
    };

    const body = formToToolsetBody(form);

    expect(body.authSettings.clientSecret).toBe('new-secret');
    expect(JSON.stringify(body)).not.toContain('d4c6');
  });

  it('maps form fields and omits empty optionals', () => {
    const body = formToToolsetBody(baseForm());
    expect(body).toMatchObject({
      name: 'My toolset',
      version: '0.0.1',
      endpoint: 'https://my-toolset.example.com/mcp',
      transport: ToolsetTransportType.Http,
      authSettings: { authenticationType: ToolsetAuthTypes.None },
    });
    expect(body.description).toBeUndefined();
    expect(body.topics).toBeUndefined();
  });

  it('includes the API key header when API_KEY auth is selected', () => {
    const form = baseForm();
    form.auth = {
      authenticationType: ToolsetAuthTypes.ApiKey,
      withLogin: WithLogin.WithLogin,
      isLoggedIn: false,
      keyHeader: 'X-Api-Key',
      apiKey: 'secret',
    };
    const body = formToToolsetBody(form);
    expect(body.authSettings.apiKeyHeader).toBe('X-Api-Key');
  });

  it('includes the API key header when API_KEY without login is selected', () => {
    const form = baseForm();
    form.auth = {
      authenticationType: ToolsetAuthTypes.ApiKey,
      withLogin: WithLogin.WithoutLogin,
      isLoggedIn: false,
      keyHeader: 'X-Api-Key',
    };
    const body = formToToolsetBody(form);
    expect(body.authSettings).toMatchObject({
      authenticationType: ToolsetAuthTypes.ApiKey,
      apiKeyHeader: 'X-Api-Key',
    });
  });

  it('includes OAuth config fields when OAuth auth is selected', () => {
    const form = baseForm();
    form.auth = {
      authenticationType: ToolsetAuthTypes.OAuth,
      withLogin: WithLogin.WithConfig,
      isLoggedIn: false,
      clientId: 'client',
      clientSecret: 'secret',
      authorizationEndpoint: 'https://auth.example.com/authorize',
      tokenEndpoint: 'https://auth.example.com/token',
      scopes: ['read'],
    };
    const body = formToToolsetBody(
      form,
      'https://chat.example.com/auth/toolset-signin',
    );
    expect(body.authSettings).toMatchObject({
      authenticationType: ToolsetAuthTypes.OAuth,
      clientId: 'client',
      clientSecret: 'secret',
      authorizationEndpoint: 'https://auth.example.com/authorize',
      tokenEndpoint: 'https://auth.example.com/token',
      redirectUri: 'https://chat.example.com/auth/toolset-signin',
      scopesSupported: ['read'],
    });
  });

  describe('OAuth resource', () => {
    const staticOAuthForm = (resource?: string): ToolsetFormData => ({
      ...baseForm(),
      auth: {
        authenticationType: ToolsetAuthTypes.OAuth,
        withLogin: WithLogin.WithConfig,
        isLoggedIn: false,
        clientId: 'client',
        authorizationEndpoint: 'https://auth.example.com/authorize',
        tokenEndpoint: 'https://auth.example.com/token',
        resource,
      },
    });

    it('sends the trimmed resource of a static client on create and update', () => {
      for (const isUpdate of [false, true]) {
        expect(
          formToToolsetBody(
            staticOAuthForm('  https://mcp.example.com/mcp  '),
            undefined,
            isUpdate,
          ).authSettings.resource,
        ).toBe('https://mcp.example.com/mcp');
      }
    });

    it('sends a cleared resource as an empty string on update so DIAL Core removes it', () => {
      const body = formToToolsetBody(staticOAuthForm(' '), undefined, true);
      expect(body.authSettings).toHaveProperty('resource', '');
    });

    it('leaves a blank resource out on create so DIAL Core may resolve one', () => {
      const body = formToToolsetBody(staticOAuthForm(''), undefined, false);
      expect(body.authSettings).not.toHaveProperty('resource');
    });

    it('never sends a resource for a dynamically registered client', () => {
      const form = staticOAuthForm('https://mcp.example.com/mcp');
      form.auth.withLogin = WithLogin.WithLogin;
      const body = formToToolsetBody(form, undefined, true);
      expect(body.authSettings).not.toHaveProperty('resource');
    });

    it('never sends a resource for API-key authentication', () => {
      const form = baseForm();
      form.auth = {
        authenticationType: ToolsetAuthTypes.ApiKey,
        withLogin: WithLogin.WithLogin,
        isLoggedIn: false,
        keyHeader: 'X-API-Key',
        resource: 'https://mcp.example.com/mcp',
      };
      const body = formToToolsetBody(form, undefined, true);
      expect(body.authSettings).not.toHaveProperty('resource');
    });
  });

  it('includes the OAuth redirect URI when OAuth with login is selected', () => {
    const form = baseForm();
    form.auth = {
      authenticationType: ToolsetAuthTypes.OAuth,
      withLogin: WithLogin.WithLogin,
      isLoggedIn: false,
    };

    const body = formToToolsetBody(
      form,
      'https://chat.example.com/auth/toolset-signin',
    );

    expect(body.authSettings).toMatchObject({
      authenticationType: ToolsetAuthTypes.OAuth,
      redirectUri: 'https://chat.example.com/auth/toolset-signin',
    });
  });

  it('repairs encoded endpoint URLs before building the request body', () => {
    const form = baseForm();
    form.endpoint = 'https%3A/my-toolset.example.com/mcp';
    form.auth = {
      authenticationType: ToolsetAuthTypes.OAuth,
      withLogin: WithLogin.WithConfig,
      isLoggedIn: false,
      clientId: 'client',
      clientSecret: 'secret',
      authorizationEndpoint: 'https%3A/auth.example.com/authorize',
      tokenEndpoint: 'https%3A%2F%2Fauth.example.com%2Ftoken',
    };

    const body = formToToolsetBody(form);

    expect(body.endpoint).toBe('https://my-toolset.example.com/mcp');
    expect(body.authSettings.authorizationEndpoint).toBe(
      'https://auth.example.com/authorize',
    );
    expect(body.authSettings.tokenEndpoint).toBe(
      'https://auth.example.com/token',
    );
  });

  it('omits locales and primaryLocale when otherLocales is empty', () => {
    const body = formToToolsetBody(baseForm());
    expect(body.locales).toBeUndefined();
    expect(body.primaryLocale).toBeUndefined();
  });

  it('includes locales and primaryLocale when otherLocales has entries', () => {
    const form = baseForm();
    form.otherLocales = [
      {
        id: 'locale-row-1',
        language: 'de',
        name: 'Mein Toolset',
        description: 'Eine Beschreibung',
      },
    ];
    const body = formToToolsetBody(form);
    expect(body.primaryLocale).toBe('en');
    expect(body.locales).toEqual([
      {
        language: 'de',
        name: 'Mein Toolset',
        description: 'Eine Beschreibung',
      },
    ]);
  });
});

describe('toolsetDtoToForm', () => {
  it('carries the saved client secret hint into the auth form state', () => {
    const form = toolsetDtoToForm(
      {
        id: 'toolsets/b/hinted__1.0.0',
        toolset: 'toolsets/b/hinted__1.0.0',
        endpoint: 'https://my-toolset.example.com/mcp',
        authSettings: {
          authenticationType: 'OAUTH',
          dynamicallyRegistered: false,
          clientId: 'client',
          clientSecretHint: 'd4c6',
        },
      },
      'toolsets/b/hinted__1.0.0',
    );

    expect(form.auth.clientSecretHint).toBe('d4c6');
    expect(form.auth.clientSecret).toBeUndefined();
  });

  it('maps a loaded DTO into editor form state', () => {
    const dto: DialToolsetDto = {
      id: 'toolsets/b/My%20toolset__0.0.1',
      toolset: 'toolsets/b/My%20toolset__0.0.1',
      displayName: 'My toolset',
      displayVersion: '1.2.3',
      description: 'desc',
      iconUrl: 'https://example.com/icon.svg',
      descriptionKeywords: ['a'],
      endpoint: 'https://my-toolset.example.com/mcp',
      transport: 'SSE',
      allowedTools: ['tool1'],
      authSettings: {
        authenticationType: 'OAUTH',
        dynamicallyRegistered: false,
        clientId: 'client',
        authorizationEndpoint: 'https://auth.example.com/authorize',
        tokenEndpoint: 'https://auth.example.com/token',
        scopesSupported: ['read', 'write'],
        codeChallenge: 'challenge-value',
        codeChallengeMethod: 'S256',
        resource: 'https://mcp.example.com/mcp',
        globalAuthStatus: ToolsetAuthStatus.SignedIn,
      },
    };
    const form = toolsetDtoToForm(dto, dto.toolset);
    expect(form).toMatchObject({
      name: 'My toolset',
      version: '1.2.3',
      endpoint: 'https://my-toolset.example.com/mcp',
      protocol: ToolsetTransportType.Sse,
      allowedTools: ['tool1'],
    });
    expect(form.auth.authenticationType).toBe(ToolsetAuthTypes.OAuth);
    expect(form.auth.withLogin).toBe(WithLogin.WithConfig);
    expect(form.auth.isLoggedIn).toBe(true);
    expect(form.auth).toMatchObject({
      clientId: 'client',
      authorizationEndpoint: 'https://auth.example.com/authorize',
      tokenEndpoint: 'https://auth.example.com/token',
      scopes: ['read', 'write'],
      codeChallenge: 'challenge-value',
      codeChallengeMethod: 'S256',
      resource: 'https://mcp.example.com/mcp',
    });
    expect(form.auth.clientSecret).toBeUndefined();
  });

  it('decomposes a localized displayName/description into otherLocales, resolving the primary field to the primary locale', () => {
    const dto: DialToolsetDto = {
      id: 'toolsets/b/My%20toolset__0.0.1',
      toolset: 'toolsets/b/My%20toolset__0.0.1',
      displayName: { en: 'My toolset', de: 'Mein Toolset' },
      description: { en: 'A description', de: 'Eine Beschreibung' },
      endpoint: 'https://my-toolset.example.com/mcp',
      authSettings: { authenticationType: 'NONE' },
    };

    const form = toolsetDtoToForm(dto, dto.toolset);

    expect(form.name).toBe('My toolset');
    expect(form.description).toBe('A description');
    expect(form.otherLocales).toEqual([
      expect.objectContaining({
        language: 'de',
        name: 'Mein Toolset',
        description: 'Eine Beschreibung',
      }),
    ]);
  });

  it('returns an empty otherLocales array when displayName/description are plain strings', () => {
    const dto: DialToolsetDto = {
      id: 'toolsets/b/My%20toolset__0.0.1',
      toolset: 'toolsets/b/My%20toolset__0.0.1',
      displayName: 'My toolset',
      description: 'A description',
      endpoint: 'https://my-toolset.example.com/mcp',
      authSettings: { authenticationType: 'NONE' },
    };

    const form = toolsetDtoToForm(dto, dto.toolset);

    expect(form.otherLocales).toEqual([]);
  });

  it('restores WithLogin for a dynamically registered OAuth client', () => {
    const dto: DialToolsetDto = {
      id: 'toolsets/b/My%20toolset__0.0.1',
      toolset: 'toolsets/b/My%20toolset__0.0.1',
      displayName: 'My toolset',
      endpoint: 'https://my-toolset.example.com/mcp',
      authSettings: {
        authenticationType: 'OAUTH',
        dynamicallyRegistered: true,
        clientId: 'dynamically-registered-client',
        authorizationEndpoint: 'https://auth.example.com/authorize',
        tokenEndpoint: 'https://auth.example.com/token',
      },
    };

    const form = toolsetDtoToForm(dto, dto.toolset);

    expect(form.auth.withLogin).toBe(WithLogin.WithLogin);
    expect(form.auth.clientId).toBe('dynamically-registered-client');
  });

  it('repairs encoded endpoint URLs returned from the API before showing them in the editor', () => {
    const dto: DialToolsetDto = {
      id: 'toolsets/b/My%20toolset__0.0.1',
      toolset: 'toolsets/b/My%20toolset__0.0.1',
      displayName: 'My toolset',
      endpoint: 'https%3A/my-toolset.example.com/mcp',
      authSettings: {
        authenticationType: 'OAUTH',
        clientId: 'client',
        authorizationEndpoint: 'https%3A/auth.example.com/authorize',
        tokenEndpoint: 'https%3A%2F%2Fauth.example.com%2Ftoken',
      },
    };

    const form = toolsetDtoToForm(dto, dto.toolset);

    expect(form.endpoint).toBe('https://my-toolset.example.com/mcp');
    expect(form.auth.authorizationEndpoint).toBe(
      'https://auth.example.com/authorize',
    );
    expect(form.auth.tokenEndpoint).toBe('https://auth.example.com/token');
  });

  it('maps the API key header into editor form state without exposing the key value', () => {
    const dto: DialToolsetDto = {
      id: 'toolsets/b/My%20toolset__0.0.1',
      toolset: 'toolsets/b/My%20toolset__0.0.1',
      displayName: 'My toolset',
      endpoint: 'https://my-toolset.example.com/mcp',
      authSettings: {
        authenticationType: 'API_KEY',
        apiKeyHeader: 'X-Api-Key',
      },
    };

    const form = toolsetDtoToForm(dto, dto.toolset);

    expect(form.auth.authenticationType).toBe(ToolsetAuthTypes.ApiKey);
    expect(form.auth.withLogin).toBe(WithLogin.WithLogin);
    expect(form.auth.keyHeader).toBe('X-Api-Key');
    expect(form.auth.apiKey).toBeUndefined();
  });

  describe('isLoggedIn', () => {
    const PRIVATE_ID = 'toolsets/b/My%20toolset__0.0.1';
    const PUBLIC_ID = 'toolsets/public/My%20toolset__0.0.1';
    const toolsetWith = (
      id: string,
      authSettings: Partial<NonNullable<DialToolsetDto['authSettings']>>,
    ): DialToolsetDto => ({
      id,
      toolset: id,
      displayName: 'My toolset',
      endpoint: 'https://my-toolset.example.com/mcp',
      authSettings: {
        authenticationType: 'OAUTH',
        clientId: 'client',
        ...authSettings,
      },
    });

    it('marks a private toolset signed in at the global level as logged in', () => {
      const dto = toolsetWith(PRIVATE_ID, {
        globalAuthStatus: ToolsetAuthStatus.SignedIn,
      });

      expect(toolsetDtoToForm(dto, PRIVATE_ID).auth.isLoggedIn).toBe(true);
    });

    it('does not mark a private toolset signed in only at the user level as logged in', () => {
      const dto = toolsetWith(PRIVATE_ID, {
        userLevelAuthStatus: ToolsetAuthStatus.SignedIn,
      });

      expect(toolsetDtoToForm(dto, PRIVATE_ID).auth.isLoggedIn).toBe(false);
    });

    it('does not mark a public toolset signed in only at the global level as logged in', () => {
      const dto = toolsetWith(PUBLIC_ID, {
        globalAuthStatus: ToolsetAuthStatus.SignedIn,
      });

      expect(toolsetDtoToForm(dto, PUBLIC_ID).auth.isLoggedIn).toBe(false);
    });

    it('marks a public toolset signed in at the user level as logged in', () => {
      const dto = toolsetWith(PUBLIC_ID, {
        userLevelAuthStatus: ToolsetAuthStatus.SignedIn,
      });

      expect(toolsetDtoToForm(dto, PUBLIC_ID).auth.isLoggedIn).toBe(true);
    });
  });

  it('defaults to NONE auth and HTTP transport when fields are absent', () => {
    const dto: DialToolsetDto = {
      id: 'toolsets/b/x__0.0.1',
      toolset: 'toolsets/b/x__0.0.1',
    };
    const form = toolsetDtoToForm(dto, dto.toolset);
    expect(form.protocol).toBe(ToolsetTransportType.Http);
    expect(form.auth.authenticationType).toBe(ToolsetAuthTypes.None);
    expect(form.auth.isLoggedIn).toBe(false);
  });
});

describe('fetchToolsetAuthSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches the toolset and maps its authSettings the same way toolsetDtoToForm does', async () => {
    const dto: DialToolsetDto = {
      id: 'toolsets/b/newly-created',
      toolset: 'toolsets/b/newly-created',
      displayName: 'My toolset',
      endpoint: 'https://my-toolset.example.com/mcp',
      authSettings: {
        authenticationType: 'OAUTH',
        dynamicallyRegistered: true,
        clientId: 'dcr-client-id',
        authorizationEndpoint: 'https://auth.example.com/authorize',
      },
    };
    vi.mocked(toolsetsApi.getToolset).mockResolvedValue(dto);

    const auth = await fetchToolsetAuthSettings('toolsets/b/newly-created');

    expect(toolsetsApi.getToolset).toHaveBeenCalledWith(
      'toolsets/b/newly-created',
    );
    expect(auth).toEqual(toolsetDtoToForm(dto, dto.toolset).auth);
    expect(auth.clientId).toBe('dcr-client-id');
    expect(auth.authorizationEndpoint).toBe(
      'https://auth.example.com/authorize',
    );
  });

  it('reads the login status at the level the toolset id resolves to', async () => {
    vi.mocked(toolsetsApi.getToolset).mockResolvedValue({
      id: 'toolsets/b/newly-created',
      toolset: 'toolsets/b/newly-created',
      authSettings: {
        authenticationType: 'OAUTH',
        globalAuthStatus: ToolsetAuthStatus.SignedIn,
      },
    });

    const auth = await fetchToolsetAuthSettings('toolsets/b/newly-created');

    expect(auth.isLoggedIn).toBe(true);
  });

  it('propagates a fetch failure to the caller', async () => {
    vi.mocked(toolsetsApi.getToolset).mockRejectedValue(new Error('fail'));

    await expect(
      fetchToolsetAuthSettings('toolsets/b/newly-created'),
    ).rejects.toThrow('fail');
  });
});

describe('buildPostSaveLoginBody', () => {
  const apiKeyAuth = (): ToolsetFormData['auth'] => ({
    authenticationType: ToolsetAuthTypes.ApiKey,
    withLogin: WithLogin.WithLogin,
    isLoggedIn: false,
    keyHeader: 'X-API-Key',
    apiKey: '  secret  ',
  });

  it('logs in at the global level for a private toolset and trims the key', () => {
    expect(
      buildPostSaveLoginBody('toolsets/b/my__1.0.0', apiKeyAuth()),
    ).toEqual({
      url: 'toolsets/b/my__1.0.0',
      credentialsLevel: ToolsetCredentialsLevel.Global,
      authenticationType: ToolsetAuthTypes.ApiKey,
      apiKey: 'secret',
    });
  });

  it('logs in at the user level for a toolset in the public bucket', () => {
    expect(
      buildPostSaveLoginBody('toolsets/public/my__1.0.0', apiKeyAuth()),
    ).toMatchObject({ credentialsLevel: ToolsetCredentialsLevel.User });
  });

  it.each([
    ['an id with a space', 'toolsets/b/My toolset__1.0.0'],
    ['the same id with %20', 'toolsets/b/My%20toolset__1.0.0'],
    ['an id outside the toolsets prefix', 'applications/b/my__1.0.0'],
  ])('logs in at the global level for %s', (_name, toolsetId) => {
    expect(buildPostSaveLoginBody(toolsetId, apiKeyAuth())).toMatchObject({
      url: toolsetId,
      credentialsLevel: ToolsetCredentialsLevel.Global,
    });
  });
});

describe('extractToolsetApiErrorMessage', () => {
  it('returns the message from a ResponseError JSON body', async () => {
    const response = new Response(
      JSON.stringify({
        statusCode: 400,
        message:
          "The specified endpoint 'https://test.com' is invalid or unreachable.",
        error: 'Bad Request',
      }),
      { status: 400 },
    );
    const error = new ResponseError(response);

    await expect(extractToolsetApiErrorMessage(error)).resolves.toBe(
      "The specified endpoint 'https://test.com' is invalid or unreachable.",
    );
  });

  it('joins an array message body into a single string', async () => {
    const response = new Response(
      JSON.stringify({ message: ['name is required', 'endpoint is required'] }),
      { status: 400 },
    );
    const error = new ResponseError(response);

    await expect(extractToolsetApiErrorMessage(error)).resolves.toBe(
      'name is required, endpoint is required',
    );
  });

  it('returns undefined for non-ResponseError errors', async () => {
    await expect(
      extractToolsetApiErrorMessage(new Error('boom')),
    ).resolves.toBeUndefined();
  });

  it('returns undefined when the response body has no readable message', async () => {
    const response = new Response(JSON.stringify({ statusCode: 400 }), {
      status: 400,
    });
    const error = new ResponseError(response);

    await expect(extractToolsetApiErrorMessage(error)).resolves.toBeUndefined();
  });

  it('returns undefined when the response body is not valid JSON', async () => {
    const response = new Response('not json', { status: 400 });
    const error = new ResponseError(response);

    await expect(extractToolsetApiErrorMessage(error)).resolves.toBeUndefined();
  });
});

describe('getToolsetOAuthFailureMessageKey', () => {
  it.each([
    [
      ToolsetOAuthFailureReason.MissingCode,
      ToolsetSigninI18nKeys.CallbackMissingCode,
    ],
    [
      ToolsetOAuthFailureReason.MissingRedirectState,
      ToolsetSigninI18nKeys.CallbackRequestUnverified,
    ],
    [
      ToolsetOAuthFailureReason.StateMismatch,
      ToolsetSigninI18nKeys.CallbackRequestUnverified,
    ],
    [
      ToolsetOAuthFailureReason.LoginRequestFailed,
      ToolsetSigninI18nKeys.ErrorLoginFailed,
    ],
  ])('maps %s to its translation key', (reason, key) => {
    expect(getToolsetOAuthFailureMessageKey(reason)).toBe(key);
  });
});

describe('getToolsetOAuthBatchWindowMessageKey', () => {
  it.each([
    [
      { phase: ToolsetOAuthBatchWindowPhase.Waiting },
      ToolsetSigninI18nKeys.CallbackQueueWaiting,
    ],
    [
      {
        phase: ToolsetOAuthBatchWindowPhase.Waiting,
        progress: { name: 'Jira', position: 1, total: 2 },
      },
      ToolsetSigninI18nKeys.CallbackQueueProgress,
    ],
    [
      {
        phase: ToolsetOAuthBatchWindowPhase.Idle,
        progress: { name: 'Jira', position: 1, total: 2 },
      },
      ToolsetSigninI18nKeys.CallbackQueueIdle,
    ],
  ])('maps the window state %o to its translation key', (state, key) => {
    expect(getToolsetOAuthBatchWindowMessageKey(state)).toBe(key);
  });
});
