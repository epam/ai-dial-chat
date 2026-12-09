import { sanitizeToolName, type McpAppToolRef } from '@epam/ai-dial-mcp-apps';

/*
 * TEMPORARY: replace once DIAL Core reports which deployment's tool a call
 * belongs to. Assumes a quick app that also declares `features.mcp` (archived
 * design `2026-09-30-mcp-apps-support`, D9) records its own tools in
 * `custom_content.state` as `<display name>_<tool>`, so the calls never equal
 * the tool's real name. Delete this file and its `useMemo` in `useMcpAppTools`
 * to remove the rule.
 */

/**
 * Returns the distinct names of a display name: the string itself, or each
 * distinct value of a localized map.
 * @param displayName - a display name, or a map of locale to name
 */
export const getDisplayNames = (
  displayName: string | Record<string, string> | undefined,
): string[] => {
  if (displayName == null) return [];
  const names =
    typeof displayName === 'string'
      ? [displayName]
      : Object.values(displayName);
  return [...new Set(names.filter((name) => name !== ''))];
};

/**
 * Returns a copy of each direct ref named `sanitizeToolName('<display name>_<tool>')`,
 * one per distinct display name. A name is skipped when the alias equals the
 * ref's own name or when a known toolset has the same sanitized display name.
 * @param refs - the application's direct refs, named by the tools' real names
 * @param displayNames - distinct display names of the application
 * @param toolsetDisplayNames - display names of the toolsets the host knows
 */
export const buildSelfPrefixedQuickAppRefs = (
  refs: McpAppToolRef[],
  displayNames: string[],
  toolsetDisplayNames: string[],
): McpAppToolRef[] => {
  const toolsetNames = new Set(toolsetDisplayNames.map(sanitizeToolName));
  const prefixes = displayNames.filter(
    (name) => !toolsetNames.has(sanitizeToolName(name)),
  );
  const aliases = new Map<string, McpAppToolRef>();
  for (const name of prefixes) {
    for (const ref of refs) {
      const toolName = sanitizeToolName(`${name}_${ref.mcpToolName}`);
      if (
        toolName === ref.toolName ||
        aliases.has(`${ref.toolsetId}|${toolName}`)
      )
        continue;
      aliases.set(`${ref.toolsetId}|${toolName}`, { ...ref, toolName });
    }
  }
  return [...aliases.values()];
};
