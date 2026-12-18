import { applyDecorators } from '@nestjs/common';
import { IsString, Matches, MaxLength } from 'class-validator';
import {
  BUDGET_MAX_LENGTH,
  BUDGET_PATTERN,
} from '../../common/utils/budget-header';

/**
 * Validates a budget id as the `X-DIAL-BUDGET` value rule does: one string of
 * at most 256 characters, two path elements, no `%`. Pair it with
 * `@ValidateIf` where `null` is allowed.
 */
export const IsBudgetId = (): PropertyDecorator =>
  applyDecorators(
    IsString(),
    MaxLength(BUDGET_MAX_LENGTH),
    Matches(BUDGET_PATTERN),
  );
