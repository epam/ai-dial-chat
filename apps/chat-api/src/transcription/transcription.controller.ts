import {
  Body,
  Controller,
  Headers,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  getJobTitleClaim,
  type SessionUser,
} from '../auth/session/session.types';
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
import { TranscribeAudioDto } from './dto/transcribe-audio.dto';
import { TranscriptionUnavailableException } from './transcription-unavailable.exception';
import { TranscriptionService } from './transcription.service';

@ApiTags('transcription')
@Controller({ path: 'transcription', version: '1' })
export class TranscriptionController {
  constructor(private readonly transcriptionService: TranscriptionService) {}

  @Post()
  @ApiOperation({ summary: 'Transcribe audio using the configured ASR model' })
  @ApiBody({ type: TranscribeAudioDto })
  @ApiBudgetHeader()
  @ApiDialCoreErrors({ exclude: [HttpStatus.TOO_MANY_REQUESTS] })
  @ApiResponse({
    status: 200,
    schema: { properties: { transcript: { type: 'string' } } },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request body or X-DIAL-BUDGET header',
  })
  @ApiResponse({ status: 500, description: 'ASR_MODEL is not configured' })
  @ApiResponse({
    status: 502,
    description: 'Unexpected response from DIAL Core',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unreachable or ASR is temporarily unavailable',
    headers: {
      'Retry-After': {
        description: 'Upstream retry delay, when provided by DIAL Core',
        schema: { type: 'string' },
      },
    },
  })
  async transcribeAudio(
    @Req() req: HttpRequest,
    @Body() dto: TranscribeAudioDto,
    @Res({ passthrough: true }) res: HttpResponse,
    @Headers(BUDGET_HEADER) budgetHeader: string | string[] | undefined,
  ): Promise<{ transcript: string }> {
    const { at, claims } = req.user as SessionUser;
    const budget = assertValidOptionalBudget(budgetHeader);
    try {
      const transcript = await this.transcriptionService.transcribeAudio(
        dto,
        at,
        getJobTitleClaim(claims),
        budget,
      );
      return { transcript };
    } catch (error) {
      if (
        error instanceof TranscriptionUnavailableException &&
        error.retryAfter
      ) {
        setResponseHeader(res, 'Retry-After', error.retryAfter);
      }
      throw error;
    }
  }
}
