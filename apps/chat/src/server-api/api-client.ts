import {
  AppConfigApi,
  ApplicationsApi,
  AuthApi,
  CelebrationsApi,
  ClientChannelApi,
  Configuration,
  ConsentApi,
  ConversationsApi,
  CustomApiApi,
  DeploymentsApi,
  ExternalServicesApi,
  FilesApi,
  HealthApi,
  MetadataGenerationApi,
  OfflineCredentialsApi,
  OrgUnitsApi,
  ProjectsApi,
  PromptsApi,
  PublishApi,
  RateApi,
  ScheduledTasksApi,
  ShareApi,
  SkillsApi,
  TextRefinementApi,
  ThemesApi,
  ToolsetsApi,
  TranscriptionApi,
  UserApi,
  UserConfigApi,
} from '@epam/ai-dial-chat-api-client';
import type { Middleware } from '@epam/ai-dial-chat-api-client';
import {
  createBudgetHeaderMiddleware,
  createCsrfMiddleware,
  createUnauthorizedMiddleware,
  type CsrfRefreshOutcome,
} from '@epam/ai-dial-chat-hooks/utils';
import {
  CsrfRefreshStatus,
  UnauthorizedError,
  getCsrfToken,
  isInvalidCsrfErrorBody,
  notifyUnauthorized,
  refreshCsrfToken,
  setCsrfToken,
} from './base';
import { createBootPrefetchFetch } from './boot-prefetch';
import { getSelectedBudget } from './budget-header';

const budgetHeaderMiddleware = createBudgetHeaderMiddleware({
  getBudget: getSelectedBudget,
});

const csrfMiddleware = createCsrfMiddleware({ getCsrfToken, setCsrfToken });

/*
 * Adapts `base.ts`'s enum-based `CsrfRefreshResult` to the factory's
 * plain-literal `CsrfRefreshOutcome`, so `libs/chat-hooks` never needs to
 * import an app-owned enum.
 */
const refreshCsrfTokenOutcome = async (): Promise<CsrfRefreshOutcome> => {
  const result = await refreshCsrfToken();
  if (result.status === CsrfRefreshStatus.Ok) {
    return { status: 'ok', token: result.token };
  }
  return {
    status:
      result.status === CsrfRefreshStatus.Unauthorized
        ? 'unauthorized'
        : 'failed',
  };
};

const unauthorizedMiddleware = createUnauthorizedMiddleware({
  notifyUnauthorized,
  refreshCsrfToken: refreshCsrfTokenOutcome,
  isInvalidCsrfErrorBody,
  getCsrfToken,
  setCsrfToken,
  createUnauthorizedError: (url) => new UnauthorizedError(url),
});

const telemetryMiddleware: Middleware = {
  post: async (context) => {
    console.info(
      `[api] ${context.init.method ?? 'GET'} ${context.url} → ${context.response.status}`,
    );
    return context.response;
  },
};

export const createApiConfiguration = (): Configuration =>
  new Configuration({
    basePath: '',
    credentials: 'include',
    fetchApi: createBootPrefetchFetch(),
    middleware: [
      budgetHeaderMiddleware,
      csrfMiddleware,
      unauthorizedMiddleware,
      telemetryMiddleware,
    ],
  });

const config = createApiConfiguration();

export const applicationsApi = new ApplicationsApi(config);
export const appConfigApi = new AppConfigApi(config);
export const deploymentsApi = new DeploymentsApi(config);
export const userApi = new UserApi(config);
export const filesApi = new FilesApi(config);
export const conversationsApi = new ConversationsApi(config);
export const userConfigApi = new UserConfigApi(config);
export const authApi = new AuthApi(config);
export const rateApi = new RateApi(config);
export const toolsetsApi = new ToolsetsApi(config);
export const shareApi = new ShareApi(config);
export const skillsApi = new SkillsApi(config);
export const textRefinementApi = new TextRefinementApi(config);
export const metadataGenerationApi = new MetadataGenerationApi(config);
export const publishApi = new PublishApi(config);
export const promptsApi = new PromptsApi(config);
export const projectsApi = new ProjectsApi(config);
export const clientChannelApi = new ClientChannelApi(config);
export const consentApi = new ConsentApi(config);
export const scheduledTasksApi = new ScheduledTasksApi(config);
export const offlineCredentialsApi = new OfflineCredentialsApi(config);
export const orgUnitsApi = new OrgUnitsApi(config);
export const externalServicesApi = new ExternalServicesApi(config);
export const healthApi = new HealthApi(config);
export const transcriptionApi = new TranscriptionApi(config);
export const customApiApi = new CustomApiApi(config);
export const celebrationsApi = new CelebrationsApi(config);
export const themesApi = new ThemesApi(config);
