import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  ForbiddenException,
  BadGatewayException,
  HttpException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DeploymentsService } from '../../deployments/deployments.service';
import { DeploymentsDetailsService } from '../../deployments/details/deployments-details.service';
import { DialClientService } from '../../dial/dial-client.service';
import { ResourceIdentityService } from '../../resource-identity/resource-identity.service';
import { ApplicationResourceService } from '../application-resource.service';
import { ApplicationVersionService } from '../application-version.service';
import { ApplicationsWriteService } from '../applications-write.service';
import { ApplicationsService } from '../applications.service';
import {
  mockApp,
  mockList,
  okResponse,
  errResponse,
  createApplicationsService,
  makeDeps,
  makeIdentity,
  makeService,
  client,
  withBucket,
} from './applications.fixtures';

describe('ApplicationsService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('listApplications', () => {
    it('returns list from upstream on cache miss', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getApplications',
      ).mockResolvedValue(okResponse({ data: [mockApp] }));

      const result = await service.listApplications('user1', 'token-abc');
      expect(result).toEqual(mockList);
    });

    it('returns empty list when upstream data is missing', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getApplications',
      ).mockResolvedValue(okResponse({}));

      const result = await service.listApplications('user1', 'token-abc');
      expect(result).toEqual({ data: [] });
    });

    it('returns cached list without calling upstream on cache hit', async () => {
      const { dialClient, deploymentsService, deploymentsDetailsService } =
        makeDeps();
      const cacheManager = {
        get: vi.fn().mockResolvedValue(mockList),
        set: vi.fn(),
      };
      const { service } = createApplicationsService(
        dialClient,
        cacheManager as never,
        deploymentsService,
        deploymentsDetailsService,
        makeIdentity(deploymentsService),
      );
      const spy = vi
        .spyOn(
          (service['dialClient'] as DialClientService).client,
          'getApplications',
        )
        .mockResolvedValue(okResponse({ data: [mockApp] }));

      const result = await service.listApplications('user1', 'token-abc');
      expect(result).toEqual(mockList);
      expect(spy).not.toHaveBeenCalled();
    });

    it('uses per-user cache keys — different users get different cache entries', async () => {
      const { dialClient, deploymentsService, deploymentsDetailsService } =
        makeDeps();
      const store = new Map<string, unknown>();
      const cacheManager = {
        get: vi.fn((key: string) => Promise.resolve(store.get(key))),
        set: vi.fn((key: string, value: unknown) => {
          store.set(key, value);
          return Promise.resolve();
        }),
      };
      const { service } = createApplicationsService(
        dialClient,
        cacheManager as never,
        deploymentsService,
        deploymentsDetailsService,
        makeIdentity(deploymentsService),
      );
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getApplications',
      ).mockResolvedValue(okResponse({ data: [mockApp] }));

      await service.listApplications('user1', 'token1');
      await service.listApplications('user2', 'token2');

      expect(cacheManager.get).toHaveBeenCalledWith('applications:list:user1');
      expect(cacheManager.get).toHaveBeenCalledWith('applications:list:user2');
    });

    it('forwards Authorization header to upstream', async () => {
      const { service } = makeService();
      const spy = vi
        .spyOn(
          (service['dialClient'] as DialClientService).client,
          'getApplications',
        )
        .mockResolvedValue(okResponse({ data: [mockApp] }));

      await service.listApplications('user1', 'my-token');
      expect(spy).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer my-token',
          }),
        }),
      );
    });

    it('throws UnauthorizedException on upstream 401', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getApplications',
      ).mockResolvedValue(errResponse(401));
      await expect(service.listApplications('u', 't')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('throws ForbiddenException on upstream 403', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getApplications',
      ).mockResolvedValue(errResponse(403));
      await expect(service.listApplications('u', 't')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws HttpException(429) on upstream 429', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getApplications',
      ).mockResolvedValue(errResponse(429));
      await expect(service.listApplications('u', 't')).rejects.toThrow(
        HttpException,
      );
    });

    it('throws BadGatewayException on upstream 5xx', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getApplications',
      ).mockResolvedValue(errResponse(500));
      await expect(service.listApplications('u', 't')).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('throws ServiceUnavailableException on network error', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getApplications',
      ).mockRejectedValue(new TypeError('fetch failed'));
      await expect(service.listApplications('u', 't')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });

  describe('listApplicationFolders', () => {
    it('lists the folders of the caller bucket', async () => {
      const { service } = makeService();
      withBucket(service);
      client(service).getApplicationMetadata.mockResolvedValue({
        data: {
          items: [
            { name: 'Design', nodeType: 'FOLDER' },
            { name: 'agent__1.0.0', nodeType: 'ITEM' },
          ],
        },
        response: { status: 200 },
      } as never);

      await expect(
        service.listApplicationFolders('token', ''),
      ).resolves.toEqual({
        folders: [{ name: 'Design', path: 'Design' }],
      });
      expect(client(service).getApplicationMetadata).toHaveBeenCalledWith(
        'b1',
        '',
        expect.anything(),
      );
    });
  });
});

describe('ApplicationsModule wiring', () => {
  it('resolves the facade from the module providers and reaches the provided DIAL client', async () => {
    const {
      dialClient,
      cacheManager,
      deploymentsService,
      deploymentsDetailsService,
    } = makeDeps();
    vi.mocked(dialClient.client.deleteCustomApplication).mockResolvedValue(
      okResponse(undefined),
    );
    const moduleRef = await Test.createTestingModule({
      providers: [
        ApplicationsService,
        ApplicationResourceService,
        ApplicationVersionService,
        ApplicationsWriteService,
        { provide: DialClientService, useValue: dialClient },
        { provide: CACHE_MANAGER, useValue: cacheManager },
        { provide: DeploymentsService, useValue: deploymentsService },
        {
          provide: DeploymentsDetailsService,
          useValue: deploymentsDetailsService,
        },
        {
          provide: ResourceIdentityService,
          useValue: makeIdentity(deploymentsService),
        },
      ],
    }).compile();

    const service = moduleRef.get(ApplicationsService);
    await service.deleteApplication(
      'user1',
      'token',
      'applications/test-bucket/agent__1.0.0',
    );

    expect(dialClient.client.deleteCustomApplication).toHaveBeenCalledWith(
      'test-bucket',
      'agent__1.0.0',
      expect.anything(),
    );
  });
});
