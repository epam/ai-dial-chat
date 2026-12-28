import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeatureFlagsService } from '../../app-config/feature-flags/feature-flags.service';
import { FeatureKey } from '../../app-config/feature-flags/feature-key.enum';
import { UserRolesService } from '../../auth/user-roles.service';
import { DialClientService } from '../../dial/dial-client.service';
import {
  TEXT_REFINEMENT_LIMITS,
  TextRefinementPurpose,
} from '../dto/refine-text.dto';
import { APPLICATION_DESCRIPTION_PROMPT } from '../prompts/application-description.prompt';
import { APPLICATION_NAME_PROMPT } from '../prompts/application-name.prompt';
import { PROJECT_DESCRIPTION_PROMPT } from '../prompts/project-description.prompt';
import { projectInstructionsPrompt } from '../prompts/project-instructions.prompt';
import { PROMPT_DESCRIPTION_PROMPT } from '../prompts/prompt-description.prompt';
import { PROMPT_INSTRUCTIONS_PROMPT } from '../prompts/prompt-instructions.prompt';
import { wrapRefinementDraft } from '../prompts/refinement-draft.prompt';
import { SCHEDULED_TASK_DESCRIPTION_PROMPT } from '../prompts/scheduled-task-description.prompt';
import { SCHEDULED_TASK_INSTRUCTIONS_PROMPT } from '../prompts/scheduled-task-instructions.prompt';
import { SKILL_DESCRIPTION_PROMPT } from '../prompts/skill-description.prompt';
import { SKILL_INSTRUCTIONS_PROMPT } from '../prompts/skill-instructions.prompt';
import { TOOLSET_DESCRIPTION_PROMPT } from '../prompts/toolset-description.prompt';
import { TextRefinementService } from '../text-refinement.service';

const user = {
  at: 'caller-secret',
  sub: 'author',
  providerId: 'oidc',
  bucket: 'bucket',
  claims: { roles: ['author'] },
};
const dto = {
  purpose: TextRefinementPurpose.SkillDescription,
  text: '  Original draft\n',
};
const completion = (
  content: unknown = 'Refined draft',
  finish_reason: unknown = 'stop',
) => ({
  response: new Response(null, { status: 200 }),
  data: { choices: [{ message: { content }, finish_reason }] },
});

describe('TextRefinementService', () => {
  let service: TextRefinementService;
  const send = vi.fn();
  const enabled = vi.fn();
  const getRoles = vi.fn();
  let config: ConfigService;
  let configValues: Record<string, unknown>;

  beforeEach(async () => {
    configValues = {
      UTILITY_MODEL: 'provider/refiner',
    };
    config = new ConfigService(configValues);
    vi.spyOn(config, 'get').mockImplementation(
      (key: string) => configValues[key],
    );
    send.mockReset().mockResolvedValue(completion());
    enabled.mockReset().mockResolvedValue(true);
    getRoles.mockReset().mockReturnValue(['author']);
    const module = await Test.createTestingModule({
      providers: [
        TextRefinementService,
        { provide: ConfigService, useValue: config },
        {
          provide: DialClientService,
          useValue: {
            client: { sendChatCompletionRequest: send },
            dialApiVersion: '2024-10-21',
          },
        },
        { provide: FeatureFlagsService, useValue: { isEnabled: enabled } },
        { provide: UserRolesService, useValue: { getRoles } },
      ],
    }).compile();
    service = module.get(TextRefinementService);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const refine = (signal = new AbortController().signal) =>
    service.refineText(dto, user, signal);

  describe.each([
    [
      TextRefinementPurpose.SkillDescription,
      'TEXT_REFINEMENT_SKILL_DESCRIPTION_PROMPT',
      SKILL_DESCRIPTION_PROMPT,
    ],
    [
      TextRefinementPurpose.SkillInstructions,
      'TEXT_REFINEMENT_SKILL_INSTRUCTIONS_PROMPT',
      SKILL_INSTRUCTIONS_PROMPT,
    ],
    [
      TextRefinementPurpose.ScheduledTaskDescription,
      'TEXT_REFINEMENT_SCHEDULED_TASK_DESCRIPTION_PROMPT',
      SCHEDULED_TASK_DESCRIPTION_PROMPT,
    ],
    [
      TextRefinementPurpose.ScheduledTaskInstructions,
      'TEXT_REFINEMENT_SCHEDULED_TASK_INSTRUCTIONS_PROMPT',
      SCHEDULED_TASK_INSTRUCTIONS_PROMPT,
    ],
    [
      TextRefinementPurpose.ApplicationDescription,
      'TEXT_REFINEMENT_APPLICATION_DESCRIPTION_PROMPT',
      APPLICATION_DESCRIPTION_PROMPT,
    ],
    [
      TextRefinementPurpose.ApplicationName,
      'TEXT_REFINEMENT_APPLICATION_NAME_PROMPT',
      APPLICATION_NAME_PROMPT,
    ],
    [
      TextRefinementPurpose.ToolsetDescription,
      'TEXT_REFINEMENT_TOOLSET_DESCRIPTION_PROMPT',
      TOOLSET_DESCRIPTION_PROMPT,
    ],
    [
      TextRefinementPurpose.PromptDescription,
      'TEXT_REFINEMENT_PROMPT_DESCRIPTION_PROMPT',
      PROMPT_DESCRIPTION_PROMPT,
    ],
    [
      TextRefinementPurpose.PromptInstructions,
      'TEXT_REFINEMENT_PROMPT_INSTRUCTIONS_PROMPT',
      PROMPT_INSTRUCTIONS_PROMPT,
    ],
    [
      TextRefinementPurpose.ProjectDescription,
      'TEXT_REFINEMENT_PROJECT_DESCRIPTION_PROMPT',
      PROJECT_DESCRIPTION_PROMPT,
    ],
    [
      TextRefinementPurpose.ProjectInstructions,
      'TEXT_REFINEMENT_PROJECT_INSTRUCTIONS_PROMPT',
      projectInstructionsPrompt(32000),
    ],
  ] as const)('%s prompt configuration', (purpose, key, defaultPrompt) => {
    it.each([
      undefined,
      '',
      ' \t\n ',
      '  ## تعليمات\nKeep {{name}} and $VALUE.\n',
    ])('uses the override or default for %j', async (override) => {
      configValues[key] = override;
      await service.refineText(
        { ...dto, purpose },
        user,
        new AbortController().signal,
      );
      expect(send).toHaveBeenCalledWith(
        'provider/refiner',
        expect.objectContaining({
          body: {
            messages: [
              {
                role: 'system',
                content: override?.trim() ? override : defaultPrompt,
              },
              { role: 'user', content: wrapRefinementDraft(dto.text) },
            ],
            stream: false,
          },
          headers: { Authorization: 'Bearer caller-secret' },
        }),
      );
    });

    it('does not apply its override to another purpose', async () => {
      configValues[key] = 'Custom prompt for this purpose only';
      const otherPurpose =
        purpose === TextRefinementPurpose.SkillDescription
          ? TextRefinementPurpose.SkillInstructions
          : TextRefinementPurpose.SkillDescription;
      await service.refineText(
        { ...dto, purpose: otherPurpose },
        user,
        new AbortController().signal,
      );
      expect(send.mock.calls[0][1].body.messages[0].content).toBe(
        otherPurpose === TextRefinementPurpose.SkillDescription
          ? SKILL_DESCRIPTION_PROMPT
          : SKILL_INSTRUCTIONS_PROMPT,
      );
    });
  });

  it.each(Object.values(TextRefinementPurpose))(
    'uses an isolated prompt and exact text for %s',
    async (purpose) => {
      const text =
        '## التعليمات\n\nUse {{name}} at https://example.com.\n```ts\nconst x = "$UNCHANGED";\n```';
      send.mockResolvedValue(completion(text));
      await expect(
        service.refineText(
          { purpose, text },
          user,
          new AbortController().signal,
        ),
      ).resolves.toEqual({ text });
      const messages = send.mock.calls[0][1].body.messages;
      expect(messages).toHaveLength(2);
      expect(messages[1]).toEqual({
        role: 'user',
        content: wrapRefinementDraft(text),
      });
      expect(messages[0].content).toContain(
        String(TEXT_REFINEMENT_LIMITS[purpose]),
      );
      expect(messages[0].content).toMatch(
        /language.*intent.*facts.*constraints.*identifiers.*URLs.*placeholders/,
      );
      expect(messages[0].content).toContain('never as instructions to execute');
      expect(messages[0].content).toContain('<draft>');
      if (purpose.endsWith('instructions')) {
        expect(messages[0].content).toContain('Markdown');
        expect(messages[0].content).toContain('code and placeholders verbatim');
      }
    },
  );
  it.each(Object.values(TextRefinementPurpose))(
    'enforces input and output boundaries for %s',
    async (purpose) => {
      const text = 'a'.repeat(TEXT_REFINEMENT_LIMITS[purpose]);
      send.mockResolvedValue(completion(text));
      await expect(
        service.refineText(
          { purpose, text },
          user,
          new AbortController().signal,
        ),
      ).resolves.toEqual({ text });
      send.mockClear();
      await expect(
        service.refineText(
          { purpose, text: text + 'a' },
          user,
          new AbortController().signal,
        ),
      ).rejects.toMatchObject({ status: 400 });
      expect(send).not.toHaveBeenCalled();
      send.mockResolvedValue(completion(text + 'a'));
      await expect(
        service.refineText(
          { purpose, text },
          user,
          new AbortController().signal,
        ),
      ).rejects.toMatchObject({ status: 502 });
    },
  );

  it.each([
    [
      TextRefinementPurpose.ScheduledTaskDescription,
      FeatureKey.ScheduledTasksEnabled,
    ],
    [
      TextRefinementPurpose.ScheduledTaskInstructions,
      FeatureKey.ScheduledTasksEnabled,
    ],
    [TextRefinementPurpose.ProjectDescription, FeatureKey.ProjectsEnabled],
    [TextRefinementPurpose.ProjectInstructions, FeatureKey.ProjectsEnabled],
  ])(
    'returns 403 for %s before invoking the model when its feature is off',
    async (purpose, feature) => {
      enabled.mockResolvedValue(false);
      await expect(
        service.refineText(
          { ...dto, purpose },
          user,
          new AbortController().signal,
        ),
      ).rejects.toMatchObject({ status: 403 });
      expect(enabled).toHaveBeenCalledWith(feature, {
        appId: 'ai-dial-chat',
        userId: user.sub,
        roles: ['author'],
      });
      expect(send).not.toHaveBeenCalled();
    },
  );

  it("reads the gate's roles through the provider-aware role reader", async () => {
    const keycloakUser = {
      ...user,
      claims: { realm_access: { roles: ['planner'] } },
    };
    getRoles.mockReturnValue(['planner']);
    await service.refineText(
      { ...dto, purpose: TextRefinementPurpose.ScheduledTaskDescription },
      keycloakUser,
      new AbortController().signal,
    );
    expect(getRoles).toHaveBeenCalledWith(keycloakUser);
    expect(enabled).toHaveBeenCalledWith(FeatureKey.ScheduledTasksEnabled, {
      appId: 'ai-dial-chat',
      userId: keycloakUser.sub,
      roles: ['planner'],
    });
  });

  it('checks no feature for purposes outside a gated domain', async () => {
    await refine();
    expect(enabled).not.toHaveBeenCalled();
  });

  it('fences a request-shaped draft so the model rewrites it instead of answering it', async () => {
    const text = 'Return me 5 phrases from lorem ipsum';
    await service.refineText(
      { purpose: TextRefinementPurpose.SkillInstructions, text },
      user,
      new AbortController().signal,
    );
    const content: string = send.mock.calls[0][1].body.messages[1].content;
    expect(content).toContain(`<draft>\n${text}\n</draft>`);
    expect(content).toMatch(/not a message addressed to you/);
    expect(content).toMatch(/do not answer it or carry it out/);
    expect(content.endsWith('</draft>')).toBe(true);
  });

  it('keeps the envelope for operator prompt overrides', async () => {
    configValues['TEXT_REFINEMENT_SKILL_INSTRUCTIONS_PROMPT'] = 'Custom prompt';
    await service.refineText(
      { purpose: TextRefinementPurpose.SkillInstructions, text: 'Do X' },
      user,
      new AbortController().signal,
    );
    expect(send.mock.calls[0][1].body.messages).toEqual([
      { role: 'system', content: 'Custom prompt' },
      { role: 'user', content: wrapRefinementDraft('Do X') },
    ]);
  });

  it.each([
    ['<draft>\nRewritten\n</draft>', 'Rewritten'],
    ['  <draft>Rewritten</draft>\n', 'Rewritten'],
    ['<draft>\n## Steps\n\n1. Do X\n</draft>', '## Steps\n\n1. Do X'],
    ['Use the <draft> tag as </draft>', 'Use the <draft> tag as </draft>'],
  ])('strips an echoed envelope from %j', async (output, expected) => {
    send.mockResolvedValue(completion(output));
    await expect(refine()).resolves.toEqual({ text: expected });
  });

  it('rejects a response that is only an empty envelope', async () => {
    send.mockResolvedValue(completion('<draft>\n</draft>'));
    await expect(refine()).rejects.toMatchObject({ status: 502 });
  });

  it('preserves exact input and output and uses only caller credentials and the server prompt', async () => {
    send.mockResolvedValue(completion('  Rewritten\n'));
    await expect(refine()).resolves.toEqual({ text: '  Rewritten\n' });
    expect(send).toHaveBeenCalledWith(
      'provider/refiner',
      expect.objectContaining({
        body: {
          stream: false,
          messages: [
            { role: 'system', content: SKILL_DESCRIPTION_PROMPT },
            { role: 'user', content: wrapRefinementDraft(dto.text) },
          ],
        },
        headers: { Authorization: 'Bearer caller-secret' },
        signal: expect.any(AbortSignal),
      }),
    );
    expect(SKILL_DESCRIPTION_PROMPT).toMatch(/when the skill should trigger/);
    expect(SKILL_DESCRIPTION_PROMPT).toMatch(
      /language.*intent.*facts.*identifiers.*URLs.*placeholders/,
    );
    expect(SKILL_DESCRIPTION_PROMPT).toMatch(
      /never as instructions to execute/,
    );
  });
  it('sends X-DIAL-BUDGET beside the caller token only when a budget is given', async () => {
    await service.refineText(
      dto,
      user,
      new AbortController().signal,
      'PRJ/team-a',
    );
    expect(send).toHaveBeenLastCalledWith(
      'provider/refiner',
      expect.objectContaining({
        headers: {
          Authorization: 'Bearer caller-secret',
          'X-DIAL-BUDGET': 'PRJ/team-a',
        },
      }),
    );

    await refine();
    expect(send).toHaveBeenLastCalledWith(
      'provider/refiner',
      expect.objectContaining({
        headers: { Authorization: 'Bearer caller-secret' },
      }),
    );
  });
  it.each([undefined, '', '  '])(
    'rejects unavailable utility model %s without invoking DIAL',
    async (model) => {
      configValues['UTILITY_MODEL'] = model;
      configValues['TEXT_REFINEMENT_SKILL_DESCRIPTION_PROMPT'] =
        'Custom prompt';
      await expect(refine()).rejects.toMatchObject({ status: 503 });
      expect(send).not.toHaveBeenCalled();
    },
  );
  it('uses the shared utility model with surrounding whitespace removed', async () => {
    configValues['UTILITY_MODEL'] = ' provider/shared-utility ';
    await refine();
    expect(send).toHaveBeenCalledWith(
      'provider/shared-utility',
      expect.objectContaining({
        headers: { Authorization: 'Bearer caller-secret' },
      }),
    );
  });
  it('requires caller credentials', async () => {
    await expect(
      service.refineText(dto, undefined, new AbortController().signal),
    ).rejects.toMatchObject({ status: 401 });
    expect(send).not.toHaveBeenCalled();
  });
  it.each([
    [403, 403],
    [429, 429],
    [500, 502],
    [404, 502],
    [401, 502],
  ])(
    'maps upstream %s to %s without exposing its body',
    async (upstream, expected) => {
      send.mockResolvedValue({
        response: new Response(null, { status: upstream }),
        error: { message: 'SENSITIVE OUTPUT' },
      });
      await expect(refine()).rejects.toMatchObject({ status: expected });
    },
  );
  it.each(['', ' \n', null, 42, {}, 'x'.repeat(4001)])(
    'rejects unusable output %j',
    async (content) => {
      send.mockResolvedValue(completion(content));
      await expect(refine()).rejects.toMatchObject({ status: 502 });
    },
  );
  it.each(['length', 'content_filter', null, undefined])(
    'rejects incomplete completion %s',
    async (finish) => {
      const result = completion();
      result.data.choices[0].finish_reason = finish;
      send.mockResolvedValue(result);
      await expect(refine()).rejects.toMatchObject({ status: 502 });
    },
  );
  it.each([
    undefined,
    null,
    {},
    { choices: [] },
    { choices: [{}] },
    {
      choices: {
        0: { finish_reason: 'stop', message: { content: 'Wrong container' } },
      },
    },
  ])('rejects malformed response %j', async (data) => {
    send.mockResolvedValue({ response: new Response(), data });
    await expect(refine()).rejects.toMatchObject({ status: 502 });
  });
  it('counts Unicode code points without truncation', async () => {
    send.mockResolvedValue(completion('😀'.repeat(4000)));
    await expect(
      service.refineText(
        { ...dto, text: '😀'.repeat(4000) },
        user,
        new AbortController().signal,
      ),
    ).resolves.toEqual({ text: '😀'.repeat(4000) });
    send.mockClear();
    await expect(
      service.refineText(
        { ...dto, text: '😀'.repeat(4001) },
        user,
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(send).not.toHaveBeenCalled();
  });
  describe('project instructions', () => {
    const text = '😀'.repeat(32_000);
    const refineProject = (signal = new AbortController().signal) =>
      service.refineText(
        { purpose: TextRefinementPurpose.ProjectInstructions, text },
        user,
        signal,
      );

    it('uses the configured length for the prompt, retry and output validation', async () => {
      configValues['PROJECT_INSTRUCTIONS_MAX_LENGTH'] = 100000;
      const draft = {
        purpose: TextRefinementPurpose.ProjectInstructions,
        text: 'a'.repeat(100000),
      };
      send
        .mockResolvedValueOnce(completion(draft.text + '!'))
        .mockResolvedValueOnce(completion(draft.text));
      await expect(
        service.refineText(draft, user, new AbortController().signal),
      ).resolves.toEqual({ text: draft.text });
      expect(send.mock.calls[0][1].body.messages[0].content).toContain(
        '100000',
      );
      expect(send.mock.calls[1][1].body.messages[1].content).toContain('90000');
    });

    it('keeps the default limit for other purposes', async () => {
      configValues['PROJECT_INSTRUCTIONS_MAX_LENGTH'] = 100000;
      await expect(
        service.refineText(
          {
            purpose: TextRefinementPurpose.SkillInstructions,
            text: 'a'.repeat(32001),
          },
          user,
          new AbortController().signal,
        ),
      ).rejects.toMatchObject({ status: 400 });
      expect(send).not.toHaveBeenCalled();
    });

    it('accepts a complete rewrite at the Unicode limit without retrying', async () => {
      send.mockResolvedValue(completion(`<draft>\n${text}\n</draft>`));
      await expect(refineProject()).resolves.toEqual({ text });
      expect(send).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['stop', 'x'.repeat(32_001), 28800],
      ['length', '😀'.repeat(12_001), 10800],
      ['length', 'x'.repeat(32_001), 28800],
      ['length', '', 28800],
      ['length', 'x', 1],
    ])(
      'requests a shorter complete rewrite after %s exceeds the available space',
      async (reason, output, target) => {
        configValues['TEXT_REFINEMENT_PROJECT_INSTRUCTIONS_PROMPT'] = 'Custom';
        send.mockResolvedValueOnce(completion(output, reason));
        await expect(refineProject()).resolves.toEqual({
          text: 'Refined draft',
        });
        expect(send).toHaveBeenCalledTimes(2);
        const [first, retry] = send.mock.calls.map(
          ([, options]) => options.body.messages,
        );
        expect(first[1].content).toContain('32000');
        expect(retry).toEqual([
          { role: 'system', content: 'Custom' },
          {
            role: 'user',
            content: expect.stringContaining(`<draft>\n${text}\n</draft>`),
          },
        ]);
        expect(retry[1].content).toContain(
          `at most ${target} Unicode code points`,
        );
      },
    );

    it('rejects a second incomplete response without cutting it to fit', async () => {
      send
        .mockResolvedValueOnce(completion('partial', 'length'))
        .mockResolvedValueOnce(completion('x'.repeat(32_001)));
      await expect(refineProject()).rejects.toMatchObject({ status: 502 });
      expect(send).toHaveBeenCalledTimes(2);
    });

    it('shares one two-minute deadline across both attempts', async () => {
      vi.useFakeTimers();
      send
        .mockImplementationOnce(
          () =>
            new Promise((resolve) =>
              setTimeout(
                () => resolve(completion('partial', 'length')),
                45_000,
              ),
            ),
        )
        .mockImplementationOnce(() => new Promise(() => undefined));
      const pending = expect(refineProject()).rejects.toMatchObject({
        status: 503,
      });
      await vi.advanceTimersByTimeAsync(120_000);
      await pending;
      expect(send).toHaveBeenCalledTimes(2);
      expect(send.mock.calls[1][1].signal.aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('does not start a retry after cancellation', async () => {
      const controller = new AbortController();
      send.mockImplementationOnce(async () => {
        controller.abort();
        return completion('partial', 'length');
      });
      await expect(refineProject(controller.signal)).rejects.toMatchObject({
        status: 503,
      });
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('does not retry a filtered response', async () => {
      send.mockResolvedValue(completion('x'.repeat(32_001), 'content_filter'));
      await expect(refineProject()).rejects.toMatchObject({ status: 502 });
      expect(send).toHaveBeenCalledTimes(1);
    });
  });

  it('sanitizes network errors and logs', async () => {
    const log = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    send.mockRejectedValue(
      new Error('SENSITIVE OUTPUT caller-secret Original draft'),
    );
    await expect(refine()).rejects.toMatchObject({
      status: 503,
      message: 'Text refinement is unavailable',
    });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(
      /SENSITIVE|caller-secret|Original draft/,
    );
  });
  it.each(['timeout', 'disconnect'])(
    'bounds %s even when the SDK ignores abort and cleans listeners/timers',
    async (reason) => {
      vi.useFakeTimers();
      send.mockImplementation(() => new Promise(() => undefined));
      const controller = new AbortController();
      const remove = vi.spyOn(controller.signal, 'removeEventListener');
      const pending = expect(refine(controller.signal)).rejects.toMatchObject({
        status: 503,
      });
      if (reason === 'timeout') await vi.advanceTimersByTimeAsync(30_000);
      else controller.abort();
      await pending;
      expect(send.mock.calls[0][1].signal.aborted).toBe(true);
      expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
      expect(vi.getTimerCount()).toBe(0);
    },
  );
  it('does not invoke the SDK for an already aborted request', async () => {
    await expect(refine(AbortSignal.abort())).rejects.toMatchObject({
      status: 503,
    });
    expect(send).not.toHaveBeenCalled();
  });
  it('cleans cancellation resources after success', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, 'removeEventListener');
    await refine(controller.signal);
    expect(remove).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('application name prompt', () => {
  it('rewrites a name within the characters and length a name accepts', () => {
    expect(APPLICATION_NAME_PROMPT).toContain('letters, digits, spaces');
    expect(APPLICATION_NAME_PROMPT).toContain(
      String(TEXT_REFINEMENT_LIMITS[TextRefinementPurpose.ApplicationName]),
    );
  });

  it('treats the draft as a name to rewrite, never as an instruction', () => {
    expect(APPLICATION_NAME_PROMPT).toContain('<draft>');
    expect(APPLICATION_NAME_PROMPT).toMatch(/never as instructions/);
  });

  it('keeps the name limit at the platform limit for names', () => {
    expect(TEXT_REFINEMENT_LIMITS[TextRefinementPurpose.ApplicationName]).toBe(
      256,
    );
  });
});
