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
  callUtilityModel,
  readFirstChoice,
  readFirstChoiceMessage,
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
  buildIconSvgPrompt,
  buildIconUserMessage,
} from './prompts/icon-generation.prompt';
import { extractSvgDocument, sanitizeSvg } from './svg/sanitize-svg';

const DESCRIPTION_DEADLINE_MS = 30_000;
const ICON_IMAGE_DEADLINE_MS = 60_000;
const ICON_SVG_DEADLINE_MS = 30_000;
const ICON_DEADLINE_MS = 90_000;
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

  /**
   * Generates an icon from the request metadata only and writes it to the
   * caller's bucket. With `ICON_GENERATION_MODEL` set the image model goes
   * first (60 s) and any failure or unusable reply falls back to an SVG from
   * `UTILITY_MODEL` (up to 30 s); the whole operation has a 90 s deadline.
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
    const utilityModel = this.config
      .get('UTILITY_MODEL', { infer: true })
      ?.trim();
    if (!utilityModel)
      throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
    const imageModel =
      this.config.get('ICON_GENERATION_MODEL', { infer: true })?.trim() ||
      undefined;
    const token = user.at;

    try {
      return await runWithDeadline(
        signal,
        ICON_DEADLINE_MS,
        UNAVAILABLE_MESSAGE,
        async (overall) => {
          const icon =
            (imageModel &&
              (await this.generateImageIcon(
                dto,
                imageModel,
                token,
                budget,
                overall,
              ))) ||
            (await this.generateSvgIcon(
              dto,
              utilityModel,
              token,
              budget,
              overall,
            ));
          if (overall.aborted)
            throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
          const iconUrl = await writeIcon(this.dialClient, this.buckets, {
            token,
            sessionBucket: user.bucket,
            ...icon,
          });
          return { iconUrl };
        },
      );
    } catch (error) {
      const status = error instanceof HttpException ? error.getStatus() : 503;
      this.logger.warn(
        `Icon generation failed: entityType=${dto.entityType} status=${status}`,
      );
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException(UNAVAILABLE_MESSAGE);
    }
  }

  /**
   * Asks the image model for the icon. Every failure except the overall
   * deadline or a client disconnect is logged by status or error class only
   * and becomes `undefined`, so the SVG route can still run.
   */
  private async generateImageIcon(
    dto: GenerateIconRequestDto,
    model: string,
    token: string,
    budget: string | undefined,
    overall: AbortSignal,
  ): Promise<{ bytes: Uint8Array; type: IconFileType } | undefined> {
    try {
      const image = await runWithDeadline(
        overall,
        ICON_IMAGE_DEADLINE_MS,
        UNAVAILABLE_MESSAGE,
        async (imageSignal) => {
          const result = await callUtilityModel(this.dialClient, {
            model,
            messages: [
              {
                role: 'system',
                content: buildIconImagePrompt(dto.entityType),
              },
              {
                role: 'user',
                content: buildIconUserMessage(
                  dto.name,
                  dto.description,
                  dto.topics,
                ),
              },
            ],
            token,
            budget,
            signal: imageSignal,
          });
          assertUpstreamCompletion(result, 'Icon generation');
          return readImageAttachment(
            readFirstChoiceMessage(result.data),
            this.dialClient,
            token,
            imageSignal,
          );
        },
      );
      if (image)
        return {
          bytes: image.bytes,
          type:
            image.type === IconImageType.Png
              ? IconFileType.Png
              : IconFileType.Jpeg,
        };
      this.logger.warn('Icon image route returned no usable image');
    } catch (error) {
      if (overall.aborted) throw error;
      const reason =
        error instanceof HttpException
          ? `status=${error.getStatus()}`
          : `error=${error instanceof Error ? error.name : 'unknown'}`;
      this.logger.warn(`Icon image route failed, using SVG: ${reason}`);
    }
    return undefined;
  }

  /** Asks `UTILITY_MODEL` for a standalone SVG and keeps it only after sanitizing. */
  private async generateSvgIcon(
    dto: GenerateIconRequestDto,
    model: string,
    token: string,
    budget: string | undefined,
    overall: AbortSignal,
  ): Promise<{ bytes: string; type: IconFileType }> {
    const result = await runWithDeadline(
      overall,
      ICON_SVG_DEADLINE_MS,
      UNAVAILABLE_MESSAGE,
      (svgSignal) =>
        callUtilityModel(this.dialClient, {
          model,
          messages: [
            { role: 'system', content: buildIconSvgPrompt(dto.entityType) },
            {
              role: 'user',
              content: buildIconUserMessage(
                dto.name,
                dto.description,
                dto.topics,
              ),
            },
          ],
          token,
          budget,
          signal: svgSignal,
        }),
    );
    assertUpstreamCompletion(result, 'Icon generation');
    const document = extractSvgDocument(readFirstChoice(result.data).content);
    const svg = document === undefined ? undefined : sanitizeSvg(document);
    if (!svg) throw new BadGatewayException('Invalid icon generation response');
    return { bytes: svg, type: IconFileType.Svg };
  }
}
