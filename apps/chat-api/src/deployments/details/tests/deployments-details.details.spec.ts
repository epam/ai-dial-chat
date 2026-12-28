import {
  BadGatewayException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GenerationApi,
  resolveGenerationApi,
} from '../../../conversations/generation/generation-api';
import {
  errResponse,
  makeService,
  okResponse,
} from './deployments-details.fixtures';

describe('DeploymentsDetailsService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('getDeploymentDetails', () => {
    it.each([
      {
        name: 'mixed APIs',
        input: {
          interface_configs: {
            openaiChatCompletions: {},
            openaiResponses: {},
            anthropicMessages: {},
          },
          features: { chat_completion: true, responses_api: true },
        },
        expected: {
          chatCompletion: true,
          responsesApi: true,
          anthropicMessages: true,
        },
      },
      {
        name: 'Messages-only',
        input: {
          interface_configs: {
            anthropicMessages: {
              defaults: { secret: 'private' },
              default_headers: { secret: 'private' },
            },
          },
          features: { chat_completion: false, responses_api: false },
        },
        expected: {
          chatCompletion: false,
          responsesApi: false,
          anthropicMessages: true,
        },
      },
      {
        name: 'mixed declarations without OpenAI flags',
        input: {
          interface_configs: {
            openaiChatCompletions: {},
            openaiResponses: {},
            anthropicMessages: {},
          },
          features: {},
        },
        expected: {
          chatCompletion: undefined,
          responsesApi: undefined,
          anthropicMessages: true,
        },
      },
      {
        name: 'legacy flags',
        input: { features: { chat_completion: true, responses_api: false } },
        expected: { chatCompletion: true, responsesApi: false },
      },
      {
        name: 'explicit OpenAI false',
        input: {
          interface_configs: {
            openaiChatCompletions: {},
            anthropicMessages: {},
          },
          features: { chat_completion: false },
        },
        expected: { chatCompletion: false, anthropicMessages: true },
      },
      {
        name: 'malformed metadata',
        input: { interface_configs: [], features: { chat_completion: true } },
        expected: { chatCompletion: true },
      },
      {
        name: 'unknown interfaces',
        input: {
          interface_configs: { futureApi: {} },
          features: { chat_completion: true },
        },
        expected: { chatCompletion: true, anthropicMessages: false },
      },
    ])(
      'maps declared detail capabilities for $name',
      async ({ input, expected }) => {
        const { service, sdkClient } = makeService();
        sdkClient.getModel.mockResolvedValue(
          okResponse({ id: 'custom-model', ...input }),
        );
        const result = await service.getDeploymentDetails(
          'user1',
          'custom-model',
          'token',
        );
        expect(result.modelDetails?.features).toMatchObject(expected);
        expect(JSON.stringify(result)).not.toMatch(
          /interface_configs|default_headers|private/,
        );
        expect(sdkClient.getModel).toHaveBeenCalledOnce();
      },
    );

    it('does not infer Messages from the model name or provider', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(
        okResponse({ id: 'anthropic.claude', provider: 'Anthropic' }),
      );
      const result = await service.getDeploymentDetails(
        'user1',
        'anthropic.claude',
        'token',
      );
      expect(result.modelDetails?.features?.anthropicMessages).toBeUndefined();
    });

    it('keeps a model without responses_api on Chat Completions when it declares openaiResponses', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(
        okResponse({
          id: 'custom-model',
          interface_configs: { openaiChatCompletions: {}, openaiResponses: {} },
          features: { chat_completion: true },
        }),
      );
      const result = await service.getDeploymentDetails(
        'user1',
        'custom-model',
        'token',
      );
      expect(resolveGenerationApi(result.modelDetails?.features)).toBe(
        GenerationApi.ChatCompletions,
      );
    });

    it('maps an application declaration without inventing a legacy Messages flag', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          interface_configs: { anthropicMessages: {} },
          features: { chat_completion: false, responses_api: false },
        }),
      );
      const result = await service.getDeploymentDetails(
        'user1',
        'applications/bucket/messages',
        'token',
      );
      expect(result.applicationDetails?.features).toMatchObject({
        anthropicMessages: true,
        chatCompletion: false,
        responsesApi: false,
      });
    });

    it('encodes each deployment path segment before calling DIAL Core', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({ id: 'applications/bucket/My%20App%231' }),
      );

      await service.getDeploymentDetails(
        'user1',
        'applications/bucket/My%20App#1',
        'token',
      );

      expect(sdkClient.getApplication).toHaveBeenCalledWith(
        'applications/bucket/My%20App%231',
        expect.any(Object),
      );
    });

    it('dispatches to getModel and maps capabilities/limits/pricing for a model', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(
        okResponse({
          id: 'gpt-4o',
          capabilities: { chat_completion: true, scale_types: ['standard'] },
          lifecycle_status: 'generally-available',
          tokenizer_model: 'gpt-4o',
          limits: { max_total_tokens: 128000 },
          pricing: {
            unit: 'token',
            prompt: '0.01',
            completion: '0.03',
            cache_read: { rate: '0.001' },
          },
          catalog_properties: {
            provider: 'Provider',
            vendor: 'Vendor',
            license: 'License',
            knowledgeCutoffDate: '2026-08-17',
            parameters: '100B',
            schemaSpecificExtra: 'not exposed',
          },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'gpt-4o',
        'token',
      );

      expect(result).toEqual({
        id: 'gpt-4o',
        type: 'model',
        modelDetails: {
          capabilities: {
            completion: undefined,
            chatCompletion: true,
            embeddings: undefined,
            fineTune: undefined,
            inference: undefined,
            scaleTypes: ['standard'],
          },
          lifecycleStatus: 'generally-available',
          tokenizerModel: 'gpt-4o',
          limits: {
            maxTotalTokens: 128000,
            maxPromptTokens: undefined,
            maxCompletionTokens: undefined,
          },
          pricing: {
            unit: 'token',
            prompt: '0.01',
            completion: '0.03',
            cache_read: { rate: '0.001' },
          },
          catalogProperties: {
            vendor: 'Vendor',
            license: 'License',
            knowledgeCutoffDate: '2026-08-17',
            parameters: '100B',
          },
        },
      });
      expect(result.modelDetails?.catalogProperties).not.toHaveProperty(
        'provider',
      );
      expect(sdkClient.getApplication).not.toHaveBeenCalled();
      expect(sdkClient.getToolset).not.toHaveBeenCalled();
    });

    it('forwards the model provider, deprecation date and end of service from DIAL Core', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(
        okResponse({
          id: 'gpt-4o',
          provider: 'Azure',
          deprecation_date: '2026-12-31',
          end_of_service: '2027-03-31',
          catalog_properties: { provider: 'Legacy', vendor: 'OpenAI' },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'gpt-4o',
        'token',
      );

      expect(result.modelDetails).toMatchObject({
        provider: 'Azure',
        deprecationDate: '2026-12-31',
        endOfService: '2027-03-31',
      });
      expect(result.modelDetails?.catalogProperties).toEqual({
        vendor: 'OpenAI',
      });
      expect(result.modelDetails?.catalogProperties).not.toHaveProperty(
        'provider',
      );
    });

    it('omits the model provider and lifecycle dates when DIAL Core does not send them', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(okResponse({ id: 'gpt-4o' }));

      const result = await service.getDeploymentDetails(
        'user1',
        'gpt-4o',
        'token',
      );
      const body = JSON.parse(JSON.stringify(result)) as typeof result;

      expect(body.modelDetails).not.toHaveProperty('provider');
      expect(body.modelDetails).not.toHaveProperty('deprecationDate');
      expect(body.modelDetails).not.toHaveProperty('endOfService');
    });

    it('omits a model catalogProperties whose only key is provider', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(
        okResponse({
          id: 'gpt-4o',
          catalog_properties: { provider: 'Legacy' },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'gpt-4o',
        'token',
      );
      const body = JSON.parse(JSON.stringify(result)) as typeof result;

      expect(body.modelDetails).not.toHaveProperty('catalogProperties');
      expect(body.modelDetails).not.toHaveProperty('provider');
    });

    it('keeps model catalogProperties whose only content is custom routes, without pasted route fields', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(
        okResponse({
          id: 'gpt-4o',
          catalog_properties: {
            customRoutes: [
              {
                name: 'Realtime',
                method: 'WEBSOCKET',
                path: '/openai/realtime?deployment=gpt-4o',
                key: 'sk-secret',
              },
              { name: 'Evil', method: 'POST', path: '//evil.example/v1' },
            ],
          },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'gpt-4o',
        'token',
      );
      const body = JSON.parse(JSON.stringify(result)) as typeof result;

      expect(body.modelDetails?.catalogProperties).toEqual({
        customRoutes: [
          {
            name: 'Realtime',
            method: 'WEBSOCKET',
            path: '/openai/realtime?deployment=gpt-4o',
          },
        ],
      });
      expect(JSON.stringify(body)).not.toContain('sk-secret');
    });

    it('dispatches to getApplication, maps owner/features/inputAttachmentTypes, and excludes function.env/source_folder/target_folder', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/my-app',
          owner: 'Yauheniya Hladkaya',
          application_properties: { customFlag: true },
          application_type_schema_id: 'https://example.com/schemas/quickapp',
          input_attachment_types: [],
          features: { configuration: true, tools: false, mcp: false },
          function: {
            runtime: 'python3.11',
            status: 'DEPLOYED',
            env: { SECRET: 'value' },
            source_folder: 'src/',
            target_folder: 'dist/',
          },
          routes: { default: {} },
          editor_url: 'https://editor.example.com',
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/my-app',
        'token',
      );

      expect(result).toEqual({
        id: 'applications/my-app',
        type: 'application',
        applicationDetails: {
          applicationProperties: { customFlag: true },
          functionRuntime: 'python3.11',
          functionStatus: 'DEPLOYED',
          routes: ['default'],
          owner: 'Yauheniya Hladkaya',
          applicationTypeSchemaId: 'https://example.com/schemas/quickapp',
          inputAttachmentTypes: [],
          features: expect.objectContaining({
            hasConfigurationSchema: true,
            tools: false,
            mcp: false,
          }),
        },
      });
      expect(JSON.stringify(result)).not.toContain('SECRET');
      expect(JSON.stringify(result)).not.toContain('editor.example.com');
    });

    it('logs the raw DIAL Core application response with function.env redacted', async () => {
      const debugSpy = vi
        .spyOn(Logger.prototype, 'debug')
        .mockImplementation(() => undefined);
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/my-app',
          function: {
            runtime: 'python3.11',
            status: 'DEPLOYED',
            env: { API_KEY: 'super-secret-env-value' },
          },
        }),
      );

      await service.getDeploymentDetails(
        'user1',
        'applications/my-app',
        'token',
      );

      const logged = debugSpy.mock.calls.map((call) => String(call[0]));
      expect(
        logged.some((line) => line.includes('DIAL Core application details')),
      ).toBe(true);
      expect(logged.join('\n')).not.toContain('super-secret-env-value');
      expect(logged.join('\n')).toContain('python3.11');

      debugSpy.mockRestore();
    });

    it('maps skills_supported to features.skillsSupported in details', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/my-app',
          features: { skills_supported: true },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/my-app',
        'token',
      );

      expect(result.applicationDetails?.features?.skillsSupported).toBe(true);
    });

    it('omits features.skillsSupported in details when skills_supported is absent or non-boolean', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication
        .mockResolvedValueOnce(
          okResponse({
            id: 'applications/my-app',
            features: { tools: true },
          }),
        )
        .mockResolvedValueOnce(
          okResponse({
            id: 'applications/my-app-2',
            features: { skills_supported: 'yes' },
          }),
        );

      /*
       * Distinct deployment ids so the second call does not hit the
       * details cache and actually exercises the non-boolean branch.
       */
      const withoutFlag = await service.getDeploymentDetails(
        'user1',
        'applications/my-app',
        'token',
      );
      const nonBooleanFlag = await service.getDeploymentDetails(
        'user1',
        'applications/my-app-2',
        'token',
      );

      expect(
        withoutFlag.applicationDetails?.features?.skillsSupported,
      ).toBeUndefined();
      expect(
        nonBooleanFlag.applicationDetails?.features?.skillsSupported,
      ).toBeUndefined();
    });

    it.each([undefined, {}, { stale: true }])(
      'reads stored Quick App properties from the full application when deployment properties are %j',
      async (deploymentProperties) => {
        const { service, sdkClient } = makeService();
        const id = 'applications/bucket/quick-app__1.0.0';
        const stored = {
          orchestrator: {
            deployment: { deployment_id: 'model-a' },
            system_prompt: { type: 'custom', content: 'Saved instructions' },
          },
          contexts: [{ type: 'file', url: 'files/bucket/data.txt' }],
          skills: [{ type: 'dial-skill', url: 'skills/bucket/skill' }],
          tool_sets: [
            { type: 'dial-mcp', deployment_id: 'toolsets/bucket/toolset' },
          ],
          features: { timestamp: true },
        };
        sdkClient.getApplication.mockResolvedValue(
          okResponse({
            id,
            application_properties: deploymentProperties,
          }),
        );
        sdkClient.getCustomApplication.mockResolvedValue(
          okResponse({
            application_properties: stored,
            features: { rate: true },
          }),
        );
        const result = await service.getDeploymentDetails('user1', id, 'token');
        expect(result.applicationDetails?.applicationProperties).toEqual(
          stored,
        );
        expect(result.applicationDetails?.customAppFeatures).toEqual({
          rate: true,
        });
        expect(sdkClient.getCustomApplication).toHaveBeenCalledTimes(1);
      },
    );

    it('preserves explicitly empty stored properties instead of reviving deployment properties', async () => {
      const { service, sdkClient } = makeService();
      const id = 'applications/bucket/empty-app__1.0.0';
      sdkClient.getApplication.mockResolvedValue(
        okResponse({ id, application_properties: { stale: true } }),
      );
      sdkClient.getCustomApplication.mockResolvedValue(
        okResponse({ application_properties: {} }),
      );
      const result = await service.getDeploymentDetails('user1', id, 'token');
      expect(result.applicationDetails?.applicationProperties).toEqual({});
    });

    it.each([undefined, null, [], 'invalid'])(
      'retains deployment properties when full configuration has no object properties (%j)',
      async (properties) => {
        const { service, sdkClient } = makeService();
        const id = 'applications/bucket/app__1.0.0';
        sdkClient.getApplication.mockResolvedValue(
          okResponse({ id, application_properties: { legacy: true } }),
        );
        sdkClient.getCustomApplication.mockResolvedValue(
          okResponse({ application_properties: properties }),
        );
        const result = await service.getDeploymentDetails('user1', id, 'token');
        expect(result.applicationDetails?.applicationProperties).toEqual({
          legacy: true,
        });
      },
    );

    it("does not overwrite a Quick App's own application_properties.features with the top-level DIAL Core features JSON", async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/bucket/quick-app__1.0.0',
          application_properties: {
            features: { timestamp: true },
            orchestrator: { system_prompt: { type: 'custom' } },
          },
        }),
      );
      sdkClient.getCustomApplication.mockResolvedValue(
        okResponse({
          endpoint: 'https://quickapps.example/chat',
          features: { rate: true, unrelatedTopLevelFlag: 'value' },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/bucket/quick-app__1.0.0',
        'token',
      );

      expect(result.applicationDetails?.applicationProperties).toEqual({
        features: { timestamp: true },
        orchestrator: { system_prompt: { type: 'custom' } },
      });
      expect(result.applicationDetails?.customAppFeatures).toEqual({
        rate: true,
        unrelatedTopLevelFlag: 'value',
      });
    });

    it('populates customAppFeatures from the top-level DIAL Core features JSON for a plain custom app with no application_properties', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({ id: 'applications/bucket/plain-app__1.0.0' }),
      );
      sdkClient.getCustomApplication.mockResolvedValue(
        okResponse({ features: { system_prompt: true } }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/bucket/plain-app__1.0.0',
        'token',
      );

      expect(result.applicationDetails?.applicationProperties).toBeUndefined();
      expect(result.applicationDetails?.customAppFeatures).toEqual({
        system_prompt: true,
      });
    });

    it('maps catalog_properties for an application, ignoring unknown/non-string keys', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/als-test-catalog',
          catalog_properties: {
            provider: 'Provider',
            vendor: 'Vendor',
            license: 'License',
            knowledgeCutoffDate: '2026-08-17',
            parameters: '100B',
            schemaSpecificExtra: 'not exposed',
          },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/als-test-catalog',
        'token',
      );

      expect(result.applicationDetails?.catalogProperties).toEqual({
        vendor: 'Vendor',
        license: 'License',
        knowledgeCutoffDate: '2026-08-17',
        parameters: '100B',
      });
      expect(result.applicationDetails?.catalogProperties).not.toHaveProperty(
        'provider',
      );
    });

    it('never forwards customRoutes for an application', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/als-test-catalog',
          catalog_properties: {
            vendor: 'OpenAI',
            customRoutes: [{ name: 'R', method: 'GET', path: '/v1/r' }],
          },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/als-test-catalog',
        'token',
      );

      expect(result.applicationDetails?.catalogProperties).toEqual({
        vendor: 'OpenAI',
        license: undefined,
        knowledgeCutoffDate: undefined,
        parameters: undefined,
      });
      expect(result.applicationDetails?.catalogProperties).not.toHaveProperty(
        'customRoutes',
      );
    });

    it('omits catalogProperties for an application when no recognized string value is present', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/als-test-catalog',
          catalog_properties: { schemaSpecificExtra: 'not exposed' },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/als-test-catalog',
        'token',
      );

      expect(result.applicationDetails?.catalogProperties).toBeUndefined();
    });

    it('maps display_name for an application', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/public/finhub-via-openapi__1.0.0',
          display_name: { plainValue: 'finhub-via-openapi' },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/public/finhub-via-openapi__1.0.0',
        'token',
      );

      expect(result.applicationDetails?.displayName).toBe('finhub-via-openapi');
    });

    it('logs the raw DIAL Core application response and the mapped response', async () => {
      const debugSpy = vi
        .spyOn(Logger.prototype, 'debug')
        .mockImplementation(() => undefined);
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/public/finhub-via-openapi__1.0.0',
          display_name: { plainValue: 'finhub-via-openapi' },
        }),
      );

      await service.getDeploymentDetails(
        'user1',
        'applications/public/finhub-via-openapi__1.0.0',
        'token',
      );

      const logged = debugSpy.mock.calls.map((call) => String(call[0]));
      expect(
        logged.some((line) => line.includes('DIAL Core application details')),
      ).toBe(true);
      expect(logged.some((line) => line.includes('sent to frontend'))).toBe(
        true,
      );
      expect(logged.join('\n')).toContain('finhub-via-openapi');

      debugSpy.mockRestore();
    });

    it('dispatches to getToolset, maps owner/features/auth status, and forwards all non-secret authSettings fields', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getToolset.mockResolvedValue(
        okResponse({
          id: 'toolsets/search-tool',
          toolset: 'toolsets/search-tool',
          owner: 'Anastasiia Harkot',
          transport: 'HTTP',
          allowed_tools: ['search', 'fetch'],
          features: { mcp: true, tools: false, cache: false },
          auth_settings: {
            authentication_type: 'OAUTH',
            dynamically_registered: true,
            client_id: 'public-client-id',
            client_secret: 'super-secret',
            code_verifier: 'super-secret-verifier',
            code_challenge: 'challenge-value',
            code_challenge_method: 'S256',
            redirect_uri: 'https://chat.example.com/oauth/callback',
            token_endpoint_auth_method: 'client_secret_post',
            global_auth_status: 'SIGNED_OUT',
            app_level_auth_status: 'SIGNED_OUT',
            user_level_auth_status: 'SIGNED_IN',
            scopes_supported: ['read', 'write'],
            authorization_endpoint: 'https://mcp.example.com/oauth/authorize',
            token_endpoint: 'https://mcp.example.com/oauth/token',
          },
        }),
      );
      sdkClient.getToolSetTools.mockResolvedValue(
        okResponse({
          tools: [
            { name: 'search', title: 'Search' },
            { name: 'fetch', title: 'Fetch' },
            { name: 'browse', title: 'Browse' },
          ],
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'toolsets/search-tool',
        'token',
      );

      expect(result).toEqual({
        id: 'toolsets/search-tool',
        type: 'toolset',
        toolsetDetails: {
          transport: 'HTTP',
          allowedTools: ['search', 'fetch'],
          allToolNames: ['search', 'fetch', 'browse'],
          owner: 'Anastasiia Harkot',
          features: expect.objectContaining({
            mcp: true,
            tools: false,
            cache: false,
          }),
          authSettings: {
            authenticationType: 'OAUTH',
            dynamicallyRegistered: true,
            clientId: 'public-client-id',
            codeChallenge: 'challenge-value',
            codeChallengeMethod: 'S256',
            redirectUri: 'https://chat.example.com/oauth/callback',
            tokenEndpointAuthMethod: 'client_secret_post',
            globalAuthStatus: 'SIGNED_OUT',
            appLevelAuthStatus: 'SIGNED_OUT',
            userLevelAuthStatus: 'SIGNED_IN',
            scopesSupported: ['read', 'write'],
            authorizationEndpoint: 'https://mcp.example.com/oauth/authorize',
            tokenEndpoint: 'https://mcp.example.com/oauth/token',
          },
        },
      });
      expect(JSON.stringify(result)).not.toContain('super-secret');
      expect(JSON.stringify(result)).toContain('public-client-id');
    });

    it('maps catalog_properties for a toolset, ignoring unknown/non-string keys', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getToolset.mockResolvedValue(
        okResponse({
          id: 'toolsets/ALS-OauthToolset-copy',
          catalog_properties: {
            provider: 'Provider',
            vendor: 'Vendor',
            license: 'License',
            knowledgeCutoffDate: '2026-08-17',
            parameters: '100B',
            schemaSpecificExtra: 'not exposed',
          },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'toolsets/ALS-OauthToolset-copy',
        'token',
      );

      expect(result.toolsetDetails?.catalogProperties).toEqual({
        vendor: 'Vendor',
        license: 'License',
        knowledgeCutoffDate: '2026-08-17',
        parameters: '100B',
      });
      expect(result.toolsetDetails?.catalogProperties).not.toHaveProperty(
        'provider',
      );
    });

    it('never forwards customRoutes for a toolset', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getToolset.mockResolvedValue(
        okResponse({
          id: 'toolsets/ALS-OauthToolset-copy',
          catalog_properties: {
            customRoutes: [{ name: 'R', method: 'GET', path: '/v1/r' }],
          },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'toolsets/ALS-OauthToolset-copy',
        'token',
      );

      expect(result.toolsetDetails?.catalogProperties).toBeUndefined();
    });

    it('omits catalogProperties for a toolset when no recognized string value is present', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getToolset.mockResolvedValue(
        okResponse({
          id: 'toolsets/ALS-OauthToolset-copy',
          catalog_properties: { schemaSpecificExtra: 'not exposed' },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'toolsets/ALS-OauthToolset-copy',
        'token',
      );

      expect(result.toolsetDetails?.catalogProperties).toBeUndefined();
    });

    it('logs the raw DIAL Core toolset response and the mapped response, redacting client_secret/code_verifier from the raw-response log', async () => {
      const debugSpy = vi
        .spyOn(Logger.prototype, 'debug')
        .mockImplementation(() => undefined);
      const { service, sdkClient } = makeService();
      sdkClient.getToolset.mockResolvedValue(
        okResponse({
          id: 'toolsets/search-tool',
          toolset: 'toolsets/search-tool',
          owner: 'Anastasiia Harkot',
          transport: 'HTTP',
          auth_settings: {
            authentication_type: 'OAUTH',
            client_id: 'public-client-id',
            client_secret: 'super-secret',
            code_verifier: 'super-secret-verifier',
          },
        }),
      );
      sdkClient.getToolSetTools.mockResolvedValue(errResponse(403));

      await service.getDeploymentDetails(
        'user1',
        'toolsets/search-tool',
        'token',
      );

      const logged = debugSpy.mock.calls.map((call) => String(call[0]));
      expect(logged.some((line) => line.includes('DIAL Core toolset'))).toBe(
        true,
      );
      expect(logged.some((line) => line.includes('sent to frontend'))).toBe(
        true,
      );
      expect(logged.join('\n')).not.toContain('super-secret');
      expect(logged.join('\n')).toContain('public-client-id');

      debugSpy.mockRestore();
    });

    it('omits allToolNames without failing the request when getToolSetTools errors', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getToolset.mockResolvedValue(
        okResponse({ id: 'toolsets/search-tool', transport: 'HTTP' }),
      );
      sdkClient.getToolSetTools.mockResolvedValue(errResponse(403));

      const result = await service.getDeploymentDetails(
        'user1',
        'toolsets/search-tool',
        'token',
      );

      expect(result.toolsetDetails?.allToolNames).toBeUndefined();
    });

    it('throws NotFoundException when getModel, getApplication, and getToolset all fail to find the id', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(errResponse(404));
      sdkClient.getApplication.mockResolvedValue(errResponse(404));
      sdkClient.getToolset.mockResolvedValue(errResponse(404));
      await expect(
        service.getDeploymentDetails('user1', 'unknown-id', 'token'),
      ).rejects.toThrow(NotFoundException);
      expect(sdkClient.getModel).toHaveBeenCalledOnce();
      expect(sdkClient.getApplication).toHaveBeenCalledOnce();
      expect(sdkClient.getToolset).toHaveBeenCalledOnce();
    });

    it('falls back to getApplication when an unprefixed id 404s on getModel', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(errResponse(404));
      sdkClient.getApplication.mockResolvedValue(
        okResponse({ id: 'root-app', owner: 'someone' }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'root-app',
        'token',
      );

      expect(result).toEqual({
        id: 'root-app',
        type: 'application',
        applicationDetails: expect.objectContaining({ owner: 'someone' }),
      });
      expect(sdkClient.getToolset).not.toHaveBeenCalled();
    });

    it('falls back to getToolset when an unprefixed id 404s on both getModel and getApplication', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(errResponse(404));
      sdkClient.getApplication.mockResolvedValue(errResponse(404));
      sdkClient.getToolset.mockResolvedValue(
        okResponse({ id: 'OauthToolset-copy', owner: 'someone' }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'OauthToolset-copy',
        'token',
      );

      expect(result).toEqual({
        id: 'OauthToolset-copy',
        type: 'toolset',
        toolsetDetails: expect.objectContaining({ owner: 'someone' }),
      });
    });

    it('throws NotFoundException instead of a TypeError when getModel resolves no error but no body', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(okResponse(undefined));
      sdkClient.getApplication.mockResolvedValue(errResponse(404));
      sdkClient.getToolset.mockResolvedValue(errResponse(404));

      await expect(
        service.getDeploymentDetails('user1', 'OauthToolset-copy', 'token'),
      ).rejects.toThrow(NotFoundException);
    });

    it('returns cached value without calling the upstream detail SDK method', async () => {
      const cachedDetails = { id: 'gpt-4o', type: 'model' as const };
      const { service, sdkClient, cacheManager } = makeService();
      cacheManager.get.mockImplementation((key: string) =>
        Promise.resolve(
          key === 'deployments:details:user1:gpt-4o'
            ? cachedDetails
            : undefined,
        ),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'gpt-4o',
        'token',
      );

      expect(result).toEqual(cachedDetails);
      expect(sdkClient.getModel).not.toHaveBeenCalled();
    });

    it('stores the mapped result in cache with a 60 s TTL', async () => {
      const { service, sdkClient, cacheManager } = makeService();
      sdkClient.getModel.mockResolvedValue(okResponse({ id: 'gpt-4o' }));

      await service.getDeploymentDetails('user1', 'gpt-4o', 'token');

      expect(cacheManager.set).toHaveBeenCalledWith(
        'deployments:details:user1:gpt-4o',
        expect.objectContaining({ id: 'gpt-4o', type: 'model' }),
        60 * 1000,
      );
    });

    it('joins an in-flight request instead of firing a second upstream call for concurrent requests', async () => {
      const { service, sdkClient } = makeService();
      let resolveModel: (value: unknown) => void = () => undefined;
      sdkClient.getModel.mockReturnValue(
        new Promise((resolve) => {
          resolveModel = resolve;
        }),
      );

      const first = service.getDeploymentDetails('user1', 'gpt-4o', 'token');
      const second = service.getDeploymentDetails('user1', 'gpt-4o', 'token');

      resolveModel(okResponse({ id: 'gpt-4o' }));
      const [firstResult, secondResult] = await Promise.all([first, second]);

      expect(sdkClient.getModel).toHaveBeenCalledOnce();
      expect(firstResult).toEqual(secondResult);
    });

    it('throws BadGatewayException when the detail upstream call returns 5xx', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(errResponse(502));
      await expect(
        service.getDeploymentDetails('user1', 'gpt-4o', 'token'),
      ).rejects.toThrow(BadGatewayException);
    });

    it('throws ServiceUnavailableException when the detail upstream call is unreachable', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockRejectedValue(new TypeError('fetch failed'));
      await expect(
        service.getDeploymentDetails('user1', 'gpt-4o', 'token'),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('does not cache a fetch that was invalidated (e.g. by a logout) while still in flight', async () => {
      const { service, sdkClient, cacheManager } = makeService();
      let resolveToolset: (value: unknown) => void = () => undefined;
      sdkClient.getToolset.mockReturnValue(
        new Promise((resolve) => {
          resolveToolset = resolve;
        }),
      );
      sdkClient.getToolSetTools.mockResolvedValue(okResponse({ tools: [] }));

      /* Details fetch starts (e.g. panel opened) but DIAL Core hasn't replied yet. */
      const staleRequest = service.getDeploymentDetails(
        'user1',
        'toolsets/search-tool',
        'token',
      );
      await vi.waitFor(() =>
        expect(sdkClient.getToolset).toHaveBeenCalledOnce(),
      );

      /* Logout completes and invalidates the (not-yet-populated) cache entry. */
      await service.invalidateDetailsCache('user1', 'toolsets/search-tool');

      /* The post-logout refetch must not join the stale in-flight promise. */
      sdkClient.getToolset.mockResolvedValueOnce(
        okResponse({
          id: 'toolsets/search-tool',
          auth_settings: { user_level_auth_status: 'SIGNED_OUT' },
        }),
      );
      const freshRequest = service.getDeploymentDetails(
        'user1',
        'toolsets/search-tool',
        'token',
      );

      /* The stale upstream call finally resolves with the pre-logout state. */
      resolveToolset(
        okResponse({
          id: 'toolsets/search-tool',
          auth_settings: { user_level_auth_status: 'SIGNED_IN' },
        }),
      );

      const [staleResult, freshResult] = await Promise.all([
        staleRequest,
        freshRequest,
      ]);

      expect(
        staleResult.toolsetDetails?.authSettings?.userLevelAuthStatus,
      ).toBe('SIGNED_IN');
      expect(
        freshResult.toolsetDetails?.authSettings?.userLevelAuthStatus,
      ).toBe('SIGNED_OUT');
      expect(sdkClient.getToolset).toHaveBeenCalledTimes(2);

      const cached = await cacheManager.get(
        'deployments:details:user1:toolsets/search-tool',
      );
      expect(cached).toEqual(freshResult);
    });
  });

  describe('getDeploymentInterfaces', () => {
    it('returns the deployment interfaces and caches them under their own key', async () => {
      const { service, sdkClient, cacheManager } = makeService();
      sdkClient.getDeploymentInfo.mockResolvedValue(
        okResponse({
          id: 'gpt-4.1-nano',
          interfaces: ['chat', 'openaiResponses'],
        }),
      );

      const first = await service.getDeploymentInterfaces(
        'user1',
        'gpt-4.1-nano',
        'token',
      );
      const second = await service.getDeploymentInterfaces(
        'user1',
        'gpt-4.1-nano',
        'token',
      );

      expect(first).toEqual(['chat', 'openaiResponses']);
      expect(second).toEqual(['chat', 'openaiResponses']);
      expect(sdkClient.getDeploymentInfo).toHaveBeenCalledTimes(1);
      expect(sdkClient.getDeploymentInfo).toHaveBeenCalledWith('gpt-4.1-nano', {
        headers: { Authorization: 'Bearer token' },
      });
      expect(cacheManager.set).toHaveBeenCalledWith(
        'deployments:interfaces:user1:gpt-4.1-nano',
        ['chat', 'openaiResponses'],
        60 * 1000,
      );
    });

    it('is invalidated together with the deployment details', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentInfo.mockResolvedValue(
        okResponse({ interfaces: ['openaiResponses'] }),
      );

      await service.getDeploymentInterfaces('user1', 'gpt-4.1-nano', 'token');
      await service.invalidateDetailsCache('user1', 'gpt-4.1-nano');
      await service.getDeploymentInterfaces('user1', 'gpt-4.1-nano', 'token');

      expect(sdkClient.getDeploymentInfo).toHaveBeenCalledTimes(2);
    });

    it('resolves an error answer to no interfaces without caching it', async () => {
      const { service, sdkClient, cacheManager } = makeService();
      sdkClient.getDeploymentInfo.mockResolvedValue(errResponse(503));

      await expect(
        service.getDeploymentInterfaces('user1', 'gpt-4.1-nano', 'token'),
      ).resolves.toEqual([]);
      expect(cacheManager.set).not.toHaveBeenCalled();
    });

    it('resolves a transport failure to no interfaces', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentInfo.mockRejectedValue(
        new TypeError('fetch failed'),
      );

      await expect(
        service.getDeploymentInterfaces('user1', 'gpt-4.1-nano', 'token'),
      ).resolves.toEqual([]);
    });
  });
});
