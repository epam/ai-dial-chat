import {
  maxLength,
  registerDecorator,
  type ValidationOptions,
} from 'class-validator';
import { safeDecodeURIComponent } from '../../common/utils/uri';

/**
 * Measures the resource path independently of its wire encoding. A path that
 * is not valid percent-encoding (a lone `%` in a name) is measured as written.
 * @param options - standard class-validator options
 */
export const IsValidSkillPathLength = (options?: ValidationOptions) => {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isValidSkillPathLength',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'string') return false;
          const path = value.split('/').slice(2).join('/');
          return maxLength(safeDecodeURIComponent(path), 1024);
        },
        defaultMessage() {
          return 'skillUrls path must not exceed 1024 decoded characters';
        },
      },
    });
  };
};
