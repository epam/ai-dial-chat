import {
  MetadataGenerationEntityType,
  MetadataGenerationIconEntityType,
} from '@epam/ai-dial-chat-api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { metadataGenerationApi } from '../api-client';
import { generateDescription, generateIcon } from '../metadata-generation.api';

vi.mock('../api-client', () => ({
  metadataGenerationApi: {
    generateDescription: vi.fn(),
    generateIcon: vi.fn(),
  },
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
        undefined,
        signal,
      ),
    ).resolves.toBe(' Helps with travel. ');
    expect(metadataGenerationApi.generateDescription).toHaveBeenCalledWith(
      expect.anything(),
      { signal },
    );
  });

  it('sends the UI language when there is one', async () => {
    await generateDescription(
      MetadataGenerationEntityType.Application,
      'Name',
      [],
      'ar',
      new AbortController().signal,
    );
    expect(sentBody().language).toBe('ar');
  });

  it('sends only the entity type, name and tags without a language', async () => {
    await generateDescription(
      MetadataGenerationEntityType.Toolset,
      ' Name ',
      ['a'],
      undefined,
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
      undefined,
      new AbortController().signal,
    );
    expect(sentBody().topics).toEqual(tags.slice(0, 20));
  });

  it('cuts a 65-character tag to 64', async () => {
    await generateDescription(
      MetadataGenerationEntityType.Prompt,
      'Name',
      ['a'.repeat(65)],
      undefined,
      new AbortController().signal,
    );
    expect(sentBody().topics).toEqual(['a'.repeat(64)]);
  });

  it('counts an emoji tag in code points, never splitting a pair', async () => {
    await generateDescription(
      MetadataGenerationEntityType.Prompt,
      'Name',
      ['😀'.repeat(70)],
      undefined,
      new AbortController().signal,
    );
    expect(sentBody().topics).toEqual(['😀'.repeat(64)]);
  });

  it('sends an empty tag list when there are none', async () => {
    await generateDescription(
      MetadataGenerationEntityType.Application,
      'Name',
      [],
      undefined,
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
        undefined,
        new AbortController().signal,
      ),
    ).rejects.toBe(error);
  });
});

describe('Metadata generation adapter: icon', () => {
  const sentIconBody = () =>
    vi.mocked(metadataGenerationApi.generateIcon).mock.calls[0][0]
      .generateIconRequestDto;
  const signal = () => new AbortController().signal;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(metadataGenerationApi.generateIcon).mockResolvedValue({
      iconUrl: 'files/b/uploads/generated-icons/x/icon.svg',
    });
  });

  it('returns the icon reference and passes the signal', async () => {
    const abort = signal();

    await expect(
      generateIcon(
        MetadataGenerationIconEntityType.Application,
        'Travel Helper',
        'Helps with travel.',
        ['travel'],
        abort,
      ),
    ).resolves.toBe('files/b/uploads/generated-icons/x/icon.svg');
    expect(metadataGenerationApi.generateIcon).toHaveBeenCalledWith(
      expect.anything(),
      { signal: abort },
    );
  });

  it('sends the entity type, name, description and tags and nothing else', async () => {
    await generateIcon(
      MetadataGenerationIconEntityType.Toolset,
      'Name',
      'About it',
      ['a'],
      signal(),
    );

    expect(sentIconBody()).toEqual({
      entityType: 'toolset',
      name: 'Name',
      description: 'About it',
      topics: ['a'],
    });
  });

  it.each([undefined, '', '   \n'])(
    'leaves the description out when it is %j',
    async (description) => {
      await generateIcon(
        MetadataGenerationIconEntityType.Application,
        'Name',
        description,
        [],
        signal(),
      );

      expect('description' in sentIconBody()).toBe(false);
    },
  );

  it('cuts the description to the 2,000 code points the backend accepts', async () => {
    await generateIcon(
      MetadataGenerationIconEntityType.Application,
      'Name',
      '😀'.repeat(2100),
      [],
      signal(),
    );

    expect(sentIconBody().description).toBe('😀'.repeat(2000));
  });

  it('shapes tags as for the description', async () => {
    const tags = Array.from({ length: 21 }, (_, i) => `tag-${i}`);
    tags[0] = '😀'.repeat(70);

    await generateIcon(
      MetadataGenerationIconEntityType.Application,
      'Name',
      undefined,
      tags,
      signal(),
    );

    expect(sentIconBody().topics).toHaveLength(20);
    expect(sentIconBody().topics?.[0]).toBe('😀'.repeat(64));
  });

  it('propagates errors to the caller', async () => {
    const error = new Error('Unavailable');
    vi.mocked(metadataGenerationApi.generateIcon).mockRejectedValue(error);

    await expect(
      generateIcon(
        MetadataGenerationIconEntityType.Application,
        'Name',
        undefined,
        [],
        signal(),
      ),
    ).rejects.toBe(error);
  });
});
