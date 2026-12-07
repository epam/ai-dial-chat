import { MetadataGenerationEntityType } from '@epam/ai-dial-chat-api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { metadataGenerationApi } from '../api-client';
import { generateDescription } from '../metadata-generation.api';

vi.mock('../api-client', () => ({
  metadataGenerationApi: { generateDescription: vi.fn() },
}));

const sentBody = () =>
  vi.mocked(metadataGenerationApi.generateDescription).mock.calls[0][0]
    .generateDescriptionRequestDto;

describe('Metadata generation adapter', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(metadataGenerationApi.generateDescription).mockResolvedValue({
      description: ' Helps with travel. ',
    });
  });

  it('returns the generated text and passes the signal', async () => {
    const signal = new AbortController().signal;
    await expect(
      generateDescription(
        MetadataGenerationEntityType.Application,
        'Travel Helper',
        ['travel'],
        signal,
      ),
    ).resolves.toBe(' Helps with travel. ');
    expect(metadataGenerationApi.generateDescription).toHaveBeenCalledWith(
      expect.anything(),
      { signal },
    );
  });

  it('sends only the entity type, name and tags', async () => {
    await generateDescription(
      MetadataGenerationEntityType.Toolset,
      ' Name ',
      ['a'],
      new AbortController().signal,
    );
    expect(sentBody()).toEqual({
      entityType: 'toolset',
      name: ' Name ',
      topics: ['a'],
    });
  });

  it('keeps the first 20 of 21 tags', async () => {
    const tags = Array.from({ length: 21 }, (_, i) => `tag-${i}`);
    await generateDescription(
      MetadataGenerationEntityType.Skill,
      'Name',
      tags,
      new AbortController().signal,
    );
    expect(sentBody().topics).toEqual(tags.slice(0, 20));
  });

  it('cuts a 65-character tag to 64', async () => {
    await generateDescription(
      MetadataGenerationEntityType.Prompt,
      'Name',
      ['a'.repeat(65)],
      new AbortController().signal,
    );
    expect(sentBody().topics).toEqual(['a'.repeat(64)]);
  });

  it('counts an emoji tag in code points, never splitting a pair', async () => {
    await generateDescription(
      MetadataGenerationEntityType.Prompt,
      'Name',
      ['😀'.repeat(70)],
      new AbortController().signal,
    );
    expect(sentBody().topics).toEqual(['😀'.repeat(64)]);
  });

  it('sends an empty tag list when there are none', async () => {
    await generateDescription(
      MetadataGenerationEntityType.Application,
      'Name',
      [],
      new AbortController().signal,
    );
    expect(sentBody().topics).toEqual([]);
  });

  it('propagates errors to the caller', async () => {
    const error = new Error('Unavailable');
    vi.mocked(metadataGenerationApi.generateDescription).mockRejectedValue(
      error,
    );
    await expect(
      generateDescription(
        MetadataGenerationEntityType.Application,
        'Name',
        [],
        new AbortController().signal,
      ),
    ).rejects.toBe(error);
  });
});
