import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogEntityType } from '../dto/catalog-entity-params.dto';
import {
  buildPublishRequest,
  okResponse,
  makeService,
} from './publish-service.fixtures';

describe('PublishService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('checkPublishTarget', () => {
    it('reports a taken target by reading the derived path with the caller token', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getApplicationMetadata').mockResolvedValue({
        data: {},
        response: { status: 200 },
      } as never);

      await expect(
        service.checkPublishTarget(
          'token-abc',
          CatalogEntityType.Application,
          'applications/bucket-123/app__1.0.0',
          'Org',
          undefined,
        ),
      ).resolves.toEqual({ taken: true });
      expect(dialClient.client.getApplicationMetadata).toHaveBeenCalledWith(
        'public',
        'Org/app__1.0.0',
        expect.objectContaining({
          headers: { Authorization: 'Bearer token-abc' },
        }),
      );
    });

    it('reports a free target and creates nothing', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getApplicationMetadata').mockResolvedValue({
        error: {},
        response: { status: 404 },
      } as never);

      await expect(
        service.checkPublishTarget(
          'token-abc',
          CatalogEntityType.Application,
          'applications/bucket-123/app__1.0.0',
          'Org',
          undefined,
        ),
      ).resolves.toEqual({ taken: false });
      expect(dialClient.client.createPublication).not.toHaveBeenCalled();
    });

    it('derives a different target for a different version of an application', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getApplicationMetadata').mockResolvedValue({
        error: {},
        response: { status: 404 },
      } as never);

      await service.checkPublishTarget(
        'token-abc',
        CatalogEntityType.Application,
        'applications/bucket-123/app__1.0.0',
        'Org',
        '2.0.0',
      );

      expect(dialClient.client.getApplicationMetadata).toHaveBeenCalledWith(
        'public',
        'Org/app__2.0.0',
        expect.anything(),
      );
    });

    it('reads the same path the publish would create', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );
      vi.spyOn(dialClient.client, 'getToolSetMetadata').mockResolvedValue({
        error: {},
        response: { status: 404 },
      } as never);
      const args = [
        'toolsets/bucket-123/tool-abc123__1.2.0',
        'Organization/Data Science',
        '1.2.0',
      ] as const;

      await service.publish(
        buildPublishRequest({
          entityId: args[0],
          folderPath: args[1],
          version: args[2],
        }),
      );
      await service.checkPublishTarget(
        'token-abc',
        CatalogEntityType.Toolset,
        args[0],
        args[1],
        args[2],
      );

      const publishedTarget = (
        dialClient.client.createPublication as ReturnType<typeof vi.fn>
      ).mock.calls[0][0].body.resources[0].targetUrl as string;
      const [bucket, path] = (
        dialClient.client.getToolSetMetadata as ReturnType<typeof vi.fn>
      ).mock.calls[0] as [string, string];
      expect(publishedTarget).toBe(`toolsets/${bucket}/${path}`);
    });

    it('rejects an entity type with no published copy to read', async () => {
      const { service, dialClient } = makeService();

      await expect(
        service.checkPublishTarget(
          'token-abc',
          CatalogEntityType.Model,
          'gpt-4',
          'Org',
          undefined,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(dialClient.client.getToolSetMetadata).not.toHaveBeenCalled();
    });

    it('maps a refusal from Core to ForbiddenException', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getToolSetMetadata').mockResolvedValue({
        error: {},
        response: { status: 403 },
      } as never);

      await expect(
        service.checkPublishTarget(
          'token-abc',
          CatalogEntityType.Toolset,
          'toolsets/bucket-123/t__1',
          'Org',
          undefined,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
