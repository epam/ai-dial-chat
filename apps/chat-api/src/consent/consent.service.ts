import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import {
  extractDialErrorMessage,
  handleDialFetchError,
  mapDialHttpStatus,
} from '../common/dial/dial-error.mapper';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import { encodeDialResourcePath } from '../common/utils/encode-dial-path';
import { StringUtils } from '../common/utils/string-utils';
import { DialClientService } from '../dial/dial-client.service';
import {
  mapConsentDocumentToDto,
  STAR_RESOURCE_URL,
  toCoreResourceAccess,
} from './consent.mapper';
import type { ResourceConsentDocumentDto } from './dto/resource-consent.dto';
import type { ResourceAccess } from './types/resource-access.enum';

/**
 * Reads an application's resource-consent status and records the user's
 * consent to its star, always with the user's own token: DIAL Core refuses a
 * consent sent with an API key or a per-request key.
 */
@Injectable()
export class ConsentService {
  private readonly logger = new Logger(ConsentService.name);

  constructor(private readonly dialClient: DialClientService) {}

  /** Reads the calling user's consent document for `appId` (`GET /v1/consent/{id}`). */
  async getResourceConsent(
    accessToken: string,
    appId: string,
  ): Promise<ResourceConsentDocumentDto> {
    const context = `read resource consent of "${StringUtils.sanitizeForLog(appId)}"`;
    try {
      const response = await this.dialClient.client.requestUserConsent(
        encodeDialResourcePath(appId),
        { headers: getBearerAuthHeaders(accessToken) },
      );
      if (response.error !== undefined || !response.response.ok) {
        return mapDialHttpStatus(
          response.response.status,
          context,
          this.logger,
          response.error,
          extractDialErrorMessage(response.error),
        );
      }
      if (!response.data) {
        throw new BadGatewayException('DIAL Core returned no consent document');
      }
      return mapConsentDocumentToDto(response.data);
    } catch (err) {
      return handleDialFetchError(err, context, this.logger, 0);
    }
  }

  /**
   * Records the calling user's consent to the star of `appId` with `access`
   * (`POST /v1/consent/{id}`). Only the star is ever posted: neither an
   * explicit entry nor the deployment consent can be sent through here.
   */
  async grantResourceConsent(
    accessToken: string,
    appId: string,
    access: readonly ResourceAccess[],
  ): Promise<void> {
    const safeAppId = StringUtils.sanitizeForLog(appId);
    const context = `record resource consent of "${safeAppId}"`;
    try {
      const response = await this.dialClient.client.acceptUserConsent(
        encodeDialResourcePath(appId),
        {
          headers: getBearerAuthHeaders(accessToken),
          body: {
            resourceConsent: {
              entries: [
                {
                  url: STAR_RESOURCE_URL,
                  access: toCoreResourceAccess(access),
                },
              ],
            },
          },
        },
      );
      if (response.error !== undefined || !response.response.ok) {
        return mapDialHttpStatus(
          response.response.status,
          context,
          this.logger,
          response.error,
          extractDialErrorMessage(response.error),
        );
      }
      this.logger.log(
        `Resource consent recorded — app: ${safeAppId}, access: ${access.join(',')}`,
      );
    } catch (err) {
      return handleDialFetchError(err, context, this.logger, 0);
    }
  }
}
