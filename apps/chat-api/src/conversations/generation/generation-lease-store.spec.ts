/* eslint-disable testing-library/await-async-queries -- GenerationLeaseStore.findBy* are synchronous Map lookups, not Testing Library queries. */
import { describe, expect, it } from 'vitest';
import type { GenerationLease } from './conversation-generation.service';
import {
  GenerationLeaseStore,
  type GenerationEntry,
} from './generation-lease-store';

/* The store reads only `key` and `operationId`; the rest of the entry is opaque to it. */
const makeEntry = (key: string, operationId: number): GenerationEntry =>
  ({ key, operationId }) as GenerationEntry;

const leaseOf = (operationId: number): GenerationLease => ({
  abortController: new AbortController(),
  operationId,
});

describe('GenerationLeaseStore', () => {
  it('mints operation ids from 1, increasing by one', () => {
    const store = new GenerationLeaseStore();

    expect([
      store.mintOperationId(),
      store.mintOperationId(),
      store.mintOperationId(),
    ]).toEqual([1, 2, 3]);
  });

  it('finds an inserted entry by key, by operation id and by lease', () => {
    const store = new GenerationLeaseStore();
    const entry = makeEntry('owner::path', store.mintOperationId());

    expect(store.has('owner::path')).toBe(false);
    store.insert(entry);

    expect(store.has('owner::path')).toBe(true);
    expect(store.findByKey('owner::path')).toBe(entry);
    expect(store.findByOperationId(entry.operationId)).toBe(entry);
    expect(store.findByLease(leaseOf(entry.operationId))).toBe(entry);
    expect(store.findByKey('owner::other')).toBeUndefined();
    expect(store.findByLease(leaseOf(entry.operationId + 1))).toBeUndefined();
  });

  it('remove frees the key and the operation-id index', () => {
    const store = new GenerationLeaseStore();
    const entry = makeEntry('owner::path', store.mintOperationId());
    store.insert(entry);

    store.remove(entry);

    expect(store.has('owner::path')).toBe(false);
    expect(store.findByKey('owner::path')).toBeUndefined();
    expect(store.findByOperationId(entry.operationId)).toBeUndefined();
    expect(store.snapshot()).toEqual([]);
  });

  it('remove of a superseded entry keeps the new key holder and drops only its own index', () => {
    const store = new GenerationLeaseStore();
    const superseded = makeEntry('owner::path', store.mintOperationId());
    const holder = makeEntry('owner::path', store.mintOperationId());
    store.insert(superseded);
    store.insert(holder);

    store.remove(superseded);

    expect(store.findByKey('owner::path')).toBe(holder);
    expect(store.findByOperationId(holder.operationId)).toBe(holder);
    expect(store.findByOperationId(superseded.operationId)).toBeUndefined();
  });

  it('remove of an absent entry is a no-op', () => {
    const store = new GenerationLeaseStore();
    const present = makeEntry('owner::path', store.mintOperationId());
    store.insert(present);

    store.remove(makeEntry('owner::absent', 99));

    expect(store.snapshot()).toEqual([present]);
    expect(store.findByOperationId(present.operationId)).toBe(present);
  });

  it('entries yields in insertion order and is live', () => {
    const store = new GenerationLeaseStore();
    const first = makeEntry('a::path', store.mintOperationId());
    const second = makeEntry('b::path', store.mintOperationId());
    store.insert(first);

    const iterator = store.entries();
    expect(iterator.next().value).toBe(first);
    store.insert(second);

    expect(iterator.next().value).toBe(second);
    expect(iterator.next().done).toBe(true);
  });

  it('snapshot is a copy that removal while iterating does not affect', () => {
    const store = new GenerationLeaseStore();
    const entries = ['a::path', 'b::path', 'c::path'].map((key) =>
      makeEntry(key, store.mintOperationId()),
    );
    entries.forEach((entry) => store.insert(entry));

    const visited: GenerationEntry[] = [];
    for (const entry of store.snapshot()) {
      visited.push(entry);
      store.remove(entry);
    }

    expect(visited).toEqual(entries);
    expect(store.snapshot()).toEqual([]);
  });

  it('shares no state between two stores', () => {
    const first = new GenerationLeaseStore();
    const second = new GenerationLeaseStore();
    first.mintOperationId();
    first.insert(makeEntry('owner::path', 1));

    expect(second.mintOperationId()).toBe(1);
    expect(second.has('owner::path')).toBe(false);
    expect(second.findByOperationId(1)).toBeUndefined();
  });
});
