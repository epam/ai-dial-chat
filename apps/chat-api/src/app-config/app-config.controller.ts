import { Controller, Get, Header, Query, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { OptionalSessionGuard } from '../auth/session/optional-session.guard';
import type { SessionUser } from '../auth/session/session.types';
import { UserRolesService } from '../auth/user-roles.service';
import { Public } from '../common/decorators/public.decorator';
import { canonicalAppId } from '../config/env/app-ids';
import { type HttpRequest } from '../http';
import { AppConfigService } from './app-config.service';
import type { AppConfigEvalContext } from './app-config.types';
import type { ClientConfigResponseDto } from './dto/client-config-response.dto';
import { ClientConfigResponseDto as ClientConfigResponseDtoClass } from './dto/client-config-response.dto';
import { GetClientConfigDto } from './dto/get-client-config.dto';

/**
 * Client config is cached by app ID, user ID, and sorted roles in AppConfigService
 * so role-restricted values cannot leak across users.
 */
@ApiTags('app-config')
@Controller({ path: 'client-config', version: '1' })
export class AppConfigController {
  constructor(
    private readonly appConfigService: AppConfigService,
    private readonly userRoles: UserRolesService,
  ) {}

  @Get()
  @Public()
  /*
   * The response carries role-restricted values and operator copy that changes
   * on redeploy, so it must never be reused from a browser or intermediary
   * cache: a stale hit keeps serving the previous deployment's announcements
   * and feature flags. Freshness is bounded by the service's own per-user
   * cache instead.
   */
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(OptionalSessionGuard)
  @ApiOperation({
    summary: 'Get client-safe application configuration and feature flags',
  })
  @ApiResponse({ status: 200, type: ClientConfigResponseDtoClass })
  @ApiResponse({
    status: 400,
    description: 'Missing, malformed or unserved appId',
  })
  async getClientConfig(
    @Query() query: GetClientConfigDto,
    @Req() req: HttpRequest,
  ): Promise<ClientConfigResponseDto> {
    const sessionUser = req.user as SessionUser | undefined;
    const context: AppConfigEvalContext = {
      /* The legacy `chat-ui` becomes `ai-dial-chat` before every check. */
      appId: canonicalAppId(query.appId),
      userId: sessionUser?.sub,
      roles: sessionUser ? this.userRoles.getRoles(sessionUser) : undefined,
    };
    return this.appConfigService.getClientConfig(context);
  }
}
