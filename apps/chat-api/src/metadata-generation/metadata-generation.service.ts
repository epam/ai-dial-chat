import {
  BadGatewayException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BucketService } from '../auth/bucket/bucket.service';
import type { SessionUser } from '../auth/session/session.types';
import {
  assertUpstreamCompletion,
  callDialModel,
  readFirstChoice,
  readFirstChoiceMessage,
} from '../common/dial/dial-model-call';
import { runWithDeadline } from '../common/utils/request-abort';
import { resolvePrompt } from '../common/utils/resolve-prompt';
import { EnvironmentVariables } from '../config/environment.config';
import { DialClientService } from '../dial/dial-client.service';
import { readDescriptionReply } from './description/read-description-reply';
import {
  GenerateDescriptionRequestDto,
  GeneratedDescriptionDto,
} from './dto/generate-description.dto';
import {
  GenerateIconRequestDto,
  GeneratedIconDto,
} from './dto/generate-icon.dto';
import {
  readImageAttachment,
  IconImageType,
} from './icon/read-image-attachment';
import { IconFileType, writeIcon } from './icon/write-icon';
import {
  buildDescriptionSystemPrompt,
  buildDescriptionUserMessage,
} from './prompts/description-generation.prompt';
import {
  buildIconImagePrompt,
  buildIconMessage,
  buildIconMetadata,
} from './prompts/icon-generation.prompt';
import { extractSvgDocument, sanitizeSvg } from './svg/sanitize-svg';

const DESCRIPTION_DEADLINE_MS = 30_000;
const ICON_DEADLINE_MS = 60_000;
const UNAVAILABLE_MESSAGE = 'Metadata generation is unavailable';

@Injectable()
export class MetadataGenerationService {
  private readonly logger = new Logger(MetadataGenerationService.name);

  constructor(
    private readonly config: ConfigService<EnvironmentVariables>,
    private readonly dialClient: DialClientService,
    private readonly buckets: BucketService,
  ) {}

  /**
   * Generates a Description from the request metadata only, using the utility
   * model with the caller's credentials. Reads no stored entity.
   * @param dto - entity type, name, tags and optional language from the editor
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
          callDialModel(this.dialClient, {
            model,
            messages: [
              {
                role: 'system',
                content: buildDescriptionSystemPrompt(
                  dto.entityType,
                  dto.language,
                ),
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

  /**
   * Generates an icon from the request metadata only, with one call to the
   * image model named by `ICON_GENERATION_MODEL` (60 s) and no other model. The
   * instructions and the quoted metadata go in one user message, and a nonblank
   * `ICON_GENERATION_PROMPT` replaces the default instructions. The
   * reply's image attachment is used when there is one, else a standalone SVG
   * from its text after sanitizing; the file is written to the caller's bucket.
   * @param dto - entity type, name, description and tags from the editor
   * @param user - authenticated session user
   * @param signal - aborts when the client disconnects
   * @param budget - validated `X-DIAL-BUDGET` value, forwarded unchanged
   */
  async generateIcon(
    dto: GenerateIconRequestDto,
    user: SessionUser | undefined,
    signal: AbortSignal,
    budget?: string,
  ): Promise<GeneratedIconDto> {
    if (!user?.at) throw new UnauthorizedException();
    const imageModel = this.config
      .get('ICON_GENERATION_MODEL', { infer: true })
      ?.trim();
    if (!imageModel) throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
    const token = user.at;
    const message = buildIconMessage(
      resolvePrompt(
        this.config.get('ICON_GENERATION_PROMPT', { infer: true }),
        buildIconImagePrompt(dto.entityType),
      ),
      buildIconMetadata(dto.name, dto.description, dto.topics),
    );

    try {
      return await runWithDeadline(
        signal,
        ICON_DEADLINE_MS,
        UNAVAILABLE_MESSAGE,
        async (deadline) => {
          const result = await callDialModel(this.dialClient, {
            model: imageModel,
            messages: [{ role: 'user', content: message }],
            token,
            budget,
            signal: deadline,
          });
          assertUpstreamCompletion(result, 'Icon generation');
          const icon = await this.readIcon(result.data, token, deadline);
          if (!icon)
            throw new BadGatewayException('Invalid icon generation response');
          if (deadline.aborted)
            throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
          const iconUrl = await writeIcon(this.dialClient, this.buckets, {
            token,
            sessionBucket: user.bucket,
            ...icon,
            signal: deadline,
          });
          return { iconUrl };
        },
      );
    } catch (error) {
      const reason =
        error instanceof HttpException
          ? `status=${error.getStatus()}`
          : `error=${error instanceof Error ? error.name : 'unknown'}`;
      this.logger.warn(
        `Icon generation failed: entityType=${dto.entityType} ${reason}`,
      );
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
    }
  }

  /**
   * Reads the image model's reply: its PNG or JPEG attachment first, else a
   * standalone SVG document cut from the message text and sanitized.
   * @returns the icon bytes with their file type, or `undefined` when nothing usable came back
   */
  private async readIcon(
    data: unknown,
    token: string,
    signal: AbortSignal,
  ): Promise<{ bytes: Uint8Array | string; type: IconFileType } | undefined> {
    const image = await readImageAttachment(
      readFirstChoiceMessage(data),
      this.dialClient,
      token,
      signal,
    );
    if (image)
      return {
        bytes: image.bytes,
        type:
          image.type === IconImageType.Png
            ? IconFileType.Png
            : IconFileType.Jpeg,
      };
    const document = extractSvgDocument(readFirstChoice(data).content);
    const svg = document === undefined ? undefined : sanitizeSvg(document);
    return svg ? { bytes: svg, type: IconFileType.Svg } : undefined;
  }
}
