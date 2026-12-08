import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { handleDialSdkError } from '../common/dial/dial-error.mapper';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import {
  buildBudgetHeaders,
  buildJobTitleHeaders,
} from '../common/utils/header-value';
import {
  describeErrorForLog,
  describeUpstreamFailureForLog,
  redactStackForLog,
} from '../common/utils/log-safe';
import { resolvePrompt } from '../common/utils/resolve-prompt';
import type { EnvironmentVariables } from '../config/environment.config';
import { DialClientService } from '../dial/dial-client.service';
import { TranscribeAudioDto } from './dto/transcribe-audio.dto';
import { TranscriptionUnavailableException } from './transcription-unavailable.exception';

interface CompletionResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

@Injectable()
export class TranscriptionService {
  private readonly logger = new Logger(TranscriptionService.name);

  constructor(
    private readonly dialClient: DialClientService,
    private readonly configService: ConfigService<EnvironmentVariables>,
  ) {}

  async transcribeAudio(
    dto: TranscribeAudioDto,
    token: string,
    jobTitle?: string,
    budget?: string,
  ): Promise<string> {
    const asrModelId = this.configService.get('ASR_MODEL', { infer: true });
    if (!asrModelId) {
      throw new InternalServerErrorException('ASR_MODEL is not configured');
    }

    const { audioUrl, mimeType } = dto;

    try {
      const result = (await this.dialClient.client.sendChatCompletionRequest(
        asrModelId,
        {
          body: {
            messages: [
              {
                role: 'user',
                content: resolvePrompt(
                  this.configService.get('TRANSCRIPTION_PROMPT', {
                    infer: true,
                  }),
                  '',
                ),
                custom_content: {
                  attachments: [
                    { type: mimeType, title: 'recording', url: audioUrl },
                  ],
                },
              },
            ],
            stream: false,
          } as Parameters<
            typeof this.dialClient.client.sendChatCompletionRequest
          >[1]['body'],
          headers: {
            ...getBearerAuthHeaders(token),
            ...buildJobTitleHeaders(jobTitle),
            ...buildBudgetHeaders(budget),
          },
          params: {
            query: { 'api-version': this.dialClient.dialApiVersion },
          },
        },
      )) as { data?: unknown; error?: unknown; response: Response };

      if (!result.response.ok || result.error != null) {
        if ([429, 503].includes(result.response.status)) {
          const retryAfter = result.response.headers.get('retry-after');
          this.logger.warn(
            `ASR temporarily unavailable: DIAL Core status=${result.response.status}, retryAfter=${retryAfter ?? 'unspecified'}`,
          );
          throw new TranscriptionUnavailableException(retryAfter);
        }
        this.logger.error(
          `DIAL Core rejected transcription request: ${describeUpstreamFailureForLog(result.error)}`,
        );
        return handleDialSdkError(
          result.error,
          'transcription.transcribeAudio',
          this.logger,
          result.response,
        );
      }

      const data = result.data as CompletionResponse;
      return data.choices?.[0]?.message?.content ?? '';
    } catch (error) {
      if (
        error instanceof InternalServerErrorException ||
        (error as { status?: number })?.status != null
      ) {
        throw error;
      }
      this.logger.error(
        `DIAL Core transcription failed: ${describeErrorForLog(error)}`,
        redactStackForLog(error),
      );
      return handleDialSdkError(
        error,
        'transcription.transcribeAudio',
        this.logger,
      );
    }
  }
}
