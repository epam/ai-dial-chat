import type { ReactNode } from 'react';

/*
 * Compile-time check that the app translates every text a lib component
 * shows. Lib `*Labels` / `*Texts` fields are optional with English defaults
 * (other hosts may rely on them); the app, which serves every locale, must
 * fill them all. Annotate the factory that builds the object it passes with
 * `AppFilledLabels<LibLabels, Skipped>` as its return type, or declare the
 * object with `satisfies AppFilledLabels<LibLabels, Skipped>`: a text field
 * the lib adds later, or one the app forgets, then fails typecheck.
 *
 * Text is a string, a formatter returning a string or a node, a list of
 * strings, a map of strings, or a nested `*Labels` / `*Texts` object. A nested
 * object is required as a whole; its own fields are checked only when it is
 * built with an `AppFilledLabels` type of its own.
 */

/** A field whose value a user reads or hears. */
type TextValue =
  | string
  | readonly string[]
  | ((...args: never[]) => ReactNode)
  | Partial<Record<string, string>>;

/** Keys of `T` whose value is text, as opposed to flags, numbers or settings. */
type LabelTextKeys<T> = {
  [K in keyof T]-?: K extends `${string}Labels` | `${string}Texts`
    ? K
    : NonNullable<T[K]> extends TextValue
      ? K
      : never;
}[keyof T];

/**
 * `T` with every text field required, except `Skipped`: fields of a component
 * the app never renders, each named next to the object with the reason.
 */
export type AppFilledLabels<T, Skipped extends LabelTextKeys<T> = never> = T &
  Required<Pick<T, Exclude<LabelTextKeys<T>, Skipped>>>;
