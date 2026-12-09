import { ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { redactStackForLog } from '../../../common/utils/log-safe';
import type { DialClientService } from '../../../dial/dial-client.service';
import { BucketService } from '../bucket.service';

const TOKEN = 'test-token';

const makeService = (getUserBucket: ReturnType<typeof vi.fn>) => {
  const dialClient = {
    client: { getUserBucket },
    baseUrl: 'http://dial-core',
    dialApiVersion: '2024-10-21',
  } as unknown as DialClientService;
  return new BucketService(dialClient);
};

describe('BucketService', () => {
  let service: BucketService;
  let getUserBucket: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    getUserBucket = vi.fn();
    service = makeService(getUserBucket);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs a thrown getUserBucket failure as a one-line summary, never the error object', async () => {
    const errorSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const failure = Object.assign(new Error('socket hang up'), {
      request: { headers: { authorization: `Bearer ${TOKEN}` } },
    });
    getUserBucket.mockRejectedValue(failure);

    await expect(service.getUserBucket(TOKEN)).rejects.toThrow();

    expect(errorSpy.mock.calls[0]).toEqual([
      'DIAL Core rejected getUserBucket: Error: socket hang up',
      redactStackForLog(failure),
    ]);
  });

  it('logs the getUserBucket error body as a summary, never the body', async () => {
    const debugSpy = vi
      .spyOn(Logger.prototype, 'debug')
      .mockImplementation(() => undefined);
    const body = {
      error: { message: 'Forbidden', code: '403' },
      request: { headers: { authorization: `Bearer ${TOKEN}` } },
    };
    getUserBucket.mockResolvedValue({
      data: undefined,
      error: body,
      response: { status: 403 },
    });

    await expect(service.getUserBucket(TOKEN)).rejects.toThrow();

    expect(debugSpy).toHaveBeenCalledWith(
      'Received response from DIAL Core for getUserBucket: message=Forbidden, code=403',
    );
    expect(debugSpy.mock.calls.flat()).not.toContain(body);
    expect(JSON.stringify(debugSpy.mock.calls)).not.toContain(TOKEN);
  });

  it('returns the bucket on success', async () => {
    getUserBucket.mockResolvedValue({
      data: { bucket: 'my-bucket' },
      error: undefined,
      response: { status: 200 },
    });

    const result = await service.getUserBucket(TOKEN);
    expect(result).toEqual({ bucket: 'my-bucket' });
  });

  it('throws NotFoundException from response.status when the error body carries no status', async () => {
    getUserBucket.mockResolvedValue({
      data: undefined,
      error: { message: 'Resource not found' },
      response: { status: 404 },
    });

    await expect(service.getUserBucket(TOKEN)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('throws ForbiddenException from response.status when the error body carries no status', async () => {
    getUserBucket.mockResolvedValue({
      data: undefined,
      error: { message: 'Forbidden' },
      response: { status: 403 },
    });

    await expect(service.getUserBucket(TOKEN)).rejects.toThrow(
      ForbiddenException,
    );
  });
});
