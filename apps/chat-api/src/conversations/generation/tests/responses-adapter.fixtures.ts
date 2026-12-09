import { vi, type Mock } from 'vitest';
import type { DialClientService } from '../../../dial/dial-client.service';
import { ResponsesAdapter } from '../responses.adapter';

/** A response double that records what the adapter writes. */
export interface MockRes {
  write: Mock<(chunk: string) => void>;
  getWritten: () => string;
}

export const makeMockRes = (): MockRes => {
  const written: string[] = [];
  return {
    write: vi.fn((chunk: string) => {
      written.push(chunk);
    }),
    getWritten: () => written.join(''),
  };
};

export const textToStream = (chunks: string[]): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
};

/** A `ResponsesAdapter` over a DIAL client whose `createResponse` is a mock. */
export const makeAdapter = (): {
  adapter: ResponsesAdapter;
  mockDialClient: DialClientService;
} => {
  const mockDialClient = {
    client: { createResponse: vi.fn() },
  } as unknown as DialClientService;
  return { adapter: new ResponsesAdapter(mockDialClient), mockDialClient };
};
