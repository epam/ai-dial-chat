/*
 * Theme token validation and palette composition. App-owned on purpose: the
 * values come from the theme catalog today and from an embedding host's
 * appearance overrides later (S6), and both are host integration data that no
 * library should interpret.
 */

/** Token names: lowercase kebab-case, written without the `--` prefix. */
export const THEME_TOKEN_NAME_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;

/*
 * The server's colour-value allowlist (`THEME_COLOR_VALUE_PATTERN` in
 * `apps/chat-api`). It always applies, so a value never breaks out of its
 * declaration whatever the engine answers.
 */
const COLOR_VALUE_PATTERN = /^[#A-Za-z0-9 ,.%()/+-]{1,128}$/;
/*
 * Functions that are not colours. `var()`, `env()` and `attr()` make any
 * value "valid at parse time", so `CSS.supports('color', …)` accepts them
 * whatever they wrap; `url()` would fetch a resource.
 */
const FORBIDDEN_COLOR_VALUE = /\b(?:url|var|env|attr)\(/i;

/* Warn once per source and token, so a re-render never repeats a warning. */
const reportedTokens = new Set<string>();

const isColorValue = (value: unknown): value is string => {
  if (
    typeof value !== 'string' ||
    !COLOR_VALUE_PATTERN.test(value) ||
    FORBIDDEN_COLOR_VALUE.test(value)
  ) {
    return false;
  }
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function') {
    return CSS.supports('color', value);
  }
  return true;
};

const reportDropped = (source: string, token: string): void => {
  const key = `${source}\u0000${token}`;
  if (reportedTokens.has(key)) return;
  reportedTokens.add(key);
  console.warn(`Skipped invalid theme token "${token}" of "${source}"`);
};

/**
 * Returns only the tokens whose name is a lowercase kebab-case token name and
 * whose value the browser accepts as a CSS colour. Each dropped token is
 * reported once with its source and name, never its value.
 *
 * @param colors - token name → value, as a theme or override supplies it
 * @param source - a label for warnings, such as the theme ID
 */
export const validateThemeColors = (
  colors: Readonly<Record<string, unknown>> | undefined,
  source: string,
): Record<string, string> => {
  const valid: Record<string, string> = {};
  if (!colors) return valid;
  for (const [token, value] of Object.entries(colors)) {
    if (THEME_TOKEN_NAME_PATTERN.test(token) && isColorValue(value)) {
      valid[token] = value;
    } else {
      reportDropped(source, token);
    }
  }
  return valid;
};

/**
 * Composes the palette `<html>` gets: the base theme's valid colours with the
 * theme's own valid colours on top, so a sparse custom theme still paints
 * every token its scheme's base declares.
 */
export const composeThemePalette = (
  base: { id: string; colors?: Readonly<Record<string, unknown>> } | undefined,
  theme: { id: string; colors?: Readonly<Record<string, unknown>> } | undefined,
): Record<string, string> | undefined => {
  if (!theme) return undefined;
  return {
    ...(base ? validateThemeColors(base.colors, base.id) : {}),
    ...validateThemeColors(theme.colors, theme.id),
  };
};

/** Clears the once-per-token warning memory; for tests. */
export const resetThemeTokenWarnings = (): void => {
  reportedTokens.clear();
};
