import { EventEmitter } from 'node:events';
import {
  BadGatewayException,
  INestApplication,
  ServiceUnavailableException,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeatureGuard } from '../../app-config/feature-flags/feature.guard';
import type { HttpRequest, HttpResponse } from '../../http';
import { ClientChannelController } from '../client-channel.controller';
import { ClientChannelService } from '../client-channel.service';

class TestResponse extends EventEmitter {
  writableEnded = false;
  setHeader = vi.fn();
  flushHeaders = vi.fn();
  write = vi.fn().mockReturnValue(true);
  end = vi.fn(() => {
    this.writableEnded = true;
    return this;
  });
}

const TEST_USER = { at: 'test-access-token' };

const streamOf = (chunks: string[]): ReadableStream<Uint8Array> => {
  const encoder = new TextEncoder();
  let index = 0;
  return new ReadableStream({
    pull(controller) {
      if (index >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(chunks[index]));
      index += 1;
    },
  });
};

async function buildApp(service: unknown): Promise<INestApplication> {
  const module: TestingModule = await Test.createTestingModule({
    controllers: [ClientChannelController],
    providers: [{ provide: ClientChannelService, useValue: service }],
  })
    .overrideGuard(FeatureGuard)
    .useValue({ canActivate: () => true })
    .compile();

  const app = module.createNestApplication();
  app.use(
    (
      req: Express.Request & { user?: unknown },
      _res: unknown,
      next: () => void,
    ) => {
      req.user = TEST_USER;
      next();
    },
  );
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();
  await app.listen(0, '127.0.0.1');
  return app;
}

describe('ClientChannelController (integration)', () => {
  let app: INestApplication;
  let service: {
    subscribe: ReturnType<typeof vi.fn>;
    report: ReturnType<typeof vi.fn>;
    unsubscribe: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      subscribe: vi.fn(),
      report: vi.fn().mockResolvedValue(undefined),
      unsubscribe: vi.fn().mockResolvedValue(200),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  describe('POST /api/v1/client-channel/subscribe', () => {
    it('streams the upstream events and echoes the channel id header', async () => {
      service.subscribe.mockResolvedValue({
        stream: streamOf(['data: {"id":"1"}\n\n']),
        channelId: 'channel-1',
      });

      const res = await request(app.getHttpServer())
        .post('/api/v1/client-channel/subscribe')
        .expect(200);

      expect(res.headers['x-dial-client-channel-id']).toBe('channel-1');
      expect(res.headers['content-type']).toContain('text/event-stream');
      expect(res.text).toContain('data: {"id":"1"}');
    });

    /*
     * Firefox keeps the fetch() promise pending until the first body byte
     * arrives, which stalls `waitForChannel` (and with it the completion
     * request) until an upstream event happens to show up — see [#8587](https://github.com/epam/ai-dial-chat/issues/8587).
     */
    it('writes the init comment before any upstream event arrives', async () => {
      service.subscribe.mockResolvedValue({
        stream: streamOf([]),
        channelId: 'channel-1',
      });

      const res = await request(app.getHttpServer())
        .post('/api/v1/client-channel/subscribe')
        .expect(200);

      expect(res.text).toBe(': init\n\n');
    });

    it('forwards an inbound reconnect channel id to the service', async () => {
      service.subscribe.mockResolvedValue({
        stream: streamOf([]),
        channelId: 'channel-1',
      });

      await request(app.getHttpServer())
        .post('/api/v1/client-channel/subscribe')
        .set('X-DIAL-CLIENT-CHANNEL-ID', 'previous-channel')
        .expect(200);

      expect(service.subscribe).toHaveBeenCalledWith(
        TEST_USER.at,
        'previous-channel',
        expect.anything(),
      );
    });

    it('returns 502 when the service rejects the subscription', async () => {
      service.subscribe.mockRejectedValue(
        new BadGatewayException('DIAL Core rejected the subscription'),
      );

      await request(app.getHttpServer())
        .post('/api/v1/client-channel/subscribe')
        .expect(502);
    });

    it('returns 400 when the reconnect channel id header is present but invalid', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/client-channel/subscribe')
        .set('X-DIAL-CLIENT-CHANNEL-ID', 'bad;channel')
        .expect(400);
      expect(service.subscribe).not.toHaveBeenCalled();
    });
  });

  describe('subscribe — early close and backpressure (direct controller)', () => {
    const request_ = {
      user: { at: 'test-access-token' },
    } as unknown as HttpRequest;
    let controller: ClientChannelController;
    let response: TestResponse;
    let subscribe: ReturnType<typeof vi.fn>;

    beforeEach(async () => {
      response = new TestResponse();
      subscribe = vi.fn();
      const module: TestingModule = await Test.createTestingModule({
        controllers: [ClientChannelController],
        providers: [{ provide: ClientChannelService, useValue: { subscribe } }],
      })
        .overrideGuard(FeatureGuard)
        .useValue({ canActivate: () => true })
        .compile();
      controller = module.get(ClientChannelController);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('aborts the pending upstream call and never starts a reader when the client disconnects during setup', async () => {
      let capturedSignal: AbortSignal | undefined;
      const cancel = vi.fn();
      subscribe.mockImplementation(
        (_at: string, _channelId: string | undefined, signal: AbortSignal) => {
          capturedSignal = signal;
          return new Promise((resolve) => {
            signal.addEventListener('abort', () => {
              resolve({
                stream: new ReadableStream({ cancel }),
                channelId: 'channel-1',
              });
            });
          });
        },
      );

      const pending = controller.subscribe(
        request_,
        response as unknown as HttpResponse,
        undefined,
      );

      response.emit('close');
      await pending;

      expect(capturedSignal?.aborted).toBe(true);
      expect(response.setHeader).not.toHaveBeenCalled();
      expect(response.flushHeaders).not.toHaveBeenCalled();
      expect(cancel).toHaveBeenCalledOnce();
    });

    it('closes a stalled connection after the drain timeout and cancels the upstream reader', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      response.write = vi.fn().mockReturnValue(false);
      const cancel = vi.fn().mockResolvedValue(undefined);
      let pullCount = 0;
      const stream = new ReadableStream<Uint8Array>({
        pull(streamController) {
          pullCount += 1;
          streamController.enqueue(new TextEncoder().encode('data: x\n\n'));
        },
        cancel,
      });
      subscribe.mockResolvedValue({ stream, channelId: 'channel-1' });

      const pending = controller.subscribe(
        request_,
        response as unknown as HttpResponse,
        undefined,
      );

      await vi.waitFor(() =>
        expect(response.write.mock.calls.length).toBeGreaterThanOrEqual(2),
      );
      await vi.advanceTimersByTimeAsync(5000);
      await pending;

      expect(cancel).toHaveBeenCalledOnce();
      expect(response.end).toHaveBeenCalledOnce();
      expect(pullCount).toBeGreaterThanOrEqual(1);
    });
  });

  describe('POST /api/v1/client-channel/report', () => {
    const validBody = { id: 'event-1', result: 'success' };

    it('returns 200 and forwards the report to the service', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/client-channel/report')
        .set('X-DIAL-CLIENT-CHANNEL-ID', 'channel-1')
        .send(validBody)
        .expect(200);

      expect(service.report).toHaveBeenCalledWith(
        TEST_USER.at,
        'channel-1',
        expect.objectContaining(validBody),
      );
    });

    it('returns 400 when the channel id header is missing', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/client-channel/report')
        .send(validBody)
        .expect(400);
      expect(service.report).not.toHaveBeenCalled();
    });

    it('returns 400 when the channel id header contains invalid characters', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/client-channel/report')
        .set('X-DIAL-CLIENT-CHANNEL-ID', 'bad;channel')
        .send(validBody)
        .expect(400);
      expect(service.report).not.toHaveBeenCalled();
    });

    it('accepts a long resource/consent event id and forwards it', async () => {
      // A Cyrillic application name: six percent-encoded characters per letter.
      const appId = `applications/bucket/${'%D0%BF'.repeat(55)}__1.0`;
      const id = `${appId}/31f3420e-ddda-4048-94aa-72c50849aa28`;
      expect(id.length).toBeGreaterThan(256);

      await request(app.getHttpServer())
        .post('/api/v1/client-channel/report')
        .set('X-DIAL-CLIENT-CHANNEL-ID', 'channel-1')
        .send({ id, result: 'denied' })
        .expect(200);

      expect(service.report).toHaveBeenCalledWith(
        TEST_USER.at,
        'channel-1',
        expect.objectContaining({ id, result: 'denied' }),
      );
    });

    it('returns 400 when the event id is longer than 1024 characters', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/client-channel/report')
        .set('X-DIAL-CLIENT-CHANNEL-ID', 'channel-1')
        .send({ id: 'a'.repeat(1025), result: 'denied' })
        .expect(400);
      expect(service.report).not.toHaveBeenCalled();
    });

    it('returns 400 when result is not success/denied', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/client-channel/report')
        .set('X-DIAL-CLIENT-CHANNEL-ID', 'channel-1')
        .send({ id: 'event-1', result: 'maybe' })
        .expect(400);
      expect(service.report).not.toHaveBeenCalled();
    });

    it('returns 502 when the service throws', async () => {
      service.report.mockRejectedValue(
        new BadGatewayException('DIAL Core returned an error response'),
      );
      await request(app.getHttpServer())
        .post('/api/v1/client-channel/report')
        .set('X-DIAL-CLIENT-CHANNEL-ID', 'channel-1')
        .send(validBody)
        .expect(502);
    });
  });

  describe('POST /api/v1/client-channel/unsubscribe', () => {
    it.each([200, 204, 400, 401, 403, 404, 429, 500, 502, 503])(
      'returns Core HTTP status %i with an empty body',
      async (status) => {
        service.unsubscribe.mockResolvedValue(status);

        const response = await request(app.getHttpServer())
          .post('/api/v1/client-channel/unsubscribe')
          .set('X-DIAL-CLIENT-CHANNEL-ID', 'channel-1')
          .expect(status);

        expect(response.text).toBe('');
      },
    );

    it('returns 503 when Core cannot be reached', async () => {
      service.unsubscribe.mockRejectedValue(
        new ServiceUnavailableException('DIAL Core is currently unavailable'),
      );

      await request(app.getHttpServer())
        .post('/api/v1/client-channel/unsubscribe')
        .set('X-DIAL-CLIENT-CHANNEL-ID', 'channel-1')
        .expect(503);
    });

    it('returns 200 and forwards to the service', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/client-channel/unsubscribe')
        .set('X-DIAL-CLIENT-CHANNEL-ID', 'channel-1')
        .expect(200);

      expect(service.unsubscribe).toHaveBeenCalledWith(
        TEST_USER.at,
        'channel-1',
      );
    });

    it('returns 400 when the channel id header is missing', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/client-channel/unsubscribe')
        .expect(400);
      expect(service.unsubscribe).not.toHaveBeenCalled();
    });
  });
});

describe('ClientChannelController — FeatureGuard wiring', () => {
  let app: INestApplication;
  let service: {
    subscribe: ReturnType<typeof vi.fn>;
    report: ReturnType<typeof vi.fn>;
    unsubscribe: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = {
      subscribe: vi
        .fn()
        .mockResolvedValue({ stream: streamOf([]), channelId: 'channel-1' }),
      report: vi.fn().mockResolvedValue(undefined),
      unsubscribe: vi.fn().mockResolvedValue(200),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ClientChannelController],
      providers: [{ provide: ClientChannelService, useValue: service }],
    })
      .overrideGuard(FeatureGuard)
      .useValue({ canActivate: () => false })
      .compile();

    app = module.createNestApplication();
    app.use(
      (
        req: Express.Request & { user?: unknown },
        _res: unknown,
        next: () => void,
      ) => {
        req.user = TEST_USER;
        next();
      },
    );
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    await app.init();
    await app.listen(0, '127.0.0.1');
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('rejects subscribe when the feature is disabled for this user', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/client-channel/subscribe')
      .expect(403);
    expect(service.subscribe).not.toHaveBeenCalled();
  });

  it('rejects report when the feature is disabled for this user', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/client-channel/report')
      .set('X-DIAL-CLIENT-CHANNEL-ID', 'channel-1')
      .send({ id: 'event-1', result: 'success' })
      .expect(403);
    expect(service.report).not.toHaveBeenCalled();
  });

  it('still allows unsubscribe when the feature is disabled, so a client can always clean up', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/client-channel/unsubscribe')
      .set('X-DIAL-CLIENT-CHANNEL-ID', 'channel-1')
      .expect(200);
    expect(service.unsubscribe).toHaveBeenCalledWith(TEST_USER.at, 'channel-1');
  });
});
