import { randomBytes } from 'crypto';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { validateManagedRuntimeEnvironment } from '../app-config/managed-runtime/managed-runtime.settings';
import { buildProviderConfigs } from '../auth/providers/provider-builders';
import { PROJECT_MANIFEST_MAX_BYTES } from '../projects/constants/project-context.constants';
import { EnvironmentVariables } from './environment.config';
import {
  attachExplicitEnvironment,
  collectExplicitEnvironment,
} from './explicit-environment';

/*
 * Falls back a config key to AUTH_CALLBACK_BASE_URL when it is unset or
 * empty. Done here, on the raw plain object, rather than via a class-level
 * `@Transform` on the target fields: class-transformer only invokes a
 * property's `@Transform` when that key is present in the source object, so
 * it cannot supply a default sourced from a sibling field for a key that is
 * absent entirely (see AUTH_POST_LOGOUT_REDIRECT_URI / CORS_ORIGIN in
 * environment.config.ts, whose defaults derive from AUTH_CALLBACK_BASE_URL).
 */
const withCallbackBaseUrlFallback = (
  config: Record<string, unknown>,
  key: string,
): Record<string, unknown> => {
  const raw = config[key];
  if (raw != null && raw !== '') return config;
  return { ...config, [key]: config['AUTH_CALLBACK_BASE_URL'] };
};

const isBlank = (value: unknown): boolean =>
  value == null || String(value).trim() === '';

/*
 * Matches the AUTH_DISABLED transform in auth.env.ts: only `true` turns it on.
 * Any other non-boolean value is rejected there by `@IsBoolean`.
 */
const isAuthDisabled = (config: Record<string, unknown>): boolean => {
  const raw = config['AUTH_DISABLED'];
  if (typeof raw === 'boolean') return raw;
  return typeof raw === 'string' && raw.trim().toLowerCase() === 'true';
};

/*
 * `.invalid` never resolves (RFC 6761), so a Core call made without a real
 * DIAL_CORE_URL fails at once instead of reaching some other host.
 */
export const AUTH_DISABLED_DIAL_CORE_URL = 'http://dial-core.invalid';

/*
 * AUTH_DISABLED: placeholders for the variables only sign-in and DIAL Core
 * need. The session secret is random per process: nothing is signed in, so
 * there is no session to keep across restarts. A value the operator set wins.
 */
const withAuthDisabledDefaults = (
  config: Record<string, unknown>,
): Record<string, unknown> => {
  if (!isAuthDisabled(config)) return config;
  const port = isBlank(config['PORT']) ? '5000' : String(config['PORT']);
  const defaults: Record<string, string> = {
    AUTH_SESSION_SECRET: randomBytes(32).toString('hex'),
    AUTH_CALLBACK_BASE_URL: `http://localhost:${port}`,
    DIAL_CORE_URL: AUTH_DISABLED_DIAL_CORE_URL,
  };
  const result = { ...config };
  for (const [key, value] of Object.entries(defaults)) {
    if (isBlank(result[key])) result[key] = value;
  }
  return result;
};

const listSignInMethods = (config: EnvironmentVariables): string[] => [
  ...buildProviderConfigs(config).map(
    (provider) => `the ${provider.id} identity provider`,
  ),
  ...(config.AUTH_ANONYMOUS_ENABLED ? ['AUTH_ANONYMOUS_ENABLED'] : []),
  ...(config.AUTH_HEADER_TOKEN_ENABLED ? ['AUTH_HEADER_TOKEN_ENABLED'] : []),
];

export const validate = (rawConfig: Record<string, unknown>) => {
  const config = withCallbackBaseUrlFallback(
    withCallbackBaseUrlFallback(
      withAuthDisabledDefaults(rawConfig),
      'CORS_ORIGIN',
    ),
    'AUTH_POST_LOGOUT_REDIRECT_URI',
  );

  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(
      `Environment validation failed:\n${errors
        .map((error) => Object.values(error.constraints || {}).join(', '))
        .join('\n')}`,
    );
  }

  if (validatedConfig.AUTH_DISABLED) {
    const signInMethods = listSignInMethods(validatedConfig);
    if (signInMethods.length > 0) {
      throw new Error(
        `Environment validation failed:\nAUTH_DISABLED cannot be combined with ${signInMethods.join(', ')}`,
      );
    }
    console.warn(
      '[Config] AUTH_DISABLED is on: sign-in is off and only public routes can succeed',
    );
  }

  if (
    validatedConfig.AUTH_ANONYMOUS_ENABLED &&
    !validatedConfig.DIAL_API_KEY?.trim()
  ) {
    throw new Error(
      'Environment validation failed:\nDIAL_API_KEY must be set when AUTH_ANONYMOUS_ENABLED is true',
    );
  }

  const projectFileMaxBytes = validatedConfig.PROJECT_CONTEXT_FILE_MAX_BYTES;
  const projectTotalMaxBytes = validatedConfig.PROJECT_CONTEXT_TOTAL_MAX_BYTES;
  if (
    projectFileMaxBytes != null &&
    projectTotalMaxBytes != null &&
    projectTotalMaxBytes < projectFileMaxBytes
  ) {
    throw new Error(
      'Environment validation failed:\nPROJECT_CONTEXT_TOTAL_MAX_BYTES must be at least PROJECT_CONTEXT_FILE_MAX_BYTES',
    );
  }
  const archiveMaxBytes = validatedConfig.PROJECT_ARCHIVE_READ_MAX_BYTES;
  const maxContextCapacity = archiveMaxBytes - PROJECT_MANIFEST_MAX_BYTES;
  if (
    projectTotalMaxBytes != null &&
    projectTotalMaxBytes > maxContextCapacity
  ) {
    throw new Error(
      `Environment validation failed:\nPROJECT_CONTEXT_TOTAL_MAX_BYTES must be at most ${maxContextCapacity} (the ${archiveMaxBytes}-byte project read limit minus the ${PROJECT_MANIFEST_MAX_BYTES}-byte PROJECT.md limit)`,
    );
  }

  const managedErrors = validateManagedRuntimeEnvironment(validatedConfig);
  if (managedErrors.length > 0) {
    throw new Error(
      `Environment validation failed:\n${managedErrors.join('\n')}`,
    );
  }

  console.info(
    '[Config] Environment validated. DIAL_CORE_URL=%s',
    validatedConfig.DIAL_CORE_URL,
  );

  /* Presence comes from the raw input, before class initializers and the
   * callback-URL fallbacks above, so a typed default is never explicit. */
  return attachExplicitEnvironment(
    validatedConfig,
    collectExplicitEnvironment(rawConfig),
  );
};
