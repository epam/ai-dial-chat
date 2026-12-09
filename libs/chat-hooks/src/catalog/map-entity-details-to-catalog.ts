import { mimeTypesToExtensionLabels } from '@epam/ai-dial-attachment-input';
import type {
  CatalogItemApiDetails,
  CatalogItemCredentials,
  CatalogItemPricing,
  CatalogItemTabData,
  CatalogItemTools,
  OverviewSection,
} from '@epam/ai-dial-catalog';
import {
  CatalogPricingUnit,
  CredentialStatus,
  ToolsetAuthenticationType,
} from '@epam/ai-dial-catalog';
import type {
  DeploymentDetailsDto,
  DeploymentFeaturesDetailsDto,
  ModelCatalogPropertiesDto,
  ModelCustomRouteDto,
} from '@epam/ai-dial-chat-api-client';
import { formatUnitPrice } from '@epam/ai-dial-chat-shared';
import { isPublicToolsetId } from '../oauth/toolset-id';
import { formatCalendarDate } from '../shared/formatting';
import { canRepairToolset } from './catalog-derivations';
import { isDeploymentCustomRouteMethod } from './custom-route';
import {
  AuthenticationType,
  type AgentEntityDetails,
  type EntitySpecificDetails,
  type ModelCustomRoute,
  type ModelEntityDetails,
  type ModelPricing,
  type ToolsetAuthStatusDetails,
  type ToolsetEntityDetails,
  type ToolsetSpecification,
} from './entity-details';

const formatTokens = (n: number): string => {
  if (n >= 1_000_000) return `${n / 1_000_000}M tokens`;
  if (n >= 1_000) return `${n / 1_000}K tokens`;
  return `${n} tokens`;
};

const formatCatalogDate = (date: string): string => {
  const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (dateParts == null) return date;

  const [, year, month, day] = dateParts;
  const yearNumber = Number(year);
  const monthIndex = Number(month) - 1;
  const dayNumber = Number(day);
  const localDate = new Date(yearNumber, monthIndex, dayNumber);

  if (
    localDate.getFullYear() !== yearNumber ||
    localDate.getMonth() !== monthIndex ||
    localDate.getDate() !== dayNumber
  ) {
    return date;
  }

  return formatCalendarDate(localDate.getTime());
};

const PRICING_UNIT_KEY = 'unit';

/**
 * Overview section titles and spec labels rendered by
 * `mapEntityDetailsToCatalogDetails`. Hosts pass translated strings; every
 * field defaults to the English text in {@link DEFAULT_ENTITY_DETAILS_LABELS}.
 */
export interface EntityDetailsLabels {
  /** Default: `'Capabilities'`. */
  capabilitiesTitle: string;
  /** Default: `'Specification'`. */
  specificationTitle: string;
  /** Default: `'Configuration'`. */
  configurationTitle: string;
  /** Default: `'Tools'`. */
  tools: string;
  /** Default: `'Parallel tool calls'`. */
  parallelToolCalls: string;
  /** Default: `'Reasoning efforts'`. */
  reasoningEfforts: string;
  /** Default: `'Skills'`. */
  skills: string;
  /** Default: `'Provider'`. */
  provider: string;
  /** Default: `'Vendor'`. */
  vendor: string;
  /** Default: `'License'`. */
  license: string;
  /** Default: `'Knowledge cutoff date'`. */
  knowledgeCutoffDate: string;
  /** Default: `'Parameters'`. */
  parameters: string;
  /** Default: `'Hosted by'`. */
  hostedBy: string;
  /** Default: `'Release date'`. */
  releaseDate: string;
  /** Default: `'Deprecation date'`. */
  deprecationDate: string;
  /** Default: `'End of service'`. */
  endOfService: string;
  /** Default: `'Context window'`. */
  contextWindow: string;
  /** Default: `'Max output tokens'`. */
  maxOutputTokens: string;
  /** Default: `'Input modalities'`. */
  inputModalities: string;
  /** Default: `'Input attachments'`. */
  inputAttachments: string;
  /** Default: `'Routes'`. */
  routes: string;
  /** Default: `'Configuration schema'`. */
  configurationSchema: string;
  /** Default: `'Authentication'`. */
  authentication: string;
  /** Default: `'Authorization endpoint'`. */
  authorizationEndpoint: string;
  /** Default: `'Token endpoint'`. */
  tokenEndpoint: string;
  /** Default: `'OAuth scopes'`. */
  oauthScopes: string;
}

/** The English Overview labels `mapEntityDetailsToCatalogDetails` uses when a host passes none. */
export const DEFAULT_ENTITY_DETAILS_LABELS: EntityDetailsLabels = {
  capabilitiesTitle: 'Capabilities',
  specificationTitle: 'Specification',
  configurationTitle: 'Configuration',
  tools: 'Tools',
  parallelToolCalls: 'Parallel tool calls',
  reasoningEfforts: 'Reasoning efforts',
  skills: 'Skills',
  provider: 'Provider',
  vendor: 'Vendor',
  license: 'License',
  knowledgeCutoffDate: 'Knowledge cutoff date',
  parameters: 'Parameters',
  hostedBy: 'Hosted by',
  releaseDate: 'Release date',
  deprecationDate: 'Deprecation date',
  endOfService: 'End of service',
  contextWindow: 'Context window',
  maxOutputTokens: 'Max output tokens',
  inputModalities: 'Input modalities',
  inputAttachments: 'Input attachments',
  routes: 'Routes',
  configurationSchema: 'Configuration schema',
  authentication: 'Authentication',
  authorizationEndpoint: 'Authorization endpoint',
  tokenEndpoint: 'Token endpoint',
  oauthScopes: 'OAuth scopes',
};

const mapModelDetails = (
  data: ModelEntityDetails,
  labels: EntityDetailsLabels,
): CatalogItemTabData => {
  const sections: OverviewSection[] = [];

  if (data.capabilities != null) {
    const { capabilities: c } = data;
    const specs: OverviewSection['specs'] = [];

    if (c.hasTools != null)
      specs.push({ label: labels.tools, value: c.hasTools });
    if (c.hasParallelToolCalls != null)
      specs.push({
        label: labels.parallelToolCalls,
        value: c.hasParallelToolCalls,
      });
    if (c.reasoningEfforts?.length)
      specs.push({
        label: labels.reasoningEfforts,
        value: c.reasoningEfforts.join(' · '),
      });
    if (c.hasSkills != null)
      specs.push({ label: labels.skills, value: c.hasSkills });

    if (specs.length > 0)
      sections.push({ title: labels.capabilitiesTitle, specs });
  }

  if (data.specification != null) {
    const { specification: s } = data;
    const specs: OverviewSection['specs'] = [];

    if (s.provider != null)
      specs.push({ label: labels.provider, value: s.provider });
    if (s.vendor != null) specs.push({ label: labels.vendor, value: s.vendor });
    if (s.license != null)
      specs.push({ label: labels.license, value: s.license });
    if (s.knowledgeCutoffDate != null)
      specs.push({
        label: labels.knowledgeCutoffDate,
        value: formatCatalogDate(s.knowledgeCutoffDate),
      });
    if (s.parameters != null)
      specs.push({ label: labels.parameters, value: s.parameters });
    if (s.hostedBy != null)
      specs.push({ label: labels.hostedBy, value: s.hostedBy });
    if (s.createdAt != null)
      specs.push({
        label: labels.releaseDate,
        value: formatCalendarDate(s.createdAt),
      });
    if (s.deprecationDate != null)
      specs.push({
        label: labels.deprecationDate,
        value: formatCatalogDate(s.deprecationDate),
      });
    if (s.endOfService != null)
      specs.push({
        label: labels.endOfService,
        value: formatCatalogDate(s.endOfService),
      });
    if (s.contextWindowTokens != null)
      specs.push({
        label: labels.contextWindow,
        value: formatTokens(s.contextWindowTokens),
      });
    if (s.maxOutputTokens != null)
      specs.push({
        label: labels.maxOutputTokens,
        value: formatTokens(s.maxOutputTokens),
      });
    if (s.inputTypes?.length)
      specs.push({
        label: labels.inputModalities,
        value: mimeTypesToExtensionLabels(s.inputTypes),
      });

    if (specs.length > 0)
      sections.push({ title: labels.specificationTitle, specs });
  }

  const pricing = mapModelPricing(data.pricing);
  const api = mapModelApi(data);

  return {
    overview: sections.length > 0 ? { sections } : undefined,
    pricing,
    api,
  };
};

/*
 * DIAL Core names its price keys after the completion request/response
 * (`prompt`/`completion`), so the well-known ones keep the catalog wording and
 * a fixed display order; any other key a deployment reports is humanized
 * (`cache_read` → `Cache read`) and listed after them.
 */
const PRICING_KEY_LABELS: Record<string, string> = {
  prompt: 'Input tokens',
  completion: 'Output tokens',
  cache_read: 'Cached input',
  cacheRead: 'Cached input',
  cache_write: 'Cached write',
  cacheWrite: 'Cached write',
};

/* A per-character deployment names its input/output rows after characters. */
const CHARACTER_PRICING_KEY_LABELS: Record<string, string> = {
  prompt: 'Input characters',
  completion: 'Output characters',
};

const CHARACTER_PRICING_UNIT = 'char_without_whitespace';

const PRICING_KEY_ORDER = [
  'prompt',
  'completion',
  'cache_read',
  'cacheRead',
  'cache_write',
  'cacheWrite',
];

const getPricingKeyRank = (key: string): number => {
  const index = PRICING_KEY_ORDER.indexOf(key);
  return index === -1 ? PRICING_KEY_ORDER.length : index;
};

const formatPricingKeyLabel = (
  key: string,
  unit: CatalogPricingUnit,
): string => {
  const knownLabel =
    (unit === CatalogPricingUnit.Character
      ? CHARACTER_PRICING_KEY_LABELS[key]
      : undefined) ?? PRICING_KEY_LABELS[key];
  if (knownLabel != null) return knownLabel;

  const words = key
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  if (words === '') return key;

  return ` ${words.charAt(0).toUpperCase()}${words.slice(1)}`;
};

const mapModelPricing = (
  pricing: ModelPricing | undefined,
): CatalogItemPricing | undefined => {
  if (pricing == null) return undefined;

  const unit =
    pricing.unit?.toLowerCase() === CHARACTER_PRICING_UNIT
      ? CatalogPricingUnit.Character
      : CatalogPricingUnit.Token;

  const prices = [...(pricing.prices ?? [])]
    .sort((a, b) => getPricingKeyRank(a.key) - getPricingKeyRank(b.key))
    .map(({ key, price, condition }) => {
      const label = formatPricingKeyLabel(key, unit);
      return {
        label: condition != null ? `${label} (${condition})` : label,
        price,
      };
    });

  if (prices.length === 0) return undefined;
  return unit === CatalogPricingUnit.Character ? { prices, unit } : { prices };
};

const mapModelApi = (
  data: ModelEntityDetails,
): CatalogItemApiDetails | undefined => {
  const { api } = data;
  if (api?.modelId == null) return undefined;

  return { resource: { modelId: api.modelId } };
};

const mapAgentDetails = (
  data: AgentEntityDetails,
  labels: EntityDetailsLabels,
): CatalogItemTabData => {
  const sections: OverviewSection[] = [];

  if (data.specification != null) {
    const { specification: s } = data;
    const specs: OverviewSection['specs'] = [];

    if (s.vendor != null) specs.push({ label: labels.vendor, value: s.vendor });
    if (s.license != null)
      specs.push({ label: labels.license, value: s.license });
    if (s.knowledgeCutoffDate != null)
      specs.push({
        label: labels.knowledgeCutoffDate,
        value: formatCatalogDate(s.knowledgeCutoffDate),
      });
    if (s.parameters != null)
      specs.push({ label: labels.parameters, value: s.parameters });
    if (s.hostedBy != null)
      specs.push({ label: labels.hostedBy, value: s.hostedBy });
    if (s.createdAt != null)
      specs.push({
        label: labels.releaseDate,
        value: formatCalendarDate(s.createdAt),
      });
    if (s.routes?.length)
      specs.push({ label: labels.routes, value: s.routes.join(' · ') });

    if (specs.length > 0)
      sections.push({ title: labels.specificationTitle, specs });
  }

  if (data.capabilities != null) {
    const { capabilities: c } = data;
    const specs: OverviewSection['specs'] = [];

    if (c.hasTools != null)
      specs.push({ label: labels.tools, value: c.hasTools });
    if (c.hasParallelToolCalls != null)
      specs.push({
        label: labels.parallelToolCalls,
        value: c.hasParallelToolCalls,
      });
    if (c.hasConfiguration != null)
      specs.push({
        label: labels.configurationSchema,
        value: c.hasConfiguration,
      });
    if (c.hasSkills != null)
      specs.push({ label: labels.skills, value: c.hasSkills });

    if (specs.length > 0)
      sections.push({ title: labels.capabilitiesTitle, specs });
  }

  if (data.configuration != null) {
    const { configuration: c } = data;
    const specs: OverviewSection['specs'] = [];

    if (c.inputAttachmentTypes?.length)
      specs.push({
        label: labels.inputAttachments,
        value: mimeTypesToExtensionLabels(c.inputAttachmentTypes),
      });

    if (specs.length > 0)
      sections.push({ title: labels.configurationTitle, specs });
  }

  return { overview: sections.length > 0 ? { sections } : undefined };
};

const TOOLSET_AUTHENTICATION_TYPE_MAP: Partial<
  Record<AuthenticationType, ToolsetAuthenticationType>
> = {
  [AuthenticationType.None]: ToolsetAuthenticationType.None,
  [AuthenticationType.ApiKey]: ToolsetAuthenticationType.ApiKey,
  [AuthenticationType.OAuth]: ToolsetAuthenticationType.OAuth,
};

const TOOLSET_AUTH_STATUS_MAP: Record<string, CredentialStatus> = {
  SIGNED_IN: CredentialStatus.SignedIn,
  SIGNED_OUT: CredentialStatus.SignedOut,
  FAILED: CredentialStatus.Failed,
};

/** The current user's relation to a toolset, which the details response does not carry. */
export interface ToolsetCredentialsOwnership {
  /** Whether the current user owns the toolset. */
  isMy: boolean;
  /** Whether the toolset is shared with the current user with write access. */
  hasSharedWriteAccess: boolean;
  /** Whether the host lets the current user edit this public toolset in place, e.g. through a writing role in its org unit. */
  canEditPublic: boolean;
}

/**
 * Maps a toolset's specification into the lib's credential-status shape,
 * for refreshing the details panel after login/logout. Includes both
 * `USER` and `GLOBAL` status, whether the toolset is public, whether the
 * current user (if an admin) may manage both levels, and — when `ownership`
 * is given — whether the user may repair it.
 */
export const mapToolsetCredentials = (
  toolsetId: string,
  data: ToolsetEntityDetails,
  isAdmin: boolean,
  ownership?: ToolsetCredentialsOwnership,
): CatalogItemCredentials | undefined => {
  const authenticationType =
    TOOLSET_AUTHENTICATION_TYPE_MAP[
      data.specification?.authentication ?? AuthenticationType.None
    ];
  if (authenticationType == null) return undefined;

  const authStatus = data.specification?.authStatus;
  const { userLevel, global } = authStatus ?? {};
  const isPublic = isPublicToolsetId(toolsetId);
  const userStatus = userLevel ? TOOLSET_AUTH_STATUS_MAP[userLevel] : undefined;
  const globalStatus = global ? TOOLSET_AUTH_STATUS_MAP[global] : undefined;
  const isRepairable =
    ownership != null &&
    canRepairToolset({
      authenticationType,
      isDynamicallyRegistered: authStatus?.dynamicallyRegistered,
      isAdmin,
      isPublic,
      canEditPublic: ownership.canEditPublic,
      isMy: ownership.isMy,
      hasSharedWriteAccess: ownership.hasSharedWriteAccess,
      isSignedIn:
        userStatus === CredentialStatus.SignedIn ||
        globalStatus === CredentialStatus.SignedIn,
      isGlobalSignedIn: globalStatus === CredentialStatus.SignedIn,
    });

  return {
    authenticationType,
    userStatus,
    globalStatus,
    isPublic,
    isManageableByAdmin: isAdmin && isPublic,
    apiKeyHeader: authStatus?.apiKeyHeader,
    ...(isRepairable ? { isRepairable } : {}),
  };
};

/*
 * Tool names come from the allow-listed subset when the toolset restricts
 * them, and from every tool the MCP server reports otherwise (an empty or
 * absent allow-list means all tools are permitted). DIAL Core exposes names
 * only — descriptions and input schemas are not part of the details response,
 * so `ToolDefinition` carries just `name`.
 */
const mapToolsetTools = (
  specification: ToolsetSpecification | undefined,
): CatalogItemTools | undefined => {
  const names = specification?.permissions?.length
    ? specification.permissions
    : specification?.allTools;

  if (!names?.length) {
    return undefined;
  }

  return { tools: names.map((name) => ({ name })) };
};

const mapToolsetDetails = (
  data: ToolsetEntityDetails,
  labels: EntityDetailsLabels,
): CatalogItemTabData => {
  const sections: OverviewSection[] = [];

  if (data.specification != null) {
    const { specification: s } = data;
    const specs: OverviewSection['specs'] = [];

    if (s.authentication != null)
      specs.push({ label: labels.authentication, value: s.authentication });
    if (s.vendor != null) specs.push({ label: labels.vendor, value: s.vendor });
    if (s.license != null)
      specs.push({ label: labels.license, value: s.license });
    if (s.knowledgeCutoffDate != null)
      specs.push({
        label: labels.knowledgeCutoffDate,
        value: formatCatalogDate(s.knowledgeCutoffDate),
      });
    if (s.parameters != null)
      specs.push({ label: labels.parameters, value: s.parameters });
    if (s.hostedBy != null)
      specs.push({ label: labels.hostedBy, value: s.hostedBy });
    if (s.createdAt != null)
      specs.push({
        label: labels.releaseDate,
        value: formatCalendarDate(s.createdAt),
      });
    if (s.authStatus?.scopesSupported?.length)
      specs.push({
        label: labels.oauthScopes,
        value: s.authStatus.scopesSupported.join(' · '),
      });
    if (s.authStatus?.authorizationEndpoint != null)
      specs.push({
        label: labels.authorizationEndpoint,
        value: s.authStatus.authorizationEndpoint,
      });
    if (s.authStatus?.tokenEndpoint != null)
      specs.push({
        label: labels.tokenEndpoint,
        value: s.authStatus.tokenEndpoint,
      });

    if (specs.length > 0)
      sections.push({ title: labels.specificationTitle, specs });
  }

  return {
    overview: sections.length > 0 ? { sections } : undefined,
    tools: mapToolsetTools(data.specification),
  };
};

/**
 * Converts a strongly-typed entity domain model into the lib's `CatalogItemTabData` shape.
 * Section titles and spec labels come from `labels`, merged over
 * {@link DEFAULT_ENTITY_DETAILS_LABELS} — the lib cannot import a host's
 * translation keys, so the host passes its translated strings in.
 */
export const mapEntityDetailsToCatalogDetails = (
  details: EntitySpecificDetails,
  labels?: Partial<EntityDetailsLabels>,
): CatalogItemTabData => {
  const resolvedLabels = { ...DEFAULT_ENTITY_DETAILS_LABELS, ...labels };
  switch (details.type) {
    case 'MODEL':
      return mapModelDetails(details.data, resolvedLabels);
    case 'AGENT':
      return mapAgentDetails(details.data, resolvedLabels);
    case 'TOOLSET':
      return mapToolsetDetails(details.data, resolvedLabels);
  }
};

/**
 * Superset of the `has*` capability flags used by `ModelCapabilities`,
 * `AgentCapabilities`, and `ToolsetCapabilities` — all fields on those types
 * are optional, so this can be assigned to any of them directly.
 */
interface DeploymentCapabilities {
  hasTools?: boolean;
  hasMcp?: boolean;
  hasCaching?: boolean;
  hasParallelToolCalls?: boolean;
  hasUrlAttachments?: boolean;
  hasFolderAttachments?: boolean;
  hasSeed?: boolean;
  hasSystemPrompt?: boolean;
  hasResume?: boolean;
  hasConfiguration?: boolean;
  hasChatCompletion?: boolean;
  hasResponsesApi?: boolean;
  hasAnthropicMessages?: boolean;
  hasSkills?: boolean;
  reasoningEfforts?: string[];
}

/**
 * Feature flags are structurally identical across model, application, and
 * toolset detail responses (`DeploymentFeaturesDetailsDto`), so one mapper
 * produces the superset of `has*` capability flags; callers assign the
 * result to whichever entity-specific `*Capabilities` type they need.
 */
const mapFeaturesToCapabilities = (
  features: DeploymentFeaturesDetailsDto | undefined,
): DeploymentCapabilities | undefined => {
  if (features == null) return undefined;

  return {
    hasTools: features.tools,
    hasMcp: features.mcp,
    hasCaching: features.cache,
    hasParallelToolCalls: features.parallelToolCalls,
    hasUrlAttachments: features.urlAttachments,
    hasFolderAttachments: features.folderAttachments,
    hasSeed: features.seed,
    hasSystemPrompt: features.systemPrompt,
    hasResume: features.allowResume,
    hasConfiguration: features.hasConfigurationSchema,
    hasChatCompletion: features.chatCompletion,
    hasResponsesApi: features.responsesApi,
    hasAnthropicMessages: features.anthropicMessages,
    hasSkills: features.skillsSupported,
    reasoningEfforts: features.reasoningEfforts,
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value != null && !Array.isArray(value);

/* DIAL Core's pricing `test` operators, with the one that holds when a test fails. */
const NEGATED_PRICING_OPERATORS: Record<string, string> = {
  '==': '!=',
  '!=': '==',
  '>': '<=',
  '<': '>=',
  '>=': '<',
  '<=': '>',
};

const PRICING_OPERATOR_SYMBOLS: Record<string, string> = {
  '==': '=',
  '!=': '≠',
  '>': '>',
  '<': '<',
  '>=': '≥',
  '<=': '≤',
};

const formatPricingConditionValue = (value: unknown): string => {
  const n = typeof value === 'number' ? value : Number(value);
  if (typeof value === 'boolean' || value === '' || !Number.isFinite(n)) {
    return String(value);
  }
  if (n >= 1_000_000) return `${n / 1_000_000}M`;
  if (n >= 1_000) return `${n / 1_000}K`;
  return String(n);
};

/** A DIAL Core pricing `test`, formatted for both of its branches. */
interface PricingCondition {
  /** Shown on the `ifTrue` branch, e.g. `prompt tokens > 200K`. */
  holds: string;
  /** Shown on the `ifFalse` branch, e.g. `prompt tokens ≤ 200K`. */
  fails: string;
  /** Whether `ifTrue` is the upper tier, so the `ifFalse` tier is listed first. */
  isLowerBound: boolean;
}

const formatPricingCondition = (
  test: unknown,
): PricingCondition | undefined => {
  if (!isRecord(test)) return undefined;

  const { field, operator, value } = test;
  if (typeof field !== 'string' || field.trim() === '') return undefined;
  if (typeof operator !== 'string') return undefined;
  const negated = NEGATED_PRICING_OPERATORS[operator];
  if (negated == null) return undefined;

  const subject = field
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
  const formattedValue = formatPricingConditionValue(value);

  return {
    holds: `${subject} ${PRICING_OPERATOR_SYMBOLS[operator]} ${formattedValue}`,
    fails: `${subject} ${PRICING_OPERATOR_SYMBOLS[negated]} ${formattedValue}`,
    isLowerBound: operator === '>' || operator === '>=',
  };
};

/** One leaf of a DIAL Core pricing tree: a per-unit price and the conditions leading to it. */
interface PricingBranch {
  rate: string;
  conditions: string[];
}

/*
 * A DIAL Core price is a per-unit string, `{ rate }`, or a conditional tree
 * `{ test, ifTrue, ifFalse }` whose branches are prices of the same shape —
 * e.g. a higher prompt rate once `promptTokens > 200000`. Every leaf becomes
 * its own branch carrying the conditions on its path, lower tier first.
 */
const flattenPricingRate = (
  value: unknown,
  conditions: string[] = [],
): PricingBranch[] => {
  if (typeof value === 'string') {
    return value.trim() === '' ? [] : [{ rate: value, conditions }];
  }
  if (!isRecord(value)) return [];

  const condition = formatPricingCondition(value.test);
  if (condition == null) return flattenPricingRate(value.rate, conditions);

  const trueBranches = flattenPricingRate(value.ifTrue, [
    ...conditions,
    condition.holds,
  ]);
  const falseBranches = flattenPricingRate(value.ifFalse, [
    ...conditions,
    condition.fails,
  ]);
  return condition.isLowerBound
    ? [...falseBranches, ...trueBranches]
    : [...trueBranches, ...falseBranches];
};

/*
 * DIAL Core reports pricing as an open-ended map, so every key except `unit`
 * — which names the billing unit the other keys are priced in — is surfaced as
 * a price row in the order Core returned it; a conditional price yields one
 * row per tier.
 */
const mapPricingDto = (
  pricing: NonNullable<DeploymentDetailsDto['modelDetails']>['pricing'],
): ModelPricing | undefined => {
  if (pricing == null) return undefined;

  const unit = typeof pricing.unit === 'string' ? pricing.unit : undefined;
  const prices = Object.entries(pricing).flatMap(([key, value]) => {
    if (key === PRICING_UNIT_KEY) return [];

    return flattenPricingRate(value).flatMap(({ rate, conditions }) => {
      const price = formatUnitPrice(rate, unit);
      if (price == null) return [];
      return conditions.length > 0
        ? [{ key, price, condition: conditions.join(', ') }]
        : [{ key, price }];
    });
  });

  return prices.length > 0 ? { prices, unit } : undefined;
};

/* Custom routes are Connect data, so only the Overview strings open a Specification. */
const hasCatalogPropertyStrings = (
  properties: ModelCatalogPropertiesDto | undefined,
): boolean =>
  properties?.vendor != null ||
  properties?.license != null ||
  properties?.knowledgeCutoffDate != null ||
  properties?.parameters != null;

/* The BFF has validated each route; a method this lib does not know is dropped. */
const mapCustomRoutes = (
  routes: ModelCustomRouteDto[] | undefined,
): ModelCustomRoute[] | undefined => {
  const mapped = (routes ?? []).flatMap(
    ({ name, method, path, requestExample }): ModelCustomRoute[] =>
      isDeploymentCustomRouteMethod(method)
        ? [
            {
              name,
              method,
              path,
              ...(requestExample != null && { requestExample }),
            },
          ]
        : [],
  );
  return mapped.length > 0 ? mapped : undefined;
};

const mapModelDetailsDto = (
  dto: DeploymentDetailsDto,
): EntitySpecificDetails => {
  const {
    limits,
    pricing,
    features,
    catalogProperties,
    owner,
    inputAttachmentTypes,
    defaultMaxTokens,
    createdAt,
    provider,
    deprecationDate,
    endOfService,
  } = dto.modelDetails ?? {};

  const hasSpecification =
    limits != null ||
    hasCatalogPropertyStrings(catalogProperties) ||
    owner != null ||
    createdAt != null ||
    provider != null ||
    deprecationDate != null ||
    endOfService != null ||
    (inputAttachmentTypes?.length ?? 0) > 0;

  return {
    type: 'MODEL',
    data: {
      capabilities: mapFeaturesToCapabilities(features),
      specification: hasSpecification
        ? {
            provider,
            vendor: catalogProperties?.vendor,
            license: catalogProperties?.license,
            knowledgeCutoffDate: catalogProperties?.knowledgeCutoffDate,
            parameters: catalogProperties?.parameters,
            contextWindowTokens: limits?.maxTotalTokens,
            maxOutputTokens: limits?.maxCompletionTokens ?? defaultMaxTokens,
            inputTypes: inputAttachmentTypes,
            hostedBy: owner,
            createdAt,
            deprecationDate,
            endOfService,
          }
        : undefined,
      pricing: mapPricingDto(pricing),
      api: { modelId: dto.id },
      customRoutes: mapCustomRoutes(catalogProperties?.customRoutes),
    },
  };
};

const mapApplicationDetailsDto = (
  dto: DeploymentDetailsDto,
): EntitySpecificDetails => {
  const {
    routes,
    owner,
    inputAttachmentTypes,
    features,
    catalogProperties,
    createdAt,
  } = dto.applicationDetails ?? {};

  const hasSpecification =
    catalogProperties != null ||
    owner != null ||
    createdAt != null ||
    (routes?.length ?? 0) > 0;

  return {
    type: 'AGENT',
    data: {
      capabilities: mapFeaturesToCapabilities(features),
      specification: hasSpecification
        ? {
            vendor: catalogProperties?.vendor,
            license: catalogProperties?.license,
            knowledgeCutoffDate: catalogProperties?.knowledgeCutoffDate,
            parameters: catalogProperties?.parameters,
            hostedBy: owner,
            createdAt,
            routes,
          }
        : undefined,
      configuration: inputAttachmentTypes?.length
        ? { inputAttachmentTypes }
        : undefined,
    },
  };
};

const isKnownToolsetAuthType = (
  value: string | undefined,
): value is AuthenticationType =>
  value === AuthenticationType.None ||
  value === AuthenticationType.ApiKey ||
  value === AuthenticationType.OAuth;

const mapToolsetAuthStatus = (
  authSettings: NonNullable<
    DeploymentDetailsDto['toolsetDetails']
  >['authSettings'],
): ToolsetAuthStatusDetails | undefined => {
  if (authSettings == null) return undefined;
  const {
    globalAuthStatus,
    appLevelAuthStatus,
    userLevelAuthStatus,
    scopesSupported,
    authorizationEndpoint,
    tokenEndpoint,
    apiKeyHeader,
    dynamicallyRegistered,
  } = authSettings;

  if (
    globalAuthStatus == null &&
    appLevelAuthStatus == null &&
    userLevelAuthStatus == null &&
    authorizationEndpoint == null &&
    tokenEndpoint == null &&
    apiKeyHeader == null &&
    !scopesSupported?.length
  ) {
    return undefined;
  }

  return {
    global: globalAuthStatus,
    appLevel: appLevelAuthStatus,
    userLevel: userLevelAuthStatus,
    scopesSupported,
    authorizationEndpoint,
    tokenEndpoint,
    apiKeyHeader,
    ...(dynamicallyRegistered != null ? { dynamicallyRegistered } : {}),
  };
};

const mapToolsetDetailsDto = (
  dto: DeploymentDetailsDto,
): EntitySpecificDetails => {
  const toolsetDetails = dto.toolsetDetails;
  const authenticationType = toolsetDetails?.authSettings?.authenticationType;

  return {
    type: 'TOOLSET',
    data: {
      capabilities: mapFeaturesToCapabilities(toolsetDetails?.features),
      specification:
        toolsetDetails != null
          ? {
              authentication: isKnownToolsetAuthType(authenticationType)
                ? authenticationType
                : undefined,
              vendor: toolsetDetails.catalogProperties?.vendor,
              license: toolsetDetails.catalogProperties?.license,
              knowledgeCutoffDate:
                toolsetDetails.catalogProperties?.knowledgeCutoffDate,
              parameters: toolsetDetails.catalogProperties?.parameters,
              permissions: toolsetDetails.allowedTools,
              allTools: toolsetDetails.allToolNames,
              hostedBy: toolsetDetails.owner,
              createdAt: toolsetDetails.createdAt,
              authStatus: mapToolsetAuthStatus(toolsetDetails.authSettings),
            }
          : undefined,
    },
  };
};

/**
 * Converts the backend `DeploymentDetailsDto` (model/application/toolset,
 * fetched by id) into the strongly-typed `EntitySpecificDetails` domain model
 * consumed by `mapEntityDetailsToCatalogDetails`.
 */
export const mapDeploymentDetailsDtoToEntityDetails = (
  dto: DeploymentDetailsDto,
): EntitySpecificDetails => {
  switch (dto.type) {
    case 'model':
      return mapModelDetailsDto(dto);
    case 'application':
      return mapApplicationDetailsDto(dto);
    case 'toolset':
      return mapToolsetDetailsDto(dto);
  }
};
