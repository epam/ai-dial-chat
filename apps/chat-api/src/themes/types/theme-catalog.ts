import type { ThemeCatalogDto } from '../dto/theme-catalog.dto';

/** Why an upstream `config.json` cannot be normalized at all. */
export enum ThemeCatalogNormalizationFailure {
  RootNotObject = 'root-not-object',
  ThemesNotArray = 'themes-not-array',
}

/**
 * Result of normalizing the legacy `config.json` into the canonical catalog.
 * `dropped` lists value-free labels for every entry that was skipped.
 */
export type ThemeCatalogNormalization =
  | { ok: true; catalog: ThemeCatalogDto; dropped: string[] }
  | { ok: false; failure: ThemeCatalogNormalizationFailure };
