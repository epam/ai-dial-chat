import {
  BadGatewayException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../dial/dial-client.service';
import { ConsentService } from '../consent.service';
import { ResourceAccess } from '../types/resource-access.enum';

const APP_ID = 'applications/public/pg/test/roman/scheduling-assistant__1.0.0';
const TOKEN = 'user-token';

const okResponse = (data?: unknown) =>
  ({ data, response: { ok: true, status: 200 } as Response }) as never;

const errResponse = (status: number, error: unknown = {}) =>
  ({ error, response: { ok: false, status } as Response }) as never;

const makeService = () => {
  const dialClient = {
    client: {
      requestUserConsent: vi.fn(),
      acceptUserConsent: vi.fn(),
    },
  } as unknown as DialClientService;
  return { service: new ConsentService(dialClient), dialClient };
};

describe('ConsentService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('getResourceConsent', () => {
    it('reads the document with the user token and keeps the slashes of the id', async () => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.requestUserConsent).mockResolvedValue(
        okResponse({
          accepted: true,
          consent: { deployments: { [APP_ID]: { consentRequired: false } } },
          resourceConsentStatus: { adminConsented: false, entries: [] },
        }),
      );

      const result = await service.getResourceConsent(TOKEN, APP_ID);

      expect(dialClient.client.requestUserConsent).toHaveBeenCalledWith(
        APP_ID,
        { headers: { Authorization: `Bearer ${TOKEN}` } },
      );
      expect(result).toEqual({
        accepted: true,
        resourceConsentStatus: { adminConsented: false, entries: [] },
      });
    });

    it('percent-encodes each segment of a name with spaces', async () => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.requestUserConsent).mockResolvedValue(
        okResponse({ accepted: true }),
      );

      await service.getResourceConsent(
        TOKEN,
        'applications/bucket/My App__1.0',
      );

      expect(dialClient.client.requestUserConsent).toHaveBeenCalledWith(
        'applications/bucket/My%20App__1.0',
        expect.anything(),
      );
    });

    it('maps entries case-insensitively, drops SHARE and entries without a URL, and defaults missing fields', async () => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.requestUserConsent).mockResolvedValue(
        okResponse({
          resourceConsentStatus: {
            entries: [
              {
                url: '*',
                access: ['READ', 'WRITE', 'SHARE'],
                consented: ['read'],
                covered: ['read'],
                required: false,
              },
              { access: ['READ'] },
              { url: 'files/{current-user}/reports/' },
            ],
          },
        }),
      );

      const result = await service.getResourceConsent(TOKEN, APP_ID);

      expect(result).toEqual({
        accepted: false,
        resourceConsentStatus: {
          adminConsented: false,
          entries: [
            {
              url: '*',
              access: [ResourceAccess.Read, ResourceAccess.Write],
              consented: [ResourceAccess.Read],
              covered: [ResourceAccess.Read],
              required: false,
            },
            {
              url: 'files/{current-user}/reports/',
              access: [],
              consented: [],
              covered: [],
            },
          ],
        },
      });
    });

    it('throws ForbiddenException when Core refuses the user', async () => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.requestUserConsent).mockResolvedValue(
        errResponse(403),
      );
      await expect(service.getResourceConsent(TOKEN, APP_ID)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws NotFoundException when Core does not know the application', async () => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.requestUserConsent).mockResolvedValue(
        errResponse(404),
      );
      await expect(service.getResourceConsent(TOKEN, APP_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws BadGatewayException for a Core 5xx', async () => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.requestUserConsent).mockResolvedValue(
        errResponse(500),
      );
      await expect(service.getResourceConsent(TOKEN, APP_ID)).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('throws BadGatewayException when Core answers without a document', async () => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.requestUserConsent).mockResolvedValue(
        okResponse(undefined),
      );
      await expect(service.getResourceConsent(TOKEN, APP_ID)).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('throws ServiceUnavailableException when Core cannot be reached', async () => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.requestUserConsent).mockRejectedValue(
        new TypeError('fetch failed'),
      );
      await expect(service.getResourceConsent(TOKEN, APP_ID)).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });

  describe('grantResourceConsent', () => {
    it('posts the star entry with Core-spelled rights and the user token', async () => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.acceptUserConsent).mockResolvedValue(
        okResponse(),
      );

      await service.grantResourceConsent(TOKEN, APP_ID, [
        ResourceAccess.Write,
        ResourceAccess.Read,
      ]);

      expect(dialClient.client.acceptUserConsent).toHaveBeenCalledWith(APP_ID, {
        headers: { Authorization: `Bearer ${TOKEN}` },
        body: {
          resourceConsent: {
            entries: [{ url: '*', access: ['READ', 'WRITE'] }],
          },
        },
      });
    });

    it('throws ForbiddenException when Core rejects the consent', async () => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.acceptUserConsent).mockResolvedValue(
        errResponse(403, {
          error: { message: 'Only a user can consent to resources' },
        }),
      );
      await expect(
        service.grantResourceConsent(TOKEN, APP_ID, [ResourceAccess.Read]),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws ForbiddenException for a Core error with an empty body', async () => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.acceptUserConsent).mockResolvedValue({
        error: undefined,
        response: { ok: false, status: 403 } as Response,
      } as never);
      await expect(
        service.grantResourceConsent(TOKEN, APP_ID, [ResourceAccess.Read]),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws ServiceUnavailableException when Core cannot be reached', async () => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.acceptUserConsent).mockRejectedValue(
        new TypeError('fetch failed'),
      );
      await expect(
        service.grantResourceConsent(TOKEN, APP_ID, [ResourceAccess.Read]),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });
});
