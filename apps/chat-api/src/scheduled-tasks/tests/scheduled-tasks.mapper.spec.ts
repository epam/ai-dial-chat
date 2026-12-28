import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import type { CreateScheduledTaskBodyDto } from '../dto/create-scheduled-task.dto';
import {
  buildBudgetProperties,
  fromUpstreamRun,
  fromUpstreamSchedule,
  readTaskBudget,
  TaskBudgetStorage,
  toUpstreamSchedulePayload,
  type UpstreamScheduleResponse,
  type UpstreamScheduleRun,
} from '../scheduled-tasks.mapper';

/*
 * Matches DialClientService's DIAL_API_VERSION fallback, so this fixture
 * stays representative of what the mapper actually receives in production.
 */
const DIAL_API_VERSION = '2024-10-21';
const SCHEDULER_SERVICE_ID = 'my-oauth-service';

describe('toUpstreamSchedulePayload', () => {
  describe('with header budget storage', () => {
    const body = {
      displayName: 'Daily',
      model: 'model',
      prompt: 'p',
      trigger: { date: '2026-12-01T09:00:00Z' },
    };
    const write = (budget: string | null) =>
      toUpstreamSchedulePayload(
        body,
        DIAL_API_VERSION,
        SCHEDULER_SERVICE_ID,
        budget,
        { other: 'x' },
        TaskBudgetStorage.Header,
      );

    it('writes the budget only as the header and keeps create_conversation', () => {
      const { properties, metadata } = write('PRJ/team-a');

      expect(properties).not.toHaveProperty('dial');
      expect(properties.create_conversation).toBe(true);
      expect(properties.extra_headers).toEqual({
        'X-DIAL-BUDGET': 'PRJ/team-a',
      });
      expect(metadata).toEqual({ other: 'x' });
    });

    it('writes no header and no dial for no budget', () => {
      const { properties } = write(null);

      expect(properties).not.toHaveProperty('dial');
      expect(properties.extra_headers).toEqual({});
    });
  });

  it('forwards all unique skills in order and reads the full array', () => {
    const payload = toUpstreamSchedulePayload(
      {
        displayName: 'Several skills',
        model: 'model',
        prompt: '',
        trigger: { date: '2026-12-01T09:00:00Z' },
        skillUrls: [
          'skills/public/report',
          'skills/public/my summary',
          'skills/public/report',
        ],
      },
      DIAL_API_VERSION,
      SCHEDULER_SERVICE_ID,
    );
    expect(
      payload.properties.payload.messages[0].custom_content?.skills,
    ).toEqual([
      { url: 'skills/public/report' },
      { url: 'skills/public/my%20summary' },
    ]);
    expect(fromUpstreamSchedule({ id: 'task', ...payload }).skillUrls).toEqual([
      'skills/public/report',
      'skills/public/my%20summary',
    ]);
  });

  it.each([
    'skills/public/my report',
    'skills/public/my%20report',
    'skills/public/\u062a\u0642\u0631\u064a\u0631',
  ])('encodes and reads a message-level skill: %s', (skillUrls) => {
    const payload = toUpstreamSchedulePayload(
      {
        displayName: 'Skill task',
        model: 'model',
        prompt: '',
        skillUrls: [skillUrls],
        trigger: { date: '2026-12-01T09:00:00Z' },
      },
      DIAL_API_VERSION,
      SCHEDULER_SERVICE_ID,
    );
    const expectedUrl = skillUrls
      .split('/')
      .map((part) => encodeURIComponent(decodeURIComponent(part)))
      .join('/');
    expect(payload.properties.payload.messages).toEqual([
      {
        role: 'user',
        content: '',
        custom_content: { skills: [{ url: expectedUrl }] },
      },
    ]);
    expect(payload.properties.payload).not.toHaveProperty('custom_content');
    const mapped = fromUpstreamSchedule({ id: 'task', ...payload });
    expect(mapped).toMatchObject({ prompt: '', skillUrls: [expectedUrl] });
    expect(
      toUpstreamSchedulePayload(
        { ...mapped, model: 'model', prompt: '', trigger: mapped.trigger },
        DIAL_API_VERSION,
        SCHEDULER_SERVICE_ID,
      ).properties.payload,
    ).toEqual(payload.properties.payload);
  });

  it('does not invent a skill for a sparse list row', () => {
    expect(
      fromUpstreamSchedule({
        id: 'task',
        display_name: 'Task',
      } as UpstreamScheduleResponse).skillUrls,
    ).toBeUndefined();
  });
  it('builds the fixed chat_completion body for a date trigger, using the configured service_id', () => {
    const body: CreateScheduledTaskBodyDto = {
      displayName: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'Summarize my inbox',
    };

    const upstream = toUpstreamSchedulePayload(
      body,
      DIAL_API_VERSION,
      SCHEDULER_SERVICE_ID,
    );

    expect(upstream).toEqual({
      display_name: 'Daily summary',
      service_id: SCHEDULER_SERVICE_ID,
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      timezone: 'UTC',
      properties: {
        target_type: 'chat_completion',
        api_version: DIAL_API_VERSION,
        create_conversation: true,
        dial: { budget: null },
        extra_headers: {},
        retry: null,
        timeout: null,
        payload: {
          stream: true,
          messages: [{ role: 'user', content: 'Summarize my inbox' }],
          model: 'gpt-4.1-mini-2025-04-14',
        },
      },
    });
    expect(upstream.properties).not.toHaveProperty('url');
  });

  describe('budget in dial, extra_headers and metadata', () => {
    const body: CreateScheduledTaskBodyDto = {
      displayName: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'Summarize my inbox',
    };
    const build = (
      budget?: string | null,
      storedMetadata?: Record<string, unknown> | null,
    ) =>
      toUpstreamSchedulePayload(
        body,
        DIAL_API_VERSION,
        SCHEDULER_SERVICE_ID,
        budget,
        storedMetadata,
      );

    it('writes an explicit budget to dial and to the X-DIAL-BUDGET header', () => {
      const { properties } = build('PRJ/team-a');

      expect(properties.dial).toEqual({
        budget: 'PRJ/team-a',
      });
      expect(properties.create_conversation).toBe(true);
      expect(properties.extra_headers).toEqual({
        'X-DIAL-BUDGET': 'PRJ/team-a',
      });
    });

    it('writes only budget under dial, which the Scheduler refuses to extend', () => {
      const { properties } = build('PRJ/team-a');

      expect(Object.keys(properties.dial ?? {})).toEqual(['budget']);
    });

    it.each([null, undefined])(
      'writes Default (%s) with a null dial budget and no header',
      (budget) => {
        const { properties } = build(budget);

        expect(properties.dial).toEqual({
          budget: null,
        });
        expect(properties.extra_headers).toEqual({});
      },
    );

    it('sends no metadata when none is stored', () => {
      expect(build('PRJ/team-a')).not.toHaveProperty('metadata');
      expect(build('PRJ/team-a', null)).not.toHaveProperty('metadata');
    });

    it('carries the stored metadata over unchanged, with no budget mark', () => {
      expect(build('PRJ/team-a', { other: 'x' }).metadata).toEqual({
        other: 'x',
      });
    });
  });

  describe('buildBudgetProperties', () => {
    it('keeps other stored headers and replaces a budget header of any letter case', () => {
      const { extra_headers } = buildBudgetProperties('PRJ/team-b', undefined, {
        'x-dial-budget': 'PRJ/team-a',
        'X-Trace': '1',
      });

      expect(extra_headers).toEqual({
        'X-Trace': '1',
        'X-DIAL-BUDGET': 'PRJ/team-b',
      });
    });

    it('removes a stored budget header for Default and keeps the others', () => {
      const { extra_headers } = buildBudgetProperties(null, undefined, {
        'X-DIAL-BUDGET': 'PRJ/team-a',
        'X-Trace': '1',
      });

      expect(extra_headers).toEqual({ 'X-Trace': '1' });
    });

    it('keeps the other keys of a stored dial object', () => {
      const { dial } = buildBudgetProperties(
        'PRJ/team-a',
        { budget: 'ORG/personal', retries: 2 },
        undefined,
      );

      expect(dial).toEqual({
        budget: 'PRJ/team-a',
        retries: 2,
      });
    });

    it.each([null, 'text', ['a']])(
      'ignores a stored dial value that is not an object: %j',
      (storedDial) => {
        expect(buildBudgetProperties(null, storedDial).dial).toEqual({
          budget: null,
        });
      },
    );
  });

  describe('readTaskBudget and fromUpstreamSchedule budget', () => {
    const detail = (properties: Record<string, unknown>) => ({
      id: 'sched_1',
      display_name: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      properties,
    });

    it('reads an explicit dial budget', () => {
      const upstream = detail({
        dial: { budget: 'PRJ/team-a' },
        extra_headers: { 'X-DIAL-BUDGET': 'PRJ/team-a' },
      });

      expect(readTaskBudget(upstream)).toBe('PRJ/team-a');
      expect(fromUpstreamSchedule(upstream)).toMatchObject({
        properties: { dial: { budget: 'PRJ/team-a' } },
      });
    });

    it('reads a null dial budget as Default even when a header is stored', () => {
      expect(
        readTaskBudget(
          detail({
            dial: { budget: null },
            extra_headers: { 'X-DIAL-BUDGET': 'PRJ/team-a' },
          }),
        ),
      ).toBeNull();
    });

    it('reads a dial object without a budget key as Default', () => {
      expect(readTaskBudget(detail({ dial: {} }))).toBeNull();
    });

    it.each(['X-DIAL-BUDGET', 'x-dial-budget'])(
      'reads a legacy header stored as %s when dial is absent',
      (name) => {
        expect(
          readTaskBudget(detail({ extra_headers: { [name]: 'ORG/personal' } })),
        ).toBe('ORG/personal');
      },
    );

    it('reads a legacy header when dial is null', () => {
      expect(
        readTaskBudget(
          detail({
            dial: null,
            extra_headers: { 'X-DIAL-BUDGET': 'ORG/personal' },
          }),
        ),
      ).toBe('ORG/personal');
    });

    it('reads Default for a legacy task with neither dial nor a header', () => {
      expect(readTaskBudget(detail({ extra_headers: {} }))).toBeNull();
      expect(readTaskBudget(detail({}))).toBeNull();
    });

    it('omits properties for a list item, which has no properties', () => {
      const task = fromUpstreamSchedule({
        id: 'sched_1',
        display_name: 'Daily summary',
        trigger: { date: '2026-07-24T09:00:00.000Z' },
        trigger_type: 'date',
      });

      expect(task).not.toHaveProperty('properties');
      expect(task).not.toHaveProperty('dial');
    });
  });

  it('builds the fixed body for a cron trigger', () => {
    const body: CreateScheduledTaskBodyDto = {
      displayName: 'Hourly check',
      trigger: { cron: { fields: { minute: '0', hour: '*' } } },
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'Run health check',
    };

    const upstream = toUpstreamSchedulePayload(
      body,
      DIAL_API_VERSION,
      SCHEDULER_SERVICE_ID,
    );

    expect(upstream.trigger).toEqual({
      cron: { fields: { minute: '0', hour: '*' } },
    });
    expect(upstream.properties.payload.stream).toBe(true);
    expect(upstream.properties.create_conversation).toBe(true);
    expect(upstream.properties.extra_headers).toEqual({});
    expect(upstream.properties.retry).toBeNull();
    expect(upstream.properties.timeout).toBeNull();
    expect(upstream.properties).not.toHaveProperty('stream');
    expect(upstream.properties).not.toHaveProperty('url');
  });

  it('rejects a trigger with both date and cron', () => {
    const body: CreateScheduledTaskBodyDto = {
      displayName: 'Bad trigger',
      trigger: {
        date: '2026-07-24T09:00:00.000Z',
        cron: { fields: { minute: '0' } },
      },
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'x',
    };

    expect(() =>
      toUpstreamSchedulePayload(body, DIAL_API_VERSION, SCHEDULER_SERVICE_ID),
    ).toThrow(BadRequestException);
  });

  it('rejects a trigger with neither date nor cron', () => {
    const body: CreateScheduledTaskBodyDto = {
      displayName: 'Bad trigger',
      trigger: {},
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'x',
    };

    expect(() =>
      toUpstreamSchedulePayload(body, DIAL_API_VERSION, SCHEDULER_SERVICE_ID),
    ).toThrow(BadRequestException);
  });

  it('includes a top-level description when provided, never nested under properties', () => {
    const body: CreateScheduledTaskBodyDto = {
      displayName: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'Summarize my inbox',
      description: 'Summarizes unread inbox items every morning',
    };

    const upstream = toUpstreamSchedulePayload(
      body,
      DIAL_API_VERSION,
      SCHEDULER_SERVICE_ID,
    );

    expect(upstream.description).toBe(
      'Summarizes unread inbox items every morning',
    );
    expect(
      (upstream.properties as Record<string, unknown>).description,
    ).toBeUndefined();
  });

  it('includes start_date/end_date in the upstream cron when both are provided', () => {
    const body: CreateScheduledTaskBodyDto = {
      displayName: 'Bounded schedule',
      trigger: {
        cron: {
          fields: { hour: '9', minute: '0' },
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-12-31T23:59:59.999Z',
        },
      },
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'Run health check',
    };

    const upstream = toUpstreamSchedulePayload(
      body,
      DIAL_API_VERSION,
      SCHEDULER_SERVICE_ID,
    );

    expect(upstream.trigger).toEqual({
      cron: {
        fields: { hour: '9', minute: '0' },
        start_date: '2026-08-01T00:00:00.000Z',
        end_date: '2026-12-31T23:59:59.999Z',
      },
    });
  });

  it('omits start_date/end_date from the upstream cron when neither is provided', () => {
    const body: CreateScheduledTaskBodyDto = {
      displayName: 'Unbounded schedule',
      trigger: { cron: { fields: { hour: '9', minute: '0' } } },
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'Run health check',
    };

    const upstream = toUpstreamSchedulePayload(
      body,
      DIAL_API_VERSION,
      SCHEDULER_SERVICE_ID,
    );

    expect(upstream.trigger).toEqual({
      cron: { fields: { hour: '9', minute: '0' } },
    });
    expect(upstream.trigger.cron).not.toHaveProperty('start_date');
    expect(upstream.trigger.cron).not.toHaveProperty('end_date');
  });

  it('rejects a cron window where endDate is not after startDate', () => {
    const body: CreateScheduledTaskBodyDto = {
      displayName: 'Bad window',
      trigger: {
        cron: {
          fields: { hour: '9', minute: '0' },
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-01T00:00:00.000Z',
        },
      },
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'x',
    };

    expect(() =>
      toUpstreamSchedulePayload(body, DIAL_API_VERSION, SCHEDULER_SERVICE_ID),
    ).toThrow(BadRequestException);
  });

  it('rejects a cron window where endDate is before startDate', () => {
    const body: CreateScheduledTaskBodyDto = {
      displayName: 'Bad window',
      trigger: {
        cron: {
          fields: { hour: '9', minute: '0' },
          startDate: '2026-08-31T00:00:00.000Z',
          endDate: '2026-08-01T00:00:00.000Z',
        },
      },
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'x',
    };

    expect(() =>
      toUpstreamSchedulePayload(body, DIAL_API_VERSION, SCHEDULER_SERVICE_ID),
    ).toThrow(BadRequestException);
  });

  it('rejects startDate/endDate combined with a date trigger', () => {
    const body: CreateScheduledTaskBodyDto = {
      displayName: 'Bad trigger',
      trigger: {
        date: '2026-07-24T09:00:00.000Z',
        cron: {
          fields: {},
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-31T00:00:00.000Z',
        },
      },
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'x',
    };

    expect(() =>
      toUpstreamSchedulePayload(body, DIAL_API_VERSION, SCHEDULER_SERVICE_ID),
    ).toThrow(BadRequestException);
  });

  it('omits description from the upstream payload when not provided', () => {
    const body: CreateScheduledTaskBodyDto = {
      displayName: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'Summarize my inbox',
    };

    const upstream = toUpstreamSchedulePayload(
      body,
      DIAL_API_VERSION,
      SCHEDULER_SERVICE_ID,
    );

    expect(upstream.description).toBeUndefined();
  });
});

describe('fromUpstreamSchedule', () => {
  it('maps snake_case upstream fields to a camelCase ScheduledTaskDto', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_123',
      display_name: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      service_id: 'dial-oauth',
    };

    expect(fromUpstreamSchedule(upstream)).toEqual({
      id: 'sched_123',
      displayName: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z', cron: undefined },
      timezone: 'UTC',
      triggerType: 'date',
      serviceId: 'dial-oauth',
      isActive: false,
      isDeleted: false,
    });
  });

  it('maps top-level model from a list item', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_list',
      display_name: 'Listed',
      trigger: {},
      trigger_type: 'cron',
      model: 'gpt-4.1-mini-2025-04-14',
    };

    expect(fromUpstreamSchedule(upstream).model).toBe(
      'gpt-4.1-mini-2025-04-14',
    );
  });

  it('falls back to properties.payload.model when top-level model is absent', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_get',
      display_name: 'Fetched',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      properties: { payload: { model: 'gpt-4o' } },
    };

    expect(fromUpstreamSchedule(upstream).model).toBe('gpt-4o');
  });

  it('maps next_run_time and created_at when present', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_789',
      display_name: 'Weekly digest',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      next_run_time: '2026-07-28T12:00:00.000Z',
      created_at: '2026-07-23T21:27:07.000Z',
    };

    const result = fromUpstreamSchedule(upstream);

    expect(result.nextRunTime).toBe('2026-07-28T12:00:00.000Z');
    expect(result.createdAt).toBe('2026-07-23T21:27:07.000Z');
  });

  it('maps updated_at, trigger_type, and created_by when present', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_321',
      display_name: 'Team digest',
      trigger: {},
      trigger_type: 'cron',
      updated_at: '2026-07-24T05:44:20.011023Z',
      created_by: '70e570e9-cc23-4ffd-9182-078d09f116ac',
    };

    const result = fromUpstreamSchedule(upstream);

    expect(result.triggerType).toBe('cron');
    expect(result.updatedAt).toBe('2026-07-24T05:44:20.011023Z');
    expect(result.createdBy).toBe('70e570e9-cc23-4ffd-9182-078d09f116ac');
  });

  it('derives triggerType from the nested cron trigger when trigger_type is absent (get-path shape)', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_904',
      display_name: 'Bounded schedule',
      trigger: {
        cron: {
          fields: { hour: '6', minute: '0' },
          start_date: '2026-08-31T21:00:00Z',
          end_date: '2026-09-22T20:59:59.999000Z',
        },
      },
    };

    expect(fromUpstreamSchedule(upstream).triggerType).toBe('cron');
  });

  it('derives triggerType from the nested date trigger when trigger_type is absent', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_905',
      display_name: 'One-time report',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
    };

    expect(fromUpstreamSchedule(upstream).triggerType).toBe('date');
  });

  it('leaves triggerType undefined when neither the nested trigger nor trigger_type names a kind', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_906',
      display_name: 'Kindless schedule',
      trigger: {},
    };

    expect(fromUpstreamSchedule(upstream).triggerType).toBeUndefined();
  });

  it('maps upstream cron start_date/end_date to startDate/endDate', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_901',
      display_name: 'Bounded schedule',
      trigger: {
        cron: {
          fields: { hour: '9', minute: '0' },
          start_date: '2026-08-01T00:00:00.000Z',
          end_date: '2026-12-31T23:59:59.999Z',
        },
      },
    };

    const result = fromUpstreamSchedule(upstream);

    expect(result.trigger.cron).toEqual({
      fields: { hour: '9', minute: '0' },
      startDate: '2026-08-01T00:00:00.000Z',
      endDate: '2026-12-31T23:59:59.999Z',
    });
  });

  it('maps a cron trigger with no start_date/end_date to undefined without throwing', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_902',
      display_name: 'Unbounded schedule',
      trigger: { cron: { fields: { hour: '9', minute: '0' } } },
    };

    const result = fromUpstreamSchedule(upstream);

    expect(result.trigger.cron).toEqual({
      fields: { hour: '9', minute: '0' },
      startDate: undefined,
      endDate: undefined,
    });
  });

  it('maps a list item with no trigger field to an undefined cron without throwing', () => {
    const upstream = {
      id: 'sched_903',
      display_name: 'List item',
      trigger_type: 'cron',
    } as unknown as UpstreamScheduleResponse;

    expect(fromUpstreamSchedule(upstream).trigger.cron).toBeUndefined();
  });

  it('maps a response missing optional trigger fields without throwing', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_456',
      display_name: 'Hourly check',
      trigger: { cron: { fields: { minute: '0' } } },
    };

    expect(fromUpstreamSchedule(upstream)).toEqual({
      id: 'sched_456',
      displayName: 'Hourly check',
      trigger: { date: undefined, cron: { fields: { minute: '0' } } },
      timezone: 'UTC',
      triggerType: 'cron',
      isActive: false,
      isDeleted: false,
    });
  });

  it('maps description when present', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_555',
      display_name: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      description: 'Summarizes unread inbox items every morning',
    };

    expect(fromUpstreamSchedule(upstream).description).toBe(
      'Summarizes unread inbox items every morning',
    );
  });

  it('maps a response missing description to undefined without throwing', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_556',
      display_name: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
    };

    expect(fromUpstreamSchedule(upstream).description).toBeUndefined();
  });

  it('maps model and prompt from properties.payload when present', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_777',
      display_name: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      properties: {
        payload: {
          model: 'gpt-4.1-mini-2025-04-14',
          messages: [{ role: 'user', content: 'Summarize my inbox' }],
        },
      },
    };

    const result = fromUpstreamSchedule(upstream);

    expect(result.model).toBe('gpt-4.1-mini-2025-04-14');
    expect(result.prompt).toBe('Summarize my inbox');
  });

  it('maps a response missing properties.payload without throwing', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_778',
      display_name: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
    };

    const result = fromUpstreamSchedule(upstream);

    expect(result.model).toBeUndefined();
    expect(result.prompt).toBeUndefined();
  });

  it('maps a response with properties.payload but no messages without throwing', () => {
    const upstream: UpstreamScheduleResponse = {
      id: 'sched_779',
      display_name: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      properties: { payload: { model: 'gpt-4.1-mini-2025-04-14' } },
    };

    const result = fromUpstreamSchedule(upstream);

    expect(result.model).toBe('gpt-4.1-mini-2025-04-14');
    expect(result.prompt).toBeUndefined();
  });

  describe('isActive derivation', () => {
    it('maps a schedule with a future next run to isActive true', () => {
      const upstream: UpstreamScheduleResponse = {
        id: 'sched_901',
        trigger: {},
        display_name: 'Daily summary',
        trigger_type: 'cron',
        next_run_time: '2026-07-28T12:00:00.000Z',
      };

      expect(fromUpstreamSchedule(upstream).isActive).toBe(true);
    });

    it('maps a paused recurring schedule (no next run) to isActive false', () => {
      const upstream: UpstreamScheduleResponse = {
        id: 'sched_902',
        trigger: {},
        display_name: 'Paused digest',
        trigger_type: 'cron',
        next_run_time: undefined,
      };

      expect(fromUpstreamSchedule(upstream).isActive).toBe(false);
    });

    it('leaves isActive undefined without throwing when trigger and trigger_type are both absent', () => {
      /* Deliberately malformed upstream response: validate the runtime fallback. */
      const upstream = {
        id: 'sched_903',
        display_name: 'Unknown shape',
      } as UpstreamScheduleResponse;

      expect(() => fromUpstreamSchedule(upstream)).not.toThrow();
      expect(fromUpstreamSchedule(upstream).isActive).toBeUndefined();
    });
  });

  describe('isDeleted derivation', () => {
    it('maps is_deleted true to isDeleted true', () => {
      const upstream: UpstreamScheduleResponse = {
        id: 'sched_910',
        display_name: 'Soft-deleted schedule',
        trigger: {},
        is_deleted: true,
      };

      expect(fromUpstreamSchedule(upstream).isDeleted).toBe(true);
    });

    it('maps is_deleted false to isDeleted false', () => {
      const upstream: UpstreamScheduleResponse = {
        id: 'sched_911',
        display_name: 'Active schedule',
        trigger: {},
        is_deleted: false,
      };

      expect(fromUpstreamSchedule(upstream).isDeleted).toBe(false);
    });

    it('defaults isDeleted to false without throwing when is_deleted is absent', () => {
      const upstream: UpstreamScheduleResponse = {
        id: 'sched_912',
        display_name: 'No deletion field',
        trigger: {},
      };

      expect(() => fromUpstreamSchedule(upstream)).not.toThrow();
      expect(fromUpstreamSchedule(upstream).isDeleted).toBe(false);
    });

    it('maps a soft-deleted schedule with a null next_run_time without treating deletion as evidence of anything else', () => {
      const upstream: UpstreamScheduleResponse = {
        id: 'sched_913',
        trigger: {},
        display_name: 'Soft-deleted with no next run',
        trigger_type: 'cron',
        is_deleted: true,
        next_run_time: undefined,
      };

      const result = fromUpstreamSchedule(upstream);

      expect(result.isDeleted).toBe(true);
      expect(result.nextRunTime).toBeUndefined();
      expect(result.isActive).toBe(false);
    });
  });
});

describe('fromUpstreamRun', () => {
  const baseUpstreamRun: UpstreamScheduleRun = {
    id: 'run_9f2a',
    status: 'success',
    start_time: '2026-09-02T07:00:00.069010Z',
    end_time: '2026-09-02T07:00:06.452480Z',
  };

  it('maps a present conversation_id to conversationId', () => {
    const upstream: UpstreamScheduleRun = {
      ...baseUpstreamRun,
      conversation_id:
        'conversations/6By4GofuFvWFzB2WZRdmGvG9Qa9heuo4E1DkiZPaeT7ApzUK2tUfMBNX6LZDG3beNY/.scheduler/57ef4647-eadf-4b84-ab60-43e366ced72e/dial-chathub-v2-gemini-3.5-flash__123123123123123__6f6ec619-7fd3-4908-9588-aeb950dcef8d',
    };

    const result = fromUpstreamRun(upstream);

    expect(result.conversationId).toBe(upstream.conversation_id);
  });

  it('maps a missing conversation_id to undefined without throwing', () => {
    const result = fromUpstreamRun(baseUpstreamRun);

    expect(result.conversationId).toBeUndefined();
  });

  it('normalizes a null conversation_id to undefined', () => {
    const upstream: UpstreamScheduleRun = {
      ...baseUpstreamRun,
      conversation_id: null,
    };

    const result = fromUpstreamRun(upstream);

    expect(result.conversationId).toBeUndefined();
  });

  it('keeps an empty conversation_id absent', () => {
    const result = fromUpstreamRun({ ...baseUpstreamRun, conversation_id: '' });

    expect(result.conversationId).toBeUndefined();
  });

  it.each([
    [
      'literal percent escapes in the title as text',
      'conversations/bkt/.scheduler/s1/gpt-4o__50%25 done%2FQ1__r1',
      'conversations/bkt/.scheduler/s1/gpt-4o__50%2525%20done%252FQ1__r1',
    ],
    [
      'spaces in the title',
      'conversations/bkt/.scheduler/s1/gpt-4o__Report   Q4__r2',
      'conversations/bkt/.scheduler/s1/gpt-4o__Report%20%20%20Q4__r2',
    ],
  ])(
    'encodes each segment of a plain conversation_id once, keeping %s',
    (_name, conversationId, expected) => {
      const result = fromUpstreamRun({
        ...baseUpstreamRun,
        conversation_id: conversationId,
      });

      expect(result.conversationId).toBe(expected);
    },
  );

  it('projects only a string result stage', () => {
    const result = fromUpstreamRun({
      ...baseUpstreamRun,
      result: { stage: 'credentials', output: 'must not be exposed' },
    });

    expect(result).toMatchObject({ resultStage: 'credentials' });
    expect(result).not.toHaveProperty('result');
  });

  it('maps result.error_text to errorText without exposing the rest of result', () => {
    const result = fromUpstreamRun({
      ...baseUpstreamRun,
      status: 'error',
      result: {
        stage: 'credentials',
        error_text: 'schedule lookup failed: timeout',
        credentials_response: { status: 403, body: 'secret' },
      },
    });

    expect(result).toMatchObject({
      resultStage: 'credentials',
      errorText: 'schedule lookup failed: timeout',
    });
    expect(result).not.toHaveProperty('credentials_response');
  });

  it('trims error_text and caps it at 1000 characters', () => {
    const result = fromUpstreamRun({
      ...baseUpstreamRun,
      status: 'error',
      result: { error_text: `  ${'x'.repeat(1500)}  ` },
    });

    expect(result.errorText).toBe('x'.repeat(1000));
  });

  it.each([
    undefined,
    null,
    {},
    { error_text: null },
    { error_text: 42 },
    { error_text: '' },
    { error_text: '   ' },
  ])('omits a missing, non-string or blank error_text %#', (result) => {
    expect(
      fromUpstreamRun({ ...baseUpstreamRun, status: 'error', result }),
    ).not.toHaveProperty('errorText');
  });

  it.each([undefined, null, {}, { stage: null }, { stage: 42 }])(
    'omits a non-string result stage %#',
    (result) => {
      expect(
        fromUpstreamRun({ ...baseUpstreamRun, result }),
      ).not.toHaveProperty('resultStage');
    },
  );
});

describe('scheduled-task time zone', () => {
  const buildBody = (
    overrides: Partial<CreateScheduledTaskBodyDto>,
  ): CreateScheduledTaskBodyDto => ({
    displayName: 'Morning briefing',
    trigger: { cron: { fields: { hour: '9', minute: '0' } } },
    model: 'gpt-4.1-mini-2025-04-14',
    prompt: 'Summarize my calendar',
    ...overrides,
  });

  const toPayload = (body: CreateScheduledTaskBodyDto) =>
    toUpstreamSchedulePayload(body, DIAL_API_VERSION, SCHEDULER_SERVICE_ID);

  it('forwards the requested zone and leaves cron fields unshifted', () => {
    const upstream = toPayload(buildBody({ timezone: 'Europe/Berlin' }));

    expect(upstream.timezone).toBe('Europe/Berlin');
    expect(upstream.trigger.cron?.fields).toEqual({ hour: '9', minute: '0' });
  });

  it('forwards UTC when the zone is omitted', () => {
    expect(toPayload(buildBody({})).timezone).toBe('UTC');
  });

  it('forwards an offset-less one-time date unchanged', () => {
    const upstream = toPayload(
      buildBody({
        timezone: 'Europe/Berlin',
        trigger: { date: '2027-01-01T09:00:00' },
      }),
    );

    expect(upstream.trigger).toEqual({ date: '2027-01-01T09:00:00' });
  });

  it('reads the zone back from an upstream response', () => {
    const dto = fromUpstreamSchedule({
      id: 'sched_1',
      display_name: 'Morning briefing',
      trigger: { cron: { fields: { hour: '9', minute: '0' } } },
      timezone: 'Asia/Calcutta',
    });

    expect(dto.timezone).toBe('Asia/Calcutta');
  });

  it('reports UTC when the upstream response has no zone', () => {
    const dto = fromUpstreamSchedule({
      id: 'sched_1',
      display_name: 'Morning briefing',
      trigger: { cron: { fields: { hour: '9', minute: '0' } } },
    });

    expect(dto.timezone).toBe('UTC');
  });

  it('rejects an offset-less window whose end is before its start', () => {
    const body = buildBody({
      timezone: 'Europe/Berlin',
      trigger: {
        cron: {
          fields: { hour: '9', minute: '0' },
          startDate: '2026-08-01T00:00:00.000',
          endDate: '2026-07-31T23:59:59.999',
        },
      },
    });

    expect(() => toPayload(body)).toThrow(BadRequestException);
  });

  it('accepts a one-day offset-less window', () => {
    const body = buildBody({
      timezone: 'Europe/Berlin',
      trigger: {
        cron: {
          fields: { hour: '9', minute: '0' },
          startDate: '2026-08-01T00:00:00.000',
          endDate: '2026-08-01T23:59:59.999',
        },
      },
    });

    expect(toPayload(body).trigger.cron?.start_date).toBe(
      '2026-08-01T00:00:00.000',
    );
  });

  it('rejects a window that mixes an offset-less and an absolute boundary', () => {
    const mixed = (endDate: string) =>
      buildBody({
        timezone: 'Europe/Berlin',
        trigger: {
          cron: {
            fields: { hour: '9', minute: '0' },
            startDate: '2026-08-01T00:00:00.000',
            endDate,
          },
        },
      });

    expect(() => toPayload(mixed('2026-12-31T21:59:59.000Z'))).toThrow(
      BadRequestException,
    );
  });

  it('keeps ordering independent of the process time zone', () => {
    const original = process.env.TZ;
    const body = buildBody({
      timezone: 'Europe/Berlin',
      trigger: {
        cron: {
          fields: { hour: '9', minute: '0' },
          startDate: '2026-10-25T00:00:00.000',
          endDate: '2026-10-25T23:59:59.999',
        },
      },
    });
    try {
      process.env.TZ = 'America/Sao_Paulo';
      expect(() => toPayload(body)).not.toThrow();
      process.env.TZ = 'UTC';
      expect(() => toPayload(body)).not.toThrow();
    } finally {
      if (original === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = original;
      }
    }
  });
});
