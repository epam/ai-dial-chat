import {
  ForbiddenException,
  BadGatewayException,
  BadRequestException,
  ConflictException,
  HttpException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../dial/dial-client.service';
import type { CreateApplicationBodyDto } from '../dto/create-application.dto';
import { ApplicationErrorCode } from '../types/application-error-code.enum';
import {
  okResponse,
  errResponse,
  DEPENDENT_RESOURCE_BODY,
  makeService,
  client,
  withBucket,
  entry,
} from './applications.fixtures';

describe('ApplicationsWriteService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('createApplication', () => {
    const body: CreateApplicationBodyDto = {
      name: 'My App',
      type: 'https://mydial.epam.com/custom_application_schemas/quickapps2',
    };

    const mockCreateApplicationSdk = (
      dialClient: DialClientService,
      bucketResponse = okResponse({ bucket: 'test-bucket' }),
      saveResponse = okResponse({}),
    ) => {
      const getUserBucketSpy = vi
        .spyOn(dialClient.client, 'getUserBucket')
        .mockResolvedValue(bucketResponse);
      const saveCustomApplicationSpy = vi
        .spyOn(dialClient.client, 'saveCustomApplication')
        .mockResolvedValue(saveResponse);

      return { getUserBucketSpy, saveCustomApplicationSpy };
    };

    describe('duplicate identity', () => {
      const ownAgent = (
        overrides: Record<string, unknown> = {},
      ): Record<string, unknown> => ({
        id: 'applications/test-bucket/My%20App__1.0.0',
        type: 'application',
        displayName: 'My App',
        displayVersion: '1.0.0',
        interfaces: ['chat'],
        isMy: true,
        ...overrides,
      });

      it('rejects a second agent with the same name and version and writes nothing', async () => {
        const { dialClient, service, deploymentsService, cacheManager } =
          makeService();
        const { saveCustomApplicationSpy } =
          mockCreateApplicationSdk(dialClient);
        vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
          deployments: [ownAgent()],
        } as never);

        const error = await service
          .createApplication('user1', 'token', { ...body, createOnly: true })
          .catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ConflictException);
        expect((error as ConflictException).getResponse()).toMatchObject({
          code: 'name-taken-agent',
        });
        expect(saveCustomApplicationSpy).not.toHaveBeenCalled();
        expect(cacheManager.del).not.toHaveBeenCalled();
      });

      it('reads the deployments list fresh', async () => {
        const { dialClient, service, deploymentsService } = makeService();
        mockCreateApplicationSdk(dialClient);

        await service.createApplication('user1', 'token', {
          ...body,
          createOnly: true,
        });

        expect(deploymentsService.listDeployments).toHaveBeenCalledWith(
          'user1',
          'token',
          'test-bucket',
          undefined,
          true,
        );
      });

      it('accepts the same name and version in a different folder', async () => {
        const { dialClient, service, deploymentsService } = makeService();
        const { saveCustomApplicationSpy } =
          mockCreateApplicationSdk(dialClient);
        vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
          deployments: [
            ownAgent({
              id: 'applications/test-bucket/Design/My%20App__1.0.0',
            }),
          ],
        } as never);

        await service.createApplication('user1', 'token', {
          ...body,
          createOnly: true,
          folderPath: 'Research',
        });

        expect(saveCustomApplicationSpy).toHaveBeenCalledOnce();
      });

      it('accepts a different version of the same name', async () => {
        const { dialClient, service, deploymentsService } = makeService();
        const { saveCustomApplicationSpy } =
          mockCreateApplicationSdk(dialClient);
        vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
          deployments: [ownAgent()],
        } as never);

        await service.createApplication('user1', 'token', {
          ...body,
          version: '1.1.0',
          createOnly: true,
        });

        expect(saveCustomApplicationSpy).toHaveBeenCalledOnce();
      });

      it('ignores an own toolset with the same name because it competes in another tab', async () => {
        const { dialClient, service, deploymentsService, toolsetsListing } =
          makeService();
        const { saveCustomApplicationSpy } =
          mockCreateApplicationSdk(dialClient);
        vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
          deployments: [],
        } as never);

        await service.createApplication('user1', 'token', {
          ...body,
          createOnly: true,
        });

        expect(saveCustomApplicationSpy).toHaveBeenCalledOnce();
        expect(toolsetsListing.listToolsets).not.toHaveBeenCalled();
      });

      it('reuses a name freed by a rename at the next free path', async () => {
        const { dialClient, service, deploymentsService } = makeService();
        const { saveCustomApplicationSpy } =
          mockCreateApplicationSdk(dialClient);
        saveCustomApplicationSpy
          .mockResolvedValueOnce(errResponse(412))
          .mockResolvedValueOnce(okResponse({}));
        vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
          deployments: [ownAgent({ displayName: 'My App renamed' })],
        } as never);

        const result = await service.createApplication('user1', 'token', {
          ...body,
          createOnly: true,
        });

        expect(result).toEqual({
          id: 'applications/test-bucket/My%20App-2__1.0.0',
        });
      });

      it('answers the coded 409 when a concurrent create took the same identity', async () => {
        const { dialClient, service, deploymentsService, cacheManager } =
          makeService();
        const { saveCustomApplicationSpy } =
          mockCreateApplicationSdk(dialClient);
        saveCustomApplicationSpy.mockResolvedValue(errResponse(412));
        vi.mocked(deploymentsService.listDeployments)
          .mockResolvedValueOnce({ deployments: [] } as never)
          .mockResolvedValue({ deployments: [ownAgent()] } as never);

        const error = await service
          .createApplication('user1', 'token', { ...body, createOnly: true })
          .catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ConflictException);
        expect((error as ConflictException).getResponse()).toMatchObject({
          code: 'name-taken-agent',
        });
        expect(saveCustomApplicationSpy).toHaveBeenCalledOnce();
        expect(cacheManager.del).not.toHaveBeenCalled();
      });

      it('does not check a create that is not create-only', async () => {
        const { dialClient, service, deploymentsService } = makeService();
        mockCreateApplicationSdk(dialClient);

        await service.createApplication('user1', 'token', body);

        expect(deploymentsService.listDeployments).not.toHaveBeenCalled();
      });

      it('writes nothing when the deployments read fails', async () => {
        const { dialClient, service, deploymentsService } = makeService();
        const { saveCustomApplicationSpy } =
          mockCreateApplicationSdk(dialClient);
        vi.mocked(deploymentsService.listDeployments).mockRejectedValue(
          new ServiceUnavailableException(),
        );

        await expect(
          service.createApplication('user1', 'token', {
            ...body,
            createOnly: true,
          }),
        ).rejects.toBeInstanceOf(ServiceUnavailableException);
        expect(saveCustomApplicationSpy).not.toHaveBeenCalled();
      });
    });

    it('creates at the next free path when the name path is already taken', async () => {
      const { dialClient, service, cacheManager } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);
      saveCustomApplicationSpy
        .mockResolvedValueOnce(errResponse(412))
        .mockResolvedValueOnce(errResponse(412));
      const result = await service.createApplication('user1', 'token', {
        ...body,
        createOnly: true,
      });
      expect(
        saveCustomApplicationSpy.mock.calls.map(([, path]) => path),
      ).toEqual(['My%20App__1.0.0', 'My%20App-2__1.0.0', 'My%20App-3__1.0.0']);
      for (const [, , options] of saveCustomApplicationSpy.mock.calls) {
        expect(options.headers).toEqual({
          Authorization: 'Bearer token',
          'If-None-Match': '*',
        });
      }
      /* The retried request still carries the name the user entered. */
      expect(saveCustomApplicationSpy.mock.calls[2][2].body).toBe(
        saveCustomApplicationSpy.mock.calls[0][2].body,
      );
      expect(result).toEqual({
        id: 'applications/test-bucket/My%20App-3__1.0.0',
      });
      expect(cacheManager.del).toHaveBeenCalledWith('applications:list:user1');
    });

    it('rejects with 409 once every candidate path is taken, without invalidating caches', async () => {
      const { dialClient, service, cacheManager } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(
        dialClient,
        undefined,
        errResponse(412),
      );
      await expect(
        service.createApplication('user1', 'token', {
          ...body,
          createOnly: true,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(saveCustomApplicationSpy).toHaveBeenCalledTimes(20);
      expect(saveCustomApplicationSpy).toHaveBeenLastCalledWith(
        'test-bucket',
        'My%20App-20__1.0.0',
        expect.objectContaining({
          headers: { Authorization: 'Bearer token', 'If-None-Match': '*' },
        }),
      );
      expect(cacheManager.del).not.toHaveBeenCalled();
    });

    it('does not retry a create-only request on a non-conflict error', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(
        dialClient,
        undefined,
        errResponse(403),
      );
      await expect(
        service.createApplication('user1', 'token', {
          ...body,
          createOnly: true,
        }),
      ).rejects.toThrow();
      expect(saveCustomApplicationSpy).toHaveBeenCalledOnce();
    });

    it('creates inside the requested folder and keeps create-only candidates there', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);
      saveCustomApplicationSpy.mockResolvedValueOnce(errResponse(412));
      const result = await service.createApplication('user1', 'token', {
        ...body,
        createOnly: true,
        folderPath: 'My Design/Audit',
      });
      expect(saveCustomApplicationSpy).toHaveBeenNthCalledWith(
        1,
        'test-bucket',
        'My%20Design/Audit/My%20App__1.0.0',
        expect.anything(),
      );
      expect(saveCustomApplicationSpy).toHaveBeenNthCalledWith(
        2,
        'test-bucket',
        'My%20Design/Audit/My%20App-2__1.0.0',
        expect.anything(),
      );
      expect(result).toEqual({
        id: 'applications/test-bucket/My%20Design/Audit/My%20App-2__1.0.0',
      });
    });

    it('clears the list caches after a create-only save so the new version shows in the next listing', async () => {
      const { dialClient, service, cacheManager, deploymentsService } =
        makeService();
      mockCreateApplicationSdk(dialClient);

      await service.createApplication('user1', 'token', {
        ...body,
        createOnly: true,
        version: '2.0.0',
      });

      expect(cacheManager.del).toHaveBeenCalledWith('applications:list:user1');
      expect(deploymentsService.invalidateListCache).toHaveBeenCalledWith(
        'user1',
      );
    });

    it('creates at the bucket root when folderPath is empty', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);
      await service.createApplication('user1', 'token', {
        ...body,
        folderPath: '',
      });
      expect(saveCustomApplicationSpy).toHaveBeenCalledWith(
        'test-bucket',
        'My%20App__1.0.0',
        expect.anything(),
      );
    });

    it('keeps legacy writes unconditional when createOnly is absent', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);
      await service.createApplication('user1', 'token', body);
      expect(
        saveCustomApplicationSpy.mock.calls[0][2].headers,
      ).not.toHaveProperty('If-None-Match');
    });

    it('preserves all template settings independently of Core attachment capabilities', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);
      const properties = {
        features: { timestamp: null, file_loading: { size_limit: 123 } },
        endpoint: 'schema-specific-value',
        inputAttachmentTypes: ['schema-specific-value'],
        maxInputAttachments: 99,
        orchestrator: {
          deployment: {
            deployment_id: 'model-a',
            parameters: { temperature: 0.3 },
          },
        },
        unknownOption: { enabled: true },
      };
      await service.createApplication('user1', 'token', {
        ...body,
        createOnly: true,
        preserveApplicationProperties: true,
        applicationProperties: properties,
        inputAttachmentTypes: ['image/png'],
        maxInputAttachments: 3,
      });
      const sentBody = saveCustomApplicationSpy.mock.calls[0][2].body;
      expect(sentBody).toMatchObject({
        application_properties: properties,
        features: { skills_supported: true },
        inputAttachmentTypes: ['image/png'],
        maxInputAttachments: 3,
      });
      expect(sentBody?.features).not.toHaveProperty('timestamp');
      expect(sentBody).not.toHaveProperty('endpoint');
    });

    it('creates application, returns composite id, and invalidates cache', async () => {
      const { dialClient, service, cacheManager, deploymentsService } =
        makeService();
      mockCreateApplicationSdk(dialClient);

      const result = await service.createApplication(
        'user1',
        'token-abc',
        body,
      );
      expect(result).toEqual({
        id: 'applications/test-bucket/My%20App__1.0.0',
      });
      expect(cacheManager.del).toHaveBeenCalledWith('applications:list:user1');
      expect(deploymentsService.invalidateListCache).toHaveBeenCalledWith(
        'user1',
      );
    });

    it('uses provided version in path and body', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);

      const result = await service.createApplication('user1', 't', {
        ...body,
        version: '2.0',
      });
      expect(result.id).toBe('applications/test-bucket/My%20App__2.0');
      expect(saveCustomApplicationSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('My%20App__2.0'),
        expect.objectContaining({
          body: expect.objectContaining({ displayVersion: '2.0' }),
        }),
      );
    });

    it('encodes a plus sign of the version in the stored path', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);

      const result = await service.createApplication('user1', 't', {
        ...body,
        version: '1.0+build5',
      });

      expect(result.id).toBe('applications/test-bucket/My%20App__1.0%2Bbuild5');
      expect(saveCustomApplicationSpy).toHaveBeenCalledWith(
        expect.anything(),
        'My%20App__1.0%2Bbuild5',
        expect.objectContaining({
          body: expect.objectContaining({ displayVersion: '1.0+build5' }),
        }),
      );
    });

    it('surfaces the Core 400 for a name and 64-character version that exceed the segment limit', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);
      saveCustomApplicationSpy.mockResolvedValue(errResponse(400));

      await expect(
        service.createApplication('user1', 't', {
          ...body,
          name: 'n'.repeat(250),
          version: 'v'.repeat(64),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('defaults version to 1.0.0 when not provided', async () => {
      const { dialClient, service } = makeService();
      mockCreateApplicationSdk(dialClient);

      const result = await service.createApplication('user1', 't', body);
      expect(result.id).toContain('__1.0.0');
    });

    it('maps DTO fields to DIAL Core SDK application body', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);

      await service.createApplication('user1', 'token', {
        name: 'My App',
        type: 'https://mydial.epam.com/custom_application_schemas/quickapps2',
        description: 'A description',
        iconUrl: 'https://example.com/icon.svg',
        version: '1.0',
      });

      expect(saveCustomApplicationSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({
          body: {
            displayName: 'My App',
            displayVersion: '1.0',
            application_type_schema_id:
              'https://mydial.epam.com/custom_application_schemas/quickapps2',
            description: 'A description',
            iconUrl: 'https://example.com/icon.svg',
            features: {
              system_prompt_supported: false,
              skills_supported: true,
            },
          },
        }),
      );
    });

    it('composes displayName/description as locale maps when locales is provided', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);

      await service.createApplication('user1', 'token', {
        ...body,
        description: 'A description',
        locales: [
          {
            language: 'de',
            name: 'Meine App',
            description: 'Eine Beschreibung',
          },
        ],
        primaryLocale: 'en',
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).toMatchObject({
        displayName: { en: 'My App', de: 'Meine App' },
        description: { en: 'A description', de: 'Eine Beschreibung' },
      });
    });

    it('still produces a plain-string displayName when locales is omitted (regression guard)', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);

      await service.createApplication('user1', 'token', body);

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).toMatchObject({ displayName: 'My App' });
    });

    it('maps topics to descriptionKeywords in SDK body', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);

      await service.createApplication('user1', 'token', {
        ...body,
        topics: ['nlp', 'assistant'],
      });

      expect(saveCustomApplicationSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({
          body: expect.objectContaining({
            descriptionKeywords: ['nlp', 'assistant'],
          }),
        }),
      );
      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).not.toHaveProperty('topics');
    });

    it('forwards Authorization header to bucket and save application SDK calls', async () => {
      const { dialClient, service } = makeService();
      const { getUserBucketSpy, saveCustomApplicationSpy } =
        mockCreateApplicationSdk(dialClient);

      await service.createApplication('user1', 'my-token', body);
      expect(getUserBucketSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer my-token',
          }),
        }),
      );
      expect(saveCustomApplicationSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer my-token',
          }),
        }),
      );
    });

    it('throws UnauthorizedException when bucket call returns 401', async () => {
      const { dialClient, service } = makeService();
      mockCreateApplicationSdk(dialClient, errResponse(401));
      await expect(service.createApplication('u', 't', body)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('throws BadGatewayException when bucket call returns an empty body', async () => {
      const { dialClient, service } = makeService();
      mockCreateApplicationSdk(dialClient, okResponse(null));
      await expect(service.createApplication('u', 't', body)).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('throws ForbiddenException when PUT returns 403', async () => {
      const { dialClient, service } = makeService();
      mockCreateApplicationSdk(dialClient, undefined, errResponse(403));
      await expect(service.createApplication('u', 't', body)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('returns the coded 403 for a create-only save without retrying', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(
        dialClient,
        undefined,
        errResponse(403, `${DEPENDENT_RESOURCE_BODY} files/b/doc.pdf`),
      );

      const error = await service
        .createApplication('u', 't', { ...body, createOnly: true })
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ForbiddenException);
      expect(
        ((error as ForbiddenException).getResponse() as { code: string }).code,
      ).toBe(ApplicationErrorCode.DependentResourceMissing);
      expect(saveCustomApplicationSpy).toHaveBeenCalledOnce();
    });

    it('throws a coded ForbiddenException without the resource path when Core reports a missing dependency', async () => {
      const { dialClient, service } = makeService();
      mockCreateApplicationSdk(
        dialClient,
        undefined,
        errResponse(403, `${DEPENDENT_RESOURCE_BODY} files/b/folder/doc.pdf`),
      );

      const error = await service
        .createApplication('u', 't', body)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ForbiddenException);
      const response = (error as ForbiddenException).getResponse() as {
        code: string;
        message: string;
      };
      expect(response.code).toBe(ApplicationErrorCode.DependentResourceMissing);
      expect(response.message).not.toContain('doc.pdf');
    });

    it('throws HttpException(429) when PUT returns 429', async () => {
      const { dialClient, service } = makeService();
      mockCreateApplicationSdk(dialClient, undefined, errResponse(429));
      await expect(service.createApplication('u', 't', body)).rejects.toThrow(
        HttpException,
      );
    });

    it('throws ServiceUnavailableException on network error', async () => {
      const { dialClient, service } = makeService();
      vi.spyOn(dialClient.client, 'getUserBucket').mockRejectedValue(
        new TypeError('fetch failed'),
      );
      await expect(service.createApplication('u', 't', body)).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('does not invalidate cache when PUT returns error', async () => {
      const { dialClient, service, cacheManager, deploymentsService } =
        makeService();
      mockCreateApplicationSdk(dialClient, undefined, errResponse(409));
      await expect(
        service.createApplication('user1', 't', body),
      ).rejects.toThrow();
      expect(cacheManager.del).not.toHaveBeenCalled();
      expect(deploymentsService.invalidateListCache).not.toHaveBeenCalled();
    });

    it('forces features.skills_supported to true for a Quick App with no applicationProperties.features', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);

      await service.createApplication('user1', 'token', body);

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody.features).toEqual({
        system_prompt_supported: false,
        skills_supported: true,
      });
    });

    it('lets caller-supplied features override the system_prompt_supported default for a Quick App', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);

      await service.createApplication('user1', 'token', {
        ...body,
        applicationProperties: { features: { system_prompt_supported: true } },
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody.features).toEqual({
        system_prompt_supported: true,
        skills_supported: true,
      });
    });

    it('stores explicit top-level features without the system_prompt_supported default for a Quick App', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);

      await service.createApplication('user1', 'token', {
        ...body,
        preserveApplicationProperties: true,
        applicationProperties: {
          features: { file_loading: { size_limit: 1 } },
        },
        features: { tools_supported: true },
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody.features).toEqual({
        tools_supported: true,
        skills_supported: true,
      });
      expect(sentBody.application_properties).toEqual({
        features: { file_loading: { size_limit: 1 } },
      });
    });

    it('prefers explicit top-level features over hoisted ones', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);

      await service.createApplication('user1', 'token', {
        ...body,
        applicationProperties: { features: { timestamp: true } },
        features: { system_prompt_supported: true },
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody.features).toEqual({
        system_prompt_supported: true,
        skills_supported: true,
      });
    });

    it('merges skills_supported alongside caller-supplied features for a Quick App', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);

      await service.createApplication('user1', 'token', {
        ...body,
        applicationProperties: { features: { timestamp: true } },
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody.features).toEqual({
        system_prompt_supported: false,
        timestamp: true,
        skills_supported: true,
      });
    });

    it('does not add skills_supported for a non-Quick-App create', async () => {
      const { dialClient, service } = makeService();
      const { saveCustomApplicationSpy } = mockCreateApplicationSdk(dialClient);

      await service.createApplication('user1', 'token', {
        name: 'My App',
        type: 'https://mydial.epam.com/schema',
      });

      const [, , { body: sentBody }] = saveCustomApplicationSpy.mock.calls[0];
      expect(sentBody).not.toHaveProperty('features');
    });
  });

  describe('deleteApplication', () => {
    const id = 'applications/test-bucket/My%20App__0.0.1';

    it.each(['applications/b?admin=1/app', 'applications/b#/app'])(
      'refuses %s before any Core call, because the bucket would rewrite the URL',
      async (badId) => {
        const { dialClient, service } = makeService();
        const deleteSpy = vi.spyOn(
          dialClient.client,
          'deleteCustomApplication',
        );

        await expect(
          service.deleteApplication('user1', 'token', badId),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(deleteSpy).not.toHaveBeenCalled();
      },
    );

    it('DELETEs the application id path and invalidates cache', async () => {
      const { dialClient, service, cacheManager } = makeService();
      const deleteSpy = vi
        .spyOn(dialClient.client, 'deleteCustomApplication')
        .mockResolvedValue(okResponse({}));

      await service.deleteApplication('user1', 'token', id);
      expect(deleteSpy).toHaveBeenCalledWith(
        'test-bucket',
        'My%20App__0.0.1',
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: 'Bearer token' }),
        }),
      );
      expect(cacheManager.del).toHaveBeenCalledWith('applications:list:user1');
    });

    it('invalidates the deployments list cache on successful delete', async () => {
      const { dialClient, service, deploymentsService } = makeService();
      vi.spyOn(dialClient.client, 'deleteCustomApplication').mockResolvedValue(
        okResponse({}),
      );

      await service.deleteApplication('user1', 'token', id);
      expect(deploymentsService.invalidateListCache).toHaveBeenCalledWith(
        'user1',
      );
    });

    it('does not invalidate the deployments list cache when delete returns error', async () => {
      const { dialClient, service, deploymentsService } = makeService();
      vi.spyOn(dialClient.client, 'deleteCustomApplication').mockResolvedValue(
        errResponse(409),
      );

      await expect(
        service.deleteApplication('user1', 't', id),
      ).rejects.toThrow();
      expect(deploymentsService.invalidateListCache).not.toHaveBeenCalled();
    });

    it('resolves bucket via getUserBucket when applicationName has no bucket prefix', async () => {
      const { dialClient, service } = makeService();
      vi.spyOn(dialClient.client, 'getUserBucket').mockResolvedValue(
        okResponse({ bucket: 'my-bucket' }),
      );
      const deleteSpy = vi
        .spyOn(dialClient.client, 'deleteCustomApplication')
        .mockResolvedValue(okResponse({}));

      await service.deleteApplication('user1', 'token', 'my-app__1.0');
      expect(deleteSpy).toHaveBeenCalledWith(
        'my-bucket',
        'my-app__1.0',
        expect.anything(),
      );
    });

    it('throws ForbiddenException when delete returns 403', async () => {
      const { dialClient, service } = makeService();
      vi.spyOn(dialClient.client, 'deleteCustomApplication').mockResolvedValue(
        errResponse(403),
      );
      await expect(service.deleteApplication('u', 't', id)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws ServiceUnavailableException on network error', async () => {
      const { dialClient, service } = makeService();
      vi.spyOn(dialClient.client, 'deleteCustomApplication').mockRejectedValue(
        new TypeError('fetch failed'),
      );
      await expect(service.deleteApplication('u', 't', id)).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('does not invalidate cache when delete returns error', async () => {
      const { dialClient, service, cacheManager } = makeService();
      vi.spyOn(dialClient.client, 'deleteCustomApplication').mockResolvedValue(
        errResponse(409),
      );
      await expect(
        service.deleteApplication('user1', 't', id),
      ).rejects.toThrow();
      expect(cacheManager.del).not.toHaveBeenCalled();
    });
  });

  describe('moveApplication', () => {
    it('rejects a move into a folder that already holds the same identity', async () => {
      const { dialClient, service, deploymentsService } = makeService();
      withBucket(dialClient);
      vi.mocked(deploymentsService.listDeployments).mockResolvedValue({
        deployments: [
          entry('applications/b1/agent__1.0.0'),
          entry('applications/b1/Design/other__1.0.0'),
        ],
      } as never);

      const error = await service
        .moveApplication(
          'user1',
          'token',
          'applications/b1/agent__1.0.0',
          'Design',
        )
        .catch((e: unknown) => e);

      expect((error as ConflictException).getResponse()).toMatchObject({
        code: 'name-taken-agent',
      });
      expect(client(dialClient).moveResource).not.toHaveBeenCalled();
    });

    it('moves an own application into a folder and invalidates caches', async () => {
      const { dialClient, service, cacheManager, deploymentsDetailsService } =
        makeService();
      withBucket(dialClient);
      client(dialClient).moveResource.mockResolvedValue({
        response: { status: 200 },
      } as never);

      const result = await service.moveApplication(
        'user1',
        'token',
        'applications/b1/agent__1.0.0',
        'My Design',
      );

      expect(result).toEqual({
        id: 'applications/b1/My%20Design/agent__1.0.0',
      });
      expect(client(dialClient).moveResource).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token' },
        body: {
          sourceUrl: 'applications/b1/agent__1.0.0',
          destinationUrl: 'applications/b1/My%20Design/agent__1.0.0',
          overwrite: false,
        },
      });
      expect(cacheManager.del).toHaveBeenCalledWith('applications:list:user1');
      expect(
        deploymentsDetailsService.invalidateDetailsCache,
      ).toHaveBeenCalledWith('user1', 'applications/b1/agent__1.0.0');
    });

    it('skips the move when the application is already in the folder', async () => {
      const { dialClient, service } = makeService();
      withBucket(dialClient);

      const result = await service.moveApplication(
        'user1',
        'token',
        'applications/b1/Design/agent__1.0.0',
        'Design',
      );

      expect(result).toEqual({ id: 'applications/b1/Design/agent__1.0.0' });
      expect(client(dialClient).moveResource).not.toHaveBeenCalled();
    });

    it('rejects moving an application from another bucket', async () => {
      const { dialClient, service } = makeService();
      withBucket(dialClient);

      await expect(
        service.moveApplication(
          'user1',
          'token',
          'applications/other/agent__1.0.0',
          'Design',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(client(dialClient).moveResource).not.toHaveBeenCalled();
    });
  });
});
