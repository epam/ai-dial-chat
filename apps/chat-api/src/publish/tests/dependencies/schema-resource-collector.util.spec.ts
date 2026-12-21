import { describe, expect, it } from 'vitest';
import {
  collectSchemaResources,
  replaceSchemaResources,
} from '../../dependencies/schema-resource-collector.util';

/* A trimmed copy of the quick app schema's shape: discriminated unions behind `$ref`, `dial:resource` and `dial:file` markers. */
const SCHEMA = {
  $defs: {
    DialPromptSkillConfig: {
      properties: {
        type: { const: 'dial-prompt', type: 'string' },
        url: { 'dial:resource': true, type: 'string' },
      },
    },
    DialSkillConfig: {
      properties: {
        type: { const: 'dial-skill', type: 'string' },
        url: { 'dial:resource': true, type: 'string' },
      },
    },
    DialAppToolSet: {
      properties: {
        type: { const: 'dial-app', type: 'string' },
        deployment_id: { 'dial:resource': true, type: 'string' },
      },
    },
    DialMCPToolSet: {
      properties: {
        type: { const: 'dial-mcp', type: 'string' },
        deployment_id: { 'dial:resource': true, type: 'string' },
        dial_id: { 'dial:resource': true, type: 'string' },
      },
    },
    RestApiToolSet: {
      properties: {
        type: { const: 'rest-api', type: 'string' },
        url: { type: 'string' },
      },
    },
    FileContextConfig: {
      properties: {
        type: { const: 'file', type: 'string' },
        url: { 'dial:file': true, type: 'string' },
      },
    },
    FolderContextConfig: {
      properties: {
        type: { const: 'folder', type: 'string' },
        url: { 'dial:file': true, type: 'string' },
      },
    },
    DialDeploymentConfig: {
      properties: {
        deployment_id: { 'dial:resource': true, type: 'string' },
      },
    },
  },
  properties: {
    orchestrator: {
      properties: {
        deployment: { $ref: '#/$defs/DialDeploymentConfig' },
      },
    },
    /* Optional list, as the real schema declares it: the array is one level down, in an `anyOf` with null. */
    skills: {
      anyOf: [
        {
          type: 'array',
          items: {
            oneOf: [
              { $ref: '#/$defs/DialPromptSkillConfig' },
              { $ref: '#/$defs/DialSkillConfig' },
            ],
          },
        },
        { type: 'null' },
      ],
    },
    /* Optional marked string. */
    system_prompt_ref: {
      anyOf: [{ 'dial:resource': true, type: 'string' }, { type: 'null' }],
    },
    contexts: {
      items: {
        oneOf: [
          { $ref: '#/$defs/FileContextConfig' },
          { $ref: '#/$defs/FolderContextConfig' },
        ],
      },
    },
    tool_sets: {
      items: {
        oneOf: [
          { $ref: '#/$defs/DialAppToolSet' },
          { $ref: '#/$defs/DialMCPToolSet' },
          { $ref: '#/$defs/RestApiToolSet' },
        ],
      },
    },
  },
};

describe('collectSchemaResources', () => {
  it('collects dial-prompt and dial-skill urls', () => {
    expect(
      collectSchemaResources(SCHEMA, {
        skills: [
          { type: 'dial-prompt', url: 'prompts/b/Greeting' },
          { type: 'dial-skill', url: 'skills/b/Docs' },
        ],
      }),
    ).toEqual(['prompts/b/Greeting', 'skills/b/Docs']);
  });

  it('collects skills declared as an optional list', () => {
    expect(
      collectSchemaResources(SCHEMA, {
        skills: [{ type: 'dial-skill', url: 'skills/b/My skill' }],
      }),
    ).toEqual(['skills/b/My skill']);
  });

  it('collects an optional marked string and ignores it when null', () => {
    expect(
      collectSchemaResources(SCHEMA, { system_prompt_ref: 'prompts/b/P' }),
    ).toEqual(['prompts/b/P']);
    expect(
      collectSchemaResources(SCHEMA, { system_prompt_ref: null, skills: null }),
    ).toEqual([]);
  });

  it('collects the orchestrator deployment and the toolset deployments', () => {
    expect(
      collectSchemaResources(SCHEMA, {
        orchestrator: { deployment: { deployment_id: 'gpt-4o' } },
        tool_sets: [
          { type: 'dial-app', deployment_id: 'applications/b/Calc__1.0.0' },
          { type: 'dial-mcp', deployment_id: 'toolsets/b/Search__1.0.0' },
        ],
      }),
    ).toEqual([
      'gpt-4o',
      'applications/b/Calc__1.0.0',
      'toolsets/b/Search__1.0.0',
    ]);
  });

  it('collects a legacy alias property that is also marked', () => {
    expect(
      collectSchemaResources(SCHEMA, {
        tool_sets: [{ type: 'dial-mcp', dial_id: 'toolsets/b/Legacy__1.0.0' }],
      }),
    ).toEqual(['toolsets/b/Legacy__1.0.0']);
  });

  it('ignores a dial:file context by default, so publishing leaves it to DIAL Core', () => {
    expect(
      collectSchemaResources(SCHEMA, {
        contexts: [
          { type: 'file', url: 'files/b/notes.txt' },
          { type: 'folder', url: 'files/b/Docs/' },
        ],
      }),
    ).toEqual([]);
    expect(
      collectSchemaResources(
        SCHEMA,
        { contexts: [{ type: 'file', url: 'files/b/notes.txt' }] },
        { includeDialFile: false },
      ),
    ).toEqual([]);
  });

  describe('with includeDialFile', () => {
    const SHARE = { includeDialFile: true };

    it('collects the file and the folder of the knowledge base, in the shape of the Quick App 2.0 schema', () => {
      expect(
        collectSchemaResources(
          SCHEMA,
          {
            contexts: [
              {
                url: 'files/bucket-1/uploads/docs/a%20b.pdf',
                type: 'file',
              },
              { url: 'files/bucket-1/uploads/docs/', type: 'folder' },
            ],
          },
          SHARE,
        ),
      ).toEqual([
        'files/bucket-1/uploads/docs/a%20b.pdf',
        'files/bucket-1/uploads/docs/',
      ]);
    });

    it('still collects the dial:resource values, in schema order with the files', () => {
      expect(
        collectSchemaResources(
          SCHEMA,
          {
            skills: [{ type: 'dial-skill', url: 'skills/b/Docs' }],
            contexts: [{ type: 'file', url: 'files/b/notes.txt' }],
          },
          SHARE,
        ),
      ).toEqual(['skills/b/Docs', 'files/b/notes.txt']);
    });

    it('ignores an unmarked url and an empty context list', () => {
      expect(
        collectSchemaResources(
          SCHEMA,
          {
            contexts: [],
            tool_sets: [{ type: 'rest-api', url: 'https://example.com/api' }],
          },
          SHARE,
        ),
      ).toEqual([]);
    });
  });

  it('ignores an entry whose type matches no branch', () => {
    expect(
      collectSchemaResources(SCHEMA, {
        tool_sets: [{ type: 'unknown', deployment_id: 'applications/b/X' }],
      }),
    ).toEqual([]);
  });

  it('ignores an entry of a kind that holds no resource property', () => {
    expect(
      collectSchemaResources(SCHEMA, {
        tool_sets: [{ type: 'rest-api', url: 'https://example.com' }],
      }),
    ).toEqual([]);
  });

  it('ignores an empty string, a missing value and a non-object value', () => {
    expect(
      collectSchemaResources(SCHEMA, {
        skills: [{ type: 'dial-prompt', url: '' }],
      }),
    ).toEqual([]);
    expect(collectSchemaResources(SCHEMA, undefined)).toEqual([]);
    expect(collectSchemaResources(SCHEMA, 'text')).toEqual([]);
  });

  it('stops on a schema whose branches refer to themselves', () => {
    const recursive = {
      $defs: { Loop: { oneOf: [{ $ref: '#/$defs/Loop' }] } },
      $ref: '#/$defs/Loop',
    };
    expect(collectSchemaResources(recursive, { a: 1 })).toEqual([]);
  });
});

describe('replaceSchemaResources', () => {
  const SKILL_TARGET = 'skills/public/Org/.App__1.0.0.deps/b/Docs%20helper';
  const replacements = new Map([
    ['skills/b/Docs%20helper', SKILL_TARGET],
    ['prompts/b/Greeting', 'prompts/public/Org/.App__1.0.0.deps/b/Greeting'],
    [
      'applications/b/Calc__1.0.0',
      'applications/public/Org/.App__1.0.0.deps/b/Calc__1.0.0',
    ],
  ]);

  it('replaces values reached through $ref, oneOf and arrays', () => {
    const value = {
      skills: [
        { type: 'dial-skill', url: 'skills/b/Docs%20helper' },
        { type: 'dial-prompt', url: 'prompts/b/Greeting' },
      ],
      tool_sets: [
        { type: 'dial-app', deployment_id: 'applications/b/Calc__1.0.0' },
      ],
    };

    expect(replaceSchemaResources(SCHEMA, value, replacements)).toEqual({
      skills: [
        { type: 'dial-skill', url: SKILL_TARGET },
        {
          type: 'dial-prompt',
          url: 'prompts/public/Org/.App__1.0.0.deps/b/Greeting',
        },
      ],
      tool_sets: [
        {
          type: 'dial-app',
          deployment_id:
            'applications/public/Org/.App__1.0.0.deps/b/Calc__1.0.0',
        },
      ],
    });
  });

  it('replaces an optional marked string', () => {
    expect(
      replaceSchemaResources(
        SCHEMA,
        { system_prompt_ref: 'prompts/b/Greeting' },
        replacements,
      ),
    ).toEqual({
      system_prompt_ref: 'prompts/public/Org/.App__1.0.0.deps/b/Greeting',
    });
  });

  it('matches a value carrying a fragment, a query or the legacy metadata prefix', () => {
    const result = replaceSchemaResources(
      SCHEMA,
      {
        skills: [
          { type: 'dial-prompt', url: 'prompts/b/Greeting#v2' },
          { type: 'dial-prompt', url: 'prompts/b/Greeting?x=1' },
          { type: 'dial-skill', url: 'metadata/skills/b/Docs helper' },
        ],
      },
      replacements,
    ) as { skills: { url: string }[] };

    expect(result.skills.map((skill) => skill.url)).toEqual([
      'prompts/public/Org/.App__1.0.0.deps/b/Greeting',
      'prompts/public/Org/.App__1.0.0.deps/b/Greeting',
      SKILL_TARGET,
    ]);
  });

  it('leaves unmarked values, unrelated strings and dial:file values alone', () => {
    const value = {
      skills: [{ type: 'dial-skill', url: 'skills/b/Other' }],
      contexts: [{ type: 'file', url: 'files/b/prompts/b/Greeting' }],
      tool_sets: [{ type: 'rest-api', url: 'prompts/b/Greeting' }],
      note: 'prompts/b/Greeting',
    };

    expect(replaceSchemaResources(SCHEMA, value, replacements)).toEqual(value);
  });

  it('never mutates its input and shares untouched branches', () => {
    const untouched = { type: 'rest-api', url: 'https://x' };
    const value = {
      skills: [{ type: 'dial-skill', url: 'skills/b/Docs%20helper' }],
      tool_sets: [untouched],
    };
    const snapshot = structuredClone(value);

    const result = replaceSchemaResources(SCHEMA, value, replacements) as {
      tool_sets: unknown[];
    };

    expect(value).toEqual(snapshot);
    expect(result.tool_sets[0]).toBe(untouched);
  });

  it('returns the same value when nothing matches', () => {
    const value = { skills: [{ type: 'dial-skill', url: 'skills/b/Other' }] };

    expect(replaceSchemaResources(SCHEMA, value, replacements)).toBe(value);
  });

  it('follows allOf and additionalProperties', () => {
    const schema = {
      allOf: [
        {
          properties: {
            extra: {
              additionalProperties: { 'dial:resource': true, type: 'string' },
            },
          },
        },
      ],
    };
    const value = { extra: { a: 'prompts/b/Greeting', b: 'keep' } };

    expect(collectSchemaResources(schema, value)).toEqual([
      'prompts/b/Greeting',
      'keep',
    ]);
    expect(replaceSchemaResources(schema, value, replacements)).toEqual({
      extra: {
        a: 'prompts/public/Org/.App__1.0.0.deps/b/Greeting',
        b: 'keep',
      },
    });
  });

  it('replaces exactly what collectSchemaResources collects', () => {
    const value = {
      orchestrator: {
        deployment: { deployment_id: 'applications/b/Calc__1.0.0' },
      },
      skills: [
        { type: 'dial-skill', url: 'skills/b/Docs%20helper' },
        { type: 'dial-prompt', url: 'prompts/b/Greeting' },
      ],
      system_prompt_ref: 'prompts/b/Greeting',
      tool_sets: [{ type: 'dial-mcp', deployment_id: 'toolsets/b/S__1' }],
    };
    const collected = collectSchemaResources(SCHEMA, value);
    const all = new Map(
      collected.map((resource) => [resource, `T/${resource}`]),
    );

    const replaced = replaceSchemaResources(SCHEMA, value, all);

    expect(collectSchemaResources(SCHEMA, replaced)).toEqual(
      collected.map((resource) => `T/${resource}`),
    );
  });
});
