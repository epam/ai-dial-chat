import { ToolsetAuthTypes, WithLogin } from '@epam/ai-dial-chat-hooks/oauth';
import { describe, expect, it } from 'vitest';
import { ToolsetTransportType } from '../../constants/toolsets';
import type {
  ToolsetAuthFormData,
  ToolsetFormData,
} from '../../models/toolset-form';
import {
  getDefaultToolsetForm,
  isToolsetAuthValid,
  isToolsetFormValid,
  isValidEndpointUrl,
  isValidOAuthResource,
  normalizeReturnedEndpointUrl,
} from '../toolsets';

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

describe('getDefaultToolsetForm', () => {
  it('returns an empty name and version 1.0.0 with the default Setup fields', () => {
    expect(getDefaultToolsetForm()).toEqual({
      name: '',
      version: '1.0.0',
      iconUrl: '',
      description: '',
      topics: [],
      otherLocales: [],
      endpoint: '',
      protocol: ToolsetTransportType.Http,
      allowedTools: [],
      auth: {
        authenticationType: ToolsetAuthTypes.None,
        withLogin: WithLogin.WithoutLogin,
        isLoggedIn: false,
      },
    });
  });
});

describe('isValidEndpointUrl', () => {
  it('accepts http(s) URLs', () => {
    expect(isValidEndpointUrl('https://example.com/mcp')).toBe(true);
    expect(isValidEndpointUrl('http://example.com')).toBe(true);
  });

  it.each([
    ['rejects an unsupported protocol', { url: 'ftp://example.com' }],
    /* DIAL Core rejects a stored `sse://` endpoint with "invalid URI scheme sse". */
    [
      'rejects an sse URL, which the SSE transport never uses',
      { url: 'sse://example.com/stream' },
    ],
    ['rejects an unparseable value', { url: 'not a url' }],
  ])('%s', (_name, { url }) => {
    expect(isValidEndpointUrl(url)).toBe(false);
  });

  it('rejects a URL with a trailing dot or double slash', () => {
    expect(isValidEndpointUrl('https://example.com.')).toBe(false);
    expect(isValidEndpointUrl('https://example.com//')).toBe(false);
  });
});

describe('normalizeReturnedEndpointUrl', () => {
  it.each([
    [
      'repairs a single-slash URL scheme',
      { url: 'https:/mcp.example.com', expected: 'https://mcp.example.com' },
    ],
    [
      'decodes percent-encoded URLs before repairing them',
      {
        url: 'https%3A%2F%2Fmcp.example.com',
        expected: 'https://mcp.example.com',
      },
    ],
    [
      'returns the trimmed value unchanged when no repair produces a valid URL',
      { url: '  not a url  ', expected: 'not a url' },
    ],
    [
      'returns an already-valid URL unchanged',
      { url: 'https://mcp.example.com', expected: 'https://mcp.example.com' },
    ],
  ])('%s', (_name, { url, expected }) => {
    expect(normalizeReturnedEndpointUrl(url)).toBe(expected);
  });

  it('returns an empty string for a missing value', () => {
    expect(normalizeReturnedEndpointUrl(undefined)).toBe('');
  });
});

describe('isValidOAuthResource', () => {
  it.each([
    undefined,
    '',
    '   ',
    'https://mcp.example.com/mcp',
    '  https://mcp.example.com/mcp  ',
    'urn:example:resource',
  ])('accepts %j', (value) => {
    expect(isValidOAuthResource(value)).toBe(true);
  });

  it.each([
    'mcp.example.com/mcp',
    '/mcp',
    'https://mcp.example.com/mcp#tools',
    'https://mcp.example.com/ mcp',
    'foo:',
    'mailto:',
  ])('rejects %j', (value) => {
    expect(isValidOAuthResource(value)).toBe(false);
  });

  it('accepts a resource of 2048 characters and rejects a longer one', () => {
    const prefix = 'https://mcp.example.com/';
    const atLimit = prefix + 'a'.repeat(2048 - prefix.length);

    expect(isValidOAuthResource(atLimit)).toBe(true);
    expect(isValidOAuthResource(`${atLimit}a`)).toBe(false);
  });
});

describe('isToolsetAuthValid', () => {
  it('rejects a static OAuth client whose resource is invalid and accepts a blank one', () => {
    const auth = {
      authenticationType: ToolsetAuthTypes.OAuth,
      withLogin: WithLogin.WithConfig,
      isLoggedIn: false,
      clientId: 'client-id',
      clientSecret: 'secret',
      authorizationEndpoint: 'https://auth.example.com/authorize',
      tokenEndpoint: 'https://auth.example.com/token',
    };
    expect(isToolsetAuthValid({ ...auth, resource: 'mcp/x' })).toBe(false);
    expect(isToolsetAuthValid({ ...auth, resource: '' })).toBe(true);
    expect(
      isToolsetAuthValid({ ...auth, resource: 'https://mcp.example.com/mcp' }),
    ).toBe(true);
  });

  it('requires both API key header and value for API-key login', () => {
    expect(
      isToolsetAuthValid({
        authenticationType: ToolsetAuthTypes.ApiKey,
        withLogin: WithLogin.WithLogin,
        isLoggedIn: false,
        keyHeader: 'X-API-Key',
        apiKey: '',
      }),
    ).toBe(false);
    expect(
      isToolsetAuthValid({
        authenticationType: ToolsetAuthTypes.ApiKey,
        withLogin: WithLogin.WithLogin,
        isLoggedIn: false,
        keyHeader: 'X-API-Key',
        apiKey: 'secret',
      }),
    ).toBe(true);
  });

  it('requires only the API key header for API-key without login', () => {
    expect(
      isToolsetAuthValid({
        authenticationType: ToolsetAuthTypes.ApiKey,
        withLogin: WithLogin.WithoutLogin,
        isLoggedIn: false,
        keyHeader: '',
      }),
    ).toBe(false);
    expect(
      isToolsetAuthValid({
        authenticationType: ToolsetAuthTypes.ApiKey,
        withLogin: WithLogin.WithoutLogin,
        isLoggedIn: false,
        keyHeader: 'X-API-Key',
        apiKey: '',
      }),
    ).toBe(true);
  });

  it('accepts any auth state once the user is logged in', () => {
    expect(
      isToolsetAuthValid({
        authenticationType: ToolsetAuthTypes.ApiKey,
        withLogin: WithLogin.WithLogin,
        isLoggedIn: true,
        keyHeader: '',
        apiKey: '',
      }),
    ).toBe(true);
  });

  it('requires valid authorization and token endpoint URLs when configured OAuth is selected', () => {
    expect(
      isToolsetAuthValid({
        authenticationType: ToolsetAuthTypes.OAuth,
        withLogin: WithLogin.WithConfig,
        isLoggedIn: false,
        clientId: 'client-id',
        clientSecret: 'client-secret',
      }),
    ).toBe(false);
    expect(
      isToolsetAuthValid({
        authenticationType: ToolsetAuthTypes.OAuth,
        withLogin: WithLogin.WithConfig,
        isLoggedIn: false,
        clientId: 'client-id',
        clientSecret: 'client-secret',
        authorizationEndpoint: 'https://auth.example.com/authorize',
        tokenEndpoint: '  ',
      }),
    ).toBe(false);
    expect(
      isToolsetAuthValid({
        authenticationType: ToolsetAuthTypes.OAuth,
        withLogin: WithLogin.WithConfig,
        isLoggedIn: false,
        clientId: 'client-id',
        clientSecret: 'client-secret',
        authorizationEndpoint: 'not a url',
        tokenEndpoint: 'https://auth.example.com/token',
      }),
    ).toBe(false);
    expect(
      isToolsetAuthValid({
        authenticationType: ToolsetAuthTypes.OAuth,
        withLogin: WithLogin.WithConfig,
        isLoggedIn: false,
        clientId: 'client-id',
        clientSecret: 'client-secret',
        authorizationEndpoint: 'https://auth.example.com/authorize',
        tokenEndpoint: 'https://auth.example.com/token',
      }),
    ).toBe(true);
  });

  it('requires a client secret for configured OAuth when creating a toolset', () => {
    expect(
      isToolsetAuthValid({
        authenticationType: ToolsetAuthTypes.OAuth,
        withLogin: WithLogin.WithConfig,
        isLoggedIn: false,
        clientId: 'client-id',
        clientSecret: '',
        authorizationEndpoint: 'https://auth.example.com/authorize',
        tokenEndpoint: 'https://auth.example.com/token',
      }),
    ).toBe(false);
  });

  it('does not treat a saved client secret hint as a secret when creating a toolset', () => {
    expect(
      isToolsetAuthValid({
        authenticationType: ToolsetAuthTypes.OAuth,
        withLogin: WithLogin.WithConfig,
        isLoggedIn: false,
        clientId: 'client-id',
        clientSecret: '',
        clientSecretHint: 'd4c6',
        authorizationEndpoint: 'https://auth.example.com/authorize',
        tokenEndpoint: 'https://auth.example.com/token',
      }),
    ).toBe(false);
  });

  it('does not require a client secret for configured OAuth when editing an existing toolset (the server redacts and preserves it)', () => {
    expect(
      isToolsetAuthValid(
        {
          authenticationType: ToolsetAuthTypes.OAuth,
          withLogin: WithLogin.WithConfig,
          isLoggedIn: false,
          clientId: 'client-id',
          clientSecret: '',
          authorizationEndpoint: 'https://auth.example.com/authorize',
          tokenEndpoint: 'https://auth.example.com/token',
        },
        true,
      ),
    ).toBe(true);
  });
});

describe('isToolsetFormValid', () => {
  it.each(['beta-2', '1.0+build5', 'a'.repeat(64)])(
    'accepts version "%s"',
    (version) => {
      expect(isToolsetFormValid({ ...baseForm(), version })).toBe(true);
    },
  );

  it.each(['1.0.', '..', 'a'.repeat(65), '1 0'])(
    'rejects version "%s"',
    (version) => {
      expect(isToolsetFormValid({ ...baseForm(), version })).toBe(false);
    },
  );

  it.each(['_beta', '1.0.', '1__2', 'a'.repeat(65)])(
    'rejects the new version "%s" but saves it unchanged for an existing toolset',
    (version) => {
      expect(isToolsetFormValid({ ...baseForm(), version })).toBe(false);
      expect(isToolsetFormValid({ ...baseForm(), version }, true)).toBe(true);
    },
  );

  it.each(['..', '1 0', '1/0'])(
    'still rejects "%s" for an existing toolset',
    (version) => {
      expect(isToolsetFormValid({ ...baseForm(), version }, true)).toBe(false);
    },
  );

  it('accepts a complete form with no auth requirements', () => {
    expect(isToolsetFormValid(baseForm())).toBe(true);
  });

  it('requires a name and a valid endpoint URL', () => {
    const form = baseForm();
    form.name = '';
    expect(isToolsetFormValid(form)).toBe(false);

    form.name = 'My toolset';
    form.endpoint = '';
    expect(isToolsetFormValid(form)).toBe(false);

    form.endpoint = 'not a url';
    expect(isToolsetFormValid(form)).toBe(false);
  });

  it('requires API key fields when API-key login is selected', () => {
    const form = baseForm();
    form.auth = {
      authenticationType: ToolsetAuthTypes.ApiKey,
      withLogin: WithLogin.WithLogin,
      isLoggedIn: false,
      keyHeader: 'X-API-Key',
      apiKey: '',
    };

    expect(isToolsetFormValid(form)).toBe(false);

    form.auth.apiKey = 'secret';
    expect(isToolsetFormValid(form)).toBe(true);
  });

  it('requires the API key header when API-key without login is selected', () => {
    const form = baseForm();
    form.auth = {
      authenticationType: ToolsetAuthTypes.ApiKey,
      withLogin: WithLogin.WithoutLogin,
      isLoggedIn: false,
      keyHeader: '',
    };

    expect(isToolsetFormValid(form)).toBe(false);

    form.auth.keyHeader = 'X-API-Key';
    expect(isToolsetFormValid(form)).toBe(true);
  });

  it('requires a client id, a secret and both endpoints when configured OAuth is selected', () => {
    const form = baseForm();
    form.auth = {
      authenticationType: ToolsetAuthTypes.OAuth,
      withLogin: WithLogin.WithConfig,
      isLoggedIn: false,
      clientId: 'client-id',
      clientSecret: '',
    };

    expect(isToolsetFormValid(form)).toBe(false);

    form.auth.clientSecret = 'client-secret';
    expect(isToolsetFormValid(form)).toBe(false);

    form.auth.authorizationEndpoint = 'https://auth.example.com/authorize';
    expect(isToolsetFormValid(form)).toBe(false);

    form.auth.tokenEndpoint = 'https://auth.example.com/token';
    expect(isToolsetFormValid(form)).toBe(true);
  });

  it('does not require a client secret for configured OAuth when editing an existing toolset', () => {
    const form = baseForm();
    form.auth = {
      authenticationType: ToolsetAuthTypes.OAuth,
      withLogin: WithLogin.WithConfig,
      isLoggedIn: false,
      clientId: 'client-id',
      clientSecret: '',
      authorizationEndpoint: 'https://auth.example.com/authorize',
      tokenEndpoint: 'https://auth.example.com/token',
    };

    expect(isToolsetFormValid(form)).toBe(false);
    expect(isToolsetFormValid(form, true)).toBe(true);
  });

  it('requires valid OAuth endpoint URLs when they are provided', () => {
    const form = baseForm();
    form.auth = {
      authenticationType: ToolsetAuthTypes.OAuth,
      withLogin: WithLogin.WithConfig,
      isLoggedIn: false,
      clientId: 'client-id',
      clientSecret: 'client-secret',
      authorizationEndpoint: 'not a url',
      tokenEndpoint: 'https://auth.example.com/token',
    };

    expect(isToolsetFormValid(form)).toBe(false);

    form.auth.authorizationEndpoint = 'https://auth.example.com/authorize';
    form.auth.tokenEndpoint = 'not a url';
    expect(isToolsetFormValid(form)).toBe(false);

    form.auth.tokenEndpoint = 'https://auth.example.com/token';
    expect(isToolsetFormValid(form)).toBe(true);
  });
});

describe('isToolsetFormValid — saved auth baseline', () => {
  const apiKeyLoginAuth = (
    overrides?: Partial<ToolsetAuthFormData>,
  ): ToolsetAuthFormData => ({
    authenticationType: ToolsetAuthTypes.ApiKey,
    withLogin: WithLogin.WithLogin,
    isLoggedIn: false,
    keyHeader: 'X-API-Key',
    apiKey: '',
    ...overrides,
  });
  const formWith = (auth: ToolsetAuthFormData): ToolsetFormData => ({
    ...baseForm(),
    auth,
  });

  it('accepts a missing key in edit mode when the saved auth is API key with login', () => {
    expect(
      isToolsetFormValid(formWith(apiKeyLoginAuth()), true, apiKeyLoginAuth()),
    ).toBe(true);
  });

  it('rejects the same form without a saved auth, as before', () => {
    expect(isToolsetFormValid(formWith(apiKeyLoginAuth()), true)).toBe(false);
  });

  it.each([
    [
      'OAuth',
      {
        authenticationType: ToolsetAuthTypes.OAuth,
        withLogin: WithLogin.WithLogin,
        isLoggedIn: false,
      },
    ],
    [
      'no authentication',
      {
        authenticationType: ToolsetAuthTypes.None,
        withLogin: WithLogin.WithoutLogin,
        isLoggedIn: false,
      },
    ],
    [
      'API key without login',
      apiKeyLoginAuth({ withLogin: WithLogin.WithoutLogin }),
    ],
  ])(
    'rejects a missing key when the saved auth was %s',
    (_name, savedAuth: ToolsetAuthFormData) => {
      expect(
        isToolsetFormValid(formWith(apiKeyLoginAuth()), true, savedAuth),
      ).toBe(false);
    },
  );

  it('rejects a missing key in create mode even with a saved auth', () => {
    expect(
      isToolsetFormValid(formWith(apiKeyLoginAuth()), false, apiKeyLoginAuth()),
    ).toBe(false);
  });

  it('rejects an empty key header in the relaxed case', () => {
    expect(
      isToolsetFormValid(
        formWith(apiKeyLoginAuth({ keyHeader: ' ' })),
        true,
        apiKeyLoginAuth(),
      ),
    ).toBe(false);
  });

  it('keeps OAuth and no-authentication forms unchanged', () => {
    const oauth: ToolsetAuthFormData = {
      authenticationType: ToolsetAuthTypes.OAuth,
      withLogin: WithLogin.WithLogin,
      isLoggedIn: false,
    };
    const none: ToolsetAuthFormData = {
      authenticationType: ToolsetAuthTypes.None,
      withLogin: WithLogin.WithoutLogin,
      isLoggedIn: false,
    };
    expect(isToolsetFormValid(formWith(oauth), true, oauth)).toBe(true);
    expect(isToolsetFormValid(formWith(none), true, none)).toBe(true);
  });

  it('keeps isToolsetAuthValid false without a key', () => {
    expect(isToolsetAuthValid(apiKeyLoginAuth(), true)).toBe(false);
  });
});
