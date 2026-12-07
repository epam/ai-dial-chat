import {
  BadGatewayException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SessionUser } from '../auth/session/session.types';
import {
  assertUpstreamCompletion,
  callUtilityModel,
  readFirstChoice,
} from '../common/dial/utility-model-call';
import { runWithDeadline } from '../common/utils/request-abort';
import { EnvironmentVariables } from '../config/environment.config';
import { DialClientService } from '../dial/dial-client.service';
import { readDescriptionReply } from './description/read-description-reply';
import {
  GenerateDescriptionRequestDto,
  GeneratedDescriptionDto,
} from './dto/generate-description.dto';
import {
  buildDescriptionSystemPrompt,
  buildDescriptionUserMessage,
} from './prompts/description-generation.prompt';

const DESCRIPTION_DEADLINE_MS = 30_000;
const UNAVAILABLE_MESSAGE = 'Metadata generation is unavailable';

@Injectable()
export class MetadataGenerationService {
  private readonly logger = new Logger(MetadataGenerationService.name);

  constructor(
    private readonly config: ConfigService<EnvironmentVariables>,
    private readonly dialClient: DialClientService,
  ) {}

  /**
   * Generates a Description from the request metadata only, using the utility
   * model with the caller's credentials. Reads no stored entity.
   * @param dto - entity type, name and tags from the editor
   * @param user - authenticated session user
   * @param signal - aborts when the client disconnects
   * @param budget - validated `X-DIAL-BUDGET` value, forwarded unchanged
   */
  async generateDescription(
    dto: GenerateDescriptionRequestDto,
    user: SessionUser | undefined,
    signal: AbortSignal,
    budget?: string,
  ): Promise<GeneratedDescriptionDto> {
    if (!user?.at) throw new UnauthorizedException();
    const model = this.config.get('UTILITY_MODEL', { infer: true })?.trim();
    if (!model) throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);

    try {
      const result = await runWithDeadline(
        signal,
        DESCRIPTION_DEADLINE_MS,
        UNAVAILABLE_MESSAGE,
        (deadlineSignal) =>
          callUtilityModel(this.dialClient, {
            model,
            messages: [
              {
                role: 'system',
                content: buildDescriptionSystemPrompt(dto.entityType),
              },
              {
                role: 'user',
                content: buildDescriptionUserMessage(dto.name, dto.topics),
              },
            ],
            token: user.at,
            budget,
            signal: deadlineSignal,
          }),
      );
      assertUpstreamCompletion(result, 'Description generation');
      const description = readDescriptionReply(
        readFirstChoice(result.data).content,
      );
      if (!description)
        throw new BadGatewayException(
          'Invalid description generation response',
        );
      return { description };
    } catch (error) {
      const status = error instanceof HttpException ? error.getStatus() : 503;
      this.logger.warn(
        `Description generation failed: entityType=${dto.entityType} status=${status}`,
      );
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
    }
  }
}
