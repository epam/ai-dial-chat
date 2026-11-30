import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../dial/dial-client.service';
import {
  okResponse,
  makeService,
  makeIntegrationDeps,
} from './applications.fixtures';

describe('ApplicationResourceService', () => {
  describe('resolveOwnApplication', () => {
    const headers = { Authorization: 'Bearer token' };

    it('asks DIAL Core for the bucket when none is given', async () => {
      const { service } = makeService();
      const getUserBucket = (service['dialClient'] as DialClientService).client
        .getUserBucket;

      const resource = await service.resolveOwnApplication(headers, 'agent');

      expect(getUserBucket).toHaveBeenCalledOnce();
      expect(resource.bucket).toBe('test-bucket');
    });

    it('uses the given bucket and does not ask DIAL Core', async () => {
      const { service } = makeService();
      const getUserBucket = (service['dialClient'] as DialClientService).client
        .getUserBucket;

      const resource = await service.resolveOwnApplication(
        headers,
        'agent',
        'session-bucket',
      );

      expect(getUserBucket).not.toHaveBeenCalled();
      expect(resource.bucket).toBe('session-bucket');
    });

    it('rejects an application of another bucket against the given bucket', async () => {
      const { service } = makeService();

      await expect(
        service.resolveOwnApplication(
          headers,
          'applications/other/agent__1.0.0',
          'session-bucket',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('invalidateAfterWrite', () => {
    it('fences every id an application write touched and retains nothing afterwards', async () => {
      const {
        sdkClient,
        applicationsService,
        deploymentsDetailsService,
        store,
      } = makeIntegrationDeps();
      const cachedId = 'applications/bucket/cached-app__1.0.0';
      const inFlightId = 'applications/bucket/in-flight-app__1.0.0';
      let releaseInFlight: () => void = () => undefined;
      sdkClient.getCustomApplication.mockResolvedValue(okResponse({}));
      sdkClient.getApplication.mockImplementation(async (encodedId: string) => {
        if (encodedId.includes('in-flight-app')) {
          await new Promise<void>((resolve) => {
            releaseInFlight = resolve;
          });
        }
        return okResponse({ id: encodedId, application_properties: {} });
      });

      await deploymentsDetailsService.getDeploymentDetails(
        'user1',
        cachedId,
        'token',
      );
      const inFlight = deploymentsDetailsService.getDeploymentDetails(
        'user1',
        inFlightId,
        'token',
      );
      await vi.waitFor(() =>
        expect(sdkClient.getApplication).toHaveBeenCalledTimes(2),
      );

      await applicationsService.invalidateAfterWrite(
        'user1',
        [cachedId, inFlightId],
        'test write',
      );
      releaseInFlight();
      await inFlight;

      expect(store.has(`deployments:details:user1:${cachedId}`)).toBe(false);
      expect(store.has(`deployments:details:user1:${inFlightId}`)).toBe(false);
      expect(deploymentsDetailsService['pendingDetailsRequests'].size).toBe(0);
    });
  });
});
