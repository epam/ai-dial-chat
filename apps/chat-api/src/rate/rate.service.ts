import { Injectable, Logger } from '@nestjs/common';
import { handleDialSdkError } from '../common/dial/dial-error.mapper';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import { encodeDialResourcePath } from '../common/utils/encode-dial-path';
import {
  buildConversationIdHeaders,
  buildJobTitleHeaders,
} from '../common/utils/header-value';
import { DialClientService } from '../dial/dial-client.service';
import { MessageRating, type RateMessageDto } from './dto/rate-message.dto';

@Injectable()
export class RateService {
  private readonly logger = new Logger(RateService.name);

  constructor(private readonly dialClient: DialClientService) {}

  async rateMessage(
    dto: RateMessageDto,
    accessToken: string,
    jobTitle?: string,
  ): Promise<void> {
    /*
     * `dto.modelId` is the deployment id the conversation was created
     * against — `conversation.model.id`. A custom app's id is a multi-segment
     * DIAL Core resource path (`applications/<bucket>/My%20App__1.0`) whose
     * literal "/" separators are meaningful path segments, so the whole string
     * must not go through `encodeURIComponent` (that would turn them into
     * `%2F` and 404 against DIAL Core). `encodeDialResourcePath` encodes each
     * segment on its own instead, which also turns a raw `&` or space in a
     * folder name (`AI & Data`, as Core emits it) into `%26` / `%20`.
     */
    const url = `${this.dialClient.baseUrl}/v1/${encodeDialResourcePath(dto.modelId)}/rate`;

    this.logger.debug(
      `Rating message: responseId=${dto.responseId}, rate=${dto.rate}, modelId=${dto.modelId}`,
    );

    try {
      /*
       * modelId selects the URL path and conversationId is sent in the header.
       * Preserve the optional comment in the body for DIAL Core analytics.
       */
      const body = {
        responseId: dto.responseId,
        rate: dto.rate === MessageRating.Like,
        comment: dto.comment ?? undefined,
      };

      const response = await this.dialClient.fetchCore(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getBearerAuthHeaders(accessToken),
          ...buildConversationIdHeaders(dto.conversationId),
          ...buildJobTitleHeaders(jobTitle),
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        throw Object.assign(new Error('DIAL Core rate error'), {
          status: response.status,
        });
      }
    } catch (error) {
      handleDialSdkError(error, 'rate.rateMessage', this.logger);
    }
  }
}
