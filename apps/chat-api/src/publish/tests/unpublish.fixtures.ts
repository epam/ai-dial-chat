import { vi } from 'vitest';

/** A successful openapi-fetch result carrying `data`. */
export const okResponse = (data: unknown) =>
  ({ data, response: { ok: true, status: 200 } as Response }) as never;

/** A failed openapi-fetch result with an error body and the given status. */
export const errResponse = (status: number) =>
  ({ error: {}, response: { ok: false, status } as Response }) as never;

/**
 * A cache that behaves like the real one, so a hit and a miss are both
 * observable; every method is a spy.
 */
export const makeCacheManager = () => {
  const store = new Map<string, unknown>();
  return {
    get: vi.fn(async (key: string) => store.get(key)),
    set: vi.fn(async (key: string, value: unknown) => {
      store.set(key, value);
    }),
    del: vi.fn(async (key: string) => {
      store.delete(key);
    }),
  };
};
