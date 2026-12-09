import { CatalogPricingUnit, CredentialStatus } from '@epam/ai-dial-catalog';
import type { ModelPricingRateDto } from '@epam/ai-dial-chat-api-client';
import { describe, expect, it } from 'vitest';
import {
  AuthenticationType,
  DeploymentCustomRouteMethod,
  type ToolsetAuthStatusDetails,
  type ToolsetEntityDetails,
} from '../entity-details';
import {
  DEFAULT_ENTITY_DETAILS_LABELS,
  mapDeploymentDetailsDtoToEntityDetails,
  mapEntityDetailsToCatalogDetails,
  mapToolsetCredentials,
} from '../map-entity-details-to-catalog';

describe('mapEntityDetailsToCatalogDetails', () => {
  describe('generation API capability mapping', () => {
    it.each(['model', 'application'] as const)(
      'maps Messages-only %s capabilities independently',
      (type) => {
        const features = {
          anthropicMessages: true,
          chatCompletion: false,
          responsesApi: false,
        };
        const dto = {
          id: 'messages-only',
          type,
          ...(type === 'model'
            ? { modelDetails: { features } }
            : { applicationDetails: { features } }),
        };
        expect(mapDeploymentDetailsDtoToEntityDetails(dto)).toMatchObject({
          data: {
            capabilities: {
              hasAnthropicMessages: true,
              hasChatCompletion: false,
              hasResponsesApi: false,
            },
          },
        });
      },
    );

    it('preserves mixed API capabilities', () => {
      expect(
        mapDeploymentDetailsDtoToEntityDetails({
          id: 'mixed',
          type: 'model',
          modelDetails: {
            features: {
              chatCompletion: true,
              responsesApi: true,
              anthropicMessages: true,
            },
          },
        }),
      ).toMatchObject({
        data: {
          capabilities: {
            hasChatCompletion: true,
            hasResponsesApi: true,
            hasAnthropicMessages: true,
          },
        },
      });
    });

    it('keeps legacy and missing feature payloads compatible', () => {
      expect(
        mapDeploymentDetailsDtoToEntityDetails({
          id: 'legacy',
          type: 'model',
          modelDetails: {
            features: { chatCompletion: true },
          },
        }),
      ).toMatchObject({
        data: {
          capabilities: {
            hasChatCompletion: true,
            hasAnthropicMessages: undefined,
          },
        },
      });
      expect(
        mapDeploymentDetailsDtoToEntityDetails({
          id: 'anthropic.claude',
          type: 'model',
        }),
      ).toMatchObject({ data: { capabilities: undefined } });
    });
  });

  describe('MODEL', () => {
    it('maps the model id into the API resource', () => {
      const result = mapEntityDetailsToCatalogDetails({
        type: 'MODEL',
        data: { api: { modelId: 'gpt-4o' } },
      });

      expect(result.api?.resource).toEqual({ modelId: 'gpt-4o' });
    });

    it('carries custom routes into the model entity details in declared order', () => {
      const entity = mapDeploymentDetailsDtoToEntityDetails({
        id: 'gpt-4o',
        type: 'model',
        modelDetails: {
          catalogProperties: {
            vendor: 'OpenAI',
            customRoutes: [
              {
                name: { en: 'OpenRouter', de: 'OpenRouter (DE)' },
                method: 'POST',
                path: '/v1/chat/completions',
                description: 'Not rendered by Chat',
                requestExample: { model: 'gpt-4o' },
              },
              {
                name: 'Realtime',
                method: 'WEBSOCKET',
                path: '/openai/realtime',
              },
            ],
          },
        },
      });

      expect(entity).toMatchObject({ type: 'MODEL' });
      expect(entity.type === 'MODEL' && entity.data.customRoutes).toEqual([
        {
          name: { en: 'OpenRouter', de: 'OpenRouter (DE)' },
          method: DeploymentCustomRouteMethod.Post,
          path: '/v1/chat/completions',
          requestExample: { model: 'gpt-4o' },
        },
        {
          name: 'Realtime',
          method: DeploymentCustomRouteMethod.WebSocket,
          path: '/openai/realtime',
        },
      ]);
    });

    it('drops a custom route whose method the lib does not know', () => {
      const entity = mapDeploymentDetailsDtoToEntityDetails({
        id: 'gpt-4o',
        type: 'model',
        modelDetails: {
          catalogProperties: {
            customRoutes: [
              {
                name: 'Future',
                method: 'CONNECT' as 'GET',
                path: '/v1/tunnel',
              },
            ],
          },
        },
      });

      expect(entity.type === 'MODEL' && entity.data.customRoutes).toBe(
        undefined,
      );
    });

    it('renders no Specification section and no row for custom routes alone', () => {
      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails({
          id: 'gpt-4o',
          type: 'model',
          modelDetails: {
            catalogProperties: {
              customRoutes: [
                { name: 'Realtime', method: 'WEBSOCKET', path: '/x' },
              ],
            },
          },
        }),
      );

      expect(result.overview?.sections ?? []).toEqual([]);
      expect(JSON.stringify(result.overview ?? {})).not.toContain('Realtime');
    });

    it('maps known catalog properties into Overview Specification rows', () => {
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'als-regre-19-adapter',
          type: 'model',
          modelDetails: {
            provider: 'Provider',
            catalogProperties: {
              vendor: 'Vendor',
              license: 'License',
              knowledgeCutoffDate: '2026-08-17',
              parameters: '100B',
            },
          },
        };

      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
      );

      expect(result.overview?.sections).toEqual([
        {
          title: 'Specification',
          specs: [
            { label: 'Provider', value: 'Provider' },
            { label: 'Vendor', value: 'Vendor' },
            { label: 'License', value: 'License' },
            {
              label: 'Knowledge cutoff date',
              value: new Date(2026, 7, 17).toLocaleDateString(),
            },
            { label: 'Parameters', value: '100B' },
          ],
        },
      ]);
    });

    it('renders the deprecation date and end of service after the release date', () => {
      const createdAt = new Date(2025, 0, 15).getTime();
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'gpt-4o',
          type: 'model',
          modelDetails: {
            provider: 'Azure',
            createdAt,
            deprecationDate: '2026-12-31',
            endOfService: '2027-03-31',
            limits: { maxTotalTokens: 128000 },
          },
        };

      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
      );

      expect(result.overview?.sections).toEqual([
        {
          title: 'Specification',
          specs: [
            { label: 'Provider', value: 'Azure' },
            {
              label: 'Release date',
              value: new Date(createdAt).toLocaleDateString(),
            },
            {
              label: 'Deprecation date',
              value: new Date(2026, 11, 31).toLocaleDateString(),
            },
            {
              label: 'End of service',
              value: new Date(2027, 2, 31).toLocaleDateString(),
            },
            { label: 'Context window', value: '128K tokens' },
          ],
        },
      ]);
    });

    it('renders no lifecycle rows when the dates are absent', () => {
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'gpt-4o',
          type: 'model',
          modelDetails: { provider: 'Azure' },
        };

      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
      );

      expect(result.overview?.sections).toEqual([
        {
          title: 'Specification',
          specs: [{ label: 'Provider', value: 'Azure' }],
        },
      ]);
    });

    it('builds a Specification section from the end of service alone', () => {
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'gpt-4o',
          type: 'model',
          modelDetails: { endOfService: '2027-03-31' },
        };

      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
      );

      expect(result.overview?.sections).toEqual([
        {
          title: 'Specification',
          specs: [
            {
              label: 'End of service',
              value: new Date(2027, 2, 31).toLocaleDateString(),
            },
          ],
        },
      ]);
    });

    it('shows a deprecation date that is not YYYY-MM-DD verbatim', () => {
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'gpt-4o',
          type: 'model',
          modelDetails: { deprecationDate: 'Q4 2026' },
        };

      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
      );

      expect(result.overview?.sections[0]?.specs).toEqual([
        { label: 'Deprecation date', value: 'Q4 2026' },
      ]);
    });

    it('uses host-supplied labels for the lifecycle rows only', () => {
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'gpt-4o',
          type: 'model',
          modelDetails: {
            provider: 'Azure',
            deprecationDate: '2026-12-31',
            endOfService: '2027-03-31',
          },
        };

      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
        {
          deprecationDate: 'Date de dépréciation',
          endOfService: 'Fin de service',
        },
      );

      expect(
        result.overview?.sections[0]?.specs.map((spec) => spec.label),
      ).toEqual(['Provider', 'Date de dépréciation', 'Fin de service']);
    });

    it('renders a Skills row as the last Capabilities entry when skillsSupported is true', () => {
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'gpt-4o',
          type: 'model',
          modelDetails: {
            features: {
              tools: true,
              parallelToolCalls: true,
              skillsSupported: true,
            },
          },
        };

      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
      );

      expect(result.overview?.sections).toEqual([
        {
          title: 'Capabilities',
          specs: [
            { label: 'Tools', value: true },
            { label: 'Parallel tool calls', value: true },
            { label: 'Skills', value: true },
          ],
        },
      ]);
    });

    it('omits the Skills row when the backend does not report skillsSupported', () => {
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'gpt-4o',
          type: 'model',
          modelDetails: { features: { tools: true } },
        };

      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
      );

      const labels = (result.overview?.sections ?? []).flatMap((section) =>
        section.specs.map((spec) => spec.label),
      );
      expect(labels).not.toContain('Skills');
    });
  });

  describe('AGENT', () => {
    it('maps known catalog properties into Overview Specification rows', () => {
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'applications/als-test-catalog',
          type: 'application',
          applicationDetails: {
            catalogProperties: {
              vendor: 'Vendor',
              license: 'License',
              knowledgeCutoffDate: '2026-08-17',
              parameters: '100B',
            },
          },
        };

      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
      );

      expect(result.overview?.sections).toEqual([
        {
          title: 'Specification',
          specs: [
            { label: 'Vendor', value: 'Vendor' },
            { label: 'License', value: 'License' },
            {
              label: 'Knowledge cutoff date',
              value: new Date(2026, 7, 17).toLocaleDateString(),
            },
            { label: 'Parameters', value: '100B' },
          ],
        },
      ]);
    });

    it('omits Specification rows when the application reports no catalog properties, owner, release date, or routes', () => {
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'applications/als-test-catalog',
          type: 'application',
          applicationDetails: {},
        };

      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
      );

      expect(result.overview?.sections ?? []).toEqual([]);
    });

    it('renders a Skills row as the last Capabilities entry when skillsSupported is true', () => {
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'applications/als-test-catalog',
          type: 'application',
          applicationDetails: {
            features: {
              tools: true,
              hasConfigurationSchema: true,
              skillsSupported: true,
            },
          },
        };

      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
      );

      expect(result.overview?.sections).toEqual([
        {
          title: 'Capabilities',
          specs: [
            { label: 'Tools', value: true },
            { label: 'Configuration schema', value: true },
            { label: 'Skills', value: true },
          ],
        },
      ]);
    });

    it('omits the Skills row when the backend does not report skillsSupported', () => {
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'applications/als-test-catalog',
          type: 'application',
          applicationDetails: { features: { tools: true } },
        };

      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
      );

      const labels = (result.overview?.sections ?? []).flatMap((section) =>
        section.specs.map((spec) => spec.label),
      );
      expect(labels).not.toContain('Skills');
    });
  });

  describe('MODEL pricing', () => {
    const mapPricing = (
      pricing: Record<string, string | ModelPricingRateDto>,
    ) => {
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'gpt-4o',
          type: 'model',
          modelDetails: { pricing },
        };

      return mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
      ).pricing;
    };

    const mapPricingRows = (pricing: Parameters<typeof mapPricing>[0]) =>
      mapPricing(pricing)?.prices;

    it('quotes token prices per 1M tokens', () => {
      expect(
        mapPricingRows({
          unit: 'token',
          prompt: '0.000003',
          completion: '0.000015',
        }),
      ).toEqual([
        { label: 'Input tokens', price: '$3/M tokens' },
        { label: 'Output tokens', price: '$15/M tokens' },
      ]);
    });

    it('keeps sub-dollar per-1M prices readable', () => {
      expect(mapPricingRows({ unit: 'token', prompt: '0.00000005' })).toEqual([
        { label: 'Input tokens', price: '$0.05/M tokens' },
      ]);
    });

    it('treats a missing unit as token pricing', () => {
      expect(mapPricingRows({ prompt: '0.0000025' })).toEqual([
        { label: 'Input tokens', price: '$2.5/M tokens' },
      ]);
    });

    it('quotes character prices per 1M characters under character labels', () => {
      expect(
        mapPricing({
          unit: 'char_without_whitespace',
          prompt: '0.00000015',
          completion: '0.0000035',
        }),
      ).toEqual({
        prices: [
          {
            label: 'Input characters',
            price: '$0.15/M chars without whitespace',
          },
          {
            label: 'Output characters',
            price: '$3.5/M chars without whitespace',
          },
        ],
        unit: CatalogPricingUnit.Character,
      });
    });

    it('leaves the unit unset for token pricing', () => {
      expect(
        mapPricing({ unit: 'token', prompt: '0.000003' })?.unit,
      ).toBeUndefined();
    });

    it('passes a non-numeric price through unchanged', () => {
      expect(mapPricingRows({ unit: 'token', prompt: 'Free' })).toEqual([
        { label: 'Input tokens', price: 'Free' },
      ]);
    });

    it('reads a structured `{ rate }` price', () => {
      expect(
        mapPricingRows({
          unit: 'token',
          prompt: '0.000003',
          cache_read: { rate: '0.000001' },
        }),
      ).toEqual([
        { label: 'Input tokens', price: '$3/M tokens' },
        { label: 'Cached input', price: '$1/M tokens' },
      ]);
    });

    it('lists one row per tier of a conditional price, lower tier first', () => {
      const overLongPrompt = {
        field: 'promptTokens',
        operator: '>',
        value: '200000',
      };

      expect(
        mapPricingRows({
          unit: 'token',
          prompt: {
            test: overLongPrompt,
            ifTrue: '0.000004',
            ifFalse: '0.000002',
          },
          completion: {
            test: overLongPrompt,
            ifTrue: '0.000018',
            ifFalse: '0.000012',
          },
          cache_read: {
            test: overLongPrompt,
            ifTrue: '4.000000000000003e-7',
            ifFalse: '2.0000000000000002e-7',
          },
        }),
      ).toEqual([
        {
          label: 'Input tokens (prompt tokens ≤ 200K)',
          price: '$2/M tokens',
        },
        {
          label: 'Input tokens (prompt tokens > 200K)',
          price: '$4/M tokens',
        },
        {
          label: 'Output tokens (prompt tokens ≤ 200K)',
          price: '$12/M tokens',
        },
        {
          label: 'Output tokens (prompt tokens > 200K)',
          price: '$18/M tokens',
        },
        {
          label: 'Cached input (prompt tokens ≤ 200K)',
          price: '$0.2/M tokens',
        },
        {
          label: 'Cached input (prompt tokens > 200K)',
          price: '$0.4/M tokens',
        },
      ]);
    });

    it('joins the conditions along a nested conditional price', () => {
      expect(
        mapPricingRows({
          prompt: {
            test: { field: 'promptTokens', operator: '<=', value: 128000 },
            ifTrue: '0.000001',
            ifFalse: {
              test: { field: 'completionTokens', operator: '==', value: 0 },
              ifTrue: { rate: '0.000002' },
              ifFalse: '0.000003',
            },
          },
        }),
      ).toEqual([
        { label: 'Input tokens (prompt tokens ≤ 128K)', price: '$1/M tokens' },
        {
          label: 'Input tokens (prompt tokens > 128K, completion tokens = 0)',
          price: '$2/M tokens',
        },
        {
          label: 'Input tokens (prompt tokens > 128K, completion tokens ≠ 0)',
          price: '$3/M tokens',
        },
      ]);
    });

    it('shows the rows of a deployment priced only conditionally', () => {
      expect(
        mapPricingRows({
          prompt: {
            test: { field: 'promptTokens', operator: '>', value: '200000' },
            ifTrue: '0.000004',
          },
        }),
      ).toEqual([
        { label: 'Input tokens (prompt tokens > 200K)', price: '$4/M tokens' },
      ]);
    });

    it('drops a conditional price whose test it cannot read', () => {
      expect(
        mapPricingRows({
          prompt: '0.000003',
          completion: {
            test: { field: 'promptTokens', operator: '~' },
            ifTrue: '0.000004',
          },
        }),
      ).toEqual([{ label: 'Input tokens', price: '$3/M tokens' }]);
    });

    it('omits the Pricing tab when the deployment reports no pricing', () => {
      expect(mapPricingRows({})).toBeUndefined();
    });
  });

  describe('TOOLSET', () => {
    it('maps the allow-listed tools into Tools tab data', () => {
      const result = mapEntityDetailsToCatalogDetails({
        type: 'TOOLSET',
        data: {
          specification: {
            permissions: ['search', 'fetch'],
            allTools: ['search', 'fetch', 'browse'],
          },
        },
      });

      expect(result.tools).toEqual({
        tools: [{ name: 'search' }, { name: 'fetch' }],
      });
    });

    it('falls back to every supported tool when no allow-list is set', () => {
      const result = mapEntityDetailsToCatalogDetails({
        type: 'TOOLSET',
        data: {
          specification: {
            permissions: [],
            allTools: ['search', 'fetch', 'browse'],
          },
        },
      });

      expect(result.tools).toEqual({
        tools: [{ name: 'search' }, { name: 'fetch' }, { name: 'browse' }],
      });
    });

    it('omits Tools tab data when the toolset reports no tools', () => {
      const result = mapEntityDetailsToCatalogDetails({
        type: 'TOOLSET',
        data: { specification: { hostedBy: 'Anthropic' } },
      });

      expect(result.tools).toBeUndefined();
    });

    it('maps known catalog properties into Overview Specification rows', () => {
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'toolsets/ALS-OauthToolset-copy',
          type: 'toolset',
          toolsetDetails: {
            catalogProperties: {
              vendor: 'Vendor',
              license: 'License',
              knowledgeCutoffDate: '2026-08-17',
              parameters: '100B',
            },
          },
        };

      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
      );

      expect(result.overview?.sections).toEqual([
        {
          title: 'Specification',
          specs: [
            { label: 'Vendor', value: 'Vendor' },
            { label: 'License', value: 'License' },
            {
              label: 'Knowledge cutoff date',
              value: new Date(2026, 7, 17).toLocaleDateString(),
            },
            { label: 'Parameters', value: '100B' },
          ],
        },
      ]);
    });

    it('does not duplicate tool names as Overview specification rows', () => {
      const result = mapEntityDetailsToCatalogDetails({
        type: 'TOOLSET',
        data: {
          specification: {
            permissions: ['search'],
            allTools: ['search', 'browse'],
          },
        },
      });

      const labels = (result.overview?.sections ?? []).flatMap((section) =>
        section.specs.map((spec) => spec.label),
      );
      expect(labels).not.toContain('Allowed tools');
      expect(labels).not.toContain('All supported tools');
    });

    it('still renders no Capabilities section even when skillsSupported is true', () => {
      const dto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
        {
          id: 'toolsets/ALS-OauthToolset-copy',
          type: 'toolset',
          toolsetDetails: { features: { skillsSupported: true } },
        };

      const result = mapEntityDetailsToCatalogDetails(
        mapDeploymentDetailsDtoToEntityDetails(dto),
      );

      expect(result.overview?.sections ?? []).toEqual([]);
    });
  });
});

describe('mapToolsetCredentials', () => {
  const makeData = (
    authStatus: ToolsetAuthStatusDetails,
  ): ToolsetEntityDetails => ({
    specification: {
      authentication: AuthenticationType.ApiKey,
      authStatus,
    },
  });

  it('maps status levels as before', () => {
    const result = mapToolsetCredentials(
      'toolsets/public/x__1.0',
      makeData({ userLevel: 'SIGNED_IN', global: 'SIGNED_OUT' }),
      true,
    );

    expect(result).toMatchObject({
      userStatus: CredentialStatus.SignedIn,
      globalStatus: CredentialStatus.SignedOut,
      isPublic: true,
      isManageableByAdmin: true,
    });
  });

  const oauthData = (
    authStatus: ToolsetAuthStatusDetails,
  ): ToolsetEntityDetails => ({
    specification: { authentication: AuthenticationType.OAuth, authStatus },
  });

  it('marks an own signed-out toolset with a dynamically registered client as repairable', () => {
    const result = mapToolsetCredentials(
      'toolsets/bucket/x__1.0',
      oauthData({
        userLevel: 'SIGNED_OUT',
        global: 'SIGNED_OUT',
        dynamicallyRegistered: true,
      }),
      false,
      { isMy: true, hasSharedWriteAccess: false, canEditPublic: false },
    );

    expect(result?.isRepairable).toBe(true);
  });

  it('leaves the repair flag off once the own toolset is signed in', () => {
    const result = mapToolsetCredentials(
      'toolsets/bucket/x__1.0',
      oauthData({ global: 'SIGNED_IN', dynamicallyRegistered: true }),
      false,
      { isMy: true, hasSharedWriteAccess: false, canEditPublic: false },
    );

    expect(result?.isRepairable).toBeUndefined();
  });

  it('marks a public toolset as repairable for a user who may edit it in place while it has no global credentials', () => {
    const editor = {
      isMy: false,
      hasSharedWriteAccess: false,
      canEditPublic: true,
    };

    expect(
      mapToolsetCredentials(
        'toolsets/public/Delivery/x__1.0',
        oauthData({ userLevel: 'SIGNED_IN', dynamicallyRegistered: true }),
        false,
        editor,
      )?.isRepairable,
    ).toBe(true);
    expect(
      mapToolsetCredentials(
        'toolsets/public/Delivery/x__1.0',
        oauthData({ global: 'SIGNED_IN', dynamicallyRegistered: true }),
        false,
        editor,
      )?.isRepairable,
    ).toBeUndefined();
  });

  it('leaves the repair flag off when no ownership is given', () => {
    const result = mapToolsetCredentials(
      'toolsets/public/x__1.0',
      oauthData({ dynamicallyRegistered: true }),
      true,
    );

    expect(result?.isRepairable).toBeUndefined();
  });
});

describe('mapEntityDetailsToCatalogDetails — host-supplied labels', () => {
  const modelDto: Parameters<typeof mapDeploymentDetailsDtoToEntityDetails>[0] =
    {
      id: 'gpt-4o',
      type: 'model',
      modelDetails: {
        owner: 'OpenAI',
        provider: 'OpenAI',
      },
    };
  const toolsetDto: Parameters<
    typeof mapDeploymentDetailsDtoToEntityDetails
  >[0] = {
    id: 'toolsets/public/search',
    type: 'toolset',
    toolsetDetails: {
      owner: 'Search Inc.',
      catalogProperties: { vendor: 'Search Inc.' },
    },
  };

  it('keeps the former English labels by default', () => {
    expect(DEFAULT_ENTITY_DETAILS_LABELS).toMatchObject({
      capabilitiesTitle: 'Capabilities',
      specificationTitle: 'Specification',
      configurationTitle: 'Configuration',
      provider: 'Provider',
      hostedBy: 'Hosted by',
      knowledgeCutoffDate: 'Knowledge cutoff date',
      deprecationDate: 'Deprecation date',
      endOfService: 'End of service',
      oauthScopes: 'OAuth scopes',
    });
    expect(Object.keys(DEFAULT_ENTITY_DETAILS_LABELS)).toHaveLength(26);
  });

  it.each([
    ['model', modelDto],
    ['toolset', toolsetDto],
  ])('renames only the overridden strings for a %s', (_, dto) => {
    const details = mapDeploymentDetailsDtoToEntityDetails(dto);
    const english = mapEntityDetailsToCatalogDetails(details);
    const french = mapEntityDetailsToCatalogDetails(details, {
      specificationTitle: 'Spécification',
      hostedBy: 'Hébergé par',
    });

    const specification = french.overview?.sections.find(
      (s) => s.title === 'Spécification',
    );
    expect(specification).toBeDefined();
    expect(specification?.specs.map((spec) => spec.label)).toEqual(
      english.overview?.sections
        .find((s) => s.title === 'Specification')
        ?.specs.map((spec) =>
          spec.label === 'Hosted by' ? 'Hébergé par' : spec.label,
        ),
    );
    expect(specification?.specs.map((spec) => spec.label)).toContain(
      'Hébergé par',
    );
  });
});
