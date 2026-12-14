import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ConversationDraft,
  ConversationDraftStore,
  MemoryConversationDraftStoreOptions,
} from '../conversation-draft';
import {
  createMemoryConversationDraftStore,
  createWebStorageConversationDraftStore,
} from '../conversation-draft-store';

const STORAGE_KEY = 'test:drafts';
const unsubscribeListeners: (() => void)[] = [];

const cleanupListeners = () =>
  unsubscribeListeners.splice(0).forEach((stop) => stop());

const subscribe = (store: ConversationDraftStore, listener = vi.fn()) => {
  const stop = store.subscribe?.(listener);
  expect(stop).toBeTypeOf('function');
  if (stop) unsubscribeListeners.push(stop);
  return listener;
};

/** Minimal in-test `Storage` so lib code never touches jsdom's real storages. */
const createFakeStorage = (
  overrides: Partial<Storage> = {},
): Storage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    clear: () => data.clear(),
    ...overrides,
  };
};

const draft = (text: string, updatedAt = 1): ConversationDraft => ({
  text,
  skills: [],
  updatedAt,
});

const stripPrefix = (id: string): string =>
  id.replace(/^\/conversations\//, '');

const factories: [
  string,
  (options?: MemoryConversationDraftStoreOptions) => ConversationDraftStore,
][] = [
  [
    'createWebStorageConversationDraftStore',
    (options) => {
      const storage = createFakeStorage();
      return createWebStorageConversationDraftStore({
        getStorage: () => storage,
        storageKey: STORAGE_KEY,
        ...options,
      });
    },
  ],
  ['createMemoryConversationDraftStore', createMemoryConversationDraftStore],
];

describe.each(factories)('%s', (_name, createStore) => {
  afterEach(cleanupListeners);
  it('notifies once for the first draft and keeps text-only updates silent', () => {
    const store = createStore();
    const listener = subscribe(store);
    const empty = store.listIds?.();
    expect(store.listIds?.()).toBe(empty);
    store.write('a', draft('hello'));
    expect(listener).toHaveBeenCalledExactlyOnceWith();
    const ids = store.listIds?.();
    expect(ids).toEqual(['a']);
    expect(ids).not.toBe(empty);
    store.write('a', draft('new text', 2));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.listIds?.()).toBe(ids);
  });

  it('notifies for emptying, removing and clearing, but not no-op mutations', () => {
    const store = createStore();
    const listener = subscribe(store);
    store.remove('missing');
    store.clear();
    store.write('missing', draft(' '));
    expect(listener).not.toHaveBeenCalled();
    store.write('a', draft('a'));
    store.write('a', draft('  '));
    expect(store.listIds?.()).toEqual([]);
    store.write('b', draft('b'));
    store.remove('b');
    store.write('c', draft('c'));
    store.clear();
    expect(listener).toHaveBeenCalledTimes(6);
    expect(store.listIds?.()).toEqual([]);
  });

  it('reports cap eviction and normalized ids', () => {
    const store = createStore({ maxEntries: 2, normalizeId: stripPrefix });
    store.write('/conversations/a', draft('a', 1));
    store.write('b', draft('b', 2));
    const listener = subscribe(store);
    store.write('c', draft('c', 3));
    expect(listener).toHaveBeenCalledOnce();
    expect(store.listIds?.()).toEqual(['b', 'c']);
  });

  it('isolates listener errors and stops notifications after unsubscribe', () => {
    const store = createStore();
    subscribe(
      store,
      vi.fn(() => {
        throw new Error('listener');
      }),
    );
    const listener = subscribe(store);
    const stopped = vi.fn();
    const stop = store.subscribe?.(stopped);
    stop?.();
    stop?.();
    expect(() => store.write('a', draft('a'))).not.toThrow();
    expect(listener).toHaveBeenCalledOnce();
    expect(stopped).not.toHaveBeenCalled();
  });

  it('round-trips a draft', () => {
    const store = createStore();
    const value: ConversationDraft = {
      text: 'hello',
      skills: [{ url: 'skills/bucket/summarize' }],
      updatedAt: 5,
    };
    store.write('a', value);
    expect(store.read('a')).toEqual(value);
    expect(store.read('b')).toBeUndefined();
  });

  it('reads no draft for an id named like an Object.prototype key', () => {
    const store = createStore();
    store.write('a', draft('hello'));
    expect(store.read('constructor')).toBeUndefined();
    expect(() => store.remove('toString')).not.toThrow();
    expect(store.read('a')?.text).toBe('hello');
  });

  it('merges route forms through normalizeId', () => {
    const store = createStore({ normalizeId: stripPrefix });
    store.write('/conversations/abc', draft('hi'));
    expect(store.read('abc')?.text).toBe('hi');
  });

  it('evicts the oldest-updatedAt draft beyond maxEntries', () => {
    const store = createStore();
    for (let i = 0; i < 50; i += 1) {
      store.write(`c${i}`, draft(`t${i}`, 100 + i));
    }
    store.write('c50', draft('t50', 1000));
    expect(store.read('c0')).toBeUndefined();
    expect(store.read('c1')?.text).toBe('t1');
    expect(store.read('c50')?.text).toBe('t50');
  });

  it('honours a custom maxEntries', () => {
    const store = createStore({ maxEntries: 2 });
    store.write('a', draft('a', 1));
    store.write('b', draft('b', 2));
    store.write('c', draft('c', 3));
    expect(store.read('a')).toBeUndefined();
    expect(store.read('c')?.text).toBe('c');
  });

  it('removes the entry when an empty draft is written', () => {
    const store = createStore();
    store.write('a', draft('hello'));
    store.write('a', draft('   '));
    expect(store.read('a')).toBeUndefined();
  });

  it('keeps a whitespace-text draft that still has skills', () => {
    const store = createStore();
    store.write('a', {
      text: ' ',
      skills: [{ url: 'skills/bucket/x' }],
      updatedAt: 1,
    });
    expect(store.read('a')?.skills).toHaveLength(1);
  });

  it('removes one entry and clears all', () => {
    const store = createStore();
    store.write('a', draft('a'));
    store.write('b', draft('b'));
    store.remove('a');
    expect(store.read('a')).toBeUndefined();
    expect(store.read('b')?.text).toBe('b');
    store.clear();
    expect(store.read('b')).toBeUndefined();
  });
});

describe('createWebStorageConversationDraftStore', () => {
  afterEach(cleanupListeners);
  it('shares notifications across instances of one key, not other keys', () => {
    const storage = createFakeStorage();
    const createStore = (storageKey = STORAGE_KEY) =>
      createWebStorageConversationDraftStore({
        getStorage: () => storage,
        storageKey,
      });
    const first = createStore();
    const second = createStore();
    const listener = subscribe(first);
    const otherListener = subscribe(createStore('another-key'));
    second.write('a', draft('a'));
    expect(listener).toHaveBeenCalledOnce();
    expect(otherListener).not.toHaveBeenCalled();
    const ids = first.listIds?.();
    second.write('a', draft('changed', 2));
    expect(first.listIds?.()).toBe(ids);
    expect(listener).toHaveBeenCalledTimes(1);
    second.remove('a');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(first.listIds?.()).toEqual([]);
    second.write('b', draft('b'));
    second.clear();
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it('preserves the snapshot when an external rewrite reorders the same ids', () => {
    const storage = createFakeStorage();
    const store = createWebStorageConversationDraftStore({
      getStorage: () => storage,
      storageKey: STORAGE_KEY,
    });
    store.write('a', draft('a'));
    store.write('b', draft('b'));
    const ids = store.listIds?.();
    storage.data.set(
      STORAGE_KEY,
      JSON.stringify({ version: 1, drafts: { b: draft('B'), a: draft('A') } }),
    );
    expect(store.listIds?.()).toBe(ids);
  });

  it('notifies after quota eviction even when the attempted write kept the same ids', () => {
    const storage = createFakeStorage();
    const store = createWebStorageConversationDraftStore({
      getStorage: () => storage,
      storageKey: STORAGE_KEY,
    });
    store.write('a', draft('a', 1));
    store.write('b', draft('b', 2));
    const listener = subscribe(store);
    const realSetItem = storage.setItem;
    storage.setItem = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new DOMException('full', 'QuotaExceededError');
      })
      .mockImplementation(realSetItem);
    store.write('b', draft('new b', 3));
    expect(listener).toHaveBeenCalledOnce();
    expect(store.listIds?.()).toEqual(['b']);
  });

  it('can notify on a rejected write while the snapshot stays truthful', () => {
    const storage = createFakeStorage();
    const store = createWebStorageConversationDraftStore({
      getStorage: () => storage,
      storageKey: STORAGE_KEY,
    });
    store.write('a', draft('a'));
    const ids = store.listIds?.();
    const listener = subscribe(store);
    storage.setItem = () => {
      throw new Error('denied');
    };
    store.write('b', draft('b'));
    expect(listener).toHaveBeenCalledOnce();
    expect(store.listIds?.()).toBe(ids);
  });

  it('writes a versioned blob under storageKey and clear removes the key', () => {
    const storage = createFakeStorage();
    const store = createWebStorageConversationDraftStore({
      getStorage: () => storage,
      storageKey: STORAGE_KEY,
    });
    store.write('a', draft('hello', 7));
    expect(JSON.parse(storage.data.get(STORAGE_KEY) ?? '')).toEqual({
      version: 1,
      drafts: { a: draft('hello', 7) },
    });
    store.clear();
    expect(storage.data.has(STORAGE_KEY)).toBe(false);
  });

  it.each([
    ['malformed JSON', '{not json'],
    [
      'an unknown version',
      JSON.stringify({ version: 2, drafts: { a: draft('x') } }),
    ],
    ['a non-object drafts field', JSON.stringify({ version: 1, drafts: 'x' })],
  ])('reads %s as empty', (_label, raw) => {
    const storage = createFakeStorage();
    storage.data.set(STORAGE_KEY, raw);
    const store = createWebStorageConversationDraftStore({
      getStorage: () => storage,
      storageKey: STORAGE_KEY,
    });
    expect(store.read('a')).toBeUndefined();
  });

  it.each<[string, () => Storage | undefined]>([
    ['an undefined storage', () => undefined],
    [
      'a throwing getStorage',
      () => {
        throw new Error('blocked');
      },
    ],
    [
      'a throwing getItem/setItem/removeItem',
      () =>
        createFakeStorage({
          getItem: () => {
            throw new Error('denied');
          },
          setItem: () => {
            throw new Error('denied');
          },
          removeItem: () => {
            throw new Error('denied');
          },
        }),
    ],
  ])('never throws with %s', (_label, getStorage) => {
    const store = createWebStorageConversationDraftStore({
      getStorage,
      storageKey: STORAGE_KEY,
    });
    const listener = subscribe(store);
    const ids = store.listIds?.();
    expect(ids).toEqual([]);
    expect(store.listIds?.()).toBe(ids);
    expect(() => store.write('a', draft('x'))).not.toThrow();
    expect(store.read('a')).toBeUndefined();
    expect(() => store.remove('a')).not.toThrow();
    expect(() => store.clear()).not.toThrow();
    expect(listener).not.toHaveBeenCalled();
    expect(store.listIds?.()).toBe(ids);
  });

  it('evicts the oldest half and retries once when the quota is exceeded', () => {
    const storage = createFakeStorage();
    const realSetItem = storage.setItem;
    let attempts = 0;
    storage.setItem = (key, value) => {
      attempts += 1;
      if (attempts === 1) {
        throw new DOMException('full', 'QuotaExceededError');
      }
      realSetItem(key, value);
    };
    const seed: Record<string, ConversationDraft> = {
      a: draft('a', 1),
      b: draft('b', 2),
      c: draft('c', 3),
    };
    storage.data.set(STORAGE_KEY, JSON.stringify({ version: 1, drafts: seed }));
    const store = createWebStorageConversationDraftStore({
      getStorage: () => storage,
      storageKey: STORAGE_KEY,
    });

    store.write('d', draft('d', 4));

    expect(attempts).toBe(2);
    expect(store.read('a')).toBeUndefined();
    expect(store.read('b')).toBeUndefined();
    expect(store.read('c')?.text).toBe('c');
    expect(store.read('d')?.text).toBe('d');
  });
});

describe('createMemoryConversationDraftStore notifications', () => {
  afterEach(cleanupListeners);
  it('does not notify another memory instance', () => {
    const first = createMemoryConversationDraftStore();
    const second = createMemoryConversationDraftStore();
    const listener = subscribe(first);
    second.write('a', draft('a'));
    expect(listener).not.toHaveBeenCalled();
    expect(first.listIds?.()).toEqual([]);
  });
});
