import { describe, expect, it } from 'vitest';
import { resolveRouteTemplate, UNMATCHED_ROUTE } from '../route-template';

describe('resolveRouteTemplate', () => {
  it('returns the matched route template', () => {
    expect(
      resolveRouteTemplate({ route: { path: '/api/v1/themes/:id' } }),
    ).toBe('/api/v1/themes/:id');
  });

  it('falls back to the bounded literal for an unrouted request', () => {
    expect(resolveRouteTemplate({})).toBe(UNMATCHED_ROUTE);
  });

  it("maps NestJS 12's prefix not-found route to the bounded literal", () => {
    expect(resolveRouteTemplate({ route: { path: '*path' } })).toBe(
      UNMATCHED_ROUTE,
    );
  });

  it('keeps a real route template that ends in a named wildcard', () => {
    expect(
      resolveRouteTemplate({
        route: { path: '/api/v1/deployments/:id/*path' },
      }),
    ).toBe('/api/v1/deployments/:id/*path');
  });

  it('falls back to the bounded literal when route.path is not a string', () => {
    expect(resolveRouteTemplate({ route: { path: undefined } })).toBe(
      UNMATCHED_ROUTE,
    );
  });
});
