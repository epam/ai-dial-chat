import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Cache } from 'cache-manager';
import {
  extractDialErrorMessage,
  handleDialFetchError,
  mapDialHttpStatus,
} from '../../common/dial/dial-error.mapper';
import { getBearerAuthHeaders } from '../../common/utils/auth-header';
import { encodeDialResourcePath } from '../../common/utils/encode-dial-path';
import { resolveLocalizedValue } from '../../common/utils/localized-value';
import {
  describeErrorForLog,
  describeUpstreamErrorBodyForLog,
} from '../../common/utils/log-safe';
import { StringUtils } from '../../common/utils/string-utils';
import type { EnvironmentVariables } from '../../config/environment.config';
import { withCachedDialRequest } from '../../dial/cached-dial-request.helper';
import { DialClientService } from '../../dial/dial-client.service';
import type {
  DeploymentLimitsResponseDto,
  UserLimitStatsResponseDto,
} from '../../openapi/openapi-response.dto';
import type { DeploymentConfigurationDto } from '../dto/deployment-configuration.dto';
import type { DeploymentDetailsDto } from '../dto/deployment-details.dto';
import { DeploymentItemType } from '../dto/deployment-item.dto';
import type { DeploymentType } from '../dto/deployment-type';
import {
  getNumber,
  isRecord,
  mapCatalogProperties,
  mapDeclaredInterfaces,
  mapDeploymentFeatures,
  mapToolsetAuthSettings,
  redactApplicationFunctionEnv,
  redactToolsetAuthSettings,
  toAdditionalProperties,
} from '../utils/deployment-mapper.util';
import { mapModelCatalogProperties } from '../utils/model-custom-routes.util';

/**
 * One in-flight `getDeploymentDetails` fetch. `fence` is a fresh object per
 * fetch: the fetch may write the cache only while the key's entry in
 * `pendingDetailsRequests` still carries that same object.
 */
interface PendingDetailsRequest {
  readonly fence: object;
  readonly promise: Promise<DeploymentDetailsDto>;
}

/* The first candidate that is a plain object, or undefined. */
const pickRecord = (
  ...candidates: unknown[]
): Record<string, unknown> | undefined => candidates.find(isRecord);

/* The first candidate that is a string, or undefined. */
const pickString = (...candidates: unknown[]): string | undefined =>
  candidates.find(
    (candidate): candidate is string => typeof candidate === 'string',
  );

@Injectable()
export class DeploymentsDetailsService {
  private readonly logger = new Logger(DeploymentsDetailsService.name);
  /**
   * The current in-flight `getDeploymentDetails` fetch per cache key, so
   * concurrent requests for the same deployment share one upstream call. It is
   * also the only invalidation state: an entry lives until its fetch settles
   * or the key is invalidated, so idle keys keep nothing — see the
   * `deployment-details-api` spec.
   */
  private readonly pendingDetailsRequests = new Map<
    string,
    PendingDetailsRequest
  >();

  constructor(
    private readonly dialClient: DialClientService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    private readonly configService: ConfigService<EnvironmentVariables, true>,
  ) {}

  /**
   * Evicts a user's cached details for one deployment — e.g. right after a
   * toolset login/logout, so the details panel's next `getDeploymentDetails`
   * call re-reads the updated `userLevelAuthStatus` instead of the snapshot
   * cached before the credentials changed. First, before any `await`, drops
   * the key's in-flight request, which fences it: a later caller cannot join
   * it and it cannot write its result (see `deployment-details-api` spec).
   */
  async invalidateDetailsCache(
    userSub: string,
    deployment: string,
  ): Promise<void> {
    const cacheKey = `deployments:details:${userSub}:${deployment}`;
    this.pendingDetailsRequests.delete(cacheKey);
    await this.cacheManager.del(cacheKey);
    await this.cacheManager.del(
      `deployments:interfaces:${userSub}:${deployment}`,
    );
  }

  /**
   * Returns the DIAL Core `interfaces` of one deployment (e.g. `openaiResponses`), read
   * from `GET /v1/deployments/{id}` with the caller's token and cached like the details.
   * Any failure resolves to an empty list, so a lookup problem only makes the deployment
   * look less capable and never fails the calling request.
   * @param userSub - caller's subject, part of the cache key
   * @param deployment - deployment id
   * @param accessToken - caller's bearer token
   */
  async getDeploymentInterfaces(
    userSub: string,
    deployment: string,
    accessToken: string,
  ): Promise<string[]> {
    const cacheKey = `deployments:interfaces:${userSub}:${deployment}`;
    const cached = await this.cacheManager.get<string[]>(cacheKey);
    if (cached) return cached;

    try {
      const result = await this.dialClient.client.getDeploymentInfo(
        encodeDialResourcePath(deployment),
        { headers: getBearerAuthHeaders(accessToken) },
      );
      if (result.error) {
        this.logger.warn(
          `DIAL Core getDeploymentInfo for "${StringUtils.sanitizeForLog(deployment)}" returned ${result.response.status}`,
        );
        return [];
      }
      const raw = (result.data ?? {}) as { interfaces?: unknown };
      const interfaces = Array.isArray(raw.interfaces)
        ? raw.interfaces.filter((i): i is string => typeof i === 'string')
        : [];
      await this.cacheManager.set(cacheKey, interfaces, 60 * 1000);
      return interfaces;
    } catch (err) {
      this.logger.warn(
        `DIAL Core getDeploymentInfo for "${StringUtils.sanitizeForLog(deployment)}" failed: ${err instanceof Error ? err.name : 'unknown error'}`,
      );
      return [];
    }
  }

  async getDeploymentConfiguration(
    name: string,
    userSub: string,
    accessToken: string,
  ): Promise<DeploymentConfigurationDto> {
    const context = `get deployment configuration "${name}"`;
    return withCachedDialRequest({
      cacheManager: this.cacheManager,
      cacheKey: `deployments:configuration:${userSub}:${name}`,
      ttlMs: 60 * 1000,
      context,
      logger: this.logger,
      fetch: async (): Promise<DeploymentConfigurationDto> => {
        const result = await this.dialClient.client.configurationDeployment(
          encodeDialResourcePath(name),
          {
            headers: getBearerAuthHeaders(accessToken),
          },
        );
        this.logger.debug(
          `DIAL Core configurationDeployment for "${name}": ${JSON.stringify(result)}`,
        );
        if (result.error) {
          return mapDialHttpStatus(
            result.response.status,
            context,
            this.logger,
          );
        }
        const raw = result.data ?? {};

        return {
          type: typeof raw['type'] === 'string' ? raw['type'] : undefined,
          title: typeof raw['title'] === 'string' ? raw['title'] : undefined,
          properties: isRecord(raw['properties'])
            ? raw['properties']
            : undefined,
          additionalProperties: toAdditionalProperties(
            raw['additionalProperties'],
          ),
          isChatMessageInputDisabled:
            raw['dial:chatMessageInputDisabled'] === true || undefined,
        };
      },
    });
  }

  async getDeploymentDetails(
    userSub: string,
    deployment: string,
    accessToken: string,
  ): Promise<DeploymentDetailsDto> {
    const cacheKey = `deployments:details:${userSub}:${deployment}`;
    const cached = await this.cacheManager.get<DeploymentDetailsDto>(cacheKey);
    if (cached) {
      this.logger.debug(`Cache hit for deployment details "${deployment}"`);
      return cached;
    }

    const pending = this.pendingDetailsRequests.get(cacheKey);
    if (pending) {
      this.logger.debug(
        `Joining in-flight request for deployment details "${deployment}"`,
      );
      return pending.promise;
    }

    const fence = {};
    const promise = this.fetchDeploymentDetails(
      deployment,
      accessToken,
      cacheKey,
      fence,
    );
    this.pendingDetailsRequests.set(cacheKey, { fence, promise });
    try {
      return await promise;
    } finally {
      /* Only clear this request's own slot — see `deployment-details-api` spec. */
      if (this.isCurrentDetailsRequest(cacheKey, fence)) {
        this.pendingDetailsRequests.delete(cacheKey);
      }
    }
  }

  private isCurrentDetailsRequest(cacheKey: string, fence: object): boolean {
    return this.pendingDetailsRequests.get(cacheKey)?.fence === fence;
  }

  /**
   * Caches a fetch's result only while its fence is still current. If an
   * invalidation lands while the write is in flight, deletes the entry again:
   * cache-manager does not order a concurrent `set` and `del`, and a delete
   * costs at most one cache miss.
   */
  private async cacheFencedDetails(
    cacheKey: string,
    deployment: string,
    fence: object,
    data: DeploymentDetailsDto,
  ): Promise<void> {
    if (!this.isCurrentDetailsRequest(cacheKey, fence)) return;
    await this.cacheManager.set(cacheKey, data, 60 * 1000);
    if (this.isCurrentDetailsRequest(cacheKey, fence)) return;
    try {
      await this.cacheManager.del(cacheKey);
    } catch (err) {
      this.logger.warn(
        `Could not drop fenced cached details for "${StringUtils.sanitizeForLog(deployment)}"; a stale entry may remain until its TTL: ${err instanceof Error ? err.name : 'unknown error'}`,
      );
    }
  }

  /**
   * Resolves type from the id prefix convention already used on the
   * frontend (`toolsets/…`, `applications/…`) instead of calling
   * `listDeployments` — avoids an expensive full-catalog fetch just to
   * classify one id. Ids with neither prefix are ambiguous — root-level
   * applications and root-level toolsets (e.g. a copied toolset without a
   * `toolsets/` prefix) are indistinguishable from a model id by shape
   * alone — so those try `getModel`, then `getApplication`, then
   * `getToolset` in turn, falling through to the next on a 404.
   */
  private async fetchDeploymentDetails(
    deployment: string,
    accessToken: string,
    cacheKey: string,
    fence: object,
  ): Promise<DeploymentDetailsDto> {
    let data: DeploymentDetailsDto;
    try {
      if (deployment.startsWith('toolsets/')) {
        data = await this.buildToolsetDetails(deployment, accessToken);
      } else if (deployment.startsWith('applications/')) {
        data = await this.buildApplicationDetails(deployment, accessToken);
      } else {
        data = await this.buildUnprefixedDeploymentDetails(
          deployment,
          accessToken,
        );
      }
    } catch (err) {
      return handleDialFetchError(
        err,
        `get deployment details "${deployment}"`,
        this.logger,
        0,
      );
    }

    /* Skip a stale write — see `deployment-details-api` spec. */
    await this.cacheFencedDetails(cacheKey, deployment, fence, data);
    return data;
  }

  private async buildUnprefixedDeploymentDetails(
    deployment: string,
    accessToken: string,
  ): Promise<DeploymentDetailsDto> {
    try {
      return await this.buildModelDetails(deployment, accessToken);
    } catch (err) {
      if (!(err instanceof NotFoundException)) throw err;
    }

    try {
      return await this.buildApplicationDetails(deployment, accessToken);
    } catch (err) {
      if (!(err instanceof NotFoundException)) throw err;
    }

    return this.buildToolsetDetails(deployment, accessToken);
  }

  private async buildModelDetails(
    deployment: string,
    accessToken: string,
  ): Promise<DeploymentDetailsDto> {
    const result = await this.dialClient.client.getModel(
      encodeDialResourcePath(deployment),
      {
        headers: getBearerAuthHeaders(accessToken),
      },
    );
    if (result.error) {
      return mapDialHttpStatus(
        result.response.status,
        `get model details "${deployment}"`,
        this.logger,
      );
    }
    if (result.data == null) {
      this.logger.warn(
        `DIAL Core returned no body for get model details "${deployment}"`,
      );
      throw new NotFoundException('Resource not found');
    }
    const raw = result.data;
    this.logger.debug(
      `DIAL Core model details for "${deployment}": ${JSON.stringify(raw)}`,
    );
    const limits = raw.limits;

    const data: DeploymentDetailsDto = {
      id: deployment,
      type: DeploymentItemType.Model,
      modelDetails: {
        capabilities: raw.capabilities
          ? {
              completion: raw.capabilities.completion,
              chatCompletion: raw.capabilities.chat_completion,
              embeddings: raw.capabilities.embeddings,
              fineTune: raw.capabilities.fine_tune,
              inference: raw.capabilities.inference,
              scaleTypes: raw.capabilities.scale_types,
            }
          : undefined,
        lifecycleStatus: raw.lifecycle_status,
        provider: raw.provider,
        deprecationDate: raw.deprecation_date,
        endOfService: raw.end_of_service,
        tokenizerModel: raw.tokenizer_model,
        limits: limits
          ? {
              maxTotalTokens:
                'max_total_tokens' in limits
                  ? limits.max_total_tokens
                  : undefined,
              maxPromptTokens:
                'max_prompt_tokens' in limits
                  ? limits.max_prompt_tokens
                  : undefined,
              maxCompletionTokens:
                'max_completion_tokens' in limits
                  ? limits.max_completion_tokens
                  : undefined,
            }
          : undefined,
        pricing: raw.pricing,
        features: mapDeploymentFeatures(
          raw.features,
          mapDeclaredInterfaces(raw),
        ),
        catalogProperties: mapModelCatalogProperties(raw.catalog_properties),
        owner: raw.owner,
        inputAttachmentTypes: Array.isArray(raw.input_attachment_types)
          ? raw.input_attachment_types
          : undefined,
        defaultMaxTokens: isRecord(raw.defaults)
          ? getNumber(raw.defaults, 'max_tokens')
          : undefined,
        createdAt: raw.created_at,
      },
    };

    this.logger.debug(
      `Model details sent to frontend for "${deployment}": ${JSON.stringify(data)}`,
    );

    return data;
  }

  private async buildApplicationDetails(
    deployment: string,
    accessToken: string,
  ): Promise<DeploymentDetailsDto> {
    const result = await this.dialClient.client.getApplication(
      encodeDialResourcePath(deployment),
      {
        headers: getBearerAuthHeaders(accessToken),
      },
    );
    if (result.error) {
      return mapDialHttpStatus(
        result.response.status,
        `get application details "${deployment}"`,
        this.logger,
      );
    }
    if (result.data == null) {
      this.logger.warn(
        `DIAL Core returned no body for get application details "${deployment}"`,
      );
      throw new NotFoundException('Resource not found');
    }
    const raw = result.data;
    this.logger.debug(
      `DIAL Core application details for "${deployment}": ${JSON.stringify(redactApplicationFunctionEnv(raw))}`,
    );
    const rawRecord = raw as unknown as Record<string, unknown>;

    /* For applications with an `applications/{bucket}/{path}` ID, fetch the
     * full config via getCustomApplication for endpoint and stored properties.
     * getApplication is list-shaped and may omit or return empty properties. */
    let customAppRaw: Record<string, unknown> | undefined;
    const appParts = deployment.startsWith('applications/')
      ? deployment.slice('applications/'.length).split('/')
      : undefined;
    if (appParts && appParts.length >= 2) {
      const bucket = appParts[0];
      const path = encodeDialResourcePath(appParts.slice(1).join('/'));
      const customResult = await this.dialClient.client.getCustomApplication(
        bucket,
        path,
        { headers: getBearerAuthHeaders(accessToken) },
      );
      if (!customResult.error && customResult.data != null) {
        customAppRaw = customResult.data as unknown as Record<string, unknown>;
      }
    }

    const data: DeploymentDetailsDto = {
      id: deployment,
      type: DeploymentItemType.Application,
      applicationDetails: {
        displayName: resolveLocalizedValue(raw.display_name),
        applicationProperties: pickRecord(
          customAppRaw?.application_properties,
          raw.application_properties,
        ),
        /* The Custom App editor's Features textarea reads/writes the
         * top-level DIAL Core `features` JSON (via updateApplication's
         * `features` field) — distinct from application_properties.features,
         * a schema-specific key some applications (e.g. Quick Apps) store as
         * part of their own config. DIAL Core expands stored features with
         * all defaults, so the user may see more keys than they originally
         * entered — this is the most accurate representation available. */
        customAppFeatures: isRecord(customAppRaw?.features)
          ? customAppRaw.features
          : undefined,
        functionRuntime: raw.function?.runtime,
        functionStatus: raw.function?.status,
        routes: raw.routes ? Object.keys(raw.routes) : undefined,
        owner: raw.owner,
        features: mapDeploymentFeatures(
          raw.features,
          mapDeclaredInterfaces(raw),
        ),
        inputAttachmentTypes: Array.isArray(raw.input_attachment_types)
          ? raw.input_attachment_types
          : undefined,
        catalogProperties: mapCatalogProperties(raw.catalog_properties),
        applicationTypeSchemaId: raw.application_type_schema_id,
        endpoint: pickString(customAppRaw?.endpoint, rawRecord.endpoint),
        maxInputAttachments:
          typeof raw.max_input_attachments === 'number'
            ? raw.max_input_attachments
            : undefined,
        createdAt: raw.created_at,
      },
    };

    this.logger.debug(
      `Application details sent to frontend for "${deployment}": ${JSON.stringify(data)}`,
    );

    return data;
  }

  private async buildToolsetDetails(
    deployment: string,
    accessToken: string,
  ): Promise<DeploymentDetailsDto> {
    const result = await this.dialClient.client.getToolset(
      encodeDialResourcePath(deployment),
      {
        headers: getBearerAuthHeaders(accessToken),
      },
    );
    if (result.error) {
      return mapDialHttpStatus(
        result.response.status,
        `get toolset details "${deployment}"`,
        this.logger,
      );
    }
    if (result.data == null) {
      this.logger.warn(
        `DIAL Core returned no body for get toolset details "${deployment}"`,
      );
      throw new NotFoundException('Resource not found');
    }
    const raw = result.data;
    this.logger.debug(
      `DIAL Core toolset details for "${deployment}": ${JSON.stringify(redactToolsetAuthSettings(raw))}`,
    );
    const allToolNames = await this.getAllToolSetToolNames(
      deployment,
      accessToken,
    );

    const data: DeploymentDetailsDto = {
      id: deployment,
      type: DeploymentItemType.Toolset,
      toolsetDetails: {
        transport: raw.transport,
        allowedTools: Array.isArray(raw.allowed_tools)
          ? raw.allowed_tools.filter(
              (tool): tool is string => typeof tool === 'string',
            )
          : undefined,
        allToolNames,
        authSettings: mapToolsetAuthSettings(raw.auth_settings),
        owner: raw.owner,
        features: mapDeploymentFeatures(raw.features),
        catalogProperties: mapCatalogProperties(raw.catalog_properties),
        createdAt: raw.created_at,
      },
    };

    this.logger.debug(
      `Toolset details sent to frontend for "${deployment}": ${JSON.stringify(data)}`,
    );

    return data;
  }

  /**
   * Best-effort: `GET /v1/toolset/{id}/tools` (all tools the MCP server
   * supports, not just the allow-listed subset) is supplementary context for
   * the details view, not required for a valid response — a failure here
   * must not fail the whole `getDeploymentDetails` call.
   */
  private async getAllToolSetToolNames(
    deployment: string,
    accessToken: string,
  ): Promise<string[] | undefined> {
    try {
      const result = await this.dialClient.client.getToolSetTools(
        encodeDialResourcePath(deployment),
        {
          headers: getBearerAuthHeaders(accessToken),
        },
      );
      if (result.error) {
        this.logger.warn(
          `DIAL Core returned ${result.response.status} for getToolSetTools "${deployment}"`,
        );
        return undefined;
      }
      return result.data?.tools
        ?.map((tool) => tool.name)
        .filter((name): name is string => typeof name === 'string');
    } catch (err) {
      this.logger.warn(
        `getToolSetTools "${deployment}" failed: ${describeErrorForLog(err)}`,
      );
      return undefined;
    }
  }

  async getDeploymentLimits(
    deploymentName: string,
    accessToken: string,
  ): Promise<DeploymentLimitsResponseDto> {
    try {
      const result = await this.dialClient.client.getDeploymentLimits(
        encodeDialResourcePath(deploymentName),
        {
          headers: getBearerAuthHeaders(accessToken),
        },
      );
      if (result.error) {
        return mapDialHttpStatus(
          result.response.status,
          `get deployment limits "${deploymentName}"`,
          this.logger,
        );
      }
      return result.data as unknown as DeploymentLimitsResponseDto;
    } catch (err) {
      return handleDialFetchError(
        err,
        `get deployment limits "${deploymentName}"`,
        this.logger,
        0,
      );
    }
  }

  /*
   * Unlike `getDeploymentLimits`, every stat here is scoped to the queried
   * deployment: `*CostStats.used` is its own direct plus aggregated spend, and
   * `*CostStats.total` is DIAL Core's unlimited sentinel, since no
   * per-deployment cost cap exists.
   */
  async getDeploymentUsage(
    deploymentName: string,
    accessToken: string,
  ): Promise<DeploymentLimitsResponseDto> {
    try {
      const result = await this.dialClient.client.getDeploymentUsage(
        encodeDialResourcePath(deploymentName),
        {
          headers: getBearerAuthHeaders(accessToken),
        },
      );
      if (result.error) {
        return mapDialHttpStatus(
          result.response.status,
          `get deployment usage "${deploymentName}"`,
          this.logger,
        );
      }
      return result.data as unknown as DeploymentLimitsResponseDto;
    } catch (err) {
      return handleDialFetchError(
        err,
        `get deployment usage "${deploymentName}"`,
        this.logger,
        0,
      );
    }
  }

  /*
   * The request's deployment kinds, or the configured default when it names
   * none, as `getUserLimits`/`getUserUsage` query params. DIAL Core reads the
   * parameter once and splits it on commas (`LimitController`'s
   * `getParam("deploymentTypes").split(",")`), while the SDK serializes an
   * array as repeated keys — of which Core would read only the first kind. So
   * the kinds are sent pre-joined as one value, which the SDK's array typing
   * cannot express without the cast.
   */
  private buildUserStatsParams(deploymentTypes: DeploymentType[] | undefined) {
    const kinds = deploymentTypes?.length
      ? deploymentTypes
      : this.configService.get('USER_USAGE_DEPLOYMENT_TYPES', { infer: true });
    if (!kinds?.length) return undefined;

    return {
      query: {
        deploymentTypes: [...new Set(kinds)].join(',') as unknown as (
          'model' | 'application'
        )[],
      },
    };
  }

  async getUserLimits(
    accessToken: string,
    deploymentTypes?: DeploymentType[],
  ): Promise<UserLimitStatsResponseDto> {
    this.logger.debug('Fetching user limits from DIAL Core');
    try {
      const result = await this.dialClient.client.getUserLimits({
        headers: getBearerAuthHeaders(accessToken),
        params: this.buildUserStatsParams(deploymentTypes),
      });
      if (result.error) {
        this.logger.debug(
          `DIAL Core get user limits error: status=${result.response.status} body=${describeUpstreamErrorBodyForLog(result.error)}`,
        );
        return mapDialHttpStatus(
          result.response.status,
          'get user limits',
          this.logger,
          result.error,
          extractDialErrorMessage(result.error),
        );
      }
      this.logger.debug(
        `DIAL Core user limits raw response: ${JSON.stringify(result.data)}`,
      );
      return result.data as unknown as UserLimitStatsResponseDto;
    } catch (err) {
      /* mapDialHttpStatus above throws on a non-2xx DIAL Core response, so it
       * lands here too — only a non-HttpException means no response was
       * actually received (network error, timeout, unexpected throw). */
      if (err instanceof HttpException) {
        this.logger.debug(
          `get user limits: re-throwing mapped DIAL Core error: ${describeErrorForLog(err)}`,
        );
      } else {
        this.logger.debug(
          `get user limits threw before a response was received: ${describeErrorForLog(err)}`,
        );
      }
      return handleDialFetchError(err, 'get user limits', this.logger, 0);
    }
  }

  async getUserUsage(
    accessToken: string,
    deploymentTypes?: DeploymentType[],
  ): Promise<UserLimitStatsResponseDto> {
    this.logger.debug('Fetching user usage from DIAL Core');
    try {
      const result = await this.dialClient.client.getUserUsage({
        headers: getBearerAuthHeaders(accessToken),
        params: this.buildUserStatsParams(deploymentTypes),
      });
      if (result.error) {
        this.logger.debug(
          `DIAL Core get user usage error: status=${result.response.status} body=${describeUpstreamErrorBodyForLog(result.error)}`,
        );
        return mapDialHttpStatus(
          result.response.status,
          'get user usage',
          this.logger,
          result.error,
          extractDialErrorMessage(result.error),
        );
      }
      return result.data as unknown as UserLimitStatsResponseDto;
    } catch (err) {
      if (err instanceof HttpException) {
        this.logger.debug(
          `get user usage: re-throwing mapped DIAL Core error: ${describeErrorForLog(err)}`,
        );
      } else {
        this.logger.debug(
          `get user usage threw before a response was received: ${describeErrorForLog(err)}`,
        );
      }
      return handleDialFetchError(err, 'get user usage', this.logger, 0);
    }
  }
}
