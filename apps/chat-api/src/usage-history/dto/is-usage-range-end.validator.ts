import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';
import {
  countUsageDates,
  parseUtcDate,
  USAGE_RANGE_MAX_DATES,
} from '../usage-period';

/*
 * The dates from `start` to `end`, or undefined when either is not a calendar
 * date: `IsUsageDate` already reports that one.
 */
const datesBetween = (start: unknown, end: unknown): number | undefined => {
  if (typeof start !== 'string' || typeof end !== 'string') return undefined;
  const from = parseUtcDate(start);
  const to = parseUtcDate(end);
  return from === undefined || to === undefined
    ? undefined
    : countUsageDates(from, to);
};

/**
 * Fails when the decorated date is before the date in `start`, or when the two
 * and the dates between them are more than a usage request may read.
 */
export const IsUsageRangeEnd = (start: string, options?: ValidationOptions) => {
  return (object: object, propertyName: string) => {
    const datesOf = ({ object: query, value }: ValidationArguments) =>
      datesBetween(Reflect.get(query, start), value);
    registerDecorator({
      name: 'isUsageRangeEnd',
      target: object.constructor,
      propertyName,
      constraints: [start],
      options,
      validator: {
        validate: (_value: unknown, args: ValidationArguments) => {
          const dates = datesOf(args);
          return (
            dates === undefined ||
            (dates >= 1 && dates <= USAGE_RANGE_MAX_DATES)
          );
        },
        defaultMessage: (args: ValidationArguments) =>
          (datesOf(args) ?? 0) < 1
            ? `${propertyName} must not be before ${start}`
            : `${start} and ${propertyName} must span at most ${USAGE_RANGE_MAX_DATES} dates`,
      },
    });
  };
};
