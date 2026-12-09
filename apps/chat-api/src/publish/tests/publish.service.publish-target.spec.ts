import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogEntityType } from '../dto/catalog-entity-params.dto';
import { PublishService } from '../publish.service';
import {
  buildPublishRequest,
  okResponse,
  errResponse,
  emptyBodyErrResponse,
  makeService,
} from './publish-service.fixtures';

describe('PublishService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('publish', () => {
    it('does not read the entity for a non-application publish', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );

      await service.publish(
        buildPublishRequest({
          entityId: 'toolsets/bucket-123/tool__1.0.0',
          folderPath: 'Team',
        }),
      );

      expect(dialClient.client.getCustomApplication).not.toHaveBeenCalled();
    });

    it('uses a bare "public/" targetFolder when publishing to the public root (no subfolder)', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );

      await service.publish(
        buildPublishRequest({
          entityType: CatalogEntityType.Application,
          entityId: 'applications/bucket-123/My App Name__0.0.1',
          folderPath: '',
          version: '0.0.1',
        }),
      );

      expect(dialClient.client.createPublication).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            targetFolder: 'public/',
            resources: [
              expect.objectContaining({
                targetUrl: 'applications/public/My%20App%20Name__0.0.1',
              }),
            ],
          }),
        }),
      );
    });

    it('percent-encodes folderPath segments in targetFolder/targetUrl, matching the reported "Bad resource url" 400 for a space in the folder name', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );

      await service.publish(
        buildPublishRequest({
          entityType: CatalogEntityType.Application,
          entityId: 'applications/bucket-123/Untitled%20app123123123123__0.0.1',
          folderPath: 'test 14.04',
          version: '0.0.1',
        }),
      );

      expect(dialClient.client.createPublication).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            targetFolder: 'public/test%2014.04/',
            resources: [
              expect.objectContaining({
                targetUrl:
                  'applications/public/test%2014.04/Untitled%20app123123123123__0.0.1',
              }),
            ],
          }),
        }),
      );
    });

    it('builds the request title as "{entity name} {version}", without the author, and sets displayAuthor separately', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );

      await service.publish(
        buildPublishRequest({ version: '1.2.0', author: 'Unknown Author' }),
      );

      expect(dialClient.client.createPublication).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            name: 'tool-abc123 1.2.0',
            displayAuthor: 'Unknown Author',
          }),
        }),
      );
    });

    it('URL-decodes the entity name in the request title', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );

      await service.publish(
        buildPublishRequest({
          entityType: CatalogEntityType.Application,
          entityId: 'applications/bucket-123/Untitled%20app%202222232__0.0.1',
          folderPath: 'folder02',
          version: '0.0.1',
        }),
      );

      expect(dialClient.client.createPublication).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            name: 'Untitled app 2222232 0.0.1',
          }),
        }),
      );
    });

    it('percent-encodes a raw space in a versionless prompt name in both sourceUrl and targetUrl', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );

      await service.publish(
        buildPublishRequest({
          entityType: CatalogEntityType.Prompt,
          entityId: 'prompts/bucket-123/test space',
          folderPath: '01folder',
        }),
      );

      expect(dialClient.client.createPublication).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            resources: [
              expect.objectContaining({
                sourceUrl: 'prompts/bucket-123/test%20space',
                targetUrl: 'prompts/public/01folder/test%20space',
              }),
            ],
          }),
        }),
      );
    });

    it('maps a Core 403 to ForbiddenException', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        errResponse(403),
      );

      await expect(
        service.publish(
          buildPublishRequest({
            folderPath: 'Organization/Production',
            version: '1.2.0',
          }),
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('maps an unexpected thrown error to BadGatewayException', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockRejectedValue(
        new Error('boom'),
      );

      await expect(
        service.publish(buildPublishRequest({ version: '1.2.0' })),
      ).rejects.toBeInstanceOf(BadGatewayException);
    });

    it('maps a Core 500 with an empty response body to BadGatewayException instead of reporting success', async () => {
      const { service, dialClient, cacheManager } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        emptyBodyErrResponse(500),
      );

      await expect(
        service.publish(buildPublishRequest({ version: '1.2.0' })),
      ).rejects.toBeInstanceOf(BadGatewayException);
      expect(cacheManager.del).not.toHaveBeenCalled();
    });

    describe('when Core rejects because the target exists', () => {
      const publishToolset = (service: PublishService) =>
        service.publish(buildPublishRequest({ version: '1.2.0' }));
      const rejection = (status: number, message?: string) =>
        ({
          error: message == null ? {} : { error: { message } },
          response: { ok: false, status } as Response,
        }) as never;

      it('answers 409 target-exists when a 400 is confirmed by reading the target', async () => {
        const { service, dialClient, cacheManager } = makeService();
        vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
          rejection(400),
        );
        vi.spyOn(dialClient.client, 'getToolSetMetadata').mockResolvedValue({
          data: {},
          response: { status: 200 },
        } as never);

        const error = await publishToolset(service).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ConflictException);
        expect((error as ConflictException).getResponse()).toMatchObject({
          statusCode: 409,
          error: 'Conflict',
          code: 'target-exists',
        });
        expect(dialClient.client.getToolSetMetadata).toHaveBeenCalledWith(
          'public',
          'Organization/Data%20Science/tool-abc123__1.2.0',
          expect.objectContaining({
            headers: { Authorization: 'Bearer token-abc' },
          }),
        );
        expect(cacheManager.del).not.toHaveBeenCalled();
      });

      it("answers 409 target-exists from Core's message when the caller cannot read the copy", async () => {
        const { service, dialClient } = makeService();
        vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
          rejection(
            400,
            'Target resource already exists: toolsets/public/Organization/Data%20Science/tool-abc123__1.2.0',
          ),
        );
        vi.spyOn(dialClient.client, 'getToolSetMetadata').mockResolvedValue({
          error: {},
          response: { status: 404 },
        } as never);

        await expect(publishToolset(service)).rejects.toMatchObject({
          response: { code: 'target-exists' },
        });
      });

      it('answers 409 target-exists for a 409 from Core', async () => {
        const { service, dialClient } = makeService();
        vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
          rejection(409, 'Target resource already exists: x'),
        );

        await expect(publishToolset(service)).rejects.toBeInstanceOf(
          ConflictException,
        );
      });

      it.each([
        ['prompt', 'prompts/bucket-123/Folder/greet', 'getPromptMetadata'],
        ['skill', 'skills/bucket-123/Folder/review', 'listSkillMetadata'],
        ['project', 'projects/bucket-123/q4-launch', 'listProjectMetadata'],
        [
          'application',
          'applications/bucket-123/app__1.0.0',
          'getApplicationMetadata',
        ],
      ] as const)(
        'confirms a %s target by reading its own metadata',
        async (type, entityId, reader) => {
          const { service, dialClient } = makeService();
          vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
            rejection(400),
          );
          vi.spyOn(dialClient.client, reader).mockResolvedValue({
            data: {},
            response: { status: 200 },
          } as never);

          await expect(
            service.publish(
              buildPublishRequest({
                entityType: type as CatalogEntityType,
                entityId,
                folderPath: 'Organization',
              }),
            ),
          ).rejects.toMatchObject({ response: { code: 'target-exists' } });
        },
      );

      it('does not treat another "already exists" message as a taken target', async () => {
        const { service, dialClient } = makeService();
        vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
          rejection(400, 'Publication rule already exists'),
        );
        vi.spyOn(dialClient.client, 'getToolSetMetadata').mockResolvedValue({
          error: {},
          response: { status: 404 },
        } as never);

        await expect(publishToolset(service)).rejects.toBeInstanceOf(
          BadRequestException,
        );
      });

      it('keeps a 400 that is not about an existing target', async () => {
        const { service, dialClient } = makeService();
        vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
          rejection(400, 'Bad resource url: public/x y/'),
        );
        vi.spyOn(dialClient.client, 'getToolSetMetadata').mockResolvedValue({
          error: {},
          response: { status: 404 },
        } as never);

        const error = await publishToolset(service).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(BadRequestException);
        expect((error as BadRequestException).message).toBe(
          'Bad resource url: public/x y/',
        );
      });

      it('keeps a 502 for a failure that is not a 400 or 409, without reading the target', async () => {
        const { service, dialClient } = makeService();
        vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
          rejection(500, 'Target resource already exists'),
        );

        await expect(publishToolset(service)).rejects.toBeInstanceOf(
          BadGatewayException,
        );
        expect(dialClient.client.getToolSetMetadata).not.toHaveBeenCalled();
      });

      it('keeps the 400 when reading the target fails', async () => {
        const { service, dialClient } = makeService();
        vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
          rejection(400),
        );
        vi.spyOn(dialClient.client, 'getToolSetMetadata').mockResolvedValue({
          error: {},
          response: { status: 500 },
        } as never);

        await expect(publishToolset(service)).rejects.toBeInstanceOf(
          BadRequestException,
        );
      });
    });
  });
});
