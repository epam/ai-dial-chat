import type {
  CatalogItemApiDetails,
  CodeSnippet,
  EndpointOption,
} from '@epam/ai-dial-catalog';
import { CodeLanguage } from '@epam/ai-dial-catalog';
import { safeDecodeURIComponent } from '../shared/string-utils';
import {
  isDeploymentCustomRouteMethod,
  isSafeCustomRoutePath,
} from './custom-route';
import { DeploymentCustomRouteMethod } from './entity-details';

const trimTrailingSlash = (baseUrl: string): string =>
  baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;

/*
 * `id` may already be percent-encoded (deployment ids can carry spaces and
 * other reserved characters), so each path segment is decoded first to avoid
 * double-encoding it; `/` stays a literal separator rather than becoming
 * `%2F`.
 */
const encodeDeploymentPath = (id: string): string =>
  id
    .split('/')
    .map((segment) => encodeURIComponent(safeDecodeURIComponent(segment)))
    .join('/');

/** Decodes a deployment id per path segment for display, e.g. in the Connect tab's "Model ID" row — `applications/public/qa%202.0` reads as `applications/public/qa 2.0`. */
const decodeDeploymentPathForDisplay = (id: string): string =>
  id.split('/').map(safeDecodeURIComponent).join('/');

/** Builds the OpenAI-compatible Chat Completions endpoint URL for a deployment. */
export const buildChatCompletionsUrl = (baseUrl: string, id: string): string =>
  `${trimTrailingSlash(baseUrl)}/openai/deployments/${encodeDeploymentPath(id)}/chat/completions`;

/** Builds the Responses API endpoint URL for a deployment. */
export const buildResponsesUrl = (baseUrl: string): string =>
  `${trimTrailingSlash(baseUrl)}/openai/v1/responses`;

/** Builds the Anthropic Messages endpoint URL. */
export const buildAnthropicMessagesUrl = (baseUrl: string): string =>
  `${trimTrailingSlash(baseUrl)}/anthropic/v1/messages`;

type HttpCustomRouteMethod = Exclude<
  DeploymentCustomRouteMethod,
  DeploymentCustomRouteMethod.WebSocket
>;

const quoteShellArgument = (value: string): string =>
  "'" + value.replaceAll("'", "'\\''") + "'";

/*
 * Builds a cURL example with the DIAL `Api-Key` placeholder. The body is
 * JSON-serialised and every argument is shell-quoted, so a deployment id with
 * quotes, apostrophes or `$(...)` still yields one inert argument. Without a
 * body there is no `Content-Type` header and no `-d`.
 */
const buildCurlSnippet = (
  url: string,
  body: Record<string, unknown> | undefined,
  extraHeaders: readonly string[] = [],
  /* Emitted unquoted, so only a known HTTP method may reach the shell. */
  method: HttpCustomRouteMethod = DeploymentCustomRouteMethod.Post,
): CodeSnippet => {
  const args = [
    ...(body != null ? ["-H 'Content-Type: application/json'"] : []),
    "-H 'Api-Key: <key>'",
    ...extraHeaders.map((header) => `-H ${quoteShellArgument(header)}`),
    ...(body != null ? [`-d ${quoteShellArgument(JSON.stringify(body))}`] : []),
  ];
  return {
    language: CodeLanguage.Curl,
    code: [
      `curl -X ${method} ${quoteShellArgument(url)}`,
      ...args.map((arg) => `  ${arg}`),
    ].join(' \\\n'),
  };
};

/** Display labels for a deployment's generation APIs. */
export interface DeploymentConnectLabels {
  /** Chat Completions option. Defaults to 'Chat Completions'. */
  chatCompletions: string;
  /** Responses option. Defaults to 'Responses'. */
  responses: string;
  /** Anthropic Messages option. Defaults to 'Anthropic Messages'. */
  anthropicMessages: string;
}

/** English generation API option labels. */
export const DEFAULT_DEPLOYMENT_CONNECT_LABELS: DeploymentConnectLabels = {
  chatCompletions: 'Chat Completions',
  responses: 'Responses',
  anthropicMessages: 'Anthropic Messages',
};

/** Which generation APIs a deployment reports supporting. */
export interface DeploymentGenerationApiSupport {
  /** Whether Chat Completions is supported. */
  hasChatCompletion?: boolean;
  /** Whether Responses is supported. */
  hasResponsesApi?: boolean;
  /** Whether Anthropic Messages is supported. */
  hasAnthropicMessages?: boolean;
}

/** A model's custom route, with its name already resolved to a display label. */
export interface DeploymentCustomRoute {
  /** Label shown in the endpoint selector. */
  label: string;
  /** HTTP method, or `WEBSOCKET` for a WebSocket connection. */
  method: DeploymentCustomRouteMethod;
  /** Path relative to the DIAL Core base; may carry a query. */
  path: string;
  /** Example JSON request body the cURL snippet of a `POST`, `PUT` or `PATCH` route sends. */
  requestExample?: Record<string, unknown>;
}

const BODY_METHODS = new Set<string>([
  DeploymentCustomRouteMethod.Post,
  DeploymentCustomRouteMethod.Put,
  DeploymentCustomRouteMethod.Patch,
]);

/* `ws:`/`wss:` for a WebSocket route; `undefined` when the path could leave the Core host. */
const buildCustomRouteUrl = (
  baseUrl: string,
  { method, path }: Pick<DeploymentCustomRoute, 'method' | 'path'>,
): string | undefined => {
  if (!isSafeCustomRoutePath(path)) return undefined;
  const base = trimTrailingSlash(baseUrl);
  if (method !== DeploymentCustomRouteMethod.WebSocket) return `${base}${path}`;
  const wsBase = base.replace(
    /^http(s?):/i,
    (_scheme, secure: string) => `ws${secure.toLowerCase()}:`,
  );
  return `${wsBase}${path}`;
};

const buildCustomRouteEndpoint = (
  baseUrl: string,
  route: DeploymentCustomRoute,
): EndpointOption | undefined => {
  if (!isDeploymentCustomRouteMethod(route.method)) return undefined;
  const url = buildCustomRouteUrl(baseUrl, route);
  if (url == null) return undefined;
  if (route.method === DeploymentCustomRouteMethod.WebSocket) {
    return { label: route.label, url, snippets: [] };
  }
  const body = BODY_METHODS.has(route.method)
    ? route.requestExample
    : undefined;
  return {
    label: route.label,
    url,
    snippets: [buildCurlSnippet(url, body, [], route.method)],
  };
};

/** Returns Connect endpoint entries for the generation APIs a deployment supports, followed by its custom routes. */
export const buildDeploymentConnectApi = (
  baseUrl: string,
  id: string,
  {
    hasChatCompletion,
    hasResponsesApi,
    hasAnthropicMessages,
  }: DeploymentGenerationApiSupport,
  labels?: Partial<DeploymentConnectLabels>,
  customRoutes: readonly DeploymentCustomRoute[] = [],
): CatalogItemApiDetails | undefined => {
  const endpoints: EndpointOption[] = [];
  const texts = { ...DEFAULT_DEPLOYMENT_CONNECT_LABELS, ...labels };

  if (hasChatCompletion) {
    const url = buildChatCompletionsUrl(baseUrl, id);
    endpoints.push({
      label: texts.chatCompletions,
      url,
      snippets: [
        buildCurlSnippet(`${url}?api-version=<api-version>`, {
          messages: [{ role: 'user', content: 'Hello' }],
        }),
      ],
    });
  }

  if (hasResponsesApi) {
    const url = buildResponsesUrl(baseUrl);
    endpoints.push({
      label: texts.responses,
      url,
      snippets: [buildCurlSnippet(url, { model: id, input: 'Hello' })],
    });
  }

  if (hasAnthropicMessages) {
    const url = buildAnthropicMessagesUrl(baseUrl);
    endpoints.push({
      label: texts.anthropicMessages,
      url,
      snippets: [
        buildCurlSnippet(
          url,
          {
            model: id,
            max_tokens: 128,
            messages: [{ role: 'user', content: 'Hello' }],
          },
          ['anthropic-version: 2023-06-01'],
        ),
      ],
    });
  }

  for (const route of customRoutes) {
    const endpoint = buildCustomRouteEndpoint(baseUrl, route);
    if (endpoint != null) endpoints.push(endpoint);
  }

  if (endpoints.length === 0) return undefined;

  return {
    resource: { modelId: decodeDeploymentPathForDisplay(id) },
    endpoints,
  };
};
