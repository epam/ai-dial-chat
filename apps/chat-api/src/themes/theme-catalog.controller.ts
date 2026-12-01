import { Controller, Get, Header } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { ThemeCatalogDto } from './dto/theme-catalog.dto';
import { ThemeService } from './theme.service';

/**
 * The canonical, versioned theme catalog.
 *
 * Serves `GET /api/v1/themes`: the themes host's legacy kebab-case
 * `config.json` normalized into camelCase, with keys Chat does not read
 * dropped. The unversioned `GET /api/themes` passthrough in `ThemeController`
 * stays unchanged for legacy readers.
 */
@Public()
@ApiTags('themes')
@Controller({ path: 'themes', version: '1' })
export class ThemeCatalogController {
  constructor(private readonly themeService: ThemeService) {}

  /**
   * Retrieves the canonical theme catalog.
   *
   * @throws {NotFoundException} When the theme configuration is not found
   * @throws {BadGatewayException} When the external service returns an error,
   * or the configuration root is not an object or its `themes` is not an array
   * @throws {ServiceUnavailableException} When the external service is unavailable or times out
   */
  @Get()
  @Header('Cache-Control', 'public, max-age=300') // 5 minutes
  @ApiOperation({
    summary: 'Get the canonical theme catalog',
    description:
      'Returns the configured themes and shared images in canonical camelCase, normalized from the ' +
      "themes host's config.json. Malformed themes and values are dropped; keys Chat does not read " +
      '(Model Garden and admin images, topicColors, authColors) are omitted. ' +
      'Use this instead of the legacy getThemes passthrough. Results are cached for 5 minutes.',
  })
  @ApiResponse({
    status: 200,
    description: 'The canonical theme catalog',
    type: ThemeCatalogDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Theme configuration not found on the external service',
  })
  @ApiResponse({
    status: 502,
    description:
      'External theme service returned an error response, or its configuration has an invalid structure',
  })
  @ApiResponse({
    status: 503,
    description: 'Theme service is unavailable or request timed out',
  })
  getThemeCatalog(): Promise<ThemeCatalogDto> {
    return this.themeService.getThemeCatalog();
  }
}
