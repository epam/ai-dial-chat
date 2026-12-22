import { Controller, Get, Param, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { SVG_CONTENT_SECURITY_POLICY } from '../common/utils/svg-content-security-policy';
import {
  sendResponseBody,
  setResponseHeader,
  type HttpResponse,
} from '../http';
import { GetThemeAssetDto } from './dto/get-theme-asset.dto';
import { ThemeAssetService } from './theme-asset.service';
import { ThemeAssetMediaType } from './types/theme-catalog';

/* An asset ID ends with its content hash, so its bytes never change. */
const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

/**
 * Branding assets registered in the canonical theme catalog.
 *
 * Serves `GET /api/v1/themes/assets/{assetId}`: the verified bytes of a logo,
 * favicon or welcome icon a theme's `branding` names. The catalog never
 * exposes the upstream path, so this route is the only way the browser
 * reaches the bytes.
 */
@Public()
@ApiTags('themes')
@Controller({ path: 'themes/assets', version: '1' })
export class ThemeAssetController {
  constructor(private readonly themeAssetService: ThemeAssetService) {}

  /**
   * Retrieves one registered branding asset.
   *
   * @throws {BadRequestException} When `assetId` fails its allowlist
   * @throws {NotFoundException} When the current catalog does not register the asset
   * @throws {BadGatewayException} When the themes host answers an error or the bytes fail verification
   * @throws {ServiceUnavailableException} When the themes host is unavailable or times out
   */
  @Get(':assetId')
  @ApiOperation({
    summary: 'Get a branding asset',
    description:
      'Returns the bytes of a branding asset registered in the theme catalog, after checking ' +
      'its declared size and SHA-256, with the media type the catalog registers. The asset ID ' +
      'carries the content hash, so the response may be cached for a year.',
  })
  @ApiResponse({
    status: 200,
    description: 'The asset bytes with the registered media type',
    content: {
      [ThemeAssetMediaType.Svg]: {
        schema: { type: 'string', format: 'binary' },
      },
      [ThemeAssetMediaType.Png]: {
        schema: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'assetId fails its allowlist',
    schema: {
      example: {
        statusCode: 400,
        message: ['assetId must be a lowercase asset identifier'],
        error: 'Bad Request',
      },
    },
  })
  @ApiResponse({
    status: 404,
    description:
      'The current theme catalog does not register the asset (no asset request is made), ' +
      'or the theme configuration itself is not found',
  })
  @ApiResponse({
    status: 502,
    description:
      'The themes host returned an error for the asset or the configuration, the ' +
      'configuration is invalid, or the bytes do not match the registered size or hash',
  })
  @ApiResponse({
    status: 503,
    description:
      'The themes host is not configured, or the asset or configuration request timed out ' +
      'or could not reach it',
  })
  async getThemeAsset(
    @Param() params: GetThemeAssetDto,
    @Res() response: HttpResponse,
  ): Promise<void> {
    const asset = await this.themeAssetService.getThemeAsset(params.assetId);
    setResponseHeader(response, 'Content-Type', asset.mediaType);
    setResponseHeader(response, 'Cache-Control', IMMUTABLE_CACHE_CONTROL);
    setResponseHeader(response, 'X-Content-Type-Options', 'nosniff');
    setResponseHeader(
      response,
      'Content-Security-Policy',
      SVG_CONTENT_SECURITY_POLICY,
    );
    sendResponseBody(response, asset.body);
  }
}
