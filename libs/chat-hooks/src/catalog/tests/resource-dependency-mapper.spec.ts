import { describe, expect, it } from 'vitest';
import { mapResourceDependencyDto as fromCatalog } from '../publish';
import { mapResourceDependencyDto } from '../resource-dependency-mapper';

describe('resource-dependency-mapper', () => {
  it('is the function the catalog publish module re-exports', () => {
    expect(fromCatalog).toBe(mapResourceDependencyDto);
  });

  it('maps a dependency and adds the icon of the lookup', () => {
    expect(
      mapResourceDependencyDto(
        {
          id: 'toolsets/b/Search__1.0.0',
          name: 'Search',
          version: '1.0.0',
          type: 'toolset',
          location: '',
        },
        () => '/icons/search.png',
      ),
    ).toEqual({
      id: 'toolsets/b/Search__1.0.0',
      name: 'Search',
      version: '1.0.0',
      type: 'toolset',
      location: '',
      iconUrl: '/icons/search.png',
    });
  });
});
