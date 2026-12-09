import {
  BadGatewayException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../../dial/dial-client.service';
import { PromptsResourceService } from '../../resource/prompts-resource.service';
import { PromptsPersonalService } from '../prompts-personal.service';

const TOKEN = 'test-token';
const BUCKET = 'test-bucket';

const okResponse = (data: unknown) =>
  ({ data, response: { status: 200 } as Response }) as never;

const errResponse = (status: number) =>
  ({ error: {}, response: { status } as Response }) as never;

const storedPrompt = {
  id: 'my-prompt',
  name: 'My Prompt',
  description: 'A description',
  content: 'Hello {{name}}',
  folderId: '',
};

const metaUrl = (path: string, bucket = BUCKET) => `prompts/${bucket}/${path}`;
const metaItem = (path: string, bucket = BUCKET, permissions?: string[]) => ({
  nodeType: 'ITEM',
  url: metaUrl(path, bucket),
  createdAt: 1000,
  updatedAt: 2000,
  permissions,
});
const writeOk = (path = 'my-prompt', bucket = BUCKET) =>
  okResponse(metaItem(path, bucket));

function makeService() {
  const dialClient = {
    client: {
      getPromptMetadata: vi.fn(),
      getPrompt: vi.fn(),
      savePrompt: vi.fn(),
      deletePrompt: vi.fn(),
      getSharedResources: vi.fn(),
    },
  } as unknown as DialClientService;

  const resourceService = new PromptsResourceService(dialClient);
  const service = new PromptsPersonalService(dialClient, resourceService);
  return { service, resourceService };
}

describe('PromptsPersonalService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('listPrompts', () => {
    it('returns empty lists when the bucket has no prompts', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(errResponse(404));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getSharedResources',
      ).mockResolvedValue(okResponse({ resources: [] }));

      const result = await service.listPrompts(TOKEN, BUCKET);

      expect(result).toEqual({ prompts: [], folders: [], sharedWithMe: [] });
    });

    it('returns mapped prompts and derives folder hierarchy from prompt ids', async () => {
      const { service } = makeService();
      const metadataSpy = vi
        .spyOn(
          (service['dialClient'] as DialClientService).client,
          'getPromptMetadata',
        )
        .mockResolvedValue(okResponse({ items: [metaItem('work/meeting')] }));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(
        okResponse({
          ...storedPrompt,
          id: 'work/meeting',
          name: 'meeting',
          folderId: 'work',
        }),
      );
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getSharedResources',
      ).mockResolvedValue(okResponse({ resources: [] }));

      const result = await service.listPrompts(TOKEN, BUCKET);

      expect(result.prompts).toHaveLength(1);
      expect(result.prompts[0]).toMatchObject({
        id: 'prompts/test-bucket/work/meeting',
        name: 'meeting',
      });
      expect(result.folders).toEqual([{ id: 'work', name: 'work' }]);
      expect(result.sharedWithMe).toEqual([]);
      expect(metadataSpy).toHaveBeenCalledWith(BUCKET, '', expect.any(Object));
    });

    it('includes empty folders represented by sentinel files', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(okResponse({ items: [metaItem('Work/AI/.folder')] }));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getSharedResources',
      ).mockResolvedValue(okResponse({ resources: [] }));

      const result = await service.listPrompts(TOKEN, BUCKET);

      expect(result.prompts).toEqual([]);
      expect(result.folders).toEqual([
        { id: 'Work', name: 'Work' },
        { id: 'Work/AI', name: 'AI' },
      ]);
    });

    it('loads every metadata page', async () => {
      const { service } = makeService();
      const metadataSpy = vi
        .spyOn(
          (service['dialClient'] as DialClientService).client,
          'getPromptMetadata',
        )
        .mockResolvedValueOnce(
          okResponse({
            items: [metaItem('first')],
            nextToken: 'next-page',
          }),
        )
        .mockResolvedValueOnce(okResponse({ items: [metaItem('second')] }));
      vi.spyOn((service['dialClient'] as DialClientService).client, 'getPrompt')
        .mockResolvedValueOnce(okResponse({ ...storedPrompt, id: 'first' }))
        .mockResolvedValueOnce(okResponse({ ...storedPrompt, id: 'second' }));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getSharedResources',
      ).mockResolvedValue(okResponse({ resources: [] }));

      const result = await service.listPrompts(TOKEN, BUCKET);

      expect(result.prompts.map(({ id }) => id)).toEqual([
        'prompts/test-bucket/first',
        'prompts/test-bucket/second',
      ]);
      expect(metadataSpy).toHaveBeenCalledTimes(2);
      expect(metadataSpy.mock.calls[1][2]).toMatchObject({
        params: { query: { token: 'next-page' } },
      });
    });
  });

  describe('getSharedPrompts', () => {
    it('reads a full shared prompt resource URL without adding a namespace segment', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getSharedResources',
      ).mockResolvedValue(
        okResponse({
          resources: [
            metaItem('Shared/greeting', 'owner-bucket', ['READ', 'WRITE']),
          ],
        }),
      );
      const getPromptSpy = vi
        .spyOn((service['dialClient'] as DialClientService).client, 'getPrompt')
        .mockResolvedValue(okResponse(storedPrompt));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(
        okResponse(metaItem('Shared/greeting', 'owner-bucket')),
      );

      const result = await service.getSharedPrompts(TOKEN, BUCKET);

      expect(result[0]).toMatchObject({
        id: 'prompts/owner-bucket/Shared/greeting',
        createdAt: 1000,
        updatedAt: 2000,
        canEdit: true,
        sharedWithMe: true,
        permissions: ['READ', 'WRITE'],
      });
      expect(getPromptSpy).toHaveBeenCalledWith(
        'owner-bucket',
        'Shared/greeting',
        expect.any(Object),
      );
    });

    /*
     * `id` embeds the owner bucket, not the caller's — a shared prompt is
     * indistinguishable from a personal one at the same path otherwise, and
     * reading it back would resolve against the caller's own bucket.
     */
    it('embeds the owner bucket in id rather than the caller bucket', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getSharedResources',
      ).mockResolvedValue(
        okResponse({
          resources: [metaItem('Shared/greeting', 'owner-bucket')],
        }),
      );
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(okResponse(storedPrompt));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(
        okResponse(metaItem('Shared/greeting', 'owner-bucket')),
      );

      const result = await service.getSharedPrompts(TOKEN, BUCKET);

      expect(result[0].id).toBe('prompts/owner-bucket/Shared/greeting');
      expect(result[0].id).not.toContain(`prompts/${BUCKET}/`);
    });
  });

  /* ------------------------------------------------------------------ */
  /* getPrompt                                                          */
  /* ------------------------------------------------------------------ */

  describe('getPrompt', () => {
    it('returns the mapped PromptResponseDto when the prompt exists', async () => {
      const { service } = makeService();
      const getPromptSpy = vi
        .spyOn((service['dialClient'] as DialClientService).client, 'getPrompt')
        .mockResolvedValue(okResponse(storedPrompt));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(okResponse(metaItem('my-prompt')));

      const result = await service.getPrompt(
        TOKEN,
        BUCKET,
        'my-prompt',
        BUCKET,
      );

      expect(result).toMatchObject({
        id: 'prompts/test-bucket/my-prompt',
        name: 'My Prompt',
        content: 'Hello {{name}}',
        folderId: '',
        createdAt: 1000,
        updatedAt: 2000,
      });
      expect(getPromptSpy).toHaveBeenCalledWith(
        BUCKET,
        'my-prompt',
        expect.any(Object),
      );
    });

    it('throws NotFoundException when DIAL Core returns 404', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(errResponse(404));

      await expect(
        service.getPrompt(TOKEN, BUCKET, 'missing', BUCKET),
      ).rejects.toThrow(NotFoundException);
    });

    it('reports an own-bucket prompt as mine and editable', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(okResponse(storedPrompt));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(okResponse(metaItem('my-prompt')));

      const result = await service.getPrompt(
        TOKEN,
        BUCKET,
        'my-prompt',
        BUCKET,
      );

      expect(result).toMatchObject({
        isMy: true,
        canEdit: true,
        sharedWithMe: false,
      });
    });

    it('reports a read-only prompt shared from another bucket as shared and not editable', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(okResponse(storedPrompt));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(
        okResponse(metaItem('my-prompt', 'owner-bucket', ['READ'])),
      );

      const result = await service.getPrompt(
        TOKEN,
        'owner-bucket',
        'my-prompt',
        BUCKET,
      );

      expect(result).toMatchObject({
        id: 'prompts/owner-bucket/my-prompt',
        isMy: false,
        canEdit: false,
        sharedWithMe: true,
        permissions: ['READ'],
      });
    });

    it('reports a writable prompt shared from another bucket as editable', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(okResponse(storedPrompt));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(
        okResponse(metaItem('my-prompt', 'owner-bucket', ['READ', 'WRITE'])),
      );

      const result = await service.getPrompt(
        TOKEN,
        'owner-bucket',
        'my-prompt',
        BUCKET,
      );

      expect(result).toMatchObject({
        isMy: false,
        canEdit: true,
        sharedWithMe: true,
      });
    });

    it('treats a foreign prompt without reported permissions as read-only', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(okResponse(storedPrompt));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(okResponse(metaItem('my-prompt', 'owner-bucket')));

      const result = await service.getPrompt(
        TOKEN,
        'owner-bucket',
        'my-prompt',
        BUCKET,
      );

      expect(result).toMatchObject({ isMy: false, canEdit: false });
    });

    it('reports a public-bucket prompt as read-only and not shared, even with upstream WRITE', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(okResponse(storedPrompt));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(
        okResponse(metaItem('my-prompt', 'public', ['READ', 'WRITE'])),
      );

      const result = await service.getPrompt(
        TOKEN,
        'public',
        'my-prompt',
        BUCKET,
      );

      expect(result).toMatchObject({
        isMy: false,
        canEdit: false,
        sharedWithMe: false,
      });
    });

    it('asks DIAL Core for the requestor permissions on the metadata read', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(okResponse(storedPrompt));
      const metadataSpy = vi
        .spyOn(
          (service['dialClient'] as DialClientService).client,
          'getPromptMetadata',
        )
        .mockResolvedValue(okResponse(metaItem('my-prompt', 'owner-bucket')));

      await service.getPrompt(TOKEN, 'owner-bucket', 'my-prompt', BUCKET);

      expect(metadataSpy).toHaveBeenCalledOnce();
      expect(metadataSpy).toHaveBeenCalledWith(
        'owner-bucket',
        'my-prompt',
        expect.objectContaining({
          params: { query: { permissions: true } },
        }),
      );
    });
  });

  /* ------------------------------------------------------------------ */
  /* createPrompt                                                       */
  /* ------------------------------------------------------------------ */

  describe('createPrompt', () => {
    it('writes the prompt to DIAL Core and returns the created PromptResponseDto', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(errResponse(404));
      const saveSpy = vi
        .spyOn(
          (service['dialClient'] as DialClientService).client,
          'savePrompt',
        )
        .mockResolvedValue(writeOk('My Prompt'));

      const result = await service.createPrompt(TOKEN, BUCKET, {
        name: 'My Prompt',
        content: 'Hello {{name}}',
      });

      expect(result).toMatchObject({
        id: 'prompts/test-bucket/My Prompt',
        name: 'My Prompt',
        content: 'Hello {{name}}',
      });
      expect(saveSpy).toHaveBeenCalledWith(
        BUCKET,
        'My%20Prompt',
        expect.objectContaining({
          headers: expect.objectContaining({ 'If-None-Match': '*' }),
        }),
      );
      expect(saveSpy.mock.calls[0][2].body).not.toHaveProperty('createdAt');
      expect(saveSpy.mock.calls[0][2].body).not.toHaveProperty('updatedAt');
    });

    it('creates a prompt with a folderId path prefix', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(errResponse(404));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'savePrompt',
      ).mockResolvedValue(writeOk('Work/AI/greeting'));

      const result = await service.createPrompt(TOKEN, BUCKET, {
        name: 'greeting',
        content: 'Hi',
        folderId: 'Work/AI',
      });

      expect(result).toMatchObject({
        id: 'prompts/test-bucket/Work/AI/greeting',
        folderId: 'Work/AI',
      });
    });

    it('throws ConflictException when a prompt already exists at that path', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'savePrompt',
      ).mockResolvedValue(errResponse(412));

      await expect(
        service.createPrompt(TOKEN, BUCKET, {
          name: 'My Prompt',
          content: 'Hi',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propagates an upstream create failure', async () => {
      const { service } = makeService();
      const saveSpy = vi
        .spyOn(
          (service['dialClient'] as DialClientService).client,
          'savePrompt',
        )
        .mockResolvedValue(errResponse(502));

      await expect(
        service.createPrompt(TOKEN, BUCKET, {
          name: 'My Prompt',
          content: 'Hi',
        }),
      ).rejects.toThrow(BadGatewayException);
      expect(saveSpy).toHaveBeenCalledOnce();
    });
  });

  /* ------------------------------------------------------------------ */
  /* updatePrompt                                                       */
  /* ------------------------------------------------------------------ */

  describe('updatePrompt', () => {
    it('reports an updated own-bucket prompt as mine and editable', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(okResponse(storedPrompt));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'savePrompt',
      ).mockResolvedValue(writeOk('my-prompt'));

      const result = await service.updatePrompt(
        TOKEN,
        BUCKET,
        'my-prompt',
        { content: 'Updated' },
        BUCKET,
      );

      expect(result).toMatchObject({
        isMy: true,
        canEdit: true,
        sharedWithMe: false,
      });
    });

    it('reports an updated prompt in another bucket as shared, not mine', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(okResponse(storedPrompt));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'savePrompt',
      ).mockResolvedValue(writeOk('my-prompt', 'owner-bucket'));

      const result = await service.updatePrompt(
        TOKEN,
        'owner-bucket',
        'my-prompt',
        { content: 'Updated' },
        BUCKET,
      );

      expect(result).toMatchObject({
        id: 'prompts/owner-bucket/my-prompt',
        isMy: false,
        canEdit: true,
        sharedWithMe: true,
      });
    });

    it('updates the prompt content in place when no name change', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(okResponse(storedPrompt));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'savePrompt',
      ).mockResolvedValue(writeOk('my-prompt'));

      const result = await service.updatePrompt(
        TOKEN,
        BUCKET,
        'my-prompt',
        {
          content: 'Updated',
        },
        BUCKET,
      );

      expect(result).toMatchObject({
        id: 'prompts/test-bucket/my-prompt',
        name: 'My Prompt',
        content: 'Updated',
      });
    });

    it('keeps the stored display name, path and source when only the content changes', async () => {
      const { service } = makeService();
      const client = (service['dialClient'] as DialClientService).client;
      vi.spyOn(client, 'getPrompt').mockResolvedValue(
        okResponse({ ...storedPrompt, id: 'qa-v1', name: 'Q&A, v1' }),
      );
      const saveSpy = vi
        .spyOn(client, 'savePrompt')
        .mockResolvedValue(writeOk('qa-v1'));
      const deleteSpy = vi
        .spyOn(client, 'deletePrompt')
        .mockResolvedValue(writeOk());

      const result = await service.updatePrompt(
        TOKEN,
        BUCKET,
        'qa-v1',
        { content: 'Updated' },
        BUCKET,
      );

      expect(saveSpy).toHaveBeenCalledOnce();
      const [, savedPath, options] = saveSpy.mock.calls[0] as [
        string,
        string,
        { headers: Record<string, string>; body: Record<string, unknown> },
      ];
      expect(savedPath).toBe('qa-v1');
      expect(options.headers['If-None-Match']).toBeUndefined();
      expect(options.body).toMatchObject({
        id: 'qa-v1',
        name: 'Q&A, v1',
        content: 'Updated',
      });
      expect(deleteSpy).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        id: 'prompts/test-bucket/qa-v1',
        name: 'Q&A, v1',
      });
    });

    it('writes an edited public prompt to the same public URL without If-Match', async () => {
      const { service } = makeService();
      const client = (service['dialClient'] as DialClientService).client;
      const getSpy = vi
        .spyOn(client, 'getPrompt')
        .mockResolvedValue(
          okResponse({ ...storedPrompt, id: 'team/my-prompt' }),
        );
      const saveSpy = vi
        .spyOn(client, 'savePrompt')
        .mockResolvedValue(writeOk('team/my-prompt', 'public'));
      const deleteSpy = vi.spyOn(client, 'deletePrompt');

      const result = await service.updatePrompt(
        TOKEN,
        'public',
        'team/my-prompt',
        { content: 'Updated' },
        BUCKET,
      );

      expect(getSpy.mock.calls[0]?.[0]).toBe('public');
      expect(saveSpy).toHaveBeenCalledOnce();
      const [savedBucket, savedPath, options] = saveSpy.mock.calls[0] as [
        string,
        string,
        { headers: Record<string, string>; body: Record<string, unknown> },
      ];
      expect(savedBucket).toBe('public');
      expect(savedPath).toBe('team/my-prompt');
      expect(options.headers).not.toHaveProperty('If-Match');
      expect(options.headers).not.toHaveProperty('If-None-Match');
      expect(options.body).toMatchObject({
        id: 'team/my-prompt',
        content: 'Updated',
      });
      expect(deleteSpy).not.toHaveBeenCalled();
      expect(result.id).toBe('prompts/public/team/my-prompt');
    });

    it('renames by writing to the new path and deleting the old one', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(okResponse(storedPrompt));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(errResponse(404));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'savePrompt',
      ).mockResolvedValue(writeOk());
      const deleteSpy = vi
        .spyOn(
          (service['dialClient'] as DialClientService).client,
          'deletePrompt',
        )
        .mockResolvedValue(writeOk());

      const result = await service.updatePrompt(
        TOKEN,
        BUCKET,
        'my-prompt',
        {
          name: 'renamed-prompt',
        },
        BUCKET,
      );

      expect(result.id).toBe('prompts/test-bucket/renamed-prompt');
      expect(deleteSpy).toHaveBeenCalledOnce();
    });

    it('throws ConflictException when the rename target already exists', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(okResponse(storedPrompt));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'savePrompt',
      ).mockResolvedValue(errResponse(412));

      await expect(
        service.updatePrompt(
          TOKEN,
          BUCKET,
          'my-prompt',
          { name: 'other' },
          BUCKET,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('fails the rename when deleting the source fails', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPrompt',
      ).mockResolvedValue(okResponse(storedPrompt));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(errResponse(404));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'savePrompt',
      ).mockResolvedValue(writeOk());
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'deletePrompt',
      ).mockResolvedValue(errResponse(502));

      await expect(
        service.updatePrompt(
          TOKEN,
          BUCKET,
          'my-prompt',
          {
            name: 'renamed-prompt',
          },
          BUCKET,
        ),
      ).rejects.toThrow(BadGatewayException);
    });
  });

  /* ------------------------------------------------------------------ */
  /* deletePrompt                                                       */
  /* ------------------------------------------------------------------ */

  describe('deletePrompt', () => {
    it('deletes the prompt and resolves without a value', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(okResponse(metaItem('my-prompt')));
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'deletePrompt',
      ).mockResolvedValue(writeOk());

      await expect(
        service.deletePrompt(TOKEN, BUCKET, 'my-prompt'),
      ).resolves.toBeUndefined();
    });

    it('throws NotFoundException when the prompt does not exist', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getPromptMetadata',
      ).mockResolvedValue(errResponse(404));

      await expect(
        service.deletePrompt(TOKEN, BUCKET, 'missing'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
