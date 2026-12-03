import { SetMetadata } from '@nestjs/common';
import { FeatureKey } from './feature-key.enum';

export const FORBIDDEN_FEATURE_KEYS_METADATA = 'forbidden_feature_keys';

/**
 * Refuses a handler (or every handler of a controller) with 403 while any of
 * the listed features is enabled for the caller — the inverse of
 * `RequireFeature`, for endpoints of a mode that another feature replaces.
 */
export const ForbidFeature = (key: FeatureKey, ...others: FeatureKey[]) =>
  SetMetadata(FORBIDDEN_FEATURE_KEYS_METADATA, [key, ...others]);
