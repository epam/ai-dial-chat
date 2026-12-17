import { BadGatewayException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { handleDialSdkError } from '../../../common/dial/dial-error.mapper';
import { DIAL_STORED_FILE_NAME_MAX_BYTES } from '../../../common/validators/dial-entity-name.validator';
import type { DialClientService } from '../../../dial/dial-client.service';
import { ConversationErrorCode } from '../../types/conversation-error-code.enum';
import { getConversationTitleMaxBytes } from '../../utils/conversation.utils';
import { ConversationLifecycleService } from '../conversation-lifecycle.service';
import {
  TEST_CONVERSATION,
  setupLifecycleService,
} from './conversation-lifecycle.fixtures';

vi.mock('../../../common/dial/dial-error.mapper', () => ({
  handleDialSdkError: vi.fn(),
}));

describe('ConversationLifecycleService', () => {
  let service: ConversationLifecycleService;
  let mockDialClient: DialClientService;
  let mockConversationNamingService: {
    maybeRenameAfterFirstReply: ReturnType<typeof vi.fn>;
  };
  let mockDeploymentsService: {
    resolveDeploymentItem: ReturnType<typeof vi.fn>;
  };
  let mockPublishedFolderAttachments: {
    resolve: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    ({
      service,
      mockDialClient,
      mockConversationNamingService,
      mockDeploymentsService,
      mockPublishedFolderAttachments,
    } = setupLifecycleService());
  });

  describe('duplicateConversation', () => {
    const SHARED_CONVERSATION = {
      ...TEST_CONVERSATION,
      id: 'shared-bucket/gpt-4o__New chat',
      folderId: 'shared-bucket',
      name: 'New chat',
    };

    const mockGetConversation = (
      conversation: typeof TEST_CONVERSATION = SHARED_CONVERSATION,
    ) =>
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: { ...conversation },
      } as never);

    it('writes a pending background message to the copy as failed and leaves the original untouched', async () => {
      const pendingMessage = {
        role: 'assistant',
        content: '',
        timestamp: 't',
        responseId: 'dial_r1',
        backgroundGeneration: {
          generationId: 'gen-1',
          status: 'pending',
          startedAt: 1,
        },
      };
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: { ...SHARED_CONVERSATION, messages: [pendingMessage] },
      } as never);
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

      await service.duplicateConversation(
        'shared-bucket/gpt-4o__New chat',
        'test-token',
        'test-bucket',
      );

      const body = (
        saveSpy.mock.calls[0][2] as unknown as {
          body: { messages: Array<Record<string, unknown>> };
        }
      ).body;
      expect(body.messages[0]).toMatchObject({
        streamErrorMessage: '',
        backgroundGeneration: { generationId: 'gen-1', status: 'failed' },
      });
      expect(pendingMessage.backgroundGeneration.status).toBe('pending');
    });

    it('writes a live foreground marker to the copy as interrupted and leaves the original untouched', async () => {
      const markedMessage = {
        role: 'assistant',
        content: '',
        timestamp: 't',
        foregroundGeneration: {
          generationId: '9d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6',
          startedAt: 1,
          expiresAt: Date.now() + 60_000,
        },
      };
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: { ...SHARED_CONVERSATION, messages: [markedMessage] },
      } as never);
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

      await service.duplicateConversation(
        'shared-bucket/gpt-4o__New chat',
        'test-token',
        'test-bucket',
      );

      const body = (
        saveSpy.mock.calls[0][2] as unknown as {
          body: { messages: Array<Record<string, unknown>> };
        }
      ).body;
      expect(body.messages[0]).not.toHaveProperty('foregroundGeneration');
      expect(body.messages[0].streamErrorMessage).toBe('');
      expect(markedMessage.foregroundGeneration).toBeDefined();
    });

    it('stores the folder attachments resolved for a conversation read from the public bucket', async () => {
      mockGetConversation();
      mockPublishedFolderAttachments.resolve.mockImplementation(
        async (conversation: { messages: unknown[] }) => ({
          ...conversation,
          messages: [{ role: 'user', content: 'resolved' }],
        }),
      );
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

      await service.duplicateConversation(
        'public/Org/gpt-4o__New chat',
        'test-token',
        'test-bucket',
      );

      expect(mockPublishedFolderAttachments.resolve).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'New chat' }),
        'public/Org/gpt-4o__New chat',
        'test-token',
        'test-bucket',
      );
      const body = (
        saveSpy.mock.calls[0][2] as unknown as {
          body: { messages: Array<Record<string, unknown>> };
        }
      ).body;
      expect(body.messages).toEqual([{ role: 'user', content: 'resolved' }]);
    });

    it('derives the copy title from the plain file name and encodes the copy path once', async () => {
      // No stored display name, so the title must come from the file name.
      mockGetConversation({ ...SHARED_CONVERSATION, name: '' });
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

      await service.duplicateConversation(
        'shared-bucket/gpt-4o__New chat',
        'test-token',
        'test-bucket',
      );

      // The title keeps its real space; only the DIAL Core path encodes it.
      expect(saveSpy).toHaveBeenCalledWith(
        'test-bucket',
        'gpt-4o__New%20chat',
        expect.objectContaining({
          body: expect.objectContaining({ name: 'New chat' }),
        }),
      );
    });

    it('preserves the source display name without adding a numeric suffix', async () => {
      mockGetConversation();
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

      await service.duplicateConversation(
        'shared-bucket/gpt-4o__New chat',
        'test-token',
        'test-bucket',
      );

      expect(saveSpy).toHaveBeenCalledWith(
        'test-bucket',
        'gpt-4o__New%20chat',
        expect.objectContaining({
          body: expect.objectContaining({ name: 'New chat' }),
        }),
      );
    });

    it('regression: does not produce a double suffix when source title ends with a number', async () => {
      mockGetConversation({
        ...SHARED_CONVERSATION,
        id: 'shared-bucket/gpt-4o__New chat 1',
        name: 'New chat 1',
      });
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

      await service.duplicateConversation(
        'shared-bucket/gpt-4o__New chat 1',
        'test-token',
        'test-bucket',
      );

      const savedBody = saveSpy.mock.calls[0][2].body as Record<
        string,
        unknown
      >;
      expect(savedBody.name).toBe('New chat 1');
      expect(savedBody.name).not.toBe('New chat 1 1');
    });

    it('uses the stored name field when the conversation was LLM-renamed', async () => {
      /*
       * Storage path still uses the original first-message name, but JSON name
       * was updated by the LLM to a meaningful title.
       */
      mockGetConversation({
        ...SHARED_CONVERSATION,
        id: 'shared-bucket/gpt-4o__Hello there',
        name: 'AI Discussion',
        llmNamingDone: true,
      });
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

      await service.duplicateConversation(
        'shared-bucket/gpt-4o__Hello there',
        'test-token',
        'test-bucket',
      );

      const savedBody = saveSpy.mock.calls[0][2].body as Record<
        string,
        unknown
      >;
      expect(savedBody.name).toBe('AI Discussion');
      expect(savedBody.name).not.toBe('Hello there');
      // Path built from the LLM-assigned name
      expect(saveSpy).toHaveBeenCalledWith(
        'test-bucket',
        'gpt-4o__AI%20Discussion',
        expect.anything(),
      );
    });

    it('rewrites the duplicate id/folderId to the session bucket', async () => {
      mockGetConversation();
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

      await service.duplicateConversation(
        'shared-bucket/gpt-4o__New chat',
        'test-token',
        'test-bucket',
      );

      expect(saveSpy).toHaveBeenCalledWith(
        'test-bucket',
        'gpt-4o__New%20chat',
        expect.objectContaining({
          body: expect.objectContaining({
            id: 'test-bucket/gpt-4o__New chat',
            folderId: 'test-bucket',
          }),
        }),
      );
    });

    describe('long titles', () => {
      const LONG_TITLE = 'Quarterly debt report '.repeat(12).trim();

      const duplicateLongTitle = async () => {
        mockGetConversation({
          ...SHARED_CONVERSATION,
          id: 'test-bucket/gpt-4o-mini1__Quarterly',
          name: LONG_TITLE,
        });
        const saveSpy = vi.spyOn(mockDialClient.client, 'saveConversation');
        await service.duplicateConversation(
          'test-bucket/gpt-4o-mini1__Quarterly',
          'test-token',
          'test-bucket',
        );
        const body = (
          saveSpy.mock.calls[0][2] as unknown as {
            body: { id: string; name: string };
          }
        ).body;
        return { fileName: body.id.slice('test-bucket/'.length), body };
      };

      it('cuts the title so the copy file name fits the stored file name limit', async () => {
        const { fileName, body } = await duplicateLongTitle();

        expect(Buffer.byteLength(LONG_TITLE, 'utf8')).toBeGreaterThan(
          DIAL_STORED_FILE_NAME_MAX_BYTES,
        );
        expect(fileName).toBe(`gpt-4o-mini1__${body.name}`);
        expect(LONG_TITLE.startsWith(body.name)).toBe(true);
        expect(Buffer.byteLength(body.name, 'utf8')).toBeLessThanOrEqual(
          getConversationTitleMaxBytes('gpt-4o-mini1'),
        );
      });

      it('keeps the copy file name within the limit when a collision adds a UUID', async () => {
        vi.spyOn(
          mockDialClient.client,
          'getConversationMetadata',
        ).mockResolvedValue({ data: { name: 'taken' } } as never);

        const { fileName, body } = await duplicateLongTitle();

        expect(fileName).toMatch(
          new RegExp(`^gpt-4o-mini1__${body.name}__[0-9a-f-]{36}$`),
        );
        expect(Buffer.byteLength(fileName, 'utf8')).toBeLessThanOrEqual(
          DIAL_STORED_FILE_NAME_MAX_BYTES,
        );
      });
    });

    describe('scheduled-task runs', () => {
      const RUN_UUID = 'c7aeee4c-c01f-41f2-b0db-b8a1a39943f5';
      const runPath = `.scheduler/sched_abc/gpt-4o__Morning briefing__${RUN_UUID}`;
      const coreRunPath = `.scheduler/sched_abc/gpt-4o__Morning%20briefing__${RUN_UUID}`;
      const runConversation = {
        ...TEST_CONVERSATION,
        name: 'Morning briefing',
      };

      const duplicate = async (sourcePath: string) => {
        const getSpy = vi
          .spyOn(mockDialClient.client, 'getConversation')
          .mockResolvedValue({ data: { ...runConversation } } as never);
        const saveSpy = vi
          .spyOn(mockDialClient.client, 'saveConversation')
          .mockResolvedValue({ data: {} } as never);
        const result = await service.duplicateConversation(
          sourcePath,
          'test-token',
          'test-bucket',
        );
        return { getSpy, saveSpy, result };
      };

      it('stores the copy of an own run at the bucket root', async () => {
        const { getSpy, saveSpy, result } = await duplicate(
          `test-bucket/${runPath}`,
        );

        expect(getSpy).toHaveBeenCalledWith(
          'test-bucket',
          coreRunPath,
          expect.any(Object),
        );
        expect(saveSpy).toHaveBeenCalledWith(
          'test-bucket',
          'gpt-4o__Morning%20briefing',
          expect.objectContaining({
            body: expect.objectContaining({
              id: 'test-bucket/gpt-4o__Morning briefing',
              folderId: 'test-bucket',
              name: 'Morning briefing',
            }),
          }),
        );
        expect(result.newPath).toBe(
          'conversations/test-bucket/gpt-4o__Morning%20briefing',
        );
      });

      it('stores the copy of a run shared from another bucket in the session bucket', async () => {
        const { saveSpy } = await duplicate(`owner-bucket/${runPath}`);

        expect(saveSpy).toHaveBeenCalledWith(
          'test-bucket',
          'gpt-4o__Morning%20briefing',
          expect.objectContaining({
            body: expect.objectContaining({
              id: 'test-bucket/gpt-4o__Morning briefing',
              folderId: 'test-bucket',
            }),
          }),
        );
      });

      it('checks the stripped path for a collision and keeps a collision UUID outside .scheduler', async () => {
        const metadataSpy = vi
          .spyOn(mockDialClient.client, 'getConversationMetadata')
          .mockResolvedValue({
            data: { name: 'gpt-4o__Morning briefing' },
          } as never);

        const { saveSpy } = await duplicate(`test-bucket/${runPath}`);

        expect(metadataSpy).toHaveBeenCalledWith(
          'test-bucket',
          'gpt-4o__Morning%20briefing',
          expect.any(Object),
        );
        expect(saveSpy).toHaveBeenCalledWith(
          'test-bucket',
          expect.stringMatching(/^gpt-4o__Morning%20briefing__[0-9a-f-]{36}$/),
          expect.objectContaining({
            body: expect.objectContaining({
              id: expect.not.stringContaining('.scheduler'),
              folderId: 'test-bucket',
            }),
          }),
        );
      });

      it('keeps the application folder of an application run', async () => {
        const { saveSpy } = await duplicate(
          `test-bucket/.scheduler/sched_abc/applications/catalog/App One__0.0.1__Morning briefing__${RUN_UUID}`,
        );

        expect(saveSpy).toHaveBeenCalledWith(
          'test-bucket',
          'applications/catalog/App%20One__0.0.1__Morning%20briefing',
          expect.objectContaining({
            body: expect.objectContaining({
              id: 'test-bucket/applications/catalog/App One__0.0.1__Morning briefing',
              folderId: 'test-bucket/applications/catalog',
            }),
          }),
        );
      });

      it('leaves ordinary folders and a bare .scheduler folder unchanged', async () => {
        const ordinary = await duplicate(
          'test-bucket/folder/sub/gpt-4o__Morning briefing',
        );
        expect(ordinary.saveSpy).toHaveBeenCalledWith(
          'test-bucket',
          'folder/sub/gpt-4o__Morning%20briefing',
          expect.objectContaining({
            body: expect.objectContaining({
              folderId: 'test-bucket/folder/sub',
            }),
          }),
        );

        const bare = await duplicate(
          'test-bucket/.scheduler/gpt-4o__Morning briefing',
        );
        expect(bare.saveSpy).toHaveBeenLastCalledWith(
          'test-bucket',
          '.scheduler/gpt-4o__Morning%20briefing',
          expect.objectContaining({
            body: expect.objectContaining({
              folderId: 'test-bucket/.scheduler',
            }),
          }),
        );
      });
    });

    it('appends a UUID segment when the destination path already exists', async () => {
      vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      ).mockResolvedValue({
        data: { name: 'gpt-4o__New chat' },
      } as never);
      mockGetConversation();
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

      await service.duplicateConversation(
        'shared-bucket/gpt-4o__New chat',
        'test-token',
        'test-bucket',
      );

      expect(saveSpy).toHaveBeenCalledWith(
        'test-bucket',
        expect.stringMatching(/^gpt-4o__New%20chat__[\w-]{36}$/),
        expect.objectContaining({
          body: expect.objectContaining({ name: 'New chat' }),
        }),
      );
    });

    it('builds a clean 2-part path when source already has a UUID suffix', async () => {
      mockGetConversation({
        ...SHARED_CONVERSATION,
        id: 'shared-bucket/gpt-4o__hello__a557f695-6bf5-4796-b609-2532881ae91a',
        name: 'hello',
      });
      const metadataSpy = vi
        .spyOn(mockDialClient.client, 'getConversationMetadata')
        .mockResolvedValue({
          error: { status: 404 },
          response: new Response(null, { status: 404 }),
        } as never);
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

      await service.duplicateConversation(
        'shared-bucket/gpt-4o__hello__a557f695-6bf5-4796-b609-2532881ae91a',
        'test-token',
        'test-bucket',
      );

      // Collision check must be for the clean 2-part path, not a 3-part path
      expect(metadataSpy).toHaveBeenCalledWith(
        'test-bucket',
        'gpt-4o__hello',
        expect.anything(),
      );
      // Saved path must be clean (no old UUID carried over)
      expect(saveSpy).toHaveBeenCalledWith(
        'test-bucket',
        'gpt-4o__hello',
        expect.objectContaining({
          body: expect.objectContaining({ name: 'hello' }),
        }),
      );
    });

    it('does not call fetchAllUserTitles during duplicate', async () => {
      mockGetConversation();
      vi.spyOn(mockDialClient.client, 'saveConversation').mockResolvedValue({
        data: {},
      } as never);
      const metadataSpy = vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      );

      await service.duplicateConversation(
        'shared-bucket/gpt-4o__New chat',
        'test-token',
        'test-bucket',
      );

      /*
       * getConversationMetadata is called once for the path collision check,
       * never for a full bucket title scan (which would pass an empty path '').
       */
      expect(metadataSpy).not.toHaveBeenCalledWith(
        expect.anything(),
        '',
        expect.anything(),
      );
    });

    it('does not invoke ConversationNamingService during duplicate', async () => {
      mockGetConversation();
      vi.spyOn(mockDialClient.client, 'saveConversation').mockResolvedValue({
        data: {},
      } as never);

      await service.duplicateConversation(
        'shared-bucket/gpt-4o__New chat',
        'test-token',
        'test-bucket',
      );

      expect(
        mockConversationNamingService.maybeRenameAfterFirstReply,
      ).not.toHaveBeenCalled();
    });

    it('returns the encoded path of the new conversation', async () => {
      mockGetConversation();
      vi.spyOn(mockDialClient.client, 'saveConversation').mockResolvedValue({
        data: {},
      } as never);

      const result = await service.duplicateConversation(
        'shared-bucket/gpt-4o__New chat',
        'test-token',
        'test-bucket',
      );

      expect(result.newPath).toBe(
        'conversations/test-bucket/gpt-4o__New%20chat',
      );
    });

    it('preserves temperature and responseFormat from the source conversation', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: {
          ...SHARED_CONVERSATION,
          temperature: 0.7,
          responseFormat: 'plain_text',
        },
      } as never);
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

      await service.duplicateConversation(
        'shared-bucket/gpt-4o__New chat',
        'test-token',
        'test-bucket',
      );

      const savedBody = saveSpy.mock.calls[0][2].body as Record<
        string,
        unknown
      >;
      expect(savedBody.temperature).toBe(0.7);
      expect(savedBody.responseFormat).toBe('plain_text');
    });

    describe('hidden model (Issue #9183)', () => {
      it('refuses with conversationDuplicateModelHidden when the current model is hidden', async () => {
        mockGetConversation();
        mockDeploymentsService.resolveDeploymentItem.mockResolvedValue({
          id: 'gpt-4o',
          isHidden: true,
        });
        const saveSpy = vi.spyOn(mockDialClient.client, 'saveConversation');

        const result = service.duplicateConversation(
          'shared-bucket/gpt-4o__New chat',
          'test-token',
          'test-bucket',
        );

        await expect(result).rejects.toBeInstanceOf(ForbiddenException);
        await expect(result).rejects.toMatchObject({
          response: { code: ConversationErrorCode.DuplicateModelHidden },
        });
        expect(saveSpy).not.toHaveBeenCalled();
      });

      it('checks the model the conversation uses now, not the one in its path', async () => {
        mockGetConversation({
          ...SHARED_CONVERSATION,
          model: { id: 'nova-lite' },
          assistantModelId: 'nova-lite',
        });
        mockDeploymentsService.resolveDeploymentItem.mockImplementation(
          async (id: string) => ({ id, isHidden: id === 'nova-lite' }),
        );

        await expect(
          service.duplicateConversation(
            'shared-bucket/gpt-4o__New chat',
            'test-token',
            'test-bucket',
          ),
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(
          mockDeploymentsService.resolveDeploymentItem,
        ).toHaveBeenCalledWith('nova-lite', 'test-token', 'test-bucket');
      });

      it('falls back to model.id when assistantModelId is empty', async () => {
        mockGetConversation({
          ...SHARED_CONVERSATION,
          model: { id: 'nova-lite' },
          assistantModelId: '',
        });

        await service.duplicateConversation(
          'shared-bucket/gpt-4o__New chat',
          'test-token',
          'test-bucket',
        );

        expect(
          mockDeploymentsService.resolveDeploymentItem,
        ).toHaveBeenCalledWith('nova-lite', 'test-token', 'test-bucket');
      });

      it('duplicates when the current model is visible', async () => {
        mockGetConversation();
        mockDeploymentsService.resolveDeploymentItem.mockResolvedValue({
          id: 'gpt-4o',
          isHidden: false,
        });
        const saveSpy = vi
          .spyOn(mockDialClient.client, 'saveConversation')
          .mockResolvedValue({ data: {} } as never);

        await service.duplicateConversation(
          'shared-bucket/gpt-4o__New chat',
          'test-token',
          'test-bucket',
        );

        expect(saveSpy).toHaveBeenCalledOnce();
      });

      it('duplicates when the caller has no access to the model (Issue #9895)', async () => {
        mockGetConversation();
        mockDeploymentsService.resolveDeploymentItem.mockRejectedValue(
          new ForbiddenException(),
        );
        const saveSpy = vi
          .spyOn(mockDialClient.client, 'saveConversation')
          .mockResolvedValue({ data: {} } as never);

        await service.duplicateConversation(
          'shared-bucket/gpt-4o__New chat',
          'test-token',
          'test-bucket',
        );

        expect(saveSpy).toHaveBeenCalledOnce();
      });

      it('still fails when the model lookup fails upstream', async () => {
        mockGetConversation();
        mockDeploymentsService.resolveDeploymentItem.mockRejectedValue(
          new BadGatewayException(),
        );
        const saveSpy = vi.spyOn(mockDialClient.client, 'saveConversation');

        await expect(
          service.duplicateConversation(
            'shared-bucket/gpt-4o__New chat',
            'test-token',
            'test-bucket',
          ),
        ).rejects.toBeInstanceOf(BadGatewayException);
        expect(saveSpy).not.toHaveBeenCalled();
      });

      it('duplicates when the model no longer resolves to a deployment', async () => {
        mockGetConversation();
        const saveSpy = vi
          .spyOn(mockDialClient.client, 'saveConversation')
          .mockResolvedValue({ data: {} } as never);

        await service.duplicateConversation(
          'shared-bucket/gpt-4o__New chat',
          'test-token',
          'test-bucket',
        );

        expect(saveSpy).toHaveBeenCalledOnce();
      });
    });
  });

  describe('plain conversation paths — mutations', () => {
    /* The BFF receives a plain path; DIAL Core receives it encoded once. */
    const conversationPath =
      'applications/catalog/App One__0.0.1__50%25 done%2FQ1';
    const coreConversationPath =
      'applications/catalog/App%20One__0.0.1__50%2525%20done%252FQ1';

    it('reads the source at its plain path encoded once and keeps nested deployment folders', async () => {
      const getSpy = vi
        .spyOn(mockDialClient.client, 'getConversation')
        .mockResolvedValue({
          data: { ...TEST_CONVERSATION, name: 'hello' },
        } as never);
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

      const result = await service.duplicateConversation(
        `source-bucket/${conversationPath}`,
        'test-token',
        'test-bucket',
      );

      expect(getSpy).toHaveBeenCalledWith(
        'source-bucket',
        coreConversationPath,
        expect.any(Object),
      );
      expect(saveSpy).toHaveBeenCalledWith(
        'test-bucket',
        'applications/catalog/App%20One__0.0.1__hello',
        expect.objectContaining({
          body: expect.objectContaining({
            id: 'test-bucket/applications/catalog/App One__0.0.1__hello',
            folderId: 'test-bucket/applications/catalog',
            name: 'hello',
          }),
        }),
      );
      expect(result.newPath).toBe(
        'conversations/test-bucket/applications/catalog/App%20One__0.0.1__hello',
      );
    });
  });

  describe('DIAL SDK error status propagation', () => {
    beforeEach(async () => {
      const actual = await vi.importActual<
        typeof import('../../../common/dial/dial-error.mapper')
      >('../../../common/dial/dial-error.mapper');
      vi.mocked(handleDialSdkError).mockImplementation(
        actual.handleDialSdkError,
      );
    });

    it('duplicateConversation throws ForbiddenException for a 403 upstream response on the source read', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        error: { message: 'Forbidden' },
        response: new Response(null, { status: 403 }),
      } as never);

      await expect(
        service.duplicateConversation(
          'shared-bucket/gpt-4o__Chat',
          'test-token',
          'test-bucket',
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
