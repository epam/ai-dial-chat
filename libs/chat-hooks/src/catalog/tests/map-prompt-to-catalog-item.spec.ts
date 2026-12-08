import type { PromptResponseDto } from '@epam/ai-dial-chat-api-client';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { describe, expect, it, vi } from 'vitest';
import { PromptSource } from '../../prompt/prompt-resource';
import type { DeploymentFolderLabels } from '../map-deployment-to-catalog-item';
import {
  buildPromptOverview,
  mapPromptToCatalogItem,
  type PromptOverviewLabels,
} from '../map-prompt-to-catalog-item';

const folderLabels: DeploymentFolderLabels = {
  personal: 'Personal',
  shared: 'Shared with me',
  public: 'Organization',
};

const overviewLabels: PromptOverviewLabels = {
  authorLabel: 'Author',
  updatedLabel: 'Updated',
  sectionTitle: 'Prompt',
};

const NO_FAVORITES: ReadonlySet<string> = new Set();

const makePrompt = (
  overrides: Partial<PromptResponseDto> = {},
): PromptResponseDto => ({
  id: 'prompts/my-bucket/Work/AI/summarize',
  name: 'summarize',
  description: 'Summarize a document',
  content: 'Summarize the following text:',
  folderId: 'Work/AI',
  createdAt: 1700000000000,
  updatedAt: 1700000001000,
  ...overrides,
});

describe('mapPromptToCatalogItem', () => {
  it('maps a personal prompt in a nested folder', () => {
    const item = mapPromptToCatalogItem(makePrompt(), {
      folderLabels,
      overviewLabels,
      source: PromptSource.Personal,
      favoriteIds: NO_FAVORITES,
    });

    expect(item.id).toBe('prompts/my-bucket/Work/AI/summarize');
    expect(item.type).toBe(CatalogEntityType.Prompt);
    expect(item.name).toBe('summarize');
    expect(item.description).toBe('Summarize a document');
    expect(item.isMyApp).toBe(true);
    expect(item.isEditable).toBe(true);
    expect(item.sharedWithMe).toBe(false);
    expect(item.folder).toEqual(['Personal', 'Work', 'AI']);
    expect(item.details?.promptContent).toEqual({
      content: 'Summarize the following text:',
    });
  });

  it('maps a root-level prompt to just the source folder label', () => {
    const item = mapPromptToCatalogItem(
      makePrompt({ id: 'prompts/my-bucket/summarize', folderId: '' }),
      {
        folderLabels,
        overviewLabels,
        source: PromptSource.Personal,
        favoriteIds: NO_FAVORITES,
      },
    );

    expect(item.folder).toEqual(['Personal']);
  });

  it('marks a shared prompt as not editable', () => {
    const item = mapPromptToCatalogItem(makePrompt(), {
      folderLabels,
      overviewLabels,
      source: PromptSource.SharedWithMe,
      favoriteIds: NO_FAVORITES,
    });

    expect(item.sharedWithMe).toBe(true);
    expect(item.isMyApp).toBe(false);
    expect(item.isEditable).toBe(false);
    expect(item.folder[0]).toBe('Shared with me');
  });

  it('marks a shared prompt with WRITE permission as editable', () => {
    const item = mapPromptToCatalogItem(makePrompt({ canEdit: true }), {
      folderLabels,
      overviewLabels,
      source: PromptSource.SharedWithMe,
      favoriteIds: NO_FAVORITES,
    });

    expect(item.isEditable).toBe(true);
  });

  it('uses the full resource id from the DTO unmodified for a shared prompt', () => {
    const item = mapPromptToCatalogItem(
      makePrompt({ id: 'prompts/owner-bucket/Work/AI/summarize' }),
      {
        folderLabels,
        overviewLabels,
        source: PromptSource.SharedWithMe,
        favoriteIds: NO_FAVORITES,
      },
    );

    expect(item.id).toBe('prompts/owner-bucket/Work/AI/summarize');
  });

  it('keeps a shared prompt distinct from a personal prompt with a different owner bucket', () => {
    const options = { folderLabels, overviewLabels, favoriteIds: NO_FAVORITES };
    const personal = mapPromptToCatalogItem(makePrompt(), {
      ...options,
      source: PromptSource.Personal,
    });
    const shared = mapPromptToCatalogItem(
      makePrompt({ id: 'prompts/owner-bucket/Work/AI/summarize' }),
      {
        ...options,
        source: PromptSource.SharedWithMe,
      },
    );

    expect(shared.id).not.toBe(personal.id);
  });

  it('marks an organisation prompt as not editable and not owned', () => {
    const item = mapPromptToCatalogItem(makePrompt({ canEdit: true }), {
      folderLabels,
      overviewLabels,
      source: PromptSource.Public,
      favoriteIds: NO_FAVORITES,
    });

    expect(item.isMyApp).toBe(false);
    expect(item.sharedWithMe).toBe(false);
    expect(item.isEditable).toBe(false);
    expect(item.folder[0]).toBe('Organization');
  });

  describe('public prompt editing', () => {
    const publicOptions = {
      folderLabels,
      overviewLabels,
      source: PromptSource.Public,
      favoriteIds: NO_FAVORITES,
    };

    it('makes a public prompt editable when the host says so, passing it the prompt', () => {
      const prompt = makePrompt({ id: 'prompts/public/Delivery/summarize' });
      const canEditPublicPrompt = vi.fn().mockReturnValue(true);

      const item = mapPromptToCatalogItem(prompt, {
        ...publicOptions,
        canEditPublicPrompt,
      });

      expect(item.isEditable).toBe(true);
      expect(canEditPublicPrompt).toHaveBeenCalledWith(prompt);
      expect(item.isMyApp).toBe(false);
      expect(item.sharedWithMe).toBe(false);
    });

    it('keeps a public prompt read-only when the host says no, whatever canEdit says', () => {
      const item = mapPromptToCatalogItem(makePrompt({ canEdit: true }), {
        ...publicOptions,
        canEditPublicPrompt: () => false,
      });

      expect(item.isEditable).toBe(false);
    });

    it('keeps a public prompt read-only when the host passes nothing', () => {
      const item = mapPromptToCatalogItem(
        makePrompt({ canEdit: true }),
        publicOptions,
      );

      expect(item.isEditable).toBe(false);
    });

    it('never asks the host about a prompt of another source', () => {
      const canEditPublicPrompt = vi.fn().mockReturnValue(true);

      const item = mapPromptToCatalogItem(makePrompt({ canEdit: false }), {
        ...publicOptions,
        source: PromptSource.SharedWithMe,
        canEditPublicPrompt,
      });

      expect(item.isEditable).toBe(false);
      expect(canEditPublicPrompt).not.toHaveBeenCalled();
    });
  });

  it('leaves a prompt unfavourited when its path is not in favoriteIds', () => {
    for (const source of Object.values(PromptSource)) {
      const item = mapPromptToCatalogItem(makePrompt(), {
        folderLabels,
        overviewLabels,
        source,
        favoriteIds: NO_FAVORITES,
      });
      expect(item.isUserFavorite).toBe(false);
      expect(item.isStarred).toBe(false);
    }
  });

  it('marks a prompt as favourited when its catalog id is in favoriteIds', () => {
    /* Favourites are keyed by the catalog id, which is always the DTO's full resource id. */
    for (const source of Object.values(PromptSource)) {
      const item = mapPromptToCatalogItem(makePrompt(), {
        folderLabels,
        overviewLabels,
        source,
        favoriteIds: new Set(['prompts/my-bucket/Work/AI/summarize']),
      });
      expect(item.isUserFavorite).toBe(true);
      expect(item.isStarred).toBe(true);
    }
  });

  it('does not match a favourite id that only shares the prompt name', () => {
    const item = mapPromptToCatalogItem(makePrompt(), {
      folderLabels,
      overviewLabels,
      source: PromptSource.Personal,
      favoriteIds: new Set(['summarize']),
    });

    expect(item.isUserFavorite).toBe(false);
  });

  it('leaves version empty and topics absent, which the backend does not expose', () => {
    const item = mapPromptToCatalogItem(makePrompt(), {
      folderLabels,
      overviewLabels,
      source: PromptSource.Personal,
      favoriteIds: NO_FAVORITES,
    });

    expect(item.version).toBe('');
    expect(item.topics).toEqual([]);
  });

  it('falls back to an empty description when the prompt has none', () => {
    const item = mapPromptToCatalogItem(
      makePrompt({ description: undefined }),
      {
        folderLabels,
        overviewLabels,
        source: PromptSource.Personal,
        favoriteIds: NO_FAVORITES,
      },
    );

    expect(item.description).toBe('');
  });

  it('decodes percent-encoded folder segments', () => {
    const item = mapPromptToCatalogItem(
      makePrompt({ folderId: 'My%20Work/AI' }),
      {
        folderLabels,
        overviewLabels,
        source: PromptSource.Personal,
        favoriteIds: NO_FAVORITES,
      },
    );

    expect(item.folder).toEqual(['Personal', 'My Work', 'AI']);
  });
});

describe('buildPromptOverview', () => {
  it('lists the author above the last-updated row', () => {
    const { specs } = buildPromptOverview(
      makePrompt({ author: 'john.doe@example.com' }),
      overviewLabels,
    ).sections[0];

    expect(specs.map((spec) => spec.label)).toEqual(['Author', 'Updated']);
    expect(specs[0].value).toBe('john.doe@example.com');
  });

  it('omits the author row when the prompt has no author', () => {
    const { specs } = buildPromptOverview(makePrompt(), overviewLabels)
      .sections[0];

    expect(specs.map((spec) => spec.label)).toEqual(['Updated']);
  });

  it('shows neither a folder nor a source row', () => {
    const { specs } = buildPromptOverview(
      makePrompt({ author: 'john.doe@example.com' }),
      overviewLabels,
    ).sections[0];

    expect(specs).toHaveLength(2);
  });
});
