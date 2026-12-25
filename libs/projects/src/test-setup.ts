/*
 * jsdom ships no IntersectionObserver, and the ui-kit `Dropdown` observes its
 * own trigger to close on scroll-out. A no-op stub is enough: nothing in these
 * tests depends on the observer firing, only on constructing one not throwing.
 */
class NoopIntersectionObserver implements IntersectionObserver {
  readonly root: Element | Document | null = null;
  readonly rootMargin: string = '';
  readonly thresholds: readonly number[] = [];
  readonly scrollMargin: string = '';
  /* eslint-disable @typescript-eslint/no-empty-function -- a stub observer observes nothing */
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  /* eslint-enable @typescript-eslint/no-empty-function */
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

if (!('IntersectionObserver' in globalThis)) {
  globalThis.IntersectionObserver =
    NoopIntersectionObserver as unknown as typeof IntersectionObserver;
}

/*
 * jsdom does not implement Blob.prototype.arrayBuffer(), which every browser
 * the lib targets has; polyfill it with FileReader so the content check runs
 * the same code path as in production.
 */
if (typeof Blob !== 'undefined' && !Blob.prototype.arrayBuffer) {
  Blob.prototype.arrayBuffer = function (): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(this);
    });
  };
}
