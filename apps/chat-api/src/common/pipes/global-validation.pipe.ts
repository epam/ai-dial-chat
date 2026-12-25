import { BadRequestException, Logger, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

const validationLogger = new Logger('ValidationPipe');

/*
 * class-validator's own message for an unknown property is
 * `property <name> should not exist`, with the name the client sent. The
 * response would then echo request input (scanners report it as reflected
 * XSS on every query key), so the 400 body uses this fixed text instead. The
 * warn log still names the property.
 */
export const UNKNOWN_PROPERTY_MESSAGE = 'request contains an unknown property';

const WHITELIST_CONSTRAINT = 'whitelistValidation';

const toResponseMessages = (constraints: Record<string, string> = {}) =>
  Object.entries(constraints).map(([constraint, message]) =>
    constraint === WHITELIST_CONSTRAINT ? UNKNOWN_PROPERTY_MESSAGE : message,
  );

export interface FlattenedValidationError {
  property: string;
  constraints?: Record<string, string>;
}

/*
 * Flattens nested `ValidationError`s into `{ property, constraints }` pairs
 * for debug logging. Deliberately never includes `.value` — class-validator
 * attaches the raw submitted value to each error, and some validated DTOs
 * carry secrets (e.g. `apiKey`, OAuth `code`), which must never reach logs.
 */
export const flattenValidationErrors = (
  errors: ValidationError[],
  prefix = '',
): FlattenedValidationError[] =>
  errors.flatMap((error) => {
    const property = prefix ? `${prefix}.${error.property}` : error.property;
    const own = error.constraints
      ? [{ property, constraints: error.constraints }]
      : [];
    const nested = error.children?.length
      ? flattenValidationErrors(error.children, property)
      : [];
    return [...own, ...nested];
  });

/**
 * Builds the global `ValidationPipe` that `bootstrap.ts` registers for every route.
 *
 * The custom `exceptionFactory` exists for two reasons:
 * - the warn log carries `{ property, constraints }` only, never the submitted
 *   value (see {@link flattenValidationErrors});
 * - the 400 body's `message` is a flat `string[]` of constraint messages with
 *   no property-path prefix, which `getApiErrorDetails` in
 *   `libs/chat-hooks` reads as-is;
 * - an unknown property gets {@link UNKNOWN_PROPERTY_MESSAGE}, never its name.
 *
 * Nest 12's `errorFormat` and `maxErrorMessagesLength` are deliberately not
 * set: both are read only by Nest's built-in exception factory, so they would
 * do nothing here, and switching to the built-in factory would change the
 * response body (nested paths gain prefixes, `'grouped'` changes the shape).
 * Decision recorded in design D6 of the OpenSpec change
 * `finish-nestjs-esm-bundling` (under `openspec/changes/archive/` once archived).
 */
export const createGlobalValidationPipe = (): ValidationPipe =>
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) => {
      const flattened = flattenValidationErrors(errors);
      validationLogger.warn(
        `Request body validation failed: ${JSON.stringify(flattened)}`,
      );
      return new BadRequestException(
        flattened.flatMap(({ constraints }) => toResponseMessages(constraints)),
      );
    },
  });
