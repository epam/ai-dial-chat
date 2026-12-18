/*
 * Compile-time check that the app translates every text a lib component
 * shows. Lib `*Labels` / `*Texts` fields are optional with English defaults
 * (other hosts may rely on them); the app, which serves every locale, must
 * fill them all. Declare the object it passes with
 * `satisfies AppFilledLabels<LibLabels, Skipped>`: a text field the lib adds
 * later, or one the app forgets, then fails typecheck.
 */

/** A field whose value a user reads: a string, a formatter or a map of strings. */
type TextValue =
  string | ((...args: never[]) => string) | Partial<Record<string, string>>;

/** Keys of `T` whose value is text, as opposed to flags, numbers or nodes. */
type LabelTextKeys<T> = {
  [K in keyof T]-?: NonNullable<T[K]> extends TextValue ? K : never;
}[keyof T];

/**
 * `T` with every text field required, except `Skipped`: fields of a component
 * the app never renders, each named next to the object with the reason.
 */
export type AppFilledLabels<T, Skipped extends LabelTextKeys<T> = never> = T &
  Required<Pick<T, Exclude<LabelTextKeys<T>, Skipped>>>;
