import { registerDecorator, type ValidationOptions } from 'class-validator';
import { SESSION_PAGE_MAX } from '../queries/usage-history.queries';
import {
  decodeSessionsCursor,
  MALFORMED_CURSOR_MESSAGE,
} from '../usage-sessions-cursor';

/*
 * The paging parameters of `GET /user/usage/sessions`, each checked by one
 * validator, so a rejected value answers one message
 * (openspec/changes/archive/2026-12-22-add-usage-sessions-paging/design.md, D2, D5).
 */

/** The message of a `limit` that is not a page size. */
export const PAGE_SIZE_MESSAGE = `limit must be an integer from 1 to ${SESSION_PAGE_MAX}`;

/** Whether a value is a page size: an integer from 1 to SESSION_PAGE_MAX. */
export const isUsageSessionsPageSize = (value: unknown): boolean =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= SESSION_PAGE_MAX;

/** Accepts a page size: an integer from 1 to SESSION_PAGE_MAX. */
export const IsUsageSessionsPageSize = (options?: ValidationOptions) => {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isUsageSessionsPageSize',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate: isUsageSessionsPageSize,
        defaultMessage: () => PAGE_SIZE_MESSAGE,
      },
    });
  };
};

/**
 * Accepts a text that decodes to a cursor of `GET /user/usage/sessions`. Whether
 * it belongs to the request's window, budget and sort is checked by the
 * service, which resolves the window.
 */
export const IsUsageSessionsCursor = (options?: ValidationOptions) => {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isUsageSessionsCursor',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate: (value: unknown) => decodeSessionsCursor(value) !== undefined,
        defaultMessage: () => MALFORMED_CURSOR_MESSAGE,
      },
    });
  };
};
