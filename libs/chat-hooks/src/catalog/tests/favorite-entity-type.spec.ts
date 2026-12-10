import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import {
  hasFavoritesOfTypes,
  resolveFavoriteEntityType,
} from '../favorite-entity-type';
import { FavoriteEntityType } from '../useFavoriteEntitiesState/useFavoriteEntitiesState';

describe('resolveFavoriteEntityType', () => {
  it('maps a prompt to the prompts config section', () => {
    expect(resolveFavoriteEntityType(CatalogEntityType.Prompt)).toBe(
      FavoriteEntityType.Prompt,
    );
  });

  /*
   * Without its own entry a skill would fall through to the deployments
   * section, writing skill resource URLs into `deployments.installed`.
   */
  it('maps a skill to the skills config section', () => {
    expect(resolveFavoriteEntityType(CatalogEntityType.Skill)).toBe(
      FavoriteEntityType.Skill,
    );
  });

  it('maps a toolset to the toolsets config section', () => {
    expect(resolveFavoriteEntityType(CatalogEntityType.Toolset)).toBe(
      FavoriteEntityType.Toolset,
    );
  });

  it('falls back to deployments for model and agent types', () => {
    expect(resolveFavoriteEntityType(CatalogEntityType.Model)).toBe(
      FavoriteEntityType.Deployment,
    );
    expect(resolveFavoriteEntityType(CatalogEntityType.Agent)).toBe(
      FavoriteEntityType.Deployment,
    );
  });

  it('falls back to deployments when the type is unknown', () => {
    expect(resolveFavoriteEntityType(undefined)).toBe(
      FavoriteEntityType.Deployment,
    );
  });
});

describe('hasFavoritesOfTypes', () => {
  const byType = (
    overrides: Partial<Record<FavoriteEntityType, string[]>>,
  ) => ({
    [FavoriteEntityType.Deployment]: new Set(overrides.deployment ?? []),
    [FavoriteEntityType.Toolset]: new Set(overrides.toolset ?? []),
    [FavoriteEntityType.Prompt]: new Set(overrides.prompt ?? []),
    [FavoriteEntityType.Skill]: new Set(overrides.skill ?? []),
  });

  it('ignores favorites stored in a section none of the types uses', () => {
    expect(
      hasFavoritesOfTypes(byType({ deployment: ['gpt-4o'] }), [
        CatalogEntityType.Prompt,
      ]),
    ).toBe(false);
  });

  it('counts the deployments section for models and agents', () => {
    expect(
      hasFavoritesOfTypes(byType({ deployment: ['gpt-4o'] }), [
        CatalogEntityType.Agent,
      ]),
    ).toBe(true);
    expect(
      hasFavoritesOfTypes(byType({ prompt: ['prompts/b/p'] }), [
        CatalogEntityType.Prompt,
      ]),
    ).toBe(true);
  });
});
