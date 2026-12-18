import { BadRequestException, Injectable } from '@nestjs/common';
import type { UserBudgetsResponseDto } from '../user-budgets/dto/user-budgets-response.dto';
import { UserBudgetsService } from '../user-budgets/user-budgets.service';
import { UserConfigService } from '../user-config/user-config.service';
import type { TaskBudget } from './scheduled-task-budget-mark';
import { ScheduledTaskErrorCode } from './types/scheduled-task-error-code.enum';

/**
 * Reads the caller's DIAL Core budgets and turns the budget a request names
 * into the one a schedule stores: checks that an explicit budget is held and
 * resolves Default to the effective scheduled-tasks default.
 */
@Injectable()
export class ScheduledTaskBudgetResolverService {
  constructor(
    private readonly userBudgets: UserBudgetsService,
    private readonly userConfig: UserConfigService,
  ) {}

  /**
   * Reads the stored scheduled-tasks default from the user config.
   * @param accessToken - the caller's DIAL Core token
   * @param bucket - the caller's bucket
   */
  async readStoredDefault(
    accessToken: string,
    bucket: string,
  ): Promise<string | null> {
    const config = await this.userConfig.readConfig(accessToken, bucket);
    return config.budgets.scheduledTasksDefault;
  }

  /**
   * Reads the budgets the caller holds from DIAL Core.
   * @param accessToken - the caller's DIAL Core token
   */
  getHeldBudgets(accessToken: string): Promise<UserBudgetsResponseDto> {
    return this.userBudgets.getUserBudgets(accessToken);
  }

  /**
   * Tells whether the caller holds a budget.
   * @param held - the caller's budgets as DIAL Core returned them
   * @param budget - `<costObject>/<id>` to look for
   */
  isHeld(held: UserBudgetsResponseDto, budget: string): boolean {
    return held.budgets.some((entry) => entry.budget === budget);
  }

  /**
   * Refuses a budget the caller does not hold, without any Scheduler call.
   * @param held - the caller's budgets as DIAL Core returned them
   * @param budget - the explicit budget a request names
   */
  assertHeld(held: UserBudgetsResponseDto, budget: string): void {
    if (this.isHeld(held, budget)) return;
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      code: ScheduledTaskErrorCode.BudgetNotHeld,
      field: 'budget',
      message: 'The selected budget is not available to you.',
    });
  }

  /**
   * Resolves the effective scheduled-tasks default: the stored default when
   * the caller still holds it, else DIAL Core's own default when held, else
   * none.
   * @param held - the caller's budgets as DIAL Core returned them
   * @param storedDefault - the user-config scheduled-tasks default, if any
   */
  resolveEffectiveDefault(
    held: UserBudgetsResponseDto,
    storedDefault?: string | null,
  ): string | undefined {
    if (storedDefault != null && this.isHeld(held, storedDefault)) {
      return storedDefault;
    }
    const coreDefault = held.defaultBudget;
    if (coreDefault != null && this.isHeld(held, coreDefault)) {
      return coreDefault;
    }
    return undefined;
  }

  /**
   * Resolves the budget a create, or an update that carries `budget`, writes.
   * The user config is read only when Default has to be resolved.
   * @param accessToken - the caller's DIAL Core token
   * @param bucket - the caller's bucket
   * @param budget - request `budget`: `null`/omitted follows Default, a string is explicit
   */
  async resolveForWrite(
    accessToken: string,
    bucket: string,
    budget: string | null | undefined,
  ): Promise<TaskBudget> {
    const held = await this.getHeldBudgets(accessToken);
    if (budget != null) {
      this.assertHeld(held, budget);
      return { budget, followsDefault: false };
    }
    const storedDefault = await this.readStoredDefault(accessToken, bucket);
    return {
      budget: this.resolveEffectiveDefault(held, storedDefault),
      followsDefault: true,
    };
  }
}
