import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  getJobTitleClaim,
  type SessionUser,
} from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import {
  setResponseHeader,
  type HttpRequest,
  type HttpResponse,
} from '../http';
import { DeploymentLimitsResponseDto } from '../openapi/openapi-response.dto';
import { DeploymentsService } from './deployments.service';
import { DeploymentConfigurationDto } from './dto/deployment-configuration.dto';
import { DeploymentDetailsDto } from './dto/deployment-details.dto';
import { DeploymentsResponseDto } from './dto/deployment-item.dto';
import { DeploymentsQueryDto } from './dto/deployments-query.dto';
import { GetDeploymentDto } from './dto/get-deployment.dto';

@ApiTags('deployments')
@Controller({ path: 'deployments', version: '1' })
export class DeploymentsController {
  constructor(private readonly deploymentsService: DeploymentsService) {}

  @Get()
  @ApiOperation({
    operationId: 'listDeployments',
    summary: 'List deployments by interface type',
  })
  @ApiQuery({
    name: 'interface_type',
    required: false,
    isArray: true,
    enum: ['chat', 'embedding', 'mcp', 'custom_ui', 'all'],
    description: 'Filter by interface type (repeatable)',
    example: ['chat', 'mcp'],
  })
  @ApiQuery({
    name: 'refresh',
    required: false,
    type: Boolean,
    description:
      'Bypass the short server-side deployments list cache and refresh from DIAL Core.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: DeploymentsResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid query parameter' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Caller lacks permission' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  listDeployments(
    @Query() query: DeploymentsQueryDto,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: HttpResponse,
  ) {
    const { sub, at, bucket, claims } = req.user as SessionUser;
    setResponseHeader(res, 'Cache-Control', 'private, no-store');
    return this.deploymentsService.listDeployments(
      sub,
      at,
      bucket,
      query.interface_type,
      query.refresh,
      getJobTitleClaim(claims),
    );
  }

  @Get(':deployment/configuration')
  @ApiOperation({
    summary: 'Get JSON Schema configuration for a deployment',
    description:
      'Returns the JSON Schema of configuration supported by the deployment. ' +
      'Only available for deployments whose `features.configuration` flag is `true`. ' +
      'Results are cached server-side for 60 seconds per user.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: DeploymentConfigurationDto })
  @ApiResponse({ status: 400, description: 'Invalid deployment identifier' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 404,
    description: 'Deployment does not support configuration',
  })
  @ApiResponse({
    status: 502,
    description: 'Unexpected response from DIAL Core',
  })
  @ApiResponse({ status: 503, description: 'DIAL Core is unreachable' })
  getDeploymentConfiguration(
    @Req() req: HttpRequest,
    @Param() params: GetDeploymentDto,
  ) {
    const { at, sub } = req.user as SessionUser;
    return this.deploymentsService.getDeploymentConfiguration(
      params.deployment,
      sub,
      at,
    );
  }

  @Get(':deployment/limits')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'getDeploymentLimits',
    summary: 'Get deployment usage limits',
    description:
      'Returns spent/limit statistics for a single deployment. ' +
      "Proxies GET /v1/deployments/{deployment_name}/limits using the caller's session access token. " +
      'Not cached — every request hits DIAL Core for real-time usage data.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved deployment limits',
    type: DeploymentLimitsResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid deployment identifier' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description: 'Caller lacks permission to access deployment limits',
  })
  @ApiResponse({
    status: 404,
    description: 'Deployment limits not found',
  })
  @ApiResponse({ status: 500, description: 'Internal server error' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  getDeploymentLimits(
    @Req() req: HttpRequest,
    @Param() params: GetDeploymentDto,
  ) {
    const { at } = req.user as SessionUser;
    return this.deploymentsService.getDeploymentLimits(params.deployment, at);
  }

  @Get(':deployment/usage')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'getDeploymentUsage',
    summary: 'Get deployment attributed usage',
    description:
      "Returns a single deployment's own usage. Token and request stats are the same as on " +
      "/limits, but cost stats are this deployment's own direct plus aggregated spend against " +
      "DIAL Core's unlimited sentinel, not the caller's account-wide budget. " +
      "Proxies GET /v1/deployments/{deployment_name}/usage using the caller's session access token. " +
      'Not cached — every request hits DIAL Core for real-time usage data.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved deployment usage',
    type: DeploymentLimitsResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid deployment identifier' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description: 'Caller lacks permission to access deployment usage',
  })
  @ApiResponse({
    status: 404,
    description: 'Deployment not found or not visible to the caller',
  })
  @ApiResponse({ status: 500, description: 'Internal server error' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  getDeploymentUsage(
    @Req() req: HttpRequest,
    @Param() params: GetDeploymentDto,
  ) {
    const { at } = req.user as SessionUser;
    return this.deploymentsService.getDeploymentUsage(params.deployment, at);
  }

  @Get(':deployment/details')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'getDeploymentDetails',
    summary: 'Get full details for a single deployment',
    description:
      'Fetches the full per-entity payload for a model, application, or toolset by id ' +
      "(dispatching to DIAL Core's getModel/getApplication/getToolset based on the " +
      'resolved deployment type) and maps it into a frontend-safe DeploymentDetailsDto. ' +
      'Generation API capabilities include declared Anthropic Messages support without exposing interface settings. ' +
      'Results are cached server-side for 60 seconds per user; the response ' +
      'sets Cache-Control to private, no-store so browsers and intermediaries ' +
      'never reuse a stale copy after the active user or toolset credentials change.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: DeploymentDetailsDto })
  @ApiResponse({ status: 400, description: 'Invalid deployment identifier' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 404, description: 'Deployment not found' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  getDeploymentDetails(
    @Req() req: HttpRequest,
    @Param() params: GetDeploymentDto,
  ) {
    const { sub, at } = req.user as SessionUser;
    return this.deploymentsService.getDeploymentDetails(
      sub,
      params.deployment,
      at,
    );
  }
}
