import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { FeatureKey } from '../app-config/feature-flags/feature-key.enum';
import { FeatureGuard } from '../app-config/feature-flags/feature.guard';
import { RequireFeature } from '../app-config/feature-flags/require-feature.decorator';
import type { SessionUser } from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import {
  ApiBudgetHeader,
  assertValidOptionalBudget,
  BUDGET_HEADER,
} from '../common/utils/budget-header';
import {
  setResponseHeader,
  type HttpRequest,
  type HttpResponse,
} from '../http';
import {
  CreateScheduledTaskBodyDto,
  CreatedScheduledTaskDto,
} from './dto/create-scheduled-task.dto';
import { GetScheduledTaskRunDto } from './dto/get-scheduled-task-run.dto';
import { GetScheduledTaskDto } from './dto/get-scheduled-task.dto';
import { ListScheduledTaskRunsQueryDto } from './dto/list-scheduled-task-runs-query.dto';
import { ListScheduledTaskRunsResponseDto } from './dto/list-scheduled-task-runs.dto';
import { ListScheduledTasksQueryDto } from './dto/list-scheduled-tasks-query.dto';
import { ListScheduledTasksResponseDto } from './dto/list-scheduled-tasks.dto';
import {
  SaveScheduledTaskBudgetsRequestDto,
  SaveScheduledTaskBudgetsResponseDto,
  ScheduledTaskBudgetListDto,
} from './dto/scheduled-task-budgets.dto';
import { ScheduledTaskRunDto } from './dto/scheduled-task-run.dto';
import { ScheduledTaskValidationErrorDto } from './dto/scheduled-task-validation-error.dto';
import { ScheduledTaskDto } from './dto/scheduled-task.dto';
import {
  UpdateScheduledTaskBodyDto,
  UpdatedScheduledTaskDto,
} from './dto/update-scheduled-task.dto';
import { ScheduledTaskBudgetsGate } from './scheduled-task-budgets.gate';
import { ScheduledTaskRateLimitException } from './scheduled-task-rate-limit.exception';
import {
  ScheduledTasksService,
  type TaskBudgetRequest,
} from './scheduled-tasks.service';

/** Says the budget header is read by create and update only while the budgets flag is off. */
const BUDGET_HEADER_FLAG_OFF_DESCRIPTION =
  'Read only while `features.scheduledTaskBudgetsEnabled` is off: the budget the user picked in Chat, stored as the ' +
  "task's `X-DIAL-BUDGET` extra header. Ignored while the flag is on, when the body `properties.dial.budget` is used instead. " +
  'Two path elements, for example `PRJ/team-a`.';

@ApiTags('scheduled-tasks')
@Controller({ path: 'scheduled-tasks', version: '1' })
@UseGuards(FeatureGuard)
@RequireFeature(FeatureKey.ScheduledTasksEnabled)
export class ScheduledTasksController {
  constructor(
    private readonly scheduledTasksService: ScheduledTasksService,
    private readonly budgetsGate: ScheduledTaskBudgetsGate,
  ) {}

  /**
   * Decides how a create or update carries the task's budget. With the flag on the budget comes from
   * the body and the request header is ignored; with it off the header is validated and used.
   * @param user - the session user the request belongs to
   * @param budgetHeader - the raw `X-DIAL-BUDGET` request header
   */
  private async resolveBudgetRequest(
    user: SessionUser,
    budgetHeader: string | string[] | undefined,
  ): Promise<TaskBudgetRequest> {
    if (await this.budgetsGate.isEnabled(user)) {
      return { isBudgetsEnabled: true };
    }
    return {
      isBudgetsEnabled: false,
      budgetHeader: assertValidOptionalBudget(budgetHeader),
    };
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'listScheduledTasks',
    summary: 'List scheduled tasks',
    description:
      'Returns the DIAL Scheduler schedules visible to the authenticated session user. ' +
      'Proxies the DIAL Scheduler routed-deployment API using the session access token. ' +
      'Results are cached server-side for 30 seconds per user.',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Maximum number of scheduled tasks to return.',
  })
  @ApiQuery({
    name: 'offset',
    required: false,
    type: Number,
    description: 'Offset of the first scheduled task to return.',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    type: String,
    description:
      'Case-insensitive substring match against the scheduled task display name.',
  })
  @ApiDialCoreErrors({ errorType: ScheduledTaskValidationErrorDto })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved scheduled task list',
    type: ListScheduledTasksResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid limit, offset, or search query parameter',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The scheduledTasksEnabled feature is not enabled for this user',
  })
  @ApiResponse({
    status: 502,
    description:
      "DIAL Core returned an error response (upstreamMessage/upstreamCode carry DIAL Scheduler's own reason and code when supplied)",
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 503,
    description:
      'DIAL Core is unavailable, timed out, or SCHEDULER_APP_ID is not configured',
  })
  listScheduledTasks(
    @Req() req: HttpRequest,
    @Query() query: ListScheduledTasksQueryDto,
  ): Promise<ListScheduledTasksResponseDto> {
    const { sub, at } = req.user as SessionUser;
    return this.scheduledTasksService.listScheduledTasks(sub, at, query);
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    operationId: 'createScheduledTask',
    summary: 'Create a scheduled task',
    description:
      'Creates a DIAL Scheduler schedule that runs a chat completion on the given model ' +
      'and prompt or skill, using the OAuth external-service id configured via SCHEDULER_SERVICE_ID. ' +
      'With `features.scheduledTaskBudgetsEnabled` on, the body `properties.dial.budget` (`null` follows the Scheduled tasks ' +
      'default) is stored in `properties.dial.budget`, and for an explicit budget also in the `X-DIAL-BUDGET` ' +
      'extra header; an incoming `X-DIAL-BUDGET` request header is ignored. With it off, the body `properties.dial.budget` is ' +
      'ignored and a valid `X-DIAL-BUDGET` request header is stored as the `X-DIAL-BUDGET` extra header. ' +
      'Invalidates the scheduled tasks list cache on success.',
  })
  @ApiBody({ type: CreateScheduledTaskBodyDto })
  @ApiBudgetHeader(BUDGET_HEADER_FLAG_OFF_DESCRIPTION)
  @ApiDialCoreErrors({ errorType: ScheduledTaskValidationErrorDto })
  @ApiResponse({
    status: 201,
    description: 'Scheduled task created successfully',
    type: CreatedScheduledTaskDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Validation error — missing or invalid fields, an invalid X-DIAL-BUDGET header (flag off), or a budget the caller does not hold (code budgetNotHeld, flag on)',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'Feature disabled, selected model is inaccessible, or an administrator revoked the DIAL_NATIVE scheduler consent (code scheduledTaskAdminConsentRequired)',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 502,
    description:
      "DIAL Core returned an error response (upstreamMessage/upstreamCode carry DIAL Scheduler's own reason and code when supplied)",
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 503,
    description:
      'DIAL Core is unavailable, timed out, or SCHEDULER_APP_ID is not configured',
  })
  @ApiResponse({
    status: 404,
    description: 'Selected model is unavailable',
    type: ScheduledTaskValidationErrorDto,
  })
  async createScheduledTask(
    @Req() req: HttpRequest,
    @Body() body: CreateScheduledTaskBodyDto,
    @Headers(BUDGET_HEADER) budgetHeader: string | string[] | undefined,
  ): Promise<CreatedScheduledTaskDto> {
    const user = req.user as SessionUser;
    return this.scheduledTasksService.createScheduledTask(
      user.sub,
      user.at,
      body,
      user.bucket,
      await this.resolveBudgetRequest(user, budgetHeader),
    );
  }

  @Get('budgets/tasks')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'listScheduledTaskBudgets',
    summary: 'List the budget of every live scheduled task',
    description:
      'Returns one entry per live schedule (not deleted, not finished) with its explicit budget, or ' +
      '`null` when it follows the Scheduled tasks default. A schedule that cannot be read fails ' +
      'the whole request; no partial list is returned. Not cached.',
  })
  @ApiDialCoreErrors({ errorType: ScheduledTaskValidationErrorDto })
  @ApiResponse({
    status: 200,
    description: 'Task budgets',
    type: ScheduledTaskBudgetListDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The scheduledTasksEnabled or scheduledTaskBudgetsEnabled feature is not enabled for this user',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core or DIAL Scheduler returned an error response',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 503,
    description:
      'DIAL Core is unavailable, timed out, or SCHEDULER_APP_ID is not configured',
  })
  async listScheduledTaskBudgets(
    @Req() req: HttpRequest,
  ): Promise<ScheduledTaskBudgetListDto> {
    const user = req.user as SessionUser;
    await this.budgetsGate.assertEnabled(user);
    return this.scheduledTasksService.listScheduledTaskBudgets(user.at);
  }

  @Put('budgets')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'saveScheduledTaskBudgets',
    summary: 'Save the budget of the named scheduled tasks',
    description:
      'Rewrites only the live schedules named in `tasks` with the given budget (`null` follows the ' +
      'Scheduled tasks default). Paused tasks stay paused; one that could not be paused again is in ' +
      '`updated` and `repauseFailed`. A partial failure answers 200 with the schedules in `failed`.',
  })
  @ApiBody({ type: SaveScheduledTaskBudgetsRequestDto })
  @ApiDialCoreErrors({ errorType: ScheduledTaskValidationErrorDto })
  @ApiResponse({
    status: 200,
    description: 'Save result with the per-task outcome',
    type: SaveScheduledTaskBudgetsResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid body, or a budget the caller does not hold (code budgetNotHeld)',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The scheduledTasksEnabled or scheduledTaskBudgetsEnabled feature is not enabled, the request failed CSRF validation, or an administrator revoked the DIAL_NATIVE scheduler consent (code scheduledTaskAdminConsentRequired)',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core or DIAL Scheduler returned an error response',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 503,
    description:
      'DIAL Core is unavailable, timed out, or SCHEDULER_APP_ID is not configured',
  })
  async saveScheduledTaskBudgets(
    @Req() req: HttpRequest,
    @Body() body: SaveScheduledTaskBudgetsRequestDto,
  ): Promise<SaveScheduledTaskBudgetsResponseDto> {
    const user = req.user as SessionUser;
    await this.budgetsGate.assertEnabled(user);
    return this.scheduledTasksService.saveScheduledTaskBudgets(
      user.sub,
      user.at,
      body,
    );
  }

  @Get(':scheduleId')
  @ApiOperation({
    operationId: 'getScheduledTask',
    summary: 'Get a scheduled task by id',
    description:
      'Returns a single DIAL Scheduler schedule by id, proxying DIAL Scheduler using the ' +
      "session user's access token. Not cached.",
  })
  @ApiDialCoreErrors({ errorType: ScheduledTaskValidationErrorDto })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved the scheduled task',
    type: ScheduledTaskDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid scheduleId',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The scheduledTasksEnabled feature is not enabled for this user',
  })
  @ApiResponse({ status: 404, description: 'Scheduled task not found' })
  @ApiResponse({
    status: 502,
    description:
      "DIAL Core returned an error response (upstreamMessage/upstreamCode carry DIAL Scheduler's own reason and code when supplied)",
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 503,
    description:
      'DIAL Core is unavailable, timed out, or SCHEDULER_APP_ID is not configured',
  })
  getScheduledTask(
    @Req() req: HttpRequest,
    @Param() params: GetScheduledTaskDto,
  ): Promise<ScheduledTaskDto> {
    const { at } = req.user as SessionUser;
    return this.scheduledTasksService.getScheduledTask(at, params.scheduleId);
  }

  @Get(':scheduleId/runs')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'listScheduledTaskRuns',
    summary: 'List a scheduled task run history',
    description:
      'Returns the paginated run history for a single DIAL Scheduler schedule, proxying ' +
      "DIAL Scheduler using the session user's access token. Always requests upstream " +
      'ordering of created_at desc explicitly. Not cached.',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Maximum number of runs to return.',
  })
  @ApiQuery({
    name: 'offset',
    required: false,
    type: Number,
    description: 'Offset of the first run to return.',
  })
  @ApiDialCoreErrors({ errorType: ScheduledTaskValidationErrorDto })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved the scheduled task run history',
    type: ListScheduledTaskRunsResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid scheduleId, limit, or offset',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The scheduledTasksEnabled feature is not enabled for this user',
  })
  @ApiResponse({ status: 404, description: 'Scheduled task not found' })
  @ApiResponse({
    status: 502,
    description:
      "DIAL Core returned an error response (upstreamMessage/upstreamCode carry DIAL Scheduler's own reason and code when supplied)",
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 503,
    description:
      'DIAL Core is unavailable, timed out, or SCHEDULER_APP_ID is not configured',
  })
  listScheduledTaskRuns(
    @Req() req: HttpRequest,
    @Param() params: GetScheduledTaskDto,
    @Query() query: ListScheduledTaskRunsQueryDto,
  ): Promise<ListScheduledTaskRunsResponseDto> {
    const { at } = req.user as SessionUser;
    return this.scheduledTasksService.listScheduledTaskRuns(
      at,
      params.scheduleId,
      query,
    );
  }

  @Get(':scheduleId/runs/:runId')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'getScheduledTaskRun',
    summary: 'Get one scheduled task run',
    description:
      'Returns one DIAL Scheduler run for an owned schedule, proxying the Scheduler using the session access token. Not cached.',
  })
  @ApiDialCoreErrors({ errorType: ScheduledTaskValidationErrorDto })
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved the scheduled task run',
    type: ScheduledTaskRunDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid scheduleId or runId',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The scheduledTasksEnabled feature is not enabled for this user',
  })
  @ApiResponse({
    status: 404,
    description:
      'Scheduled task run not found or not owned by the current user',
  })
  @ApiResponse({
    status: 429,
    description: 'DIAL Scheduler rate limited the run status request',
    type: ScheduledTaskValidationErrorDto,
    headers: {
      'Retry-After': {
        description:
          'Scheduler retry delay in seconds or an HTTP date, when supplied.',
        schema: { type: 'string' },
      },
    },
  })
  @ApiResponse({
    status: 502,
    description:
      "DIAL Core returned an error response (upstreamMessage/upstreamCode carry DIAL Scheduler's own reason and code when supplied)",
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 503,
    description:
      'DIAL Core is unavailable, timed out, or SCHEDULER_APP_ID is not configured',
  })
  async getScheduledTaskRun(
    @Req() req: HttpRequest,
    @Param() params: GetScheduledTaskRunDto,
    @Res({ passthrough: true }) response: HttpResponse,
  ): Promise<ScheduledTaskRunDto> {
    const { at } = req.user as SessionUser;
    try {
      return await this.scheduledTasksService.getScheduledTaskRun(
        at,
        params.scheduleId,
        params.runId,
      );
    } catch (error) {
      if (
        error instanceof ScheduledTaskRateLimitException &&
        error.retryAfter
      ) {
        setResponseHeader(response, 'Retry-After', error.retryAfter);
      }
      throw error;
    }
  }

  @Post(':scheduleId/run')
  @HttpCode(HttpStatus.ACCEPTED)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'startScheduledTask',
    summary: 'Start a scheduled task immediately',
    description:
      'Starts the saved DIAL Scheduler definition immediately for the authenticated session user. ' +
      'The request has no body, does not wait for completion, and does not change the schedule.',
  })
  @ApiDialCoreErrors({ errorType: ScheduledTaskValidationErrorDto })
  @ApiResponse({
    status: 202,
    description: 'Scheduled task run accepted',
    type: ScheduledTaskRunDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid scheduleId',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The scheduledTasksEnabled feature is not enabled for this user or the request failed CSRF validation',
  })
  @ApiResponse({
    status: 404,
    description: 'Scheduled task not found or not owned by the current user',
  })
  @ApiResponse({
    status: 409,
    description: 'Scheduled task is soft-deleted and cannot be started',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 429,
    description: 'DIAL Scheduler rate limited the start request',
    type: ScheduledTaskValidationErrorDto,
    headers: {
      'Retry-After': {
        description:
          'Scheduler retry delay in seconds or an HTTP date, when supplied.',
        schema: { type: 'string' },
      },
    },
  })
  @ApiResponse({
    status: 502,
    description:
      "DIAL Core returned an error response (upstreamMessage/upstreamCode carry DIAL Scheduler's own reason and code when supplied)",
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 503,
    description:
      'DIAL Core is unavailable, timed out, or SCHEDULER_APP_ID is not configured',
  })
  async startScheduledTask(
    @Req() req: HttpRequest,
    @Param() params: GetScheduledTaskDto,
    @Res({ passthrough: true }) response: HttpResponse,
  ): Promise<ScheduledTaskRunDto> {
    const { at } = req.user as SessionUser;
    try {
      return await this.scheduledTasksService.startScheduledTask(
        at,
        params.scheduleId,
      );
    } catch (error) {
      if (
        error instanceof ScheduledTaskRateLimitException &&
        error.retryAfter
      ) {
        setResponseHeader(response, 'Retry-After', error.retryAfter);
      }
      throw error;
    }
  }

  @Post(':scheduleId/pause')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'pauseScheduledTask',
    summary: 'Pause a scheduled task',
    description:
      'Pauses a DIAL Scheduler schedule for the authenticated session user. ' +
      'Invalidates the scheduled tasks list cache on success.',
  })
  @ApiDialCoreErrors({ errorType: ScheduledTaskValidationErrorDto })
  @ApiResponse({
    status: 200,
    description: 'Scheduled task paused successfully',
    type: ScheduledTaskDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid scheduleId',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The scheduledTasksEnabled feature is not enabled for this user',
  })
  @ApiResponse({ status: 404, description: 'Scheduled task not found' })
  @ApiResponse({
    status: 502,
    description:
      "DIAL Core returned an error response (upstreamMessage/upstreamCode carry DIAL Scheduler's own reason and code when supplied)",
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 503,
    description:
      'DIAL Core is unavailable, timed out, or SCHEDULER_APP_ID is not configured',
  })
  pauseScheduledTask(
    @Req() req: HttpRequest,
    @Param() params: GetScheduledTaskDto,
  ): Promise<ScheduledTaskDto> {
    const { sub, at } = req.user as SessionUser;
    return this.scheduledTasksService.pauseScheduledTask(
      sub,
      at,
      params.scheduleId,
    );
  }

  @Post(':scheduleId/resume')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'resumeScheduledTask',
    summary: 'Resume a scheduled task',
    description:
      'Resumes a paused DIAL Scheduler schedule for the authenticated session ' +
      'user. Invalidates the scheduled tasks list cache on success.',
  })
  @ApiDialCoreErrors({ errorType: ScheduledTaskValidationErrorDto })
  @ApiResponse({
    status: 200,
    description: 'Scheduled task resumed successfully',
    type: ScheduledTaskDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid scheduleId',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'Feature disabled, or an administrator revoked the DIAL_NATIVE scheduler consent (code scheduledTaskAdminConsentRequired)',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({ status: 404, description: 'Scheduled task not found' })
  @ApiResponse({
    status: 502,
    description:
      "DIAL Core returned an error response (upstreamMessage/upstreamCode carry DIAL Scheduler's own reason and code when supplied)",
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 503,
    description:
      'DIAL Core is unavailable, timed out, or SCHEDULER_APP_ID is not configured',
  })
  resumeScheduledTask(
    @Req() req: HttpRequest,
    @Param() params: GetScheduledTaskDto,
  ): Promise<ScheduledTaskDto> {
    const { sub, at } = req.user as SessionUser;
    return this.scheduledTasksService.resumeScheduledTask(
      sub,
      at,
      params.scheduleId,
    );
  }

  @Put(':scheduleId')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'updateScheduledTask',
    summary: 'Update a scheduled task',
    description:
      'Updates an existing DIAL Scheduler schedule for the authenticated session user. ' +
      'Omitting skillUrls preserves saved references; [] removes them. With `features.scheduledTaskBudgetsEnabled` on, ' +
      'omitting `properties.dial` keeps the stored budget; with it off, `properties.dial.budget` is ignored and a valid `X-DIAL-BUDGET` ' +
      'request header replaces the stored header (an update without it keeps the stored one). ' +
      'A task that was paused stays paused; when the BFF cannot pause it again the response carries `repauseFailed: true`. ' +
      'Invalidates the scheduled tasks list cache on success.',
  })
  @ApiBody({ type: UpdateScheduledTaskBodyDto })
  @ApiBudgetHeader(BUDGET_HEADER_FLAG_OFF_DESCRIPTION)
  @ApiDialCoreErrors({ errorType: ScheduledTaskValidationErrorDto })
  @ApiResponse({
    status: 200,
    description: 'Scheduled task updated successfully',
    type: UpdatedScheduledTaskDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Validation error — invalid scheduleId or body fields, an invalid X-DIAL-BUDGET header (flag off), or a budget the caller does not hold (code budgetNotHeld, flag on)',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'Feature disabled, selected model is inaccessible, or an administrator revoked the DIAL_NATIVE scheduler consent (code scheduledTaskAdminConsentRequired)',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 404,
    description:
      'Scheduled task or selected model not found; deployment errors carry scheduledTaskDeploymentUnavailable',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 502,
    description:
      "DIAL Core returned an error response (upstreamMessage/upstreamCode carry DIAL Scheduler's own reason and code when supplied)",
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 503,
    description:
      'DIAL Core is unavailable, timed out, or SCHEDULER_APP_ID is not configured',
  })
  async updateScheduledTask(
    @Req() req: HttpRequest,
    @Param() params: GetScheduledTaskDto,
    @Body() body: UpdateScheduledTaskBodyDto,
    @Headers(BUDGET_HEADER) budgetHeader: string | string[] | undefined,
  ): Promise<UpdatedScheduledTaskDto> {
    const user = req.user as SessionUser;
    return this.scheduledTasksService.updateScheduledTask(
      user.sub,
      user.at,
      params.scheduleId,
      body,
      user.bucket,
      await this.resolveBudgetRequest(user, budgetHeader),
    );
  }

  @Delete(':scheduleId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'deleteScheduledTask',
    summary: 'Delete a scheduled task',
    description:
      'Deletes a DIAL Scheduler schedule for the authenticated session user. ' +
      'DIAL Scheduler alone decides whether the schedule is hard-deleted (no run ' +
      'history) or soft-deleted (is_deleted: true, run history preserved) — the BFF ' +
      'never predicts or requests a specific outcome. Invalidates the scheduled ' +
      'tasks list cache on success.',
  })
  @ApiDialCoreErrors({ errorType: ScheduledTaskValidationErrorDto })
  @ApiResponse({
    status: 204,
    description: 'Scheduled task deleted successfully (empty body)',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid scheduleId',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The scheduledTasksEnabled feature is not enabled for this user',
  })
  @ApiResponse({
    status: 404,
    description:
      'Scheduled task not found, owned by another user, or already hard-deleted',
  })
  @ApiResponse({
    status: 409,
    description: 'Scheduled task is already soft-deleted',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 502,
    description:
      'DIAL Scheduler could not unregister the job; no data changed and retrying is safe',
    type: ScheduledTaskValidationErrorDto,
  })
  @ApiResponse({
    status: 503,
    description:
      'DIAL Core is unavailable, timed out, or SCHEDULER_APP_ID is not configured',
  })
  deleteScheduledTask(
    @Req() req: HttpRequest,
    @Param() params: GetScheduledTaskDto,
  ): Promise<void> {
    const { sub, at } = req.user as SessionUser;
    return this.scheduledTasksService.deleteScheduledTask(
      sub,
      at,
      params.scheduleId,
    );
  }
}
