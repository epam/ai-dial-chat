import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  buildAnthropicMessagesUrl,
  buildChatCompletionsUrl,
  buildDeploymentConnectApi,
  buildResponsesUrl,
  type DeploymentCustomRoute,
  type DeploymentGenerationApiSupport,
} from '../deployment-endpoint-url';
import { DeploymentCustomRouteMethod } from '../entity-details';

const baseUrl = 'https://dial.example.com';

/*
 * Runs the snippet in a POSIX shell with `curl` stubbed to print its arguments NUL-separated,
 * so the shell itself, not a test-side inverse of the quoting, decides what each argument is.
 */
const readCurlArguments = (code: string): string[] => {
  const stub = 'curl() { printf "%s\\0" "$@"; }';
  /*
   * Use the POSIX shell on PATH on Windows (Git for Windows). Sending the
   * script on stdin preserves JSON quoting across the Windows command line.
   */
  const shell = process.platform === 'win32' ? 'sh.exe' : '/bin/sh';
  const { status, stdout, error } = spawnSync(shell, ['-s'], {
    input: `${stub}\n${code}\n`,
    encoding: 'utf8',
  });
  if (error) throw error;
  expect(status).toBe(0);
  return stdout.split('\0').slice(0, -1);
};

describe('deployment Connect endpoints', () => {
  it.each([
    [false, false, false, []],
    [true, false, false, ['Chat Completions']],
    [false, true, false, ['Responses']],
    [false, false, true, ['Anthropic Messages']],
    [true, true, false, ['Chat Completions', 'Responses']],
    [true, false, true, ['Chat Completions', 'Anthropic Messages']],
    [false, true, true, ['Responses', 'Anthropic Messages']],
    [true, true, true, ['Chat Completions', 'Responses', 'Anthropic Messages']],
  ] as const)(
    'gates APIs independently: %s/%s/%s',
    (hasChatCompletion, hasResponsesApi, hasAnthropicMessages, names) => {
      const api = buildDeploymentConnectApi(baseUrl, 'selected-model', {
        hasChatCompletion,
        hasResponsesApi,
        hasAnthropicMessages,
      });
      expect(api?.endpoints?.map((endpoint) => endpoint.label) ?? []).toEqual(
        names,
      );
      if (names.length === 0) expect(api).toBeUndefined();
    },
  );

  it('keeps three-argument legacy calls and existing ID encoding compatible', () => {
    expect(buildDeploymentConnectApi(baseUrl, 'legacy', {})).toBeUndefined();
    const api = buildDeploymentConnectApi(baseUrl, 'legacy', {
      hasChatCompletion: true,
      hasResponsesApi: true,
    });
    expect(api?.endpoints).toHaveLength(2);
    expect(
      buildChatCompletionsUrl(baseUrl, 'applications/public/qa%202.0'),
    ).toBe(
      `${baseUrl}/openai/deployments/applications/public/qa%202.0/chat/completions`,
    );
  });

  it.each([baseUrl, baseUrl + '/', ''])(
    'uses the supplied Core base %s',
    (base) => {
      const expected = base
        ? baseUrl + '/anthropic/v1/messages'
        : '/anthropic/v1/messages';
      expect(buildAnthropicMessagesUrl(base)).toBe(expected);
      expect(
        buildDeploymentConnectApi(base, 'selected-model', {
          hasAnthropicMessages: true,
        })?.endpoints?.[0]?.url,
      ).toBe(expected);
    },
  );

  it('provides required request fields and DIAL authentication without upstream settings', () => {
    const api = buildDeploymentConnectApi(baseUrl, 'selected-model', {
      hasAnthropicMessages: true,
    });
    const code = api?.endpoints?.[0]?.snippets?.[0]?.code ?? '';
    expect(code).toContain('Content-Type: application/json');
    expect(code).toContain('Api-Key: <key>');
    expect(code).toContain('anthropic-version: 2023-06-01');
    expect(code).not.toMatch(
      /api-version=|X-UPSTREAM|Authorization:|MODEL_CATALOG_API_KEY/,
    );
    expect(code).toContain(
      `-d '${JSON.stringify({
        model: 'selected-model',
        max_tokens: 128,
        messages: [{ role: 'user', content: 'Hello' }],
      })}'`,
    );
  });

  describe.skipIf(process.platform === 'win32').each<{
    name: string;
    support: DeploymentGenerationApiSupport;
    url: (base: string, id: string) => string;
    headers: string[];
    body: (id: string) => Record<string, unknown>;
  }>([
    {
      name: 'Chat Completions',
      support: { hasChatCompletion: true },
      url: (base, id) =>
        `${buildChatCompletionsUrl(base, id)}?api-version=<api-version>`,
      headers: [],
      body: () => ({ messages: [{ role: 'user', content: 'Hello' }] }),
    },
    {
      name: 'Responses',
      support: { hasResponsesApi: true },
      url: (base) => buildResponsesUrl(base),
      headers: [],
      body: (id) => ({ model: id, input: 'Hello' }),
    },
    {
      name: 'Anthropic Messages',
      support: { hasAnthropicMessages: true },
      url: (base) => buildAnthropicMessagesUrl(base),
      headers: ['-H', 'anthropic-version: 2023-06-01'],
      body: (id) => ({
        model: id,
        max_tokens: 128,
        messages: [{ role: 'user', content: 'Hello' }],
      }),
    },
  ])(
    '$name cURL example in a POSIX shell',
    ({ support, url, headers, body }) => {
      it.each([
        'applications/public/qa%202.0',
        'model "quoted" \\ value',
        "model's name",
        "model'; echo injected; '",
        'model $(printf injected) `printf injected`',
      ])('passes deployment ID %s to curl as inert arguments', (id) => {
        const coreBase = baseUrl + "/tenant's-core";
        const api = buildDeploymentConnectApi(coreBase, id, support);
        const code = api?.endpoints?.[0]?.snippets?.[0]?.code ?? '';
        expect(readCurlArguments(code)).toEqual([
          '-X',
          'POST',
          url(coreBase, id),
          '-H',
          'Content-Type: application/json',
          '-H',
          'Api-Key: <key>',
          ...headers,
          '-d',
          JSON.stringify(body(id)),
        ]);
      });
    },
  );

  it('supports translated labels, partial overrides and English defaults', () => {
    const api = buildDeploymentConnectApi(
      baseUrl,
      'mixed',
      {
        hasChatCompletion: true,
        hasResponsesApi: true,
        hasAnthropicMessages: true,
      },
      {
        chatCompletions: 'Chat traduit',
        responses: 'Réponses',
        anthropicMessages: 'Messages traduits',
      },
    );
    expect(api?.endpoints?.map((endpoint) => endpoint.label)).toEqual([
      'Chat traduit',
      'Réponses',
      'Messages traduits',
    ]);
    expect(
      buildDeploymentConnectApi(
        baseUrl,
        'mixed',
        { hasChatCompletion: true, hasAnthropicMessages: true },
        { chatCompletions: 'Chat traduit' },
      )?.endpoints?.map((endpoint) => endpoint.label),
    ).toEqual(['Chat traduit', 'Anthropic Messages']);
  });
});

describe('deployment Connect custom routes', () => {
  const route = (
    overrides: Partial<DeploymentCustomRoute> = {},
  ): DeploymentCustomRoute => ({
    label: 'OpenRouter',
    method: DeploymentCustomRouteMethod.Post,
    path: '/v1/chat/completions',
    ...overrides,
  });

  const endpointsFor = (
    customRoutes: DeploymentCustomRoute[],
    support: DeploymentGenerationApiSupport = {},
    base = baseUrl,
  ) =>
    buildDeploymentConnectApi(base, 'gpt-4o', support, undefined, customRoutes)
      ?.endpoints ?? [];

  it('keeps the existing Chat Completions snippet byte-identical', () => {
    const [endpoint] = endpointsFor([], { hasChatCompletion: true });

    expect(endpoint.snippets?.[0].code).toBe(
      [
        "curl -X POST 'https://dial.example.com/openai/deployments/gpt-4o/chat/completions?api-version=<api-version>' \\",
        "  -H 'Content-Type: application/json' \\",
        "  -H 'Api-Key: <key>' \\",
        '  -d \'{"messages":[{"role":"user","content":"Hello"}]}\'',
      ].join('\n'),
    );
  });

  it('defines the result when custom routes are the only entries', () => {
    const api = buildDeploymentConnectApi(
      baseUrl,
      'team/gpt%204o',
      {},
      undefined,
      [route()],
    );

    expect(api?.resource).toEqual({ modelId: 'team/gpt 4o' });
    expect(api?.endpoints?.map(({ label }) => label)).toEqual(['OpenRouter']);
  });

  it('appends custom routes after the built-in entries, in the given order', () => {
    expect(
      endpointsFor(
        [
          route({ label: 'B', path: '/v1/b' }),
          route({ label: 'A', path: '/v1/a' }),
        ],
        { hasChatCompletion: true, hasAnthropicMessages: true },
      ).map(({ label }) => label),
    ).toEqual(['Chat Completions', 'Anthropic Messages', 'B', 'A']);
  });

  it('gives an HTTP route a cURL snippet with its method, key placeholder and example body', () => {
    const requestExample = {
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'Hello' }],
    };
    const [endpoint] = endpointsFor(
      [route({ requestExample })],
      {},
      'https://dial.example.com/',
    );

    expect(endpoint.url).toBe('https://dial.example.com/v1/chat/completions');
    expect(endpoint.snippets).toHaveLength(1);
    const args = readCurlArguments(endpoint.snippets?.[0].code ?? '');
    expect(args.slice(0, -1)).toEqual([
      '-X',
      'POST',
      'https://dial.example.com/v1/chat/completions',
      '-H',
      'Content-Type: application/json',
      '-H',
      'Api-Key: <key>',
      '-d',
    ]);
    expect(JSON.parse(args.at(-1) ?? '')).toEqual(requestExample);
  });

  it('sends no body for an HTTP route without an example', () => {
    const [endpoint] = endpointsFor([
      route({
        label: 'Status',
        method: DeploymentCustomRouteMethod.Get,
        path: '/v1/status?verbose=true',
      }),
    ]);

    expect(readCurlArguments(endpoint.snippets?.[0].code ?? '')).toEqual([
      '-X',
      'GET',
      'https://dial.example.com/v1/status?verbose=true',
      '-H',
      'Api-Key: <key>',
    ]);
  });

  it('ignores an example on a method that carries no body', () => {
    const [endpoint] = endpointsFor([
      route({
        method: DeploymentCustomRouteMethod.Delete,
        requestExample: { q: 1 },
      }),
    ]);

    const code = endpoint.snippets?.[0].code ?? '';
    expect(code).not.toContain('-d ');
    expect(code).not.toContain('Content-Type');
  });

  it.each([
    [
      'https://dial.example.com',
      'wss://dial.example.com/openai/realtime?deployment=gpt-4o',
    ],
    [
      'http://localhost:8080/',
      'ws://localhost:8080/openai/realtime?deployment=gpt-4o',
    ],
    ['', '/openai/realtime?deployment=gpt-4o'],
  ])(
    'shows a WebSocket route on base %j as a URL with no snippet',
    (base, url) => {
      const [endpoint] = endpointsFor(
        [
          route({
            label: 'Realtime',
            method: DeploymentCustomRouteMethod.WebSocket,
            path: '/openai/realtime?deployment=gpt-4o',
          }),
        ],
        {},
        base,
      );

      expect(endpoint).toEqual({ label: 'Realtime', url, snippets: [] });
    },
  );

  it('lower-cases the WebSocket scheme of an upper-case base', () => {
    const [endpoint] = endpointsFor(
      [
        route({
          method: DeploymentCustomRouteMethod.WebSocket,
          path: '/openai/realtime',
        }),
      ],
      {},
      'HTTPS://DIAL.example.com',
    );

    expect(endpoint.url).toBe('wss://DIAL.example.com/openai/realtime');
  });

  it.each(['//evil.example/v1', '/\\evil.example', 'https://evil.example'])(
    'lists no entry for the unsafe path %j, even without a base',
    (path) => {
      for (const base of ['', baseUrl]) {
        expect(endpointsFor([route({ path })], {}, base)).toEqual([]);
      }
    },
  );

  it('keeps an HTTP route base-relative without an external base', () => {
    const [endpoint] = endpointsFor([route()], {}, '');

    expect(endpoint.url).toBe('/v1/chat/completions');
  });

  it('limits the path to 2048 characters, as the BFF does', () => {
    const atLimit = `/${'a'.repeat(2047)}`;

    expect(
      endpointsFor([
        route({ label: 'at limit', path: atLimit }),
        route({ label: 'over limit', path: `${atLimit}b` }),
      ]).map(({ label }) => label),
    ).toEqual(['at limit']);
  });

  it('skips unsafe paths and unknown methods, and keeps routes that share a URL', () => {
    const labels = endpointsFor(
      [
        route({ label: 'protocol-relative', path: '//evil.example/v1' }),
        route({ label: 'absolute', path: 'https://evil.example' }),
        route({ label: 'backslash', path: '/\\evil.example' }),
        route({ label: 'traversal', path: '/a/../b' }),
        route({ label: 'encoded traversal', path: '/a/%2e%2E/b' }),
        route({ label: 'encoded slash traversal', path: '/a%2F..%2Fb' }),
        route({ label: 'fragment', path: '/v1/x#y' }),
        route({ label: 'whitespace', path: '/v1/x y' }),
        route({
          label: 'unknown method',
          method: 'CONNECT' as DeploymentCustomRouteMethod,
          path: '/v1/tunnel',
        }),
        route({ label: 'first' }),
        route({ label: 'same URL', method: DeploymentCustomRouteMethod.Get }),
        route({ label: 'built-in URL', path: '/openai/v1/responses' }),
      ],
      { hasResponsesApi: true },
    ).map(({ label }) => label);

    expect(labels).toEqual(['Responses', 'first', 'same URL', 'built-in URL']);
  });

  it('keeps hostile paths and examples inert in the shell', () => {
    const requestExample = {
      text: 'it\'s "quoted" \\ back\nslash $(id) `whoami`',
    };
    expect(endpointsFor([route({ path: '/v1/x\\y', requestExample })])).toEqual(
      [],
    );

    const safePath = '/v1/o\'rbit/$(id)/;rm${IFS}-rf/"x"/%27/`id`';
    const [endpoint] = endpointsFor([
      route({ path: safePath, requestExample }),
    ]);
    const args = readCurlArguments(endpoint.snippets?.[0].code ?? '');

    expect(args[2]).toBe(`${baseUrl}${safePath}`);
    expect(JSON.parse(args.at(-1) ?? '')).toEqual(requestExample);
  });
});
