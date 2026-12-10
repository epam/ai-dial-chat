import type { MetadataField } from './metadata-field';

/** The control a `FormFieldSkeleton` stands in for; it sets the height of the control placeholder. */
export enum FormFieldSkeletonControl {
  /** A single-line kit `Input`, 40px high. */
  Input = 'input',
  /** A kit `Textarea` at its 120px minimum height. */
  Textarea = 'textarea',
  /** A markdown editor filled by `MARKDOWN_EDITOR_FILL_HEIGHT_CLASS_NAME`: the height `useAvailableHeightCap` measured, or `70vh` before it has. */
  Editor = 'editor',
}

/** Props of `FormFieldSkeleton`. */
export interface FormFieldSkeletonProps {
  /** The control the field holds. Defaults to `FormFieldSkeletonControl.Input`. */
  control?: FormFieldSkeletonControl;
  /** Draws a bar for the field label above the control. Defaults to `true`. */
  hasLabel?: boolean;
  /** Layout classes for the field root, e.g. a flex basis inside a row. */
  className?: string;
}

/** Props of `MetadataFormSkeleton`. */
export interface MetadataFormSkeletonProps {
  /** Fields to draw, in `MetadataForm`'s fixed order; pass the list `MetadataForm` renders. Defaults to every field. */
  fields?: readonly MetadataField[];
  /**
   * Whether to draw the Locales row when `fields` includes it. Pass `false`
   * when the host offers no additional locales (an empty
   * `availableLocaleOptions`): `MetadataForm` then renders no Locales control
   * for an entity without saved locales, and the fields would move up when
   * the skeleton gives way to them. Defaults to `true`.
   */
  hasLocales?: boolean;
}

/** Props of `FormControlSkeletonFallback`. */
export interface FormControlSkeletonFallbackProps {
  /** The control whose chunk is loading. Defaults to `FormFieldSkeletonControl.Editor`. */
  control?: FormFieldSkeletonControl;
  /** Announced once the skeleton is drawn, e.g. `'Loading prompt editor'`. Defaults to `'Loading editor'`. */
  loadingLabel?: string;
  /** Layout classes for the skeleton root. */
  className?: string;
}
