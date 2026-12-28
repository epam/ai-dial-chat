import { EventEmitter } from 'node:events';
import { vi } from 'vitest';
import type { HttpResponse } from '../../http-response';

/** A `Response`-shaped emitter that records writes, headers and terminal calls. */
export class FakeHttpResponse extends EventEmitter {
  chunks: string[] = [];
  headers = new Map<string, unknown>();
  isWriteAccepted = true;
  writableEnded = false;
  writableFinished = false;
  writableLength = 0;
  headersSent = false;
  destroyed = false;
  statusCode = 200;
  setHeader = vi.fn((name: string, value: unknown) => {
    this.headers.set(name.toLowerCase(), value);
  });
  flushHeaders = vi.fn(() => {
    this.headersSent = true;
  });
  end = vi.fn(() => {
    this.writableEnded = true;
  });
  destroy = vi.fn(() => {
    this.destroyed = true;
  });

  write(chunk: string): boolean {
    this.chunks.push(chunk);
    return this.isWriteAccepted;
  }

  /** The fake as the opaque handle the seam passes around. */
  asHttpResponse(): HttpResponse {
    return this as unknown as HttpResponse;
  }
}

export const createFakeHttpResponse = (): FakeHttpResponse =>
  new FakeHttpResponse();
