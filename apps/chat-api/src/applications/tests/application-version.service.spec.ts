import {
  ForbiddenException,
  BadGatewayException,
  ConflictException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  okResponse,
  errResponse,
  makeService,
  client,
  withBucket,
  appResponse,
  entry,
} from './applications.fixtures';

describe('ApplicationVersionService', () => {
  describe('fork duplicate identity', () => {
    it('rejects a fork to a version that already exists in the folder', async () => {
      const { service, deploymentsService } = makeService();
      withBucket(service);
      vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
        deployments: [
          entry('applications/b1/agent__1.0.0'),
          entry('applications/b1/Design/agent__1.1.1', {
            displayVersion: '1.1.1',
          }),
        ],
      } as never);

      const error = await service
        .forkApplicationVersion(
          'user1',
          'token',
          'applications/b1/agent__1.0.0',
          { version: '1.1.1', folderPath: 'Design' },
        )
        .catch((e: unknown) => e);

      expect((error as ConflictException).getResponse()).toMatchObject({
        code: 'name-taken-agent',
      });
      expect(client(service).copyResource).not.toHaveBeenCalled();
    });

    it('rejects a fork onto the source identity because the source stays in place', async () => {
      const { service, deploymentsService } = makeService();
      withBucket(service);
      vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
        deployments: [entry('applications/b1/agent__1.0.0')],
      } as never);

      await expect(
        service.forkApplicationVersion(
          'user1',
          'token',
          'applications/b1/agent__1.0.0',
          { version: '1.0.0', folderPath: '' },
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('forks to a free version', async () => {
      const { service, deploymentsService } = makeService();
      withBucket(service);
      vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
        deployments: [entry('applications/b1/agent__1.0.0')],
      } as never);
      client(service).copyResource.mockResolvedValue({
        response: { status: 200 },
      } as never);
      client(service).getCustomApplication.mockResolvedValue({
        data: { displayName: 'agent', displayVersion: '1.0.0' },
        response: { status: 200, headers: new Headers({ etag: 'e1' }) },
      } as never);
      client(service).saveCustomApplication.mockResolvedValue(okResponse({}));

      await expect(
        service.forkApplicationVersion(
          'user1',
          'token',
          'applications/b1/agent__1.0.0',
          { version: '1.1.1', folderPath: '' },
        ),
      ).resolves.toEqual({ id: 'applications/b1/agent__1.1.1' });
    });
  });

  describe('forkApplicationVersion', () => {
    it('forks into the new version path and stamps the version', async () => {
      const { service } = makeService();
      withBucket(service);
      client(service).copyResource.mockResolvedValue({
        response: { status: 200 },
      } as never);
      client(service).getCustomApplication.mockResolvedValue(
        appResponse({ display_version: '1.0.0', description: 'pre' }, 'e1'),
      );
      client(service).saveCustomApplication.mockResolvedValue(okResponse({}));

      const result = await service.forkApplicationVersion(
        'user1',
        'token',
        'applications/b1/agent__1.0.0',
        { version: '1.1.0', folderPath: 'Design' },
      );

      expect(result).toEqual({ id: 'applications/b1/Design/agent__1.1.0' });
      expect(client(service).copyResource).toHaveBeenCalledWith(
        expect.objectContaining({
          body: {
            sourceUrl: 'applications/b1/agent__1.0.0',
            destinationUrl: 'applications/b1/Design/agent__1.1.0',
            overwrite: false,
          },
        }),
      );
      expect(client(service).saveCustomApplication).toHaveBeenCalledWith(
        'b1',
        'Design/agent__1.1.0',
        {
          headers: { Authorization: 'Bearer token', 'If-Match': 'e1' },
          body: { displayVersion: '1.1.0', description: 'pre' },
        },
      );
    });

    it('encodes a plus sign of the version in the forked path', async () => {
      const { service } = makeService();
      withBucket(service);
      client(service).copyResource.mockResolvedValue({
        response: { status: 200 },
      } as never);
      client(service).getCustomApplication.mockResolvedValue(
        appResponse({ displayVersion: '1.0.0' }, 'e1'),
      );
      client(service).saveCustomApplication.mockResolvedValue(okResponse({}));

      const result = await service.forkApplicationVersion(
        'user1',
        'token',
        'applications/b1/agent__1.0.0',
        { version: '1.0+build5', folderPath: '' },
      );

      expect(result).toEqual({ id: 'applications/b1/agent__1.0%2Bbuild5' });
      expect(client(service).saveCustomApplication).toHaveBeenCalledWith(
        'b1',
        'agent__1.0%2Bbuild5',
        expect.objectContaining({
          body: { displayVersion: '1.0+build5' },
        }),
      );
    });

    it('clears the list caches after a fork so the new version shows in the next listing', async () => {
      const { service, cacheManager, deploymentsService } = makeService();
      withBucket(service);
      client(service).copyResource.mockResolvedValue({
        response: { status: 200 },
      } as never);
      client(service).getCustomApplication.mockResolvedValue(
        appResponse({ displayVersion: '1.0.0' }, 'e1'),
      );
      client(service).saveCustomApplication.mockResolvedValue(okResponse({}));

      await service.forkApplicationVersion(
        'user1',
        'token',
        'applications/b1/agent__1.0.0',
        { version: '1.1.0', folderPath: '' },
      );

      expect(cacheManager.del).toHaveBeenCalledWith('applications:list:user1');
      expect(deploymentsService.invalidateListCache).toHaveBeenCalledWith(
        'user1',
      );
    });

    it('keeps a separator inside the name when forking', async () => {
      const { service } = makeService();
      withBucket(service);
      client(service).copyResource.mockResolvedValue({
        response: { status: 200 },
      } as never);
      client(service).getCustomApplication.mockResolvedValue(
        appResponse({ display_version: '1.0.0' }, 'e1'),
      );
      client(service).saveCustomApplication.mockResolvedValue(okResponse({}));

      const result = await service.forkApplicationVersion(
        'user1',
        'token',
        'applications/b1/my__app__1.0.0',
        { version: '1.1.0', folderPath: '' },
      );

      expect(result).toEqual({ id: 'applications/b1/my__app__1.1.0' });
    });

    it('deletes the copy when stamping the version fails', async () => {
      const { service } = makeService();
      withBucket(service);
      client(service).copyResource.mockResolvedValue({
        response: { status: 200 },
      } as never);
      client(service).getCustomApplication.mockResolvedValue(
        appResponse({ display_version: '1.0.0' }, 'e1'),
      );
      client(service).saveCustomApplication.mockResolvedValue(errResponse(500));
      client(service).deleteCustomApplication.mockResolvedValue(
        okResponse(undefined),
      );

      await expect(
        service.forkApplicationVersion(
          'user1',
          'token',
          'applications/b1/agent__1.0.0',
          { version: '1.1.0', folderPath: '' },
        ),
      ).rejects.toBeInstanceOf(BadGatewayException);
      expect(client(service).deleteCustomApplication).toHaveBeenCalledWith(
        'b1',
        'agent__1.1.0',
        expect.anything(),
      );
    });

    it('reports an existing version as a conflict', async () => {
      const { service } = makeService();
      withBucket(service);
      client(service).copyResource.mockResolvedValue(errResponse(400));
      client(service).getApplicationMetadata.mockResolvedValue({
        data: {},
        response: { status: 200 },
      } as never);

      await expect(
        service.forkApplicationVersion(
          'user1',
          'token',
          'applications/b1/agent__1.0.0',
          { version: '1.1.0', folderPath: '' },
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('commitApplicationVersion', () => {
    it('clears the list caches after a commit so the new version shows in the next listing', async () => {
      const { service, cacheManager, deploymentsService } = makeService();
      withBucket(service);
      client(service).getCustomApplication.mockResolvedValue(
        appResponse({ displayVersion: '1.0.0' }, 'e1'),
      );
      client(service).saveCustomApplication.mockResolvedValue(okResponse({}));

      await service.commitApplicationVersion(
        'user1',
        'token',
        'applications/b1/agent__1.0.0',
        { snapshotId: 'applications/b1/agent__1.1.0' },
      );

      expect(cacheManager.del).toHaveBeenCalledWith('applications:list:user1');
      expect(deploymentsService.invalidateListCache).toHaveBeenCalledWith(
        'user1',
      );
    });

    it('commits by moving the edits to the snapshot first and then restoring the source', async () => {
      const { service } = makeService();
      withBucket(service);
      client(service).getCustomApplication.mockImplementation(((
        _bucket: string,
        path: string,
      ) =>
        Promise.resolve(
          path === 'agent__1.0.0'
            ? appResponse(
                { display_version: '1.0.0', description: 'edited' },
                'src',
              )
            : appResponse(
                { display_version: '1.1.0', description: 'pre' },
                'snap',
              ),
        )) as never);
      client(service).saveCustomApplication.mockResolvedValue(okResponse({}));

      const result = await service.commitApplicationVersion(
        'user1',
        'token',
        'applications/b1/agent__1.0.0',
        { snapshotId: 'applications/b1/agent__1.1.0' },
      );

      expect(result).toEqual({ id: 'applications/b1/agent__1.1.0' });
      expect(client(service).saveCustomApplication).toHaveBeenNthCalledWith(
        2,
        'b1',
        'agent__1.0.0',
        {
          headers: { Authorization: 'Bearer token', 'If-Match': 'src' },
          body: { displayVersion: '1.0.0', description: 'pre' },
        },
      );
      expect(client(service).saveCustomApplication).toHaveBeenNthCalledWith(
        1,
        'b1',
        'agent__1.1.0',
        {
          headers: { Authorization: 'Bearer token', 'If-Match': 'snap' },
          body: { displayVersion: '1.1.0', description: 'edited' },
        },
      );
    });

    it('rolls the snapshot back and keeps the edits in the source when restoring the source fails', async () => {
      const { service } = makeService();
      withBucket(service);
      client(service).getCustomApplication.mockImplementation(((
        _bucket: string,
        path: string,
      ) =>
        Promise.resolve(
          path === 'agent__1.0.0'
            ? appResponse(
                { display_version: '1.0.0', description: 'edited' },
                'src',
              )
            : appResponse(
                { display_version: '1.1.0', description: 'pre' },
                'snap',
              ),
        )) as never);
      client(service).saveCustomApplication.mockImplementation(((
        _bucket: string,
        path: string,
      ) =>
        Promise.resolve(
          path === 'agent__1.0.0' ? errResponse(500) : okResponse({}),
        )) as never);

      await expect(
        service.commitApplicationVersion(
          'user1',
          'token',
          'applications/b1/agent__1.0.0',
          { snapshotId: 'applications/b1/agent__1.1.0' },
        ),
      ).rejects.toBeInstanceOf(BadGatewayException);
      expect(client(service).saveCustomApplication).toHaveBeenCalledTimes(3);
      expect(client(service).saveCustomApplication).toHaveBeenNthCalledWith(
        3,
        'b1',
        'agent__1.1.0',
        {
          headers: { Authorization: 'Bearer token' },
          body: { displayVersion: '1.1.0', description: 'pre' },
        },
      );
    });

    it('leaves both resources untouched when writing the snapshot fails', async () => {
      const { service } = makeService();
      withBucket(service);
      client(service).getCustomApplication.mockResolvedValue(
        appResponse({ display_version: '1.0.0' }, 'e'),
      );
      client(service).saveCustomApplication.mockResolvedValue(errResponse(500));

      await expect(
        service.commitApplicationVersion(
          'user1',
          'token',
          'applications/b1/agent__1.0.0',
          { snapshotId: 'applications/b1/agent__1.1.0' },
        ),
      ).rejects.toBeInstanceOf(BadGatewayException);
      expect(client(service).saveCustomApplication).toHaveBeenCalledOnce();
      expect(client(service).saveCustomApplication).toHaveBeenCalledWith(
        'b1',
        'agent__1.1.0',
        expect.anything(),
      );
    });

    it('answers 409 when a resource changed before the commit wrote it', async () => {
      const { service } = makeService();
      withBucket(service);
      client(service).getCustomApplication.mockResolvedValue(
        appResponse({ display_version: '1.0.0' }, 'e'),
      );
      client(service).saveCustomApplication.mockResolvedValue(errResponse(412));

      await expect(
        service.commitApplicationVersion(
          'user1',
          'token',
          'applications/b1/agent__1.0.0',
          { snapshotId: 'applications/b1/agent__1.1.0' },
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects a snapshot from another bucket', async () => {
      const { service } = makeService();
      withBucket(service);

      await expect(
        service.commitApplicationVersion(
          'user1',
          'token',
          'applications/b1/agent__1.0.0',
          { snapshotId: 'applications/other/agent__1.1.0' },
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(client(service).saveCustomApplication).not.toHaveBeenCalled();
    });
  });
});
