import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';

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
