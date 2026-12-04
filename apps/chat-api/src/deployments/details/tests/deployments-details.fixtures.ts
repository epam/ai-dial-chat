import { type Mock, vi } from 'vitest';
import type { DialClientService } from '../../../dial/dial-client.service';
import { DeploymentType } from '../../dto/deployment-type';
import { DeploymentsDetailsService } from '../deployments-details.service';

/** The in-memory cache stub `makeService` hands to the service. */
export interface DeploymentsDetailsCacheStub {
  get: Mock<(key: string) => Promise<unknown>>;
  set: Mock<(key: string, value: unknown) => Promise<void>>;
  del: Mock<(key: string) => Promise<void>>;
}

/** The DIAL SDK client stub `makeService` hands to the service. */
export interface DeploymentsDetailsSdkStub {
  configurationDeployment: Mock;
  getDeploymentLimits: Mock;
  getDeploymentUsage: Mock;
  getUserLimits: Mock;
  getUserUsage: Mock;
  getModel: Mock;
  getApplication: Mock;
  getCustomApplication: Mock;
  getToolset: Mock;
  getToolSetTools: Mock;
  getDeploymentInfo: Mock;
}

/** A service under test together with the stubs it was built from. */
export interface DeploymentsDetailsHarness {
  service: DeploymentsDetailsService;
  sdkClient: DeploymentsDetailsSdkStub;
  cacheManager: DeploymentsDetailsCacheStub;
}

export const configWith = (defaultKinds: DeploymentType[] | undefined): never =>
  ({
    get: vi.fn((key: string) =>
      key === 'USER_USAGE_DEPLOYMENT_TYPES' ? defaultKinds : undefined,
    ),
  }) as never;

export const makeService = (): DeploymentsDetailsHarness => {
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
    configurationDeployment: vi.fn(),
    getDeploymentLimits: vi.fn(),
    getDeploymentUsage: vi.fn(),
    getUserLimits: vi.fn(),
    getUserUsage: vi.fn(),
    getModel: vi.fn(),
    getApplication: vi.fn(),
    getCustomApplication: vi.fn().mockResolvedValue({
      error: true,
      response: { status: 404 },
      data: null,
    }),
    getToolset: vi.fn(),
    getToolSetTools: vi.fn(),
    getDeploymentInfo: vi.fn(),
  };

  const dialClient = {
    client: sdkClient,
    baseUrl: 'http://dial-core',
    dialApiVersion: '2024-10-21',
  } as unknown as DialClientService;

  const service = new DeploymentsDetailsService(
    dialClient,
    cacheManager as never,
    configWith([DeploymentType.Model, DeploymentType.Application]),
  );

  return { service, sdkClient, cacheManager };
};

export const okResponse = <T>(data: T): never =>
  ({
    error: undefined,
    response: { status: 200 },
    data,
  }) as never;

export const errResponse = (status: number): never =>
  ({
    error: true as const,
    response: { status },
    data: undefined,
  }) as never;
