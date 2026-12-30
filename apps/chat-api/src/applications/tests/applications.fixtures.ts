import type { Cache } from 'cache-manager';
import { type Mock, vi } from 'vitest';
import type { DeploymentsService } from '../../deployments/deployments.service';
import { DeploymentsDetailsService } from '../../deployments/details/deployments-details.service';
import type { DialClientService } from '../../dial/dial-client.service';
import { ResourceIdentityService } from '../../resource-identity/resource-identity.service';
import { ApplicationResourceService } from '../application-resource.service';
import { ApplicationVersionService } from '../application-version.service';
import { ApplicationsWriteService } from '../applications-write.service';
import { ApplicationsService } from '../applications.service';
import type { ApplicationsResponseDto } from '../dto/application.dto';

export const mockApp = {
  id: 'my-app',
  object: 'application',
  display_name: 'My App',
};
export const mockList: ApplicationsResponseDto = { data: [mockApp] };

export const okResponse = (data: unknown) =>
  ({ data, response: {} as Response }) as never;

export const errResponse = (status: number, error: unknown = {}) =>
  ({ error, response: { status } as Response }) as never;

export const DEPENDENT_RESOURCE_BODY = 'Failed to access application resource';

export const makeDeps = () => {
  const dialClient = {
    client: {
      getApplications: vi.fn() as Mock,
      getUserBucket: (vi.fn() as Mock).mockResolvedValue(
        okResponse({ bucket: 'test-bucket' }),
      ),
      saveCustomApplication: vi.fn() as Mock,
      getCustomApplication: vi.fn() as Mock,
      deleteCustomApplication: vi.fn() as Mock,
      getApplicationMetadata: vi.fn() as Mock,
      moveResource: vi.fn() as Mock,
      copyResource: vi.fn() as Mock,
    },
    baseUrl: 'http://dial-core',
    dialApiVersion: '2024-10-21',
  } as unknown as DialClientService;

  const cacheManager = {
    get: (vi.fn() as Mock).mockResolvedValue(undefined),
    set: (vi.fn() as Mock).mockResolvedValue(undefined),
    del: (vi.fn() as Mock).mockResolvedValue(undefined),
  };

  const deploymentsService = {
    invalidateListCache: (vi.fn() as Mock).mockResolvedValue(undefined),
    listDeployments: (vi.fn() as Mock).mockResolvedValue({ deployments: [] }),
  } as unknown as DeploymentsService;

  const deploymentsDetailsService = {
    invalidateDetailsCache: (vi.fn() as Mock).mockResolvedValue(undefined),
  } as unknown as DeploymentsDetailsService;

  return {
    dialClient,
    cacheManager,
    deploymentsService,
    deploymentsDetailsService,
  };
};

export const makeToolsetsListing = () => ({
  listToolsets: (vi.fn() as Mock).mockResolvedValue({ data: [] }),
});

export const makeIdentity = (
  deploymentsService: DeploymentsService,
  toolsetsListing = makeToolsetsListing(),
) => new ResourceIdentityService(deploymentsService, toolsetsListing as never);

/*
 * The one place the specs construct the applications services. It keeps the
 * former `ApplicationsService` constructor's positional order, so a slice that
 * moves code between services edits only this factory.
 */
export const createApplicationsService = (
  dialClient: DialClientService,
  cacheManager: unknown,
  deploymentsService: DeploymentsService,
  deploymentsDetailsService: DeploymentsDetailsService,
  identity: ResourceIdentityService,
) => {
  const cache = cacheManager as Cache;
  const resources = new ApplicationResourceService(
    dialClient,
    cache,
    deploymentsService,
    deploymentsDetailsService,
    identity,
  );
  const versions = new ApplicationVersionService(dialClient, resources);
  const writes = new ApplicationsWriteService(dialClient, resources);
  const service = new ApplicationsService(
    dialClient,
    cache,
    resources,
    writes,
    versions,
  );
  return { service, resources };
};

export const makeService = () => {
  const {
    dialClient,
    cacheManager,
    deploymentsService,
    deploymentsDetailsService,
  } = makeDeps();
  const toolsetsListing = makeToolsetsListing();
  const { service, resources } = createApplicationsService(
    dialClient,
    cacheManager,
    deploymentsService,
    deploymentsDetailsService,
    makeIdentity(deploymentsService, toolsetsListing),
  );
  return {
    service,
    resources,
    dialClient,
    cacheManager,
    deploymentsService,
    deploymentsDetailsService,
    toolsetsListing,
  };
};

export const makeIntegrationDeps = () => {
  const store = new Map<string, unknown>();
  const cacheManager = {
    get: vi.fn((key: string) => Promise.resolve(store.get(key))),
    set: vi.fn((key: string, value: unknown) => {
      store.set(key, value);
      return Promise.resolve();
    }),
    del: vi.fn((key: string) => {
      store.delete(key);
      return Promise.resolve();
    }),
  };

  const sdkClient = {
    getApplication: vi.fn() as Mock,
    getCustomApplication: vi.fn() as Mock,
    saveCustomApplication: vi.fn() as Mock,
    getUserBucket: vi.fn() as Mock,
  };
  const dialClient = {
    client: sdkClient,
    baseUrl: 'http://dial-core',
    dialApiVersion: '2024-10-21',
  } as unknown as DialClientService;

  const deploymentsService = {
    invalidateListCache: (vi.fn() as Mock).mockResolvedValue(undefined),
  } as unknown as DeploymentsService;

  const deploymentsDetailsService = new DeploymentsDetailsService(
    dialClient,
    cacheManager as never,
    { get: vi.fn() as Mock } as never,
  );
  const { service: applicationsService, resources } = createApplicationsService(
    dialClient,
    cacheManager,
    deploymentsService,
    deploymentsDetailsService,
    makeIdentity(deploymentsService),
  );

  return {
    sdkClient,
    dialClient,
    applicationsService,
    resources,
    deploymentsDetailsService,
    store,
  };
};

/*
 * The DIAL SDK mock every applications service shares. Specs take it from
 * `makeService()` rather than from a service's private field, so they keep
 * working whichever service injects `DialClientService`.
 */
export const client = (dialClient: DialClientService) =>
  vi.mocked(dialClient.client);

export const withBucket = (dialClient: DialClientService, bucket = 'b1') =>
  client(dialClient).getUserBucket.mockResolvedValue(okResponse({ bucket }));

export const appResponse = (body: Record<string, unknown>, etag: string) =>
  ({
    data: body,
    response: { status: 200, headers: new Headers({ etag }) },
  }) as never;

export const entry = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  type: 'application',
  displayName: 'agent',
  displayVersion: '1.0.0',
  interfaces: ['chat'],
  isMy: true,
  ...overrides,
});
