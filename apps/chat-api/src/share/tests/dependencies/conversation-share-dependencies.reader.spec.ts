import { BadGatewayException, ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConversationErrorCode } from '../../../conversations/types/conversation-error-code.enum';
import { ConversationShareDependenciesReader } from '../../dependencies/conversation-share-dependencies.reader';

const CONTEXT = { accessToken: 'secret-token', bucket: 'session-bucket' };
const CONVERSATION_URL = 'conversations/owner-bucket/Planning/My%20chat.json';

const ok = (data: unknown): never =>
  ({ data, response: { status: 200 } }) as never;

const makeReader = (conversation: unknown = {}) => {
  const getConversation = vi.fn().mockResolvedValue(ok(conversation));
  const resolveDeploymentItem = vi.fn().mockResolvedValue(null);
  const reader = new ConversationShareDependenciesReader(
    { client: { getConversation } } as never,
    { resolveDeploymentItem } as never,
  );
  return { reader, getConversation, resolveDeploymentItem };
};

const withAttachments = (...urls: string[]) => ({
  messages: [{ custom_content: { attachments: urls.map((url) => ({ url })) } }],
});

describe('ConversationShareDependenciesReader', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the conversation once from its owning bucket with the sharer token', async () => {
    const { reader, getConversation } = makeReader();

    await reader.read(CONTEXT, CONVERSATION_URL);

    expect(getConversation).toHaveBeenCalledOnce();
    expect(getConversation).toHaveBeenCalledWith(
      'owner-bucket',
      'Planning/My%20chat.json',
      { headers: { Authorization: 'Bearer secret-token' } },
    );
  });

  it('resolves the owning bucket of a conversation in the session bucket', async () => {
    const { reader, getConversation } = makeReader();

    const result = await reader.read(
      CONTEXT,
      'conversations/session-bucket/Chat',
    );

    expect(result.ownerBucket).toBe('session-bucket');
    expect(getConversation).toHaveBeenCalledWith('session-bucket', 'Chat', {
      headers: { Authorization: 'Bearer secret-token' },
    });
  });

  it('returns the unique attachment files in the conversation bucket, without fragments', async () => {
    const { reader } = makeReader({
      messages: [
        {
          custom_content: {
            attachments: [
              { url: 'files/owner-bucket/report.pdf' },
              { url: 'files/owner-bucket/report.pdf' },
              { url: 'https://example.com/public.pdf' },
              { data: 'aW5saW5l' },
            ],
            annotations: [
              {
                body: {
                  source: {
                    attachment: {
                      reference_url: 'files/owner-bucket/source.pdf#page=2',
                    },
                  },
                },
              },
            ],
          },
        },
      ],
    });

    const result = await reader.read(CONTEXT, CONVERSATION_URL);

    expect(result.attachmentFileUrls).toEqual([
      'files/owner-bucket/report.pdf',
      'files/owner-bucket/source.pdf',
    ]);
    expect(result.dependencies).toEqual([]);
  });

  it('returns a file in another private bucket as a dependency, not as an own file', async () => {
    const { reader } = makeReader(
      withAttachments(
        'files/original-owner-bucket/report.pdf',
        'files/owner-bucket/mine.pdf',
      ),
    );

    const result = await reader.read(CONTEXT, CONVERSATION_URL);

    expect(result.attachmentFileUrls).toEqual(['files/owner-bucket/mine.pdf']);
    expect(result.dependencies.map(({ type, id }) => [type, id])).toEqual([
      ['file', 'files/original-owner-bucket/report.pdf'],
    ]);
  });

  it('returns an own legacy metadata/files attachment as an own file, once with the same file written without the prefix, and a foreign one as a dependency', async () => {
    const { reader } = makeReader(
      withAttachments(
        'metadata/files/owner-bucket/docs/',
        'files/owner-bucket/docs/',
        'metadata/files/owner-bucket/report.pdf#page=2',
        'metadata/files/original-owner-bucket/theirs.pdf',
      ),
    );

    const result = await reader.read(CONTEXT, CONVERSATION_URL);

    expect(result.attachmentFileUrls).toEqual([
      'files/owner-bucket/docs/',
      'files/owner-bucket/report.pdf',
    ]);
    expect(result.dependencies.map(({ type, id }) => [type, id])).toEqual([
      ['file', 'files/original-owner-bucket/theirs.pdf'],
    ]);
  });

  it('drops an attachment file, a dependency application, a skill and a foreign file whose url has a dot segment, from both results', async () => {
    const { reader } = makeReader({
      model: { id: 'applications/owner-bucket/../../x' },
      selectedAddons: ['toolsets/owner-bucket/%2e%2e/%2e%2e/y'],
      messages: [
        {
          custom_content: {
            skills: [{ url: 'skills/owner-bucket/./docs' }],
            attachments: [
              { url: 'files/owner-bucket/../other/report.pdf' },
              { url: 'files/owner-bucket/%2E%2E/secret.pdf#page=1' },
              { url: 'files/other-bucket/../../theirs.pdf' },
              { url: 'files/owner-bucket/mine.pdf' },
            ],
          },
        },
      ],
    });

    const result = await reader.read(CONTEXT, CONVERSATION_URL);

    expect(result.attachmentFileUrls).toEqual(['files/owner-bucket/mine.pdf']);
    expect(result.dependencies).toEqual([]);
  });

  it('puts a file in the public bucket in neither result', async () => {
    const { reader } = makeReader(withAttachments('files/public/template.pdf'));

    const result = await reader.read(CONTEXT, CONVERSATION_URL);

    expect(result.attachmentFileUrls).toEqual([]);
    expect(result.dependencies).toEqual([]);
  });

  it('treats a bucket that differs only in encoding as the conversation own bucket', async () => {
    const { reader } = makeReader(
      withAttachments(
        'files/My%20Bucket/report.pdf',
        'files/My Bucket/other.pdf',
      ),
    );

    const result = await reader.read(CONTEXT, 'conversations/My%20Bucket/Chat');

    expect(result.ownerBucket).toBe('My%20Bucket');
    // Attachment urls come back in DIAL Core's encoded form, whatever spelling the body used.
    expect(result.attachmentFileUrls).toEqual([
      'files/My%20Bucket/report.pdf',
      'files/My%20Bucket/other.pdf',
    ]);
    expect(result.dependencies).toEqual([]);
  });

  it('returns the model application, an add-on toolset and a message skill as dependencies', async () => {
    const { reader } = makeReader({
      model: { id: 'applications/owner-bucket/Agent__1.0.0' },
      assistantModelId: undefined,
      selectedAddons: ['toolsets/owner-bucket/Search__1.0.0', 'gpt-4o-addon'],
      messages: [
        {
          custom_content: {
            skills: [{ url: 'skills/owner-bucket/Docs' }],
          },
        },
      ],
    });

    const result = await reader.read(CONTEXT, CONVERSATION_URL);

    expect(result.dependencies.map(({ type, id }) => [type, id])).toEqual([
      ['application', 'applications/owner-bucket/Agent__1.0.0'],
      ['toolset', 'toolsets/owner-bucket/Search__1.0.0'],
      ['skill', 'skills/owner-bucket/Docs'],
    ]);
  });

  it('returns no dependency for a built-in model', async () => {
    const { reader } = makeReader({ model: { id: 'gpt-4o' } });

    const result = await reader.read(CONTEXT, CONVERSATION_URL);

    expect(result).toEqual({
      ownerBucket: 'owner-bucket',
      attachmentFileUrls: [],
      dependencies: [],
    });
  });

  describe('failures', () => {
    it('fails closed when the read throws', async () => {
      const { reader, getConversation } = makeReader();
      getConversation.mockRejectedValue(new TypeError('fetch failed'));

      await expect(reader.read(CONTEXT, CONVERSATION_URL)).rejects.toThrow(
        'DIAL Core is unreachable',
      );
    });

    it('fails closed when DIAL Core answers an error', async () => {
      const { reader, getConversation } = makeReader();
      getConversation.mockResolvedValue({
        error: {},
        response: { status: 403 },
      });

      await expect(
        reader.read(CONTEXT, CONVERSATION_URL),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('fails closed when DIAL Core returns no conversation', async () => {
      const { reader, getConversation } = makeReader();
      getConversation.mockResolvedValue(ok(null));

      await expect(
        reader.read(CONTEXT, CONVERSATION_URL),
      ).rejects.toBeInstanceOf(BadGatewayException);
    });

    it('refuses a conversation whose model is hidden, resolving it in the session bucket', async () => {
      const { reader, resolveDeploymentItem } = makeReader({
        model: { id: 'nova-lite' },
      });
      resolveDeploymentItem.mockResolvedValue({
        id: 'nova-lite',
        isHidden: true,
      });

      const error = await reader
        .read(CONTEXT, CONVERSATION_URL)
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        code: ConversationErrorCode.ModelHidden,
      });
      expect(resolveDeploymentItem).toHaveBeenCalledWith(
        'nova-lite',
        'secret-token',
        'session-bucket',
      );
    });
  });
});
