import type {
  McpAppCanvasContent,
  McpAppDisplayMode,
} from '@epam/ai-dial-attachment-canvas';
import { useMemo } from 'react';
import { ColorScheme } from '../../shared/theme-colors';

type McpUiHostContext = NonNullable<McpAppCanvasContent['hostContext']>;

/* All CSS variable names defined by the MCP UI standard (McpUiStyleVariableKey union). */
const MCP_UI_CSS_VAR_KEYS = [
  '--color-background-primary',
  '--color-background-secondary',
  '--color-background-tertiary',
  '--color-background-inverse',
  '--color-background-ghost',
  '--color-background-info',
  '--color-background-danger',
  '--color-background-success',
  '--color-background-warning',
  '--color-background-disabled',
  '--color-text-primary',
  '--color-text-secondary',
  '--color-text-tertiary',
  '--color-text-inverse',
  '--color-text-ghost',
  '--color-text-info',
  '--color-text-danger',
  '--color-text-success',
  '--color-text-warning',
  '--color-text-disabled',
  '--color-border-primary',
  '--color-border-secondary',
  '--color-border-tertiary',
  '--color-border-inverse',
  '--color-border-ghost',
  '--color-border-info',
  '--color-border-danger',
  '--color-border-success',
  '--color-border-warning',
  '--color-border-disabled',
  '--color-ring-primary',
  '--color-ring-secondary',
  '--color-ring-inverse',
  '--color-ring-info',
  '--color-ring-danger',
  '--color-ring-success',
  '--color-ring-warning',
  '--font-sans',
  '--font-mono',
  '--font-weight-normal',
  '--font-weight-medium',
  '--font-weight-semibold',
  '--font-weight-bold',
  '--font-text-xs-size',
  '--font-text-sm-size',
  '--font-text-md-size',
  '--font-text-lg-size',
  '--font-heading-xs-size',
  '--font-heading-sm-size',
  '--font-heading-md-size',
  '--font-heading-lg-size',
  '--font-heading-xl-size',
  '--font-heading-2xl-size',
  '--font-heading-3xl-size',
  '--font-text-xs-line-height',
  '--font-text-sm-line-height',
  '--font-text-md-line-height',
  '--font-text-lg-line-height',
  '--font-heading-xs-line-height',
  '--font-heading-sm-line-height',
  '--font-heading-md-line-height',
  '--font-heading-lg-line-height',
  '--font-heading-xl-line-height',
  '--font-heading-2xl-line-height',
  '--font-heading-3xl-line-height',
  '--border-radius-xs',
  '--border-radius-sm',
  '--border-radius-md',
  '--border-radius-lg',
  '--border-radius-xl',
  '--border-radius-full',
  '--border-width-regular',
  '--shadow-hairline',
  '--shadow-sm',
  '--shadow-md',
  '--shadow-lg',
] as const;

type McpStyleVariables = NonNullable<
  NonNullable<McpUiHostContext['styles']>['variables']
>;

const readMcpStyleVariables = (): McpStyleVariables => {
  const computed = getComputedStyle(document.documentElement);
  const vars: Record<string, string | undefined> = {};
  for (const key of MCP_UI_CSS_VAR_KEYS) {
    const value = computed.getPropertyValue(key).trim();
    if (value) vars[key] = value;
  }
  return vars as McpStyleVariables;
};

/*
 * Style variables outside the MCP UI standard. `styles.variables` rejects
 * unknown names, so they travel in the `styleExtensions` host-context field.
 * Read from `--mcp-ext-<name>`, sent as `--<name>`.
 */
const MCP_APP_STYLE_EXTENSION_NAMES = [
  'button-radius',
  'button-radius-small',
  'button-primary-gradient-start',
  'button-primary-gradient-end',
  'button-primary-gradient-hover-start',
  'button-primary-gradient-hover-end',
  'button-primary-gradient-active-start',
  'button-primary-gradient-active-end',
  'button-primary-text',
] as const;

/**
 * Reads the style-extension variables from the document root.
 * @returns the variables keyed by their wire name, skipping any that are unset
 */
const readMcpStyleExtensions = (): {
  variables: Record<string, string>;
} => {
  const computed = getComputedStyle(document.documentElement);
  const variables: Record<string, string> = {};
  for (const name of MCP_APP_STYLE_EXTENSION_NAMES) {
    const value = computed.getPropertyValue(`--mcp-ext-${name}`).trim();
    if (value) variables[`--${name}`] = value;
  }
  return { variables };
};

/** Host values `useMcpAppHostContext` needs but cannot read itself — a lib must not import the app's theme/i18n/config context. */
export interface McpAppHostContextParams {
  /** Host's current theme id; only `'dark'` counts as dark, and only when `colorScheme` is unset. */
  theme: string;
  /** Resolved light/dark scheme of the host's theme, used when `mcpAppTheme` is unset. */
  colorScheme?: ColorScheme;
  /** Operator-configured MCP App theme override, if any. */
  mcpAppTheme?: string;
  /** Host's current i18n locale (BCP 47). */
  locale: string;
  /** Operator-configured MCP App user-agent override. Defaults to the browser's own `navigator.userAgent`. */
  mcpAppUserAgent?: string;
  /**
   * Display modes the host can switch an app between via
   * `ui/request-display-mode`. Defaults to `['inline', 'fullscreen']` — the
   * compact inline preview and the full-width canvas.
   */
  availableDisplayModes?: McpAppDisplayMode[];
}

const COLOR_SCHEMES = new Set<string>(Object.values(ColorScheme));

const isColorScheme = (value: string | undefined): value is ColorScheme =>
  value != null && COLOR_SCHEMES.has(value);

/*
 * The MCP UI host context allows only `light` or `dark`. A custom theme id
 * such as `acme-night` must never reach the View, so the host's resolved
 * scheme decides, and a host that passes none falls back to the id rule.
 */
const resolveMcpAppTheme = (
  theme: string,
  colorScheme: ColorScheme | undefined,
  mcpAppTheme: string | undefined,
): ColorScheme => {
  if (isColorScheme(mcpAppTheme)) return mcpAppTheme;
  if (colorScheme) return colorScheme;
  return theme === ColorScheme.Dark ? ColorScheme.Dark : ColorScheme.Light;
};

/**
 * Builds the `McpUiHostContext` delivered to a mounted MCP App during its
 * `ui/initialize` handshake, shared by every place that mounts an app —
 * a full-width attachment canvas (`displayMode: 'fullscreen'`) and a compact
 * inline preview under a message (`displayMode: 'inline'`) — so the app can
 * size/style itself differently for each, and knows (via
 * `availableDisplayModes`) which surfaces it may ask the host to switch to.
 */
export const useMcpAppHostContext = (
  displayMode: 'inline' | 'fullscreen',
  {
    theme,
    colorScheme,
    mcpAppTheme,
    locale,
    mcpAppUserAgent,
    availableDisplayModes,
  }: McpAppHostContextParams,
): McpUiHostContext =>
  useMemo(
    () => ({
      theme: resolveMcpAppTheme(theme, colorScheme, mcpAppTheme),
      locale,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      userAgent: mcpAppUserAgent ?? navigator.userAgent,
      platform: 'web',
      displayMode,
      availableDisplayModes: availableDisplayModes ?? ['inline', 'fullscreen'],
      styles: { variables: readMcpStyleVariables() },
      styleExtensions: readMcpStyleExtensions(),
    }),
    [
      mcpAppTheme,
      theme,
      colorScheme,
      locale,
      mcpAppUserAgent,
      displayMode,
      availableDisplayModes,
    ],
  );
