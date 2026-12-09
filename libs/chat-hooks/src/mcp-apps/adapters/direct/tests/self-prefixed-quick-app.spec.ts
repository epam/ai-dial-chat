import {
  McpAppToolDiscovery,
  McpDeploymentKind,
  type McpAppToolRef,
} from '@epam/ai-dial-mcp-apps';
import { describe, expect, it } from 'vitest';
import {
  buildSelfPrefixedQuickAppRefs,
  getDisplayNames,
} from '../self-prefixed-quick-app';

const plainRef: McpAppToolRef = {
  toolsetId: 'applications/example/explorer',
  resourceUri: 'ui://widget/1',
  toolName: 'search_items',
  mcpToolName: 'search_items',
  kind: McpDeploymentKind.Application,
  discovery: McpAppToolDiscovery.Direct,
  requiredArguments: ['query'],
};

const build = (
  displayName: string | Record<string, string> | undefined,
  toolsetDisplayNames: string[] = [],
) =>
  buildSelfPrefixedQuickAppRefs(
    [plainRef],
    getDisplayNames(displayName),
    toolsetDisplayNames,
  );

const names = (refs: McpAppToolRef[]) => refs.map((ref) => ref.toolName);

describe('getDisplayNames', () => {
  it('returns the string, or the distinct values of a localized map', () => {
    expect(getDisplayNames('Cloud Explorer')).toEqual(['Cloud Explorer']);
    expect(
      getDisplayNames({ en: 'Cloud Explorer', de: 'Cloud Explorer', fr: 'X' }),
    ).toEqual(['Cloud Explorer', 'X']);
    expect(getDisplayNames(undefined)).toEqual([]);
  });
});

describe('buildSelfPrefixedQuickAppRefs', () => {
  it('builds a prefixed copy that still calls the real tool name', () => {
    expect(build('Cloud Explorer')).toEqual([
      { ...plainRef, toolName: 'Cloud_Explorer_search_items' },
    ]);
  });

  it('builds one ref per distinct localized name, without duplicates', () => {
    expect(
      names(
        build({
          en: 'Cloud Explorer',
          fr: 'Explorateur',
          de: 'Cloud Explorer',
        }),
      ),
    ).toEqual(['Cloud_Explorer_search_items', 'Explorateur_search_items']);
  });

  it('builds one ref for names that sanitize to the same prefix', () => {
    expect(
      names(build({ en: 'Cloud Explorer', fr: 'Cloud  Explorer' })),
    ).toEqual(['Cloud_Explorer_search_items']);
  });

  it('builds nothing when a known toolset has the same sanitized name', () => {
    expect(build('Cloud Explorer', ['Cloud Explorer'])).toEqual([]);
  });

  it('builds nothing when the alias equals the plain tool name', () => {
    expect(
      buildSelfPrefixedQuickAppRefs(
        [{ ...plainRef, toolName: 'Cloud_Explorer_search_items' }],
        ['Cloud Explorer'],
        [],
      ),
    ).toEqual([]);
  });

  it('builds nothing without a display name', () => {
    expect(build(undefined)).toEqual([]);
  });
});
