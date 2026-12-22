import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FeatureFlagsService } from '../app-config/feature-flags/feature-flags.service';
import { FeatureKey } from '../app-config/feature-flags/feature-key.enum';
import type { SessionUser } from '../auth/session/session.types';
import { UserRolesService } from '../auth/user-roles.service';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import { buildBudgetHeaders } from '../common/utils/header-value';
import { resolvePrompt } from '../common/utils/resolve-prompt';
import { CHAT_APP_ID } from '../config/env/app-ids';
import { EnvironmentVariables } from '../config/environment.config';
import { DialClientService } from '../dial/dial-client.service';
import {
  RefineTextRequestDto,
  RefineTextResponseDto,
  TEXT_REFINEMENT_LIMITS,
  TextRefinementPurpose,
} from './dto/refine-text.dto';
import { APPLICATION_DESCRIPTION_PROMPT } from './prompts/application-description.prompt';
import { APPLICATION_NAME_PROMPT } from './prompts/application-name.prompt';
import { PROJECT_DESCRIPTION_PROMPT } from './prompts/project-description.prompt';
import { projectInstructionsPrompt } from './prompts/project-instructions.prompt';
import { PROMPT_DESCRIPTION_PROMPT } from './prompts/prompt-description.prompt';
import { PROMPT_INSTRUCTIONS_PROMPT } from './prompts/prompt-instructions.prompt';
import {
  unwrapRefinementDraft,
  wrapRefinementDraft,
} from './prompts/refinement-draft.prompt';
import { SCHEDULED_TASK_DESCRIPTION_PROMPT } from './prompts/scheduled-task-description.prompt';
import { SCHEDULED_TASK_INSTRUCTIONS_PROMPT } from './prompts/scheduled-task-instructions.prompt';
import { SKILL_DESCRIPTION_PROMPT } from './prompts/skill-description.prompt';
import { SKILL_INSTRUCTIONS_PROMPT } from './prompts/skill-instructions.prompt';
import { TOOLSET_DESCRIPTION_PROMPT } from './prompts/toolset-description.prompt';

/*
 * Purposes that belong to a flag-gated domain also require that domain's
 * feature decision (including its role restriction), so a direct call
 * cannot use refinement for a feature the caller cannot open.
 */
const PURPOSE_FEATURE_GATES: Partial<
  Record<TextRefinementPurpose, { feature: FeatureKey; message: string }>
> = {
  [TextRefinementPurpose.ScheduledTaskDescription]: {
    feature: FeatureKey.ScheduledTasksEnabled,
    message: 'Scheduled tasks are not enabled',
  },
  [TextRefinementPurpose.ScheduledTaskInstructions]: {
    feature: FeatureKey.ScheduledTasksEnabled,
    message: 'Scheduled tasks are not enabled',
  },
  [TextRefinementPurpose.ProjectDescription]: {
    feature: FeatureKey.ProjectsEnabled,
    message: 'Projects are not enabled',
  },
  [TextRefinementPurpose.ProjectInstructions]: {
    feature: FeatureKey.ProjectsEnabled,
    message: 'Projects are not enabled',
  },
};

@Injectable()
export class TextRefinementService {
  private readonly logger = new Logger(TextRefinementService.name);

  constructor(
    private readonly config: ConfigService<EnvironmentVariables>,
    private readonly dialClient: DialClientService,
    private readonly features: FeatureFlagsService,
    private readonly userRoles: UserRolesService,
  ) {}

  async refineText(
    dto: RefineTextRequestDto,
    user: SessionUser | undefined,
    signal: AbortSignal,
    budget?: string,
  ): Promise<RefineTextResponseDto> {
    if (!user?.at) throw new UnauthorizedException();
    const isProject = dto.purpose === TextRefinementPurpose.ProjectInstructions;
    const limit = isProject
      ? (this.config.get('PROJECT_INSTRUCTIONS_MAX_LENGTH', { infer: true }) ??
        TEXT_REFINEMENT_LIMITS[dto.purpose])
      : TEXT_REFINEMENT_LIMITS[dto.purpose];
    const draftLength = typeof dto.text === 'string' ? [...dto.text].length : 0;
    if (!limit || !draftLength || !dto.text.trim() || draftLength > limit) {
      throw new BadRequestException(
        'Invalid text for the selected refinement purpose',
      );
    }
    const gate = PURPOSE_FEATURE_GATES[dto.purpose];
    if (gate) {
      if (
        !(await this.features.isEnabled(gate.feature, {
          appId: CHAT_APP_ID,
          userId: user.sub,
          roles: this.userRoles.getRoles(user),
        }))
      )
        throw new ForbiddenException(gate.message);
    }
    const model = this.config.get('UTILITY_MODEL', { infer: true })?.trim();
    if (!model)
      throw new ServiceUnavailableException('Text refinement is unavailable');
    const defaultPrompt = {
      [TextRefinementPurpose.SkillDescription]: SKILL_DESCRIPTION_PROMPT,
      [TextRefinementPurpose.SkillInstructions]: SKILL_INSTRUCTIONS_PROMPT,
      [TextRefinementPurpose.ScheduledTaskDescription]:
        SCHEDULED_TASK_DESCRIPTION_PROMPT,
      [TextRefinementPurpose.ScheduledTaskInstructions]:
        SCHEDULED_TASK_INSTRUCTIONS_PROMPT,
      [TextRefinementPurpose.ApplicationDescription]:
        APPLICATION_DESCRIPTION_PROMPT,
      [TextRefinementPurpose.ApplicationName]: APPLICATION_NAME_PROMPT,
      [TextRefinementPurpose.ToolsetDescription]: TOOLSET_DESCRIPTION_PROMPT,
      [TextRefinementPurpose.PromptDescription]: PROMPT_DESCRIPTION_PROMPT,
      [TextRefinementPurpose.PromptInstructions]: PROMPT_INSTRUCTIONS_PROMPT,
      [TextRefinementPurpose.ProjectDescription]: PROJECT_DESCRIPTION_PROMPT,
      [TextRefinementPurpose.ProjectInstructions]:
        projectInstructionsPrompt(limit),
    }[dto.purpose];
    const promptKey = {
      [TextRefinementPurpose.SkillDescription]:
        'TEXT_REFINEMENT_SKILL_DESCRIPTION_PROMPT',
      [TextRefinementPurpose.SkillInstructions]:
        'TEXT_REFINEMENT_SKILL_INSTRUCTIONS_PROMPT',
      [TextRefinementPurpose.ScheduledTaskDescription]:
        'TEXT_REFINEMENT_SCHEDULED_TASK_DESCRIPTION_PROMPT',
      [TextRefinementPurpose.ScheduledTaskInstructions]:
        'TEXT_REFINEMENT_SCHEDULED_TASK_INSTRUCTIONS_PROMPT',
      [TextRefinementPurpose.ApplicationDescription]:
        'TEXT_REFINEMENT_APPLICATION_DESCRIPTION_PROMPT',
      [TextRefinementPurpose.ApplicationName]:
        'TEXT_REFINEMENT_APPLICATION_NAME_PROMPT',
      [TextRefinementPurpose.ToolsetDescription]:
        'TEXT_REFINEMENT_TOOLSET_DESCRIPTION_PROMPT',
      [TextRefinementPurpose.PromptDescription]:
        'TEXT_REFINEMENT_PROMPT_DESCRIPTION_PROMPT',
      [TextRefinementPurpose.PromptInstructions]:
        'TEXT_REFINEMENT_PROMPT_INSTRUCTIONS_PROMPT',
      [TextRefinementPurpose.ProjectDescription]:
        'TEXT_REFINEMENT_PROJECT_DESCRIPTION_PROMPT',
      [TextRefinementPurpose.ProjectInstructions]:
        'TEXT_REFINEMENT_PROJECT_INSTRUCTIONS_PROMPT',
    } as const;
    const prompt = resolvePrompt(
      this.config.get(promptKey[dto.purpose], { infer: true }),
      defaultPrompt,
    );

    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    const timeout = setTimeout(abort, isProject ? 120_000 : 30_000);
    let rejectAborted: (() => void) | undefined;
    const draft = wrapRefinementDraft(dto.text);
    try {
      const aborted = new Promise<never>((_resolve, reject) => {
        rejectAborted = () =>
          reject(
            new ServiceUnavailableException('Text refinement is unavailable'),
          );
        controller.signal.addEventListener('abort', rejectAborted, {
          once: true,
        });
        if (controller.signal.aborted) rejectAborted();
      });
      if (controller.signal.aborted) return await aborted;
      const requestRewrite = async (
        guidance: string,
      ): Promise<RefineTextResponseDto | { retryTarget: number }> => {
        const result = await Promise.race([
          this.dialClient.client.sendChatCompletionRequest(model, {
            /* The SDK schema marks optional sampling controls as required; use the same
             * request-body boundary as conversation naming and leave model defaults intact. */
            body: {
              messages: [
                { role: 'system', content: prompt },
                { role: 'user', content: guidance + draft },
              ],
              stream: false,
            } as Parameters<
              DialClientService['client']['sendChatCompletionRequest']
            >[1]['body'],
            headers: {
              ...getBearerAuthHeaders(user.at),
              ...buildBudgetHeaders(budget),
            },
            params: {
              query: { 'api-version': this.dialClient.dialApiVersion },
            },
            signal: controller.signal,
          }),
          aborted,
        ]);
        if (result.response.status === 403)
          throw new ForbiddenException('Text refinement is not permitted');
        if (result.response.status === 429)
          throw new HttpException(
            {
              statusCode: 429,
              error: 'Too Many Requests',
              message: 'Text refinement quota exceeded',
            },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        if (!result.response.ok || result.error != null)
          throw new BadGatewayException('Text refinement failed');
        const data: unknown = result.data;
        const choices =
          typeof data === 'object' && data !== null && 'choices' in data
            ? data.choices
            : undefined;
        const choice = (Array.isArray(choices) ? choices[0] : undefined) as
          | {
              finish_reason?: unknown;
              message?: { content?: unknown };
            }
          | undefined;
        const content = choice?.message?.content;
        const text =
          typeof content === 'string' ? unwrapRefinementDraft(content) : '';
        const truncated = choice?.finish_reason === 'length';
        if (!truncated && (choice?.finish_reason !== 'stop' || !text.trim()))
          throw new BadGatewayException('Invalid text refinement response');
        const length = [...text].length;
        if (!truncated && length <= limit) return { text };

        // A token cutoff can occur well below the configured character limit.
        const available = text.trim() ? Math.min(length, limit) : limit;
        return { retryTarget: Math.max(1, Math.floor(available * 0.9)) };
      };

      const guidance =
        isProject && draftLength >= limit * 0.8
          ? `The draft contains ${draftLength} Unicode code points. Keep the complete rewrite shorter than the draft and within ${limit} code points.\n`
          : '';
      let result = await requestRewrite(guidance);
      if ('retryTarget' in result && isProject) {
        if (controller.signal.aborted) return await aborted;
        result = await requestRewrite(
          `The previous rewrite was too long. Condense the entire draft to at most ${result.retryTarget} Unicode code points. Preserve all requirements and return a complete rewrite.\n`,
        );
      }
      if ('retryTarget' in result)
        throw new BadGatewayException('Invalid text refinement response');
      return result;
    } catch (error) {
      /* Never pass SDK errors or response bodies to logging: they can contain the draft. */
      const status = error instanceof HttpException ? error.getStatus() : 503;
      this.logger.warn(
        `Text refinement failed: purpose=${dto.purpose} status=${status}`,
      );
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Text refinement is unavailable');
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
      if (rejectAborted)
        controller.signal.removeEventListener('abort', rejectAborted);
    }
  }
}
