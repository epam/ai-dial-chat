import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogEntityType } from '../dto/catalog-entity-params.dto';
import { PublishRuleFunction } from '../dto/publish-rule.dto';
import {
  TEST_BUCKET,
  buildPublishRequest,
  okResponse,
  errResponse,
  makeService,
} from './publish-service.fixtures';

describe('PublishService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('publish', () => {
    it('calls createPublication with a public-bucket-qualified targetFolder/targetUrl and returns PublishResultDto', async () => {
      const { service, dialClient, cacheManager } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({
          createdAt: 1_700_000_000_000,
          author: 'user@example.com',
        }),
      );

      const result = await service.publish(buildPublishRequest());

      expect(dialClient.client.createPublication).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          name: 'tool-abc123 1.2.0',
          targetFolder: 'public/Organization/Data%20Science/',
          resources: [
            {
              action: 'ADD',
              sourceUrl: 'toolsets/bucket-123/tool-abc123__1.2.0',
              targetUrl:
                'toolsets/public/Organization/Data%20Science/tool-abc123__1.2.0',
            },
          ],
          displayAuthor: 'Test User',
        },
      });
      expect(result).toEqual({
        entityId: 'toolsets/bucket-123/tool-abc123__1.2.0',
        entityType: CatalogEntityType.Toolset,
        folderPath: 'Organization/Data Science',
        version: '1.2.0',
        publishedAt: new Date(1_700_000_000_000).toISOString(),
        publishedBy: 'user@example.com',
      });
      expect(cacheManager.del).toHaveBeenCalledWith(
        `publish-history:${TEST_BUCKET}:toolset:toolsets/bucket-123/tool-abc123__1.2.0`,
      );
      expect(cacheManager.del).toHaveBeenCalledWith(
        `publish:bucket-publications:${TEST_BUCKET}`,
      );
    });

    it('falls back to the caller-supplied author and the current time when Core returns no parseable publication body', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse(undefined),
      );

      const result = await service.publish(buildPublishRequest());

      expect(result.publishedBy).toBe('Test User');
      expect(new Date(result.publishedAt).toString()).not.toBe('Invalid Date');
    });

    /*
     * The round trip the Author field exists for ([#8727](https://github.com/epam/ai-dial-chat/issues/8727)): Core always
     * records its own token-derived `author`, so reading that first made the
     * submitted display author unobservable in every response this API hands
     * back.
     */
    it('reports the submitted display author, not the account Core recorded', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({
          createdAt: 1_700_000_000_000,
          author: 'user@example.com',
          displayAuthor: 'DIAL Team',
        }),
      );

      const result = await service.publish(
        buildPublishRequest({ author: 'DIAL Team' }),
      );

      expect(result.publishedBy).toBe('DIAL Team');
    });

    /* Core stores an omitted display author as `''`, not as a missing key. */
    it('reports the recorded account when Core stored an empty display author', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({
          createdAt: 1_700_000_000_000,
          author: 'user@example.com',
          displayAuthor: '',
        }),
      );

      const result = await service.publish(buildPublishRequest());

      expect(result.publishedBy).toBe('user@example.com');
    });

    it('publishes an unversioned skill using only its leaf name in the publication title and targetUrl', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({
          createdAt: 1_700_000_000_000,
          author: 'user@example.com',
        }),
      );

      const result = await service.publish(
        buildPublishRequest({
          entityType: CatalogEntityType.Skill,
          entityId: 'skills/bucket-123/team-a/docs-helper',
        }),
      );

      expect(dialClient.client.createPublication).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          name: 'docs-helper',
          targetFolder: 'public/Organization/Data%20Science/',
          resources: [
            {
              action: 'ADD',
              sourceUrl: 'skills/bucket-123/team-a/docs-helper',
              /*
               * Leaf name only — the "team-a/" grouping-folder subpath is
               * not preserved in targetUrl (documented collision risk).
               */
              targetUrl:
                'skills/public/Organization/Data%20Science/docs-helper',
            },
          ],
          displayAuthor: 'Test User',
        },
      });
      expect(result).toEqual({
        entityId: 'skills/bucket-123/team-a/docs-helper',
        entityType: CatalogEntityType.Skill,
        folderPath: 'Organization/Data Science',
        version: '',
        publishedAt: new Date(1_700_000_000_000).toISOString(),
        publishedBy: 'user@example.com',
      });
    });

    it('publishes a whole project without a version under its leaf name', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({
          createdAt: 1_700_000_000_000,
          author: 'user@example.com',
        }),
      );

      const result = await service.publish(
        buildPublishRequest({
          entityType: CatalogEntityType.Project,
          entityId: 'projects/bucket-123/q4-launch',
          folderPath: 'Marketing',
        }),
      );

      expect(dialClient.client.createPublication).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            name: 'q4-launch',
            resources: [
              {
                action: 'ADD',
                sourceUrl: 'projects/bucket-123/q4-launch',
                targetUrl: 'projects/public/Marketing/q4-launch',
              },
            ],
          }),
        }),
      );
      expect(result).toMatchObject({
        entityId: 'projects/bucket-123/q4-launch',
        entityType: CatalogEntityType.Project,
        version: '',
      });
    });

    it('sends no rules key to createPublication, leaving the folder rules untouched', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );

      await service.publish(buildPublishRequest({ version: '1.2.0' }));

      const [[{ body }]] = vi.mocked(dialClient.client.createPublication).mock
        .calls;
      expect(body).not.toHaveProperty('rules');
    });

    it('forwards defined rules to createPublication unchanged', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );
      const rules = [
        {
          source: 'roles',
          function: PublishRuleFunction.Contain,
          targets: ['engineering'],
        },
      ];

      await service.publish(buildPublishRequest({ version: '1.2.0', rules }));

      const [[{ body }]] = vi.mocked(dialClient.client.createPublication).mock
        .calls;
      expect(body).toHaveProperty('rules', rules);
    });

    it('forwards an empty rules array, clearing the folder rules', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );

      await service.publish(
        buildPublishRequest({ version: '1.2.0', rules: [] }),
      );

      const [[{ body }]] = vi.mocked(dialClient.client.createPublication).mock
        .calls;
      expect(body).toHaveProperty('rules', []);
    });

    it('sets publishCredentials on the ADD resource when the flag is true', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );

      await service.publish(
        buildPublishRequest({ version: '1.2.0', publishCredentials: true }),
      );

      expect(dialClient.client.createPublication).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            resources: [
              {
                action: 'ADD',
                sourceUrl: 'toolsets/bucket-123/tool-abc123__1.2.0',
                targetUrl:
                  'toolsets/public/Organization/Data%20Science/tool-abc123__1.2.0',
                publishCredentials: true,
              },
            ],
          }),
        }),
      );
    });

    /*
     * Omitted rather than sent as `false`, so the Core request stays
     * byte-identical to the pre-change one for every existing caller.
     */
    it('omits publishCredentials entirely when the flag is false', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );

      await service.publish(
        buildPublishRequest({ version: '1.2.0', publishCredentials: false }),
      );

      const [[call]] = vi.mocked(dialClient.client.createPublication).mock
        .calls as unknown as [
        [{ body: { resources: Record<string, unknown>[] } }],
      ];
      expect(call.body.resources[0]).not.toHaveProperty('publishCredentials');
    });

    it('omits publishCredentials entirely when the flag is absent', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );

      await service.publish(buildPublishRequest({ version: '1.2.0' }));

      const [[call]] = vi.mocked(dialClient.client.createPublication).mock
        .calls as unknown as [
        [{ body: { resources: Record<string, unknown>[] } }],
      ];
      expect(call.body.resources[0]).not.toHaveProperty('publishCredentials');
    });

    it('publishes a new version of an edited toolset under a new {name}__{version} target, not the path it was created with', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({ createdAt: 1_700_000_000_000 }),
      );

      await service.publish(
        buildPublishRequest({
          accessToken: 'token',
          entityId: 'toolsets/bucket-123/my-tool__1.0.0',
          folderPath: 'Team',
          version: '1.0.1',
        }),
      );

      expect(dialClient.client.createPublication).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            name: 'my-tool 1.0.1',
            resources: [
              {
                action: 'ADD',
                sourceUrl: 'toolsets/bucket-123/my-tool__1.0.0',
                targetUrl: 'toolsets/public/Team/my-tool__1.0.1',
              },
            ],
          }),
        }),
      );
    });

    it('keeps the source name in targetUrl when the supplied version has characters outside the version charset', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({ createdAt: 1_700_000_000_000 }),
      );

      await service.publish(
        buildPublishRequest({
          accessToken: 'token',
          entityId: 'toolsets/bucket-123/my-tool__1.0.0',
          folderPath: 'Team',
          version: '../evil',
        }),
      );

      expect(dialClient.client.createPublication).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            resources: [
              expect.objectContaining({
                targetUrl: 'toolsets/public/Team/my-tool__1.0.0',
              }),
            ],
          }),
        }),
      );
    });

    it('builds targetUrl as resourceTypePrefix + targetFolder + resourceName, matching the DIAL Core OpenAPI spec example', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );

      await service.publish(
        buildPublishRequest({
          entityType: CatalogEntityType.Application,
          entityId: 'applications/bucket-123/My App Name__0.0.1',
          folderPath: 'DK Test with nested/Level 1',
          version: '0.0.1',
        }),
      );

      expect(dialClient.client.createPublication).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          name: 'My App Name 0.0.1',
          targetFolder: 'public/DK%20Test%20with%20nested/Level%201/',
          resources: [
            {
              action: 'ADD',
              sourceUrl: 'applications/bucket-123/My%20App%20Name__0.0.1',
              targetUrl:
                'applications/public/DK%20Test%20with%20nested/Level%201/My%20App%20Name__0.0.1',
            },
          ],
          displayAuthor: 'Test User',
        },
      });
    });

    it('publishes an application uploaded icon alongside the app, nested under its versioned target name', async () => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.getCustomApplication).mockResolvedValue(
        okResponse({ iconUrl: 'files/bucket-123/icons/app%20icon.png?v=1' }),
      );
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({}),
      );

      await service.publish(
        buildPublishRequest({
          entityType: CatalogEntityType.Application,
          entityId: 'applications/bucket-123/My App__0.0.1',
          folderPath: 'Team',
          version: '0.0.2',
        }),
      );

      expect(dialClient.client.getCustomApplication).toHaveBeenCalledWith(
        'bucket-123',
        'My%20App__0.0.1',
        { headers: { Authorization: 'Bearer token-abc' } },
      );
      expect(dialClient.client.createPublication).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            resources: [
              {
                action: 'ADD',
                sourceUrl: 'applications/bucket-123/My%20App__0.0.1',
                targetUrl: 'applications/public/Team/My%20App__0.0.2',
              },
              {
                action: 'ADD',
                sourceUrl: 'files/bucket-123/icons/app%20icon.png',
                targetUrl: 'files/public/Team/My%20App__0.0.2/app%20icon.png',
              },
            ],
          }),
        }),
      );
    });

    it.each([
      ['a public-bucket file', { iconUrl: 'files/public/icons/app.png' }],
      ['another bucket file', { iconUrl: 'files/other/icons/app.png' }],
      ['an absolute URL', { iconUrl: 'https://example.com/app.png' }],
      ['a theme icon name', { icon_url: 'app-theme-icon.svg' }],
    ])(
      'publishes the application alone when its icon is %s',
      async (_label, application) => {
        const { service, dialClient } = makeService();
        vi.mocked(dialClient.client.getCustomApplication).mockResolvedValue(
          okResponse(application),
        );
        vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
          okResponse({}),
        );

        await service.publish(
          buildPublishRequest({
            entityType: CatalogEntityType.Application,
            entityId: 'applications/bucket-123/my-app__0.0.1',
            folderPath: 'Team',
          }),
        );

        expect(dialClient.client.createPublication).toHaveBeenCalledWith(
          expect.objectContaining({
            body: expect.objectContaining({
              resources: [
                {
                  action: 'ADD',
                  sourceUrl: 'applications/bucket-123/my-app__0.0.1',
                  targetUrl: 'applications/public/Team/my-app__0.0.1',
                },
              ],
            }),
          }),
        );
      },
    );

    it.each([
      ['rejects', () => Promise.reject(new Error('network'))],
      ['returns an upstream error', () => Promise.resolve(errResponse(500))],
    ])(
      'still publishes the application alone when the application read %s',
      async (_label, readResult) => {
        const { service, dialClient } = makeService();
        vi.mocked(dialClient.client.getCustomApplication).mockImplementation(
          readResult as never,
        );
        vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
          okResponse({}),
        );

        await service.publish(
          buildPublishRequest({
            entityType: CatalogEntityType.Application,
            entityId: 'applications/bucket-123/my-app__0.0.1',
            folderPath: 'Team',
          }),
        );

        expect(dialClient.client.createPublication).toHaveBeenCalledWith(
          expect.objectContaining({
            body: expect.objectContaining({
              resources: [
                {
                  action: 'ADD',
                  sourceUrl: 'applications/bucket-123/my-app__0.0.1',
                  targetUrl: 'applications/public/Team/my-app__0.0.1',
                },
              ],
            }),
          }),
        );
      },
    );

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
  });
});
