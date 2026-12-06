/**
 * All a `GenerationLeaseStore` reads from an entry. The store is generic over
 * the rest of the record, so it cannot read or change a lifecycle state,
 * cancellation reason, subscriber, timer or tracker even by mistake.
 */
export interface GenerationLeaseStoreEntry {
  /** `${ownerKey}::${path}` */
  readonly key: string;
  /** Minted by `mintOperationId` for the entry's lease. */
  readonly operationId: number;
}

/**
 * Lease bookkeeping of one generation registry: the entries by
 * `${ownerKey}::${path}` key and by lease operation id, and operation-id
 * minting. It makes no lifecycle decision, writes no entry state, and never
 * logs — `ConversationGenerationService` does all of that.
 */
export class GenerationLeaseStore<T extends GenerationLeaseStoreEntry> {
  private readonly registry = new Map<string, T>();
  private readonly entriesByOperationId = new Map<number, T>();
  private nextOperationId = 1;

  /** @returns the entry holding `key`, in any lifecycle state, if any */
  findByKey(key: string): T | undefined {
    return this.registry.get(key);
  }

  /** @returns the entry admitted with `operationId`, until it is removed */
  findByOperationId(operationId: number): T | undefined {
    return this.entriesByOperationId.get(operationId);
  }

  /** @returns the next operation id: 1 first, then one more on every call */
  mintOperationId(): number {
    return this.nextOperationId++;
  }

  /**
   * Adds an admitted entry under its key, then under its operation id.
   * @param entry - the entry to add
   */
  insert(entry: T): void {
    this.registry.set(entry.key, entry);
    this.entriesByOperationId.set(entry.operationId, entry);
  }

  /**
   * Frees the entry's key only while the key still holds this very entry, and
   * always drops its operation-id index.
   * @param entry - the entry to remove
   */
  remove(entry: T): void {
    if (this.registry.get(entry.key) === entry) {
      this.registry.delete(entry.key);
    }
    this.entriesByOperationId.delete(entry.operationId);
  }

  /** @returns a live iterator over the entries in insertion order */
  entries(): IterableIterator<T> {
    return this.registry.values();
  }

  /** @returns a copy of the entries in insertion order, safe to mutate the store while iterating */
  snapshot(): T[] {
    return [...this.registry.values()];
  }
}
