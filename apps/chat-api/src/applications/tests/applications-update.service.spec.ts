import {
  ForbiddenException,
  BadGatewayException,
  ConflictException,
  HttpException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../dial/dial-client.service';
import type { UpdateApplicationBodyDto } from '../dto/update-application.dto';
import { ApplicationErrorCode } from '../types/application-error-code.enum';
import {
  okResponse,
  errResponse,
  DEPENDENT_RESOURCE_BODY,
  makeService,
  makeIntegrationDeps,
} from './applications.fixtures';

describe('ApplicationsWriteService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('updateApplication', () => {
    const id = 'applications/test-bucket/My%20App__0.0.1';
    const updateBody: UpdateApplicationBodyDto = { name: 'Updated App' };
    const existingApp = {
      displayName: 'My App',
      displayVersion: '0.0.1',
      application_type_schema_id: 'https://mydial.epam.com/schema',
      application_properties: {
        orchestrator: { system_prompt: { type: 'custom' } },
        tool_sets: ['toolset-1'],
      },
      description: 'Old description',
    };

    const mockUpdateApplicationSdk = (
      dialClient: DialClientService,
      getResponse = okResponse(existingApp),
      saveResponse = okResponse({}),
    ) => {
      const getCustomApplicationSpy = vi
        .spyOn(dialClient.client, 'getCustomApplication')
        .mockResolvedValue(getResponse);
      const saveCustomApplicationSpy = vi
        .spyOn(dialClient.client, 'saveCustomApplication')
        .mockResolvedValue(saveResponse);

      return { getCustomApplicationSpy, saveCustomApplicationSpy };
    };

    describe('duplicate identity', () => {
      const entry = (overrides: Record<string, unknown>) => ({
        type: 'application',
        displayVersion: '0.0.1',
        isMy: true,
        ...overrides,
      });
      const selfEntry = (interfaces: string[] = ['chat']) =>
        entry({
          id,
          displayName: 'My App',
          interfaces,
        });

      it('does not read deployments when name and version stay the same', async () => {
        const { dialClient, service, deploymentsService } = makeService();
        const { saveCustomApplicationSpy } =
          mockUpdateApplicationSdk(dialClient);

        await service.updateApplication('user1', 'token', id, {
          name: 'My App',
          description: 'New description',
        });

        expect(deploymentsService.listDeployments).not.toHaveBeenCalled();
        expect(saveCustomApplicationSpy).toHaveBeenCalledOnce();
      });

      it('reads the snake_case name and version DIAL Core answers with and writes only the camelCase keys', async () => {
        const { dialClient, service, deploymentsService } = makeService();
        const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(
          dialClient,
          okResponse({
            display_name: 'My App',
            display_version: '0.0.1',
            description: 'Old description',
          }),
        );

        await service.updateApplication('user1', 'token', id, {
          name: 'My App',
          version: '0.0.1',
          description: 'New description',
        });

        expect(deploymentsService.listDeployments).not.toHaveBeenCalled();
        const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
        expect(sentBody).toMatchObject({
          displayName: 'My App',
          displayVersion: '0.0.1',
        });
        expect(sentBody).not.toHaveProperty('display_name');
        expect(sentBody).not.toHaveProperty('display_version');
      });

      it('rejects a rename into the identity of another own agent and writes nothing', async () => {
        const { dialClient, service, deploymentsService } = makeService();
        const { saveCustomApplicationSpy } =
          mockUpdateApplicationSdk(dialClient);
        vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
          deployments: [
            selfEntry(),
            entry({
              id: 'applications/test-bucket/Taken__0.0.1',
              displayName: 'Taken',
              interfaces: ['chat'],
            }),
          ],
        } as never);

        const error = await service
          .updateApplication('user1', 'token', id, { name: 'Taken' })
          .catch((e: unknown) => e);

        expect((error as ConflictException).getResponse()).toMatchObject({
          code: 'name-taken-agent',
        });
        expect(saveCustomApplicationSpy).not.toHaveBeenCalled();
      });

      it('rejects a version change into an existing version of the same name', async () => {
        const { dialClient, service, deploymentsService } = makeService();
        mockUpdateApplicationSdk(dialClient);
        vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
          deployments: [
            selfEntry(),
            entry({
              id: 'applications/test-bucket/My%20App__1.1.0',
              displayName: 'My App',
              displayVersion: '1.1.0',
              interfaces: ['chat'],
            }),
          ],
        } as never);

        await expect(
          service.updateApplication('user1', 'token', id, {
            name: 'My App',
            version: '1.1.0',
          }),
        ).rejects.toBeInstanceOf(ConflictException);
      });

      it('checks a dual-interface application against the toolsets as well', async () => {
        const { dialClient, service, deploymentsService, toolsetsListing } =
          makeService();
        mockUpdateApplicationSdk(dialClient);
        vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
          deployments: [selfEntry(['chat', 'mcp'])],
        } as never);
        vi.mocked(toolsetsListing.listToolsets).mockResolvedValue({
          data: [
            {
              id: 'toolsets/test-bucket/Search__0.0.1',
              displayName: 'Search',
              displayVersion: '0.0.1',
              isMy: true,
            },
          ],
        } as never);

        const error = await service
          .updateApplication('user1', 'token', id, { name: 'Search' })
          .catch((e: unknown) => e);

        expect((error as ConflictException).getResponse()).toMatchObject({
          code: 'name-taken-toolset',
        });
      });

      it('does not read toolsets for a chat-only application', async () => {
        const { dialClient, service, deploymentsService, toolsetsListing } =
          makeService();
        mockUpdateApplicationSdk(dialClient);
        vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
          deployments: [selfEntry(['chat'])],
        } as never);

        await service.updateApplication('user1', 'token', id, {
          name: 'Search',
        });

        expect(toolsetsListing.listToolsets).not.toHaveBeenCalled();
      });

      it('compares an application missing from the list with the agents tab only', async () => {
        const { dialClient, service, deploymentsService, toolsetsListing } =
          makeService();
        mockUpdateApplicationSdk(dialClient);
        vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
          deployments: [
            entry({
              id: 'applications/test-bucket/Taken__0.0.1',
              displayName: 'Taken',
              interfaces: ['chat'],
            }),
          ],
        } as never);

        await expect(
          service.updateApplication('user1', 'token', id, { name: 'Taken' }),
        ).rejects.toBeInstanceOf(ConflictException);
        expect(toolsetsListing.listToolsets).not.toHaveBeenCalled();
      });

      it('does not check an application the caller does not own', async () => {
        const { dialClient, service, deploymentsService } = makeService();
        const { saveCustomApplicationSpy } =
          mockUpdateApplicationSdk(dialClient);
        vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
          deployments: [
            { ...selfEntry(), isMy: false },
            entry({
              id: 'applications/test-bucket/Taken__0.0.1',
              displayName: 'Taken',
              interfaces: ['chat'],
            }),
          ],
        } as never);

        await service.updateApplication('user1', 'token', id, {
          name: 'Taken',
        });

        expect(saveCustomApplicationSpy).toHaveBeenCalledOnce();
      });
    });

    it('merges General-step fields, persists at the same path, and invalidates caches', async () => {
      const {
        dialClient,
        service,
        cacheManager,
        deploymentsService,
        deploymentsDetailsService,
      } = makeService();
      const { getCustomApplicationSpy, saveCustomApplicationSpy } =
        mockUpdateApplicationSdk(dialClient);

      const result = await service.updateApplication('user1', 'token', id, {
        name: 'Updated App',
        description: 'New description',
        iconUrl: 'https://example.com/icon.svg',
        topics: ['nlp'],
      });

      expect(getCustomApplicationSpy).toHaveBeenCalledWith(
        'test-bucket',
        'My%20App__0.0.1',
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: 'Bearer token' }),
        }),
      );
      expect(saveCustomApplicationSpy).toHaveBeenCalledWith(
        'test-bucket',
        'My%20App__0.0.1',
        expect.objectContaining({
          body: {
            displayName: 'Updated App',
            displayVersion: '0.0.1',
            application_type_schema_id: 'https://mydial.epam.com/schema',
            application_properties: existingApp.application_properties,
            description: 'New description',
            iconUrl: 'https://example.com/icon.svg',
            descriptionKeywords: ['nlp'],
          },
        }),
      );
      expect(result).toEqual({ id });
      expect(cacheManager.del).toHaveBeenCalledWith('applications:list:user1');
      expect(deploymentsService.invalidateListCache).toHaveBeenCalledWith(
        'user1',
      );
      expect(
        deploymentsDetailsService.invalidateDetailsCache,
      ).toHaveBeenCalledWith('user1', id);
    });

    it('writes a public application back to the same public URL without If-Match', async () => {
      const { dialClient, service } = makeService();
      const { getCustomApplicationSpy, saveCustomApplicationSpy } =
        mockUpdateApplicationSdk(dialClient);
      const publicId = 'applications/public/team/My%20App__0.0.1';

      const result = await service.updateApplication(
        'user1',
        'token',
        publicId,
        updateBody,
      );

      expect(result).toEqual({ id: publicId });
      expect(getCustomApplicationSpy.mock.calls[0]?.[0]).toBe('public');
      expect(saveCustomApplicationSpy).toHaveBeenCalledOnce();
      const [bucket, path, options] = saveCustomApplicationSpy.mock.calls[0];
      expect(bucket).toBe('public');
      expect(path).toBe('team/My%20App__0.0.1');
      expect(options.headers).not.toHaveProperty('If-Match');
      expect(options.headers).not.toHaveProperty('If-None-Match');
    });

    it('preserves application_properties, application_type_schema_id, and displayVersion when omitted from the body', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(dialClient);

      await service.updateApplication('user1', 'token', id, updateBody);

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).toMatchObject({
        application_properties: existingApp.application_properties,
        application_type_schema_id: existingApp.application_type_schema_id,
        displayVersion: existingApp.displayVersion,
      });
    });

    it('keeps a stored version longer than 64 characters when the update omits version', async () => {
      const { dialClient, service, deploymentsService } = makeService();
      const longVersion = 'v'.repeat(70);
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(
        dialClient,
        okResponse({ ...existingApp, displayVersion: longVersion }),
      );

      await service.updateApplication('user1', 'token', id, {
        name: 'My App',
        description: 'New description',
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).toMatchObject({ displayVersion: longVersion });
      expect(deploymentsService.listDeployments).not.toHaveBeenCalled();
    });

    it('removes the stored icon when iconUrl is an empty string', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(
        dialClient,
        okResponse({ ...existingApp, iconUrl: 'files/test-bucket/icon.png' }),
      );

      await service.updateApplication('user1', 'token', id, {
        ...updateBody,
        iconUrl: '',
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).not.toHaveProperty('iconUrl');
      expect(sentBody).toMatchObject({
        displayName: updateBody.name,
        application_properties: existingApp.application_properties,
      });
    });

    it('removes the stored icon when DIAL Core answers it as icon_url and iconUrl is an empty string', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(
        dialClient,
        okResponse({ ...existingApp, icon_url: 'files/test-bucket/icon.png' }),
      );

      await service.updateApplication('user1', 'token', id, {
        ...updateBody,
        iconUrl: '',
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).not.toHaveProperty('iconUrl');
      expect(sentBody).not.toHaveProperty('icon_url');
    });

    it('replaces stored description_keywords with the camelCase topics only', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(
        dialClient,
        okResponse({ ...existingApp, description_keywords: ['old'] }),
      );

      await service.updateApplication('user1', 'token', id, {
        ...updateBody,
        topics: ['new'],
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).toMatchObject({ descriptionKeywords: ['new'] });
      expect(sentBody).not.toHaveProperty('description_keywords');
    });

    it('keeps the stored icon when iconUrl is omitted', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(
        dialClient,
        okResponse({ ...existingApp, iconUrl: 'files/test-bucket/icon.png' }),
      );

      await service.updateApplication('user1', 'token', id, updateBody);

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).toMatchObject({ iconUrl: 'files/test-bucket/icon.png' });
    });

    it('preserves application_properties when applicationProperties is explicitly null', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(dialClient);

      await service.updateApplication('user1', 'token', id, {
        ...updateBody,
        applicationProperties: null,
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).toMatchObject({
        application_properties: existingApp.application_properties,
      });
    });

    it('fully replaces application_properties when applicationProperties is supplied', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(dialClient);
      const newProperties = {
        orchestrator: { system_prompt: { type: 'custom', content: 'v2' } },
        contexts: [],
        tool_sets: [],
        skills: ['weather'],
      };

      await service.updateApplication('user1', 'token', id, {
        ...updateBody,
        applicationProperties: newProperties,
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).toMatchObject({
        application_properties: newProperties,
        application_type_schema_id: existingApp.application_type_schema_id,
        displayVersion: existingApp.displayVersion,
      });
    });

    it('preserves empty arrays inside applicationProperties as a deliberate clear', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(dialClient);

      await service.updateApplication('user1', 'token', id, {
        ...updateBody,
        applicationProperties: { tool_sets: [] },
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).toMatchObject({
        application_properties: { tool_sets: [] },
      });
    });

    it("does NOT hoist endpoint/features/inputAttachmentTypes/maxInputAttachments out of applicationProperties (regression: this used to strip a Quick App's own features key)", async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(dialClient);

      await service.updateApplication('user1', 'token', id, {
        ...updateBody,
        applicationProperties: {
          endpoint: 'https://x.example/chat',
          features: { timestamp: true },
          inputAttachmentTypes: ['image/png'],
          maxInputAttachments: 3,
          tool_sets: [],
        },
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).toMatchObject({
        application_properties: {
          endpoint: 'https://x.example/chat',
          features: { timestamp: true },
          inputAttachmentTypes: ['image/png'],
          maxInputAttachments: 3,
          tool_sets: [],
        },
      });
      // None of the four keys were lifted to the top level of the DIAL Core body.
      expect(sentBody).not.toHaveProperty('endpoint');
      expect(sentBody).not.toHaveProperty('features');
      expect(sentBody).not.toHaveProperty('inputAttachmentTypes');
      expect(sentBody).not.toHaveProperty('maxInputAttachments');
    });

    it('a top-level field and the same-named key inside applicationProperties are independent (no hoist/precedence to reconcile)', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(dialClient);

      await service.updateApplication('user1', 'token', id, {
        ...updateBody,
        endpoint: 'https://a.example',
        applicationProperties: { endpoint: 'https://b.example' },
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).toMatchObject({
        endpoint: 'https://a.example',
        application_properties: { endpoint: 'https://b.example' },
      });
    });

    it('does not merge topics when omitted', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(dialClient);

      await service.updateApplication('user1', 'token', id, updateBody);

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).not.toHaveProperty('descriptionKeywords');
    });

    it('replaces a previously plain-string displayName with a locale map when locales is provided', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(dialClient);

      await service.updateApplication('user1', 'token', id, {
        ...updateBody,
        locales: [{ language: 'de', name: 'Aktualisierte App' }],
        primaryLocale: 'en',
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).toMatchObject({
        displayName: { en: 'Updated App', de: 'Aktualisierte App' },
      });
    });

    it('drops a previously configured locale map when an update omits locales (full-replacement semantics)', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(
        dialClient,
        okResponse({
          ...existingApp,
          displayName: { en: 'My App', de: 'Meine App' },
        }),
      );

      await service.updateApplication('user1', 'token', id, updateBody);

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).toMatchObject({
        displayName: 'Updated App',
      });
    });

    it('throws NotFoundException when the existing application fetch returns 404', async () => {
      const { dialClient, service } = makeService();
      mockUpdateApplicationSdk(dialClient, errResponse(404));

      await expect(
        service.updateApplication('u', 't', id, updateBody),
      ).rejects.toThrow(HttpException);
    });

    it('throws ForbiddenException when saveCustomApplication returns 403', async () => {
      const { dialClient, service } = makeService();
      mockUpdateApplicationSdk(dialClient, undefined, errResponse(403));

      await expect(
        service.updateApplication('u', 't', id, updateBody),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws a coded ForbiddenException without the resource path when Core reports a missing dependency', async () => {
      const { dialClient, service } = makeService();
      mockUpdateApplicationSdk(
        dialClient,
        undefined,
        errResponse(403, `${DEPENDENT_RESOURCE_BODY} files/b/folder/doc.pdf`),
      );

      const error = await service
        .updateApplication('u', 't', id, updateBody)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ForbiddenException);
      const response = (error as ForbiddenException).getResponse() as {
        code: string;
        message: string;
      };
      expect(response.code).toBe(ApplicationErrorCode.DependentResourceMissing);
      expect(response.message).not.toContain('doc.pdf');
    });

    it('keeps the generic 403 when the Core body is another text', async () => {
      const { dialClient, service } = makeService();
      mockUpdateApplicationSdk(
        dialClient,
        undefined,
        errResponse(403, "You don't have an access to: files/b/x.pdf"),
      );

      const error = await service
        .updateApplication('u', 't', id, updateBody)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ForbiddenException);
      expect(
        (error as ForbiddenException).getResponse() as { code?: string },
      ).not.toHaveProperty('code');
    });

    it('throws BadGatewayException when DIAL Core returns a 5xx while saving', async () => {
      const { dialClient, service } = makeService();
      mockUpdateApplicationSdk(dialClient, undefined, errResponse(500));

      await expect(
        service.updateApplication('u', 't', id, updateBody),
      ).rejects.toThrow(BadGatewayException);
    });

    it('throws ServiceUnavailableException on network error', async () => {
      const { dialClient, service } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockRejectedValue(
        new TypeError('fetch failed'),
      );

      await expect(
        service.updateApplication('u', 't', id, updateBody),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('does not invalidate cache when the update fails', async () => {
      const {
        dialClient,
        service,
        cacheManager,
        deploymentsService,
        deploymentsDetailsService,
      } = makeService();
      mockUpdateApplicationSdk(dialClient, undefined, errResponse(409));

      await expect(
        service.updateApplication('user1', 't', id, updateBody),
      ).rejects.toThrow();
      expect(cacheManager.del).not.toHaveBeenCalled();
      expect(deploymentsService.invalidateListCache).not.toHaveBeenCalled();
      expect(
        deploymentsDetailsService.invalidateDetailsCache,
      ).not.toHaveBeenCalled();
    });

    it('forces features.skills_supported to true when updating an existing Quick App, even when features is omitted', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(
        dialClient,
        okResponse({
          ...existingApp,
          application_type_schema_id:
            'https://mydial.epam.com/schema/quickapps2',
        }),
      );

      await service.updateApplication('user1', 'token', id, updateBody);

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody.features).toEqual({ skills_supported: true });
    });

    it('does not add skills_supported when updating a non-Quick-App', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockUpdateApplicationSdk(dialClient);

      await service.updateApplication('user1', 'token', id, updateBody);

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).not.toHaveProperty('features');
    });
  });
});

/*
 * Regression coverage for two bugs found in review of the initial
 * applicationProperties/update-cache change: (1) hoistApplicationFields was
 * being applied on update too, silently stripping a Quick App's own
 * application_properties.features key (e.g. `timestamp`); (2) updateApplication
 * never invalidated the GET .../details cache, so re-opening Edit right after a
 * save could load (and then resave) a stale, pre-update configuration. These use
 * a real DeploymentsDetailsService wired to the same in-memory cache Map as
 * ApplicationsService, instead of a mock, so the cache-invalidation contract
 * between the two services is actually exercised end to end.
 */
describe('updateApplication + GET .../details cache interaction (regression)', () => {
  const id = 'applications/bucket/quick-app__1.0.0';

  it("a Quick App's own application_properties.features survives a read → save → read round trip", async () => {
    const { sdkClient, applicationsService, deploymentsDetailsService } =
      makeIntegrationDeps();

    const initialProperties = {
      features: { timestamp: true },
      orchestrator: { system_prompt: { type: 'custom' } },
    };
    const updatedProperties = {
      features: { timestamp: false },
      orchestrator: { system_prompt: { type: 'custom' } },
      skills: ['weather'],
    };

    // 1. Initial read.
    sdkClient.getApplication.mockResolvedValueOnce(
      okResponse({ id, application_properties: initialProperties }),
    );
    sdkClient.getCustomApplication.mockResolvedValueOnce(okResponse({}));
    const before = await deploymentsDetailsService.getDeploymentDetails(
      'user1',
      id,
      'token',
    );
    expect(before.applicationDetails?.applicationProperties).toEqual(
      initialProperties,
    );

    // 2. Save: applicationProperties still carries its own `features` key.
    sdkClient.getCustomApplication.mockResolvedValueOnce(
      okResponse({
        displayName: 'Quick App',
        displayVersion: '1.0.0',
        application_type_schema_id: 'https://mydial.epam.com/schema/quickapps2',
        application_properties: initialProperties,
      }),
    );
    sdkClient.saveCustomApplication.mockResolvedValueOnce(okResponse({}));
    await applicationsService.updateApplication('user1', 'token', id, {
      name: 'Quick App',
      applicationProperties: updatedProperties,
    });

    const [, , { body: sentBody }] =
      sdkClient.saveCustomApplication.mock.calls[0];
    expect(sentBody.application_properties).toEqual(updatedProperties);
    /*
     * The hoist bug used to lift `features` to the top level, stripping it
     * from application_properties before it reached DIAL Core. The top-level
     * `features` seen here comes only from the Quick-App skills_supported
     * force-set, not from a hoist of application_properties.features.
     */
    expect(sentBody.features).toEqual({ skills_supported: true });
    expect(sentBody.application_properties.features).toEqual({
      timestamp: false,
    });

    // 3. Re-read: must reflect the saved Quick App features, not the original.
    sdkClient.getApplication.mockResolvedValueOnce(
      okResponse({ id, application_properties: updatedProperties }),
    );
    sdkClient.getCustomApplication.mockResolvedValueOnce(okResponse({}));
    const after = await deploymentsDetailsService.getDeploymentDetails(
      'user1',
      id,
      'token',
    );
    expect(after.applicationDetails?.applicationProperties).toEqual(
      updatedProperties,
    );
    expect(sdkClient.getApplication).toHaveBeenCalledTimes(2);
  });

  it('an immediate re-read after save does not return the details cache entry populated before the save', async () => {
    const { sdkClient, applicationsService, deploymentsDetailsService } =
      makeIntegrationDeps();

    const staleProperties = { tool_sets: ['old-toolset'] };
    const freshProperties = { tool_sets: ['new-toolset'] };

    // 1. Pre-populate the details cache (e.g. the Edit form's initial load).
    sdkClient.getApplication.mockResolvedValueOnce(
      okResponse({ id, application_properties: staleProperties }),
    );
    sdkClient.getCustomApplication.mockResolvedValueOnce(okResponse({}));
    const cached = await deploymentsDetailsService.getDeploymentDetails(
      'user1',
      id,
      'token',
    );
    expect(cached.applicationDetails?.applicationProperties).toEqual(
      staleProperties,
    );

    // 2. Save a change to the configuration.
    sdkClient.getCustomApplication.mockResolvedValueOnce(
      okResponse({
        displayName: 'Quick App',
        displayVersion: '1.0.0',
        application_properties: staleProperties,
      }),
    );
    sdkClient.saveCustomApplication.mockResolvedValueOnce(okResponse({}));
    await applicationsService.updateApplication('user1', 'token', id, {
      name: 'Quick App',
      applicationProperties: freshProperties,
    });

    /*
     * 3. Immediately re-open Edit: must NOT return the 60 s-cached, pre-save
     * snapshot populated in step 1.
     */
    sdkClient.getApplication.mockResolvedValueOnce(
      okResponse({ id, application_properties: freshProperties }),
    );
    sdkClient.getCustomApplication.mockResolvedValueOnce(okResponse({}));
    const fresh = await deploymentsDetailsService.getDeploymentDetails(
      'user1',
      id,
      'token',
    );

    expect(fresh.applicationDetails?.applicationProperties).toEqual(
      freshProperties,
    );
    /*
     * A cache hit would have returned `cached`'s value without a second
     * getApplication call — this proves the cache was actually invalidated.
     */
    expect(sdkClient.getApplication).toHaveBeenCalledTimes(2);
  });

  it('keeps a details fetch that read DIAL Core before the save out of the cache and of later reads', async () => {
    const { sdkClient, applicationsService, deploymentsDetailsService, store } =
      makeIntegrationDeps();
    const detailsKey = `deployments:details:user1:${id}`;
    const staleProperties = { tool_sets: ['old-toolset'] };
    const freshProperties = { tool_sets: ['new-toolset'] };

    /* A tiny DIAL Core: reads snapshot the stored properties when called, a save replaces them. */
    let stored: Record<string, unknown> = staleProperties;
    let releaseFirstRead: () => void = () => undefined;
    sdkClient.getApplication.mockImplementation(() =>
      Promise.resolve(okResponse({ id, application_properties: stored })),
    );
    sdkClient.getCustomApplication.mockImplementation(async () => {
      const snapshot = okResponse({
        displayName: 'Quick App',
        displayVersion: '1.0.0',
        application_properties: stored,
      });
      if (sdkClient.getCustomApplication.mock.calls.length === 1) {
        await new Promise<void>((resolve) => {
          releaseFirstRead = resolve;
        });
      }
      return snapshot;
    });
    sdkClient.saveCustomApplication.mockImplementation(
      (_bucket: string, _path: string, { body }: { body: never }) => {
        stored = (body as { application_properties: Record<string, unknown> })
          .application_properties;
        return Promise.resolve(okResponse({}));
      },
    );

    /* The Edit form's load has read the pre-save state but not finished yet. */
    const beforeSave = deploymentsDetailsService.getDeploymentDetails(
      'user1',
      id,
      'token',
    );
    await vi.waitFor(() =>
      expect(sdkClient.getCustomApplication).toHaveBeenCalledOnce(),
    );

    await applicationsService.updateApplication('user1', 'token', id, {
      name: 'Quick App',
      applicationProperties: freshProperties,
    });
    const afterSave = await deploymentsDetailsService.getDeploymentDetails(
      'user1',
      id,
      'token',
    );

    releaseFirstRead();
    expect(
      (await beforeSave).applicationDetails?.applicationProperties,
    ).toEqual(staleProperties);
    expect(afterSave.applicationDetails?.applicationProperties).toEqual(
      freshProperties,
    );
    expect(
      (store.get(detailsKey) as typeof afterSave).applicationDetails
        ?.applicationProperties,
    ).toEqual(freshProperties);

    const reopened = await deploymentsDetailsService.getDeploymentDetails(
      'user1',
      id,
      'token',
    );
    expect(reopened.applicationDetails?.applicationProperties).toEqual(
      freshProperties,
    );
    expect(sdkClient.getApplication).toHaveBeenCalledTimes(2);
  });
});
