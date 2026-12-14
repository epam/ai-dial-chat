import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';
import {
  parseUtcDate,
  resolveUsageDateBounds,
  USAGE_DATE_PATTERN,
} from '../usage-period';

export { USAGE_DATE_PATTERN };

/**
 * True when the value is a real UTC calendar date `YYYY-MM-DD` from the first
 * day of the previous UTC month through the current UTC date, both read at
 * `now`. `YYYY-MM-DD` strings order as their dates, so the bounds compare as
 * text.
 */
export const isUsageSessionsDate = (value: unknown, now: Date): boolean => {
  if (typeof value !== 'string' || parseUtcDate(value) === undefined) {
    return false;
  }
  const { earliest, latest } = resolveUsageDateBounds(now);
  return value >= earliest && value <= latest;
};

/** Accepts a UTC calendar date `YYYY-MM-DD` that a one-day sessions request may name. */
export const IsUsageSessionsDate = (options?: ValidationOptions) => {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isUsageSessionsDate',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate: (value: unknown) => isUsageSessionsDate(value, new Date()),
        defaultMessage: () => {
          const { earliest, latest } = resolveUsageDateBounds(new Date());
          return `${propertyName} must be a UTC date from ${earliest} through ${latest}`;
        },
      },
    });
  };
};

/** Fails when the decorated property and `other` are both present. */
export const IsNotCombinedWith = (
  other: string,
  options?: ValidationOptions,
) => {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isNotCombinedWith',
      target: object.constructor,
      propertyName,
      constraints: [other],
      options,
      validator: {
        validate: (_value: unknown, args: ValidationArguments) =>
          Reflect.get(args.object, other) === undefined,
        defaultMessage: () =>
          `${propertyName} cannot be combined with ${other}`,
      },
    });
  };
};
