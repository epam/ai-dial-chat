import { randomBytes } from 'crypto';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { validateManagedRuntimeEnvironment } from '../app-config/managed-runtime/managed-runtime.settings';
import { ManagedConfigMode } from '../app-config/managed-runtime/managed-runtime.types';
import { buildProviderConfigs } from '../auth/providers/provider-builders';
import { PROJECT_MANIFEST_MAX_BYTES } from '../projects/constants/project-context.constants';
import { parseAuthSignInDisabled } from './env/auth.env';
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

const isAuthSignInDisabled = (config: Record<string, unknown>): boolean =>
  parseAuthSignInDisabled(config['AUTH_SIGN_IN_DISABLED']) === true;

/* Parsed like ServerEnv.PORT, so `PORT=' 5100 '` gives `localhost:5100`. */
const placeholderPort = (raw: unknown): number => {
  const port = parseInt(String(raw), 10);
  return Number.isNaN(port) ? 5000 : port;
};

/*
 * `.invalid` never resolves (RFC 6761), so a Core call made without a real
 * DIAL_CORE_URL fails at once instead of reaching some other host.
 */
export const AUTH_SIGN_IN_DISABLED_DIAL_CORE_URL = 'http://dial-core.invalid';

/*
 * AUTH_SIGN_IN_DISABLED: placeholders for the variables only sign-in and DIAL Core
 * need. The session secret is random per process: nothing is signed in, so
 * there is no session to keep across restarts. A value the operator set wins.
 */
const withAuthSignInDisabledDefaults = (
  config: Record<string, unknown>,
): Record<string, unknown> => {
  if (!isAuthSignInDisabled(config)) return config;
  const port = placeholderPort(config['PORT']);
  const defaults: Record<string, string> = {
    AUTH_SESSION_SECRET: randomBytes(32).toString('hex'),
    AUTH_CALLBACK_BASE_URL: `http://localhost:${port}`,
    DIAL_CORE_URL: AUTH_SIGN_IN_DISABLED_DIAL_CORE_URL,
  };
  const result = { ...config };
  for (const [key, value] of Object.entries(defaults)) {
    if (isBlank(result[key])) result[key] = value;
  }
  return result;
};

/*
 * AUTH_ANONYMOUS_ENABLED and AUTH_HEADER_TOKEN_ENABLED count an empty value
 * (`AUTH_HEADER_TOKEN_ENABLED=`, as Helm renders an unset value) as `true`, so
 * the error says so rather than naming a flag the operator believes is off.
 */
const signInFlagLabel = (
  rawConfig: Record<string, unknown>,
  key: string,
): string =>
  rawConfig[key] === '' ? `${key} (empty, which turns it on)` : key;

const listSignInMethods = (
  config: EnvironmentVariables,
  rawConfig: Record<string, unknown>,
): string[] => [
  ...buildProviderConfigs(config).map(
    (provider) => `the ${provider.id} identity provider`,
  ),
  ...(config.AUTH_ANONYMOUS_ENABLED
    ? [signInFlagLabel(rawConfig, 'AUTH_ANONYMOUS_ENABLED')]
    : []),
  ...(config.AUTH_HEADER_TOKEN_ENABLED
    ? [signInFlagLabel(rawConfig, 'AUTH_HEADER_TOKEN_ENABLED')]
    : []),
];

export const validate = (rawConfig: Record<string, unknown>) => {
  const config = withCallbackBaseUrlFallback(
    withCallbackBaseUrlFallback(
      withAuthSignInDisabledDefaults(rawConfig),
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

  if (validatedConfig.AUTH_SIGN_IN_DISABLED) {
    const signInMethods = listSignInMethods(validatedConfig, rawConfig);
    if (signInMethods.length > 0) {
      throw new Error(
        `Environment validation failed:\nAUTH_SIGN_IN_DISABLED cannot be combined with ${signInMethods.join(', ')}`,
      );
    }
    /* Managed config reads from DIAL Core; the placeholder URL never answers. */
    if (
      validatedConfig.MANAGED_CONFIG_MODE != null &&
      validatedConfig.MANAGED_CONFIG_MODE !== ManagedConfigMode.Off &&
      isBlank(rawConfig['DIAL_CORE_URL'])
    ) {
      throw new Error(
        'Environment validation failed:\nDIAL_CORE_URL must be set when AUTH_SIGN_IN_DISABLED is true and MANAGED_CONFIG_MODE is not off',
      );
    }
    console.warn(
      '[Config] AUTH_SIGN_IN_DISABLED is on: sign-in is off and only public routes can succeed',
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

  /*
   * Presence comes from the raw input, before class initializers and the
   * callback-URL fallbacks above, so a typed default is never explicit.
   */
  return attachExplicitEnvironment(
    validatedConfig,
    collectExplicitEnvironment(rawConfig),
  );
};
