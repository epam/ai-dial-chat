import { INestApplication, UnauthorizedException } from '@nestjs/common';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_USER, buildApp } from './files-controller.fixtures';

describe('FilesController — revokeAccess', () => {
  let app: INestApplication;
  let service: { revokeAccess: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = {
      revokeAccess: vi.fn().mockResolvedValue({ success: true }),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 200 with success=true on a valid request', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/files/revoke-access')
      .send({ items: [{ bucket: 'user-bucket', path: 'reports/q1.pdf' }] })
      .expect(200);

    expect(res.body).toEqual({ success: true });
    expect(service.revokeAccess).toHaveBeenCalledWith(
      [{ bucket: 'user-bucket', path: 'reports/q1.pdf' }],
      TEST_USER.at,
    );
  });

  it('returns 400 when items array is empty', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/revoke-access')
      .send({ items: [] })
      .expect(400);
    expect(service.revokeAccess).not.toHaveBeenCalled();
  });

  it('returns 401 when service throws UnauthorizedException', async () => {
    service.revokeAccess.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer())
      .post('/api/v1/files/revoke-access')
      .send({ items: [{ bucket: 'user-bucket', path: 'reports/q1.pdf' }] })
      .expect(401);
  });
});

describe('FilesController — discardShared', () => {
  let app: INestApplication;
  let service: { discardShared: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = {
      discardShared: vi.fn().mockResolvedValue({ success: true }),
    };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  it('returns 200 with success=true on a valid request', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/files/discard-shared')
      .send({ items: [{ bucket: 'owner-bucket', path: 'shared.pdf' }] })
      .expect(200);

    expect(res.body).toEqual({ success: true });
    expect(service.discardShared).toHaveBeenCalledWith(
      [{ bucket: 'owner-bucket', path: 'shared.pdf' }],
      TEST_USER.at,
    );
  });

  it('returns 400 when items array is empty', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/files/discard-shared')
      .send({ items: [] })
      .expect(400);
    expect(service.discardShared).not.toHaveBeenCalled();
  });

  it('returns 401 when service throws UnauthorizedException', async () => {
    service.discardShared.mockRejectedValue(new UnauthorizedException());
    await request(app.getHttpServer())
      .post('/api/v1/files/discard-shared')
      .send({ items: [{ bucket: 'owner-bucket', path: 'shared.pdf' }] })
      .expect(401);
  });
});
