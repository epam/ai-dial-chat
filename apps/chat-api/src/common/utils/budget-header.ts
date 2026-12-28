import { BadRequestException } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';

/** Header DIAL Core reads the spending budget ("package") that pays for a call from. */
export const BUDGET_HEADER = 'X-DIAL-BUDGET';
export const BUDGET_MAX_LENGTH = 256;
export const BUDGET_PATTERN =
  /^[A-Za-z0-9._:@[\]()-]+\/[A-Za-z0-9._:@[\]()-]+$/;

/**
 * Validates the optional budget header before it can reach an upstream header.
 * The value is two path elements under DIAL Core's entity-name rule, ASCII
 * only, so it is forwarded unchanged and needs no percent-encoding.
 * @param budget - raw header value; an array means the header was repeated
 * @returns the validated value, or `undefined` when the header is absent
 */
export const assertValidOptionalBudget = (
  budget: string | string[] | undefined,
): string | undefined => {
  if (budget === undefined) return undefined;

  if (
    typeof budget !== 'string' ||
    budget.length > BUDGET_MAX_LENGTH ||
    !BUDGET_PATTERN.test(budget)
  ) {
    throw new BadRequestException(`${BUDGET_HEADER} header is invalid`);
  }

  return budget;
};

/**
 * Declares the optional `X-DIAL-BUDGET` request header in OpenAPI. Apply it to
 * every handler that forwards the picked package to DIAL Core.
 * @param description - replaces the default description for a handler that uses the header differently
 */
export const ApiBudgetHeader = (
  description = 'The DIAL Core budget (package) the user picked, forwarded to DIAL Core so the call is paid from it. Two path elements, for example `PRJ/team-a`.',
): MethodDecorator =>
  ApiHeader({
    name: BUDGET_HEADER,
    required: false,
    description,
    schema: {
      type: 'string',
      maxLength: BUDGET_MAX_LENGTH,
      pattern: BUDGET_PATTERN.source,
      example: 'PRJ/team-a',
    },
  });
