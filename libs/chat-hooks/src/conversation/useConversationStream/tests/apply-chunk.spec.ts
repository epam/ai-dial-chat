import { MessageRole, StageStatus } from '@epam/ai-dial-chat-shared';
import type { Message, Stage, StreamChunk } from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import { applyChunkToMessages, mergeStages } from '../apply-chunk';

const makeAssistantMessage = (overrides?: Partial<Message>): Message => ({
  role: MessageRole.Assistant,
  content: '',
  timestamp: '2024-01-01T00:00:00.000Z',
  ...overrides,
});

const makeChunk = (
  content: string,
  partial?: Partial<StreamChunk['choices'][0]['delta']>,
): StreamChunk => ({
  id: 'chunk-id',
  object: 'chat.completion.chunk',
  choices: [
    {
      delta: { content, ...partial },
      finish_reason: null,
      index: 0,
    },
  ],
});

describe('applyChunkToMessages', () => {
  it('returns null when chunk carries no actionable data', () => {
    const messages = [makeAssistantMessage()];
    const chunk = makeChunk('');
    expect(applyChunkToMessages(messages, 0, chunk)).toBeNull();
  });

  it('appends text content to the target message', () => {
    const messages = [makeAssistantMessage({ content: 'Hello' })];
    const result = applyChunkToMessages(messages, 0, makeChunk(' world'));
    expect(result?.[0].content).toBe('Hello world');
  });

  it('does not modify messages at other indexes', () => {
    const messages = [
      makeAssistantMessage({ content: 'A' }),
      makeAssistantMessage({ content: 'B' }),
    ];
    const result = applyChunkToMessages(messages, 0, makeChunk(' plus'));
    expect(result?.[0].content).toBe('A plus');
    expect(result?.[1].content).toBe('B');
  });

  it('overwrites custom_content.state (last wins) rather than merging it', () => {
    const messages = [
      makeAssistantMessage({ custom_content: { state: { step: 1 } } }),
    ];
    const chunk = makeChunk('', { custom_content: { state: { step: 2 } } });
    const result = applyChunkToMessages(messages, 0, chunk);
    expect(result?.[0].custom_content?.state).toEqual({ step: 2 });
  });

  it('replaces custom_fields.configuration (last wins) and keeps other custom_fields keys', () => {
    const messages = [
      makeAssistantMessage({
        custom_fields: {
          annotations: [{ index: 0 }],
          configuration: { deep_research: true },
        },
      }),
    ];
    const chunk = makeChunk('', {
      custom_fields: { configuration: { deep_research: false } },
    });
    const result = applyChunkToMessages(messages, 0, chunk);
    expect(result?.[0].custom_fields?.configuration).toEqual({
      deep_research: false,
    });
    /* annotations stored on the message survive a configuration-only delta. */
    expect(result?.[0].custom_fields?.annotations).toEqual([{ index: 0 }]);
  });

  it('treats a configuration-only chunk as actionable (does not return null)', () => {
    const messages = [makeAssistantMessage()];
    const chunk = makeChunk('', {
      custom_fields: { configuration: { deep_research: true } },
    });
    const result = applyChunkToMessages(messages, 0, chunk);
    expect(result).not.toBeNull();
    expect(result?.[0].custom_fields?.configuration).toEqual({
      deep_research: true,
    });
  });
});

describe('applyChunkToMessages — stage merging', () => {
  it('adds a new stage when none exists', () => {
    const messages = [makeAssistantMessage()];
    const chunk = makeChunk('', {
      custom_content: {
        stages: [{ index: 0, name: 'Stage', status: null }],
      },
    });
    const result = applyChunkToMessages(messages, 0, chunk);
    expect(result?.[0].custom_content?.stages).toHaveLength(1);
    expect(result?.[0].custom_content?.stages?.[0].name).toBe('Stage');
  });

  it('normalizes a null name on the first chunk for a new stage (DIAL Core "stage opened" signal)', () => {
    const messages = [makeAssistantMessage()];
    const chunk = makeChunk('', {
      custom_content: {
        stages: [{ index: 0, name: null, status: null }] as never,
      },
    });
    const result = applyChunkToMessages(messages, 0, chunk);
    expect(result?.[0].custom_content?.stages?.[0].name).toBe('');
  });

  it('concatenates stage name across chunks', () => {
    const messages = [
      makeAssistantMessage({
        custom_content: {
          stages: [{ index: 0, name: 'Stage', status: null }],
        },
      }),
    ];
    const chunk = makeChunk('', {
      custom_content: {
        stages: [{ index: 0, name: ' B', status: null }],
      },
    });
    const result = applyChunkToMessages(messages, 0, chunk);
    expect(result?.[0].custom_content?.stages?.[0].name).toBe('Stage B');
  });

  it('updates stage status without losing attachments', () => {
    const messages = [
      makeAssistantMessage({
        custom_content: {
          stages: [
            {
              index: 0,
              name: 'Lookup',
              status: null,
              attachments: [
                {
                  index: 0,
                  type: 'text/markdown',
                  title: '[1] Result',
                  data: 'Markdown content',
                },
              ],
            },
          ],
        },
      }),
    ];
    const chunk = makeChunk('', {
      custom_content: {
        stages: [{ index: 0, name: '', status: StageStatus.Completed }],
      },
    });
    const result = applyChunkToMessages(messages, 0, chunk);
    const stage = result?.[0].custom_content?.stages?.[0];
    expect(stage?.status).toBe(StageStatus.Completed);
    expect(stage?.attachments).toHaveLength(1);
    expect(stage?.attachments?.[0].data).toBe('Markdown content');
  });

  it('concatenates stage attachment data across chunks', () => {
    const messages = [
      makeAssistantMessage({
        custom_content: {
          stages: [
            {
              index: 0,
              name: 'Lookup',
              status: null,
              attachments: [
                {
                  index: 0,
                  type: 'text/markdown',
                  title: '[1] ',
                  data: 'Part one ',
                },
              ],
            },
          ],
        },
      }),
    ];
    const chunk = makeChunk('', {
      custom_content: {
        stages: [
          {
            index: 0,
            name: '',
            status: StageStatus.Completed,
            attachments: [
              {
                index: 0,
                type: 'text/markdown',
                title: 'Result',
                data: 'part two',
              },
            ],
          },
        ],
      },
    });
    const result = applyChunkToMessages(messages, 0, chunk);
    const att = result?.[0].custom_content?.stages?.[0].attachments?.[0];
    expect(att?.title).toBe('[1] Result');
    expect(att?.data).toBe('Part one part two');
  });

  it('preserves existing attachment data when incoming attachment has no data', () => {
    const messages = [
      makeAssistantMessage({
        custom_content: {
          stages: [
            {
              index: 0,
              name: 'Lookup',
              status: null,
              attachments: [
                {
                  index: 0,
                  type: 'text/markdown',
                  title: 'Result',
                  data: 'Full markdown',
                },
              ],
            },
          ],
        },
      }),
    ];
    const chunk = makeChunk('', {
      custom_content: {
        stages: [
          {
            index: 0,
            name: '',
            status: StageStatus.Completed,
            attachments: [{ index: 0, type: 'text/markdown', title: '' }],
          },
        ],
      },
    });
    const result = applyChunkToMessages(messages, 0, chunk);
    const att = result?.[0].custom_content?.stages?.[0].attachments?.[0];
    expect(att?.data).toBe('Full markdown');
  });

  it('does not merge two html_tag annotations that both lack an index', () => {
    const messages = [makeAssistantMessage()];
    const chunk = makeChunk('', {
      custom_fields: {
        annotations: [
          {
            target: { selector: { type: 'html_tag', tag: 'cit', id: 'e1' } },
            body: {
              title: 'doc.pdf',
              quote: 'first',
              source: { type: 'attachment', url: 'files/doc.pdf' },
            },
          },
          {
            target: { selector: { type: 'html_tag', tag: 'cit', id: 'e2' } },
            body: {
              title: 'doc.pdf',
              quote: 'second',
              source: { type: 'attachment', url: 'files/doc.pdf' },
            },
          },
        ],
      },
    });
    const result = applyChunkToMessages(messages, 0, chunk);
    const annotations = result?.[0].custom_content?.annotations;
    expect(annotations).toHaveLength(2);
    expect(annotations?.map((a) => a.target?.selector)).toEqual([
      { type: 'html_tag', tag: 'cit', id: 'e1' },
      { type: 'html_tag', tag: 'cit', id: 'e2' },
    ]);
  });

  it('merges a later chunk for the same cit id, concatenating the quote', () => {
    const messages = [
      makeAssistantMessage({
        custom_content: {
          annotations: [
            {
              target: { selector: { type: 'html_tag', tag: 'cit', id: 'e1' } },
              body: {
                quote: 'Patient meets',
                source: {
                  type: 'attachment',
                  attachment: { type: 'application/pdf', url: 'files/doc.pdf' },
                },
              },
            },
          ],
        },
      }),
    ];
    const chunk = makeChunk('', {
      custom_content: {
        annotations: [
          {
            target: { selector: { type: 'html_tag', tag: 'cit', id: 'e1' } },
            body: { quote: ' ALL criteria' },
          },
        ],
      },
    });
    const result = applyChunkToMessages(messages, 0, chunk);
    const annotations = result?.[0].custom_content?.annotations;
    expect(annotations).toHaveLength(1);
    expect(annotations?.[0].body?.quote).toBe('Patient meets ALL criteria');
  });

  it('still merges index-based annotations by index (regression)', () => {
    const messages = [
      makeAssistantMessage({
        custom_content: {
          annotations: [{ index: 0, body: { quote: 'Q3 rev' } }],
        },
      }),
    ];
    const chunk = makeChunk('', {
      custom_content: {
        annotations: [{ index: 0, body: { quote: 'enue was 1B$' } }],
      },
    });
    const result = applyChunkToMessages(messages, 0, chunk);
    const annotations = result?.[0].custom_content?.annotations;
    expect(annotations).toHaveLength(1);
    expect(annotations?.[0].body?.quote).toBe('Q3 revenue was 1B$');
  });

  it('appends new attachments with a different index', () => {
    const messages = [
      makeAssistantMessage({
        custom_content: {
          stages: [
            {
              index: 0,
              name: 'Lookup',
              status: null,
              attachments: [
                { index: 0, type: 'text/plain', title: 'First', data: 'A' },
              ],
            },
          ],
        },
      }),
    ];
    const chunk = makeChunk('', {
      custom_content: {
        stages: [
          {
            index: 0,
            name: '',
            status: StageStatus.Completed,
            attachments: [
              { index: 1, type: 'text/plain', title: 'Second', data: 'B' },
            ],
          },
        ],
      },
    });
    const result = applyChunkToMessages(messages, 0, chunk);
    const atts = result?.[0].custom_content?.stages?.[0].attachments;
    expect(atts).toHaveLength(2);
    expect(atts?.[0].data).toBe('A');
    expect(atts?.[1].data).toBe('B');
  });
});

describe('mergeStages', () => {
  it('concatenates name and content for the same index', () => {
    const result = mergeStages(
      [{ index: 0, name: 'Look', status: null, content: 'par' }],
      [{ index: 0, name: 'up', status: null, content: 'tial' }],
    );
    expect(result).toEqual([
      { index: 0, name: 'Lookup', status: null, content: 'partial' },
    ]);
  });

  it('appends a stage carrying an index that is not accumulated yet', () => {
    const result = mergeStages(
      [{ index: 0, name: 'First', status: StageStatus.Completed }],
      [{ index: 1, name: 'Second', status: null }],
    );
    expect(result.map((stage) => stage.index)).toEqual([0, 1]);
  });

  it("normalizes a new stage's null name to an empty string", () => {
    const result = mergeStages([], [
      { index: 0, name: null, status: null },
    ] as never);
    expect(result[0].name).toBe('');
  });

  it('settles status and tag from the incoming delta', () => {
    const result = mergeStages(
      [{ index: 0, name: 'Lookup', status: null }],
      [{ index: 0, name: '', status: StageStatus.Failed, tag: 'MCP' }],
    );
    expect(result[0].status).toBe(StageStatus.Failed);
    expect(result[0].tag).toBe('MCP');
  });

  it('merges stage attachments by index and keeps existing ones when the delta has none', () => {
    const merged = mergeStages(
      [
        {
          index: 0,
          name: 'Lookup',
          status: null,
          attachments: [{ index: 0, title: 're', data: 'AA' }],
        },
      ],
      [
        {
          index: 0,
          name: '',
          status: null,
          attachments: [
            { index: 0, title: 'port.pdf', data: 'BB' },
            { index: 1, title: 'extra.txt' },
          ],
        },
      ],
    );
    expect(merged[0].attachments).toEqual([
      { index: 0, title: 'report.pdf', data: 'AABB' },
      { index: 1, title: 'extra.txt' },
    ]);

    const untouched = mergeStages(merged, [
      { index: 0, name: '', status: StageStatus.Completed },
    ]);
    expect(untouched[0].attachments).toEqual(merged[0].attachments);
  });

  it('does not mutate its inputs', () => {
    const existing: Stage[] = [{ index: 0, name: 'Lookup', status: null }];
    const incoming: Stage[] = [
      { index: 0, name: ' terms', status: StageStatus.Completed },
    ];
    mergeStages(existing, incoming);
    expect(existing).toEqual([{ index: 0, name: 'Lookup', status: null }]);
    expect(incoming).toEqual([
      { index: 0, name: ' terms', status: StageStatus.Completed },
    ]);
  });
});

describe('applyChunkToMessages — nested stage parents', () => {
  /* Real deltas omit every field they do not update, including `status`. */
  const applyStageDeltas = (deltas: Record<string, unknown>[][]): Stage[] =>
    deltas.reduce<Message[]>(
      (messages, stages) =>
        applyChunkToMessages(
          messages,
          0,
          makeChunk('', { custom_content: { stages: stages as never } }),
        ) ?? messages,
      [makeAssistantMessage()],
    )[0].custom_content?.stages ?? [];

  it('keeps a parent sent only on the opening delta through later content, attachment and status deltas', () => {
    const stages = applyStageDeltas([
      [{ index: 0, name: 'Plan', status: null }],
      [{ index: 1, name: 'Search', status: null, parent_stage_index: 0 }],
      [{ index: 1, content: 'found' }],
      [{ index: 1, attachments: [{ index: 0, title: 'a.pdf' }] }],
      [{ index: 1, status: StageStatus.Completed }],
    ]);

    expect(stages[1]).toEqual({
      index: 1,
      name: 'Search',
      status: StageStatus.Completed,
      parent_stage_index: 0,
      content: 'found',
      attachments: [{ index: 0, title: 'a.pdf' }],
    });
    expect(stages[0].status).toBeNull();
  });

  it('keeps sparse interleaved children attached to their parent', () => {
    const stages = applyStageDeltas([
      [{ index: 4, name: 'Plan', status: null }],
      [
        { index: 7, name: 'A', status: null, parent_stage_index: 4 },
        { index: 9, name: 'B', status: null, parent_stage_index: 4 },
      ],
      [
        { index: 7, content: 'a' },
        { index: 9, content: 'b' },
      ],
      [],
      [
        { index: 9, status: StageStatus.Failed },
        { index: 7, content: 'a' },
      ],
    ]);

    expect(
      stages.map(({ index, parent_stage_index, content, status }) => ({
        index,
        parent_stage_index,
        content,
        status,
      })),
    ).toEqual([
      {
        index: 4,
        parent_stage_index: undefined,
        content: undefined,
        status: null,
      },
      { index: 7, parent_stage_index: 4, content: 'aa', status: null },
      {
        index: 9,
        parent_stage_index: 4,
        content: 'b',
        status: StageStatus.Failed,
      },
    ]);
  });

  it('settles the parent and the child independently', () => {
    const stages = applyStageDeltas([
      [{ index: 0, name: 'Plan', status: null }],
      [{ index: 1, name: 'Search', status: null, parent_stage_index: 0 }],
      [{ index: 0, status: StageStatus.Completed }],
    ]);

    expect(stages[0].status).toBe(StageStatus.Completed);
    expect(stages[1].status).toBeNull();
    expect(stages[1].parent_stage_index).toBe(0);
  });

  it('adds no parent metadata to a legacy flat stream', () => {
    const stages = applyStageDeltas([
      [{ index: 0, name: 'Plan', status: null }],
      [{ index: 1, name: 'Search', status: null }],
      [{ index: 1, status: StageStatus.Completed }],
    ]);

    expect(stages.some((stage) => 'parent_stage_index' in stage)).toBe(false);
  });
});
