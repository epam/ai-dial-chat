import { lazy } from 'react';

/**
 * `PublishAccessRules`, loaded on first render. Most hosts (every deployment
 * with org units) never offer access rules, so the editor and its source
 * picker stay out of the publish panel chunk until a host supplies rules.
 */
export const LazyPublishAccessRules = lazy(async () => {
  const module = await import('./PublishAccessRules');
  return { default: module.PublishAccessRules };
});
