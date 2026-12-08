import { describe, expect, it } from 'vitest';
import {
  mapModelCatalogProperties,
  mapModelCustomRoutes,
} from '../model-custom-routes.util';

const route = (overrides: Record<string, unknown> = {}) => ({
  name: 'Route',
  method: 'POST',
  path: '/v1/chat/completions',
  ...overrides,
});

const pathsKept = (paths: string[]) =>
  (
    mapModelCustomRoutes(
      paths.map((path, i) => route({ name: `R${i}`, path })),
    ) ?? []
  ).map((entry) => entry.path);

describe('mapModelCustomRoutes', () => {
  it('forwards a realtime and an OpenRouter-style route in declared order', () => {
    const declared = [
      {
        name: { en: 'OpenRouter-compatible', de: 'OpenRouter-kompatibel' },
        method: 'POST',
        path: '/v1/chat/completions',
        description: 'Same model through the OpenRouter route',
        requestExample: {
          model: 'gpt-4o',
          messages: [{ role: 'user', content: 'Hello' }],
        },
      },
      {
        name: 'Realtime',
        method: 'WEBSOCKET',
        path: '/openai/realtime?deployment=gpt-4o',
      },
    ];

    expect(mapModelCustomRoutes(declared)).toEqual(declared);
  });

  describe('path', () => {
    it('keeps a path with its query', () => {
      expect(
        pathsKept([
          '/openai/realtime?deployment=gpt-4o&api-version=2024-10-01',
        ]),
      ).toEqual(['/openai/realtime?deployment=gpt-4o&api-version=2024-10-01']);
    });

    it('drops absolute, protocol-relative, backslash and relative paths', () => {
      expect(
        pathsKept([
          'https://evil.example/v1',
          '//evil.example/v1',
          '/\\evil.example',
          'v1/chat/completions',
        ]),
      ).toEqual([]);
    });

    it('drops traversal, dot segments, fragments, whitespace and control characters', () => {
      expect(
        pathsKept([
          '/openai/../v1/admin',
          '/openai/%2E%2E/v1',
          '/openai/.%2e/v1',
          '/openai/a%2F..%2Fb',
          '/openai/./x',
          '/openai/..',
          '/v1/chat#x',
          '/v1/chat completions',
          '/v1/chat\ncompletions',
          '/v1/chat\u0000x',
          '/v1/chat x',
        ]),
      ).toEqual([]);
    });

    it('checks dot segments only before the query', () => {
      expect(pathsKept(['/v1/files?path=../a'])).toEqual([
        '/v1/files?path=../a',
      ]);
    });

    it('keeps an invalid percent sequence that is not a dot segment', () => {
      expect(pathsKept(['/v1/a%zz'])).toEqual(['/v1/a%zz']);
    });

    it('limits the path to 2048 characters', () => {
      const atLimit = `/${'a'.repeat(2047)}`;
      expect(pathsKept([atLimit, `${atLimit}b`])).toEqual([atLimit]);
    });

    it('drops a non-string path', () => {
      expect(mapModelCustomRoutes([route({ path: 42 })])).toBeUndefined();
      expect(
        mapModelCustomRoutes([route({ path: undefined })]),
      ).toBeUndefined();
    });
  });

  describe('name and description', () => {
    it('keeps only the valid entries of a locale map', () => {
      const [entry] =
        mapModelCustomRoutes([
          route({ name: { en: 'Realtime', EN: 'x', de: 3, fr: '' } }),
        ]) ?? [];

      expect(entry.name).toEqual({ en: 'Realtime' });
    });

    it('accepts a region-qualified locale key', () => {
      const [entry] =
        mapModelCustomRoutes([route({ name: { 'en-GB': 'Realtime' } })]) ?? [];

      expect(entry.name).toEqual({ 'en-GB': 'Realtime' });
    });

    it.each([
      ['missing', undefined],
      ['empty', ''],
      ['blank', '   '],
      ['a number', 42],
      ['an array', ['Realtime']],
      ['a map with no valid key', { 'xx-yy': 'Realtime' }],
      ['too long', 'x'.repeat(121)],
    ])('drops a route whose name is %s', (_case, name) => {
      expect(mapModelCustomRoutes([route({ name })])).toBeUndefined();
    });

    it('omits an invalid description and keeps the route', () => {
      expect(
        mapModelCustomRoutes([route({ description: ['not', 'text'] })]),
      ).toEqual([
        { name: 'Route', method: 'POST', path: '/v1/chat/completions' },
      ]);
    });

    it('limits the description to 500 characters', () => {
      const [kept] =
        mapModelCustomRoutes([route({ description: 'd'.repeat(500) })]) ?? [];
      const [dropped] =
        mapModelCustomRoutes([route({ description: 'd'.repeat(501) })]) ?? [];

      expect(kept.description).toHaveLength(500);
      expect(dropped).not.toHaveProperty('description');
    });
  });

  describe('method and request example', () => {
    it('normalizes a lower-case method', () => {
      expect(
        mapModelCustomRoutes([route({ method: 'post' })])?.[0].method,
      ).toBe('POST');
    });

    it.each([['CONNECT'], ['HEAD'], [undefined], [7]])(
      'drops a route whose method is %s',
      (method) => {
        expect(mapModelCustomRoutes([route({ method })])).toBeUndefined();
      },
    );

    it.each([['GET'], ['DELETE'], ['WEBSOCKET']])(
      'omits the request example of a %s route',
      (method) => {
        const [entry] =
          mapModelCustomRoutes([route({ method, requestExample: { q: 1 } })]) ??
          [];

        expect(entry).toEqual({
          name: 'Route',
          method,
          path: '/v1/chat/completions',
        });
      },
    );

    it.each([['PUT'], ['PATCH'], ['POST']])(
      'keeps the request example of a %s route',
      (method) => {
        const [entry] =
          mapModelCustomRoutes([route({ method, requestExample: { q: 1 } })]) ??
          [];

        expect(entry.requestExample).toEqual({ q: 1 });
      },
    );

    it.each([
      ['an array', [{ q: 1 }]],
      ['a string', '{"q":1}'],
      ['null', null],
      ['oversized', { text: 'x'.repeat(8192) }],
    ])('omits a request example that is %s', (_case, requestExample) => {
      const [entry] = mapModelCustomRoutes([route({ requestExample })]) ?? [];

      expect(entry).not.toHaveProperty('requestExample');
    });

    it('keeps a request example of exactly 8192 serialized characters', () => {
      const overhead = JSON.stringify({ text: '' }).length;
      const requestExample = { text: 'x'.repeat(8192 - overhead) };
      const [entry] = mapModelCustomRoutes([route({ requestExample })]) ?? [];

      expect(entry.requestExample).toEqual(requestExample);
    });
  });

  describe('known fields and limits', () => {
    it('never forwards fields of a pasted Core route', () => {
      const result = mapModelCustomRoutes([
        {
          name: 'OpenRouter',
          method: 'POST',
          path: '/v1/chat/completions',
          upstreams: [
            { endpoint: 'https://openrouter.ai/api/v1', key: 'sk-secret' },
          ],
          key: 'sk-secret',
          userRoles: ['admin'],
        },
      ]);

      expect(result).toEqual([
        { name: 'OpenRouter', method: 'POST', path: '/v1/chat/completions' },
      ]);
      expect(JSON.stringify(result)).not.toContain('sk-secret');
    });

    it('forwards only the first twenty valid routes in declared order', () => {
      const declared = Array.from({ length: 25 }, (_, i) =>
        route({ name: `R${i}`, path: `/v1/r${i}` }),
      );

      const result = mapModelCustomRoutes(declared);

      expect(result).toHaveLength(20);
      expect(result?.map((entry) => entry.name)).toEqual(
        declared.slice(0, 20).map((entry) => entry.name),
      );
    });

    it('does not count invalid routes towards the limit', () => {
      const declared = [
        route({ path: 'https://evil.example' }),
        ...Array.from({ length: 20 }, (_, i) =>
          route({ name: `R${i}`, path: `/v1/r${i}` }),
        ),
      ];

      expect(mapModelCustomRoutes(declared)?.[19].path).toBe('/v1/r19');
    });

    it('keeps the first of two routes with the same method and path', () => {
      expect(
        mapModelCustomRoutes([
          route({ name: 'First' }),
          route({ name: 'Second', method: 'post' }),
          route({ name: 'Other method', method: 'GET' }),
        ])?.map((entry) => entry.name),
      ).toEqual(['First', 'Other method']);
    });

    it.each([
      ['an empty array', []],
      ['not an array', { name: 'Route' }],
      ['only invalid routes', [route({ path: '//x' }), 'route', null]],
      ['absent', undefined],
    ])('returns undefined when the input is %s', (_case, input) => {
      expect(mapModelCustomRoutes(input)).toBeUndefined();
    });
  });
});

describe('mapModelCatalogProperties', () => {
  const customRoutes = [
    { name: 'Realtime', method: 'WEBSOCKET', path: '/openai/realtime' },
  ];

  it('keeps catalog properties whose only content is custom routes', () => {
    expect(
      mapModelCatalogProperties({ internalNote: 'x', customRoutes }),
    ).toEqual({ customRoutes });
  });

  it('combines the allowlisted strings with custom routes', () => {
    expect(
      mapModelCatalogProperties({
        vendor: 'OpenAI',
        provider: 'Legacy',
        customRoutes,
      }),
    ).toEqual({
      vendor: 'OpenAI',
      license: undefined,
      knowledgeCutoffDate: undefined,
      parameters: undefined,
      customRoutes,
    });
  });

  it('matches the shared allowlist when there are no custom routes', () => {
    expect(mapModelCatalogProperties({ vendor: 'OpenAI' })).toEqual({
      vendor: 'OpenAI',
      license: undefined,
      knowledgeCutoffDate: undefined,
      parameters: undefined,
    });
  });

  it.each([
    ['absent', undefined],
    ['not an object', 'vendor'],
    ['provider-only', { provider: 'Legacy' }],
    ['invalid routes only', { customRoutes: [{ name: 'x', path: '//x' }] }],
  ])('is omitted when catalog properties are %s', (_case, raw) => {
    expect(mapModelCatalogProperties(raw)).toBeUndefined();
  });
});
