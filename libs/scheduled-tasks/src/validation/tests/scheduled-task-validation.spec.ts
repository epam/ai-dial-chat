import { describe, expect, it } from 'vitest';
import {
  ScheduledTaskRepeat,
  type ScheduledTaskCreateFormValues,
} from '../../index';
import {
  ScheduledTaskTextField,
  ScheduledTaskValidationErrorCode,
  validateScheduledTaskFormValues,
  validateScheduledTaskTextField,
} from '../index';

const now = new Date('2026-09-22T10:00:00.000Z');
const values: ScheduledTaskCreateFormValues = {
  displayName: 'Daily review',
  modelId: 'model-1',
  prompt: 'Review the day',
  repeat: ScheduledTaskRepeat.Daily,
  time: '09:00',
  timezone: 'UTC',
};

describe('validateScheduledTaskFormValues', () => {
  it.each([true, false, undefined])(
    'validates the complete content matrix with support %s',
    (isSkillsSupported) => {
      for (const skillUrls of [
        undefined,
        [],
        ['skills/public/report'],
        ['skills/public/report', 'skills/public/summary'],
      ]) {
        for (const prompt of ['', 'Instructions']) {
          const errors = validateScheduledTaskFormValues(
            { ...values, skillUrls, prompt },
            { now, isSkillsSupported },
          );
          expect(errors.skillUrls).toBe(
            skillUrls?.length && isSkillsSupported !== true
              ? ScheduledTaskValidationErrorCode.SkillUnsupported
              : undefined,
          );
          expect(errors.prompt).toBe(
            !prompt && !skillUrls?.length
              ? ScheduledTaskValidationErrorCode.InstructionsOrSkillRequired
              : undefined,
          );
        }
      }
    },
  );
  it('reports required common fields as stable codes', () => {
    expect(
      validateScheduledTaskFormValues(
        { ...values, displayName: ' ', modelId: '', prompt: ' ' },
        { now },
      ),
    ).toEqual({
      displayName: ScheduledTaskValidationErrorCode.DisplayNameRequired,
      modelId: ScheduledTaskValidationErrorCode.ModelRequired,
      prompt: ScheduledTaskValidationErrorCode.InstructionsOrSkillRequired,
    });
  });

  it('reports over-limit text fields and a control character in the name', () => {
    expect(
      validateScheduledTaskFormValues(
        {
          ...values,
          displayName: 'a'.repeat(257),
          prompt: 'a'.repeat(50001),
          description: 'a'.repeat(501),
        },
        { now },
      ),
    ).toEqual({
      displayName: ScheduledTaskValidationErrorCode.DisplayNameTooLong,
      prompt: ScheduledTaskValidationErrorCode.PromptTooLong,
      description: ScheduledTaskValidationErrorCode.DescriptionTooLong,
    });
    expect(
      validateScheduledTaskTextField(
        ScheduledTaskTextField.DisplayName,
        'Daily\treview',
      ),
    ).toBe(ScheduledTaskValidationErrorCode.DisplayNameControlCharacters);
    expect(
      validateScheduledTaskTextField(
        ScheduledTaskTextField.DisplayName,
        'a'.repeat(256),
      ),
    ).toBeUndefined();
  });

  it('rejects empty or out-of-range weekly and monthly fields', () => {
    expect(
      validateScheduledTaskFormValues(
        { ...values, repeat: ScheduledTaskRepeat.Weekly, dayOfWeek: '' },
        { now },
      ).dayOfWeek,
    ).toBe(ScheduledTaskValidationErrorCode.DayOfWeekInvalid);
    expect(
      validateScheduledTaskFormValues(
        { ...values, repeat: ScheduledTaskRepeat.Monthly, dayOfMonth: '32' },
        { now },
      ).dayOfMonth,
    ).toBe(ScheduledTaskValidationErrorCode.DayOfMonthInvalid);
  });

  it('requires at least one day and a valid time for a custom repeat', () => {
    expect(
      validateScheduledTaskFormValues(
        {
          ...values,
          repeat: ScheduledTaskRepeat.Custom,
          daysOfWeek: [],
          time: '',
        },
        { now },
      ),
    ).toEqual({
      daysOfWeek: ScheduledTaskValidationErrorCode.DaysOfWeekInvalid,
      time: ScheduledTaskValidationErrorCode.TimeInvalid,
    });
  });

  it('accepts one or several distinct custom days', () => {
    for (const daysOfWeek of [['3'], ['0', '2', '4']]) {
      expect(
        validateScheduledTaskFormValues(
          { ...values, repeat: ScheduledTaskRepeat.Custom, daysOfWeek },
          { now },
        ),
      ).toEqual({});
    }
  });

  it('rejects unknown or repeated custom days', () => {
    for (const daysOfWeek of [['7'], ['1', '1']]) {
      expect(
        validateScheduledTaskFormValues(
          { ...values, repeat: ScheduledTaskRepeat.Custom, daysOfWeek },
          { now },
        ).daysOfWeek,
      ).toBe(ScheduledTaskValidationErrorCode.DaysOfWeekInvalid);
    }
  });

  it('checks only the single weekday for a weekly repeat', () => {
    expect(
      validateScheduledTaskFormValues(
        {
          ...values,
          repeat: ScheduledTaskRepeat.Weekly,
          dayOfWeek: '0',
          daysOfWeek: [],
        },
        { now },
      ),
    ).toEqual({});
  });

  it('uses the injected clock and validates only active fields', () => {
    expect(
      validateScheduledTaskFormValues(
        {
          ...values,
          repeat: ScheduledTaskRepeat.OneTime,
          runAt: '2026-09-22T10:00',
          time: 'bad',
          dayOfWeek: '9',
        },
        { now },
      ),
    ).toEqual({ runAt: ScheduledTaskValidationErrorCode.RunAtInvalid });
  });

  it('validates cadence boundaries and activity windows', () => {
    expect(
      validateScheduledTaskFormValues(
        { ...values, repeat: ScheduledTaskRepeat.Hourly, minute: '60' },
        { now },
      ).minute,
    ).toBe(ScheduledTaskValidationErrorCode.MinuteInvalid);
    expect(
      validateScheduledTaskFormValues(
        {
          ...values,
          time: '24:00',
          startDate: '2026-02-30',
          endDate: '2026-01-01',
        },
        { now },
      ),
    ).toMatchObject({
      time: ScheduledTaskValidationErrorCode.TimeInvalid,
      startDate: ScheduledTaskValidationErrorCode.StartDateInvalid,
    });
  });

  it('rejects activity-window boundaries earlier than the clock today', () => {
    /*
     * Constructed from local components so the clock's local today is
     * 2026-09-22 in every runner timezone.
     */
    const localNow = new Date(2026, 8, 22, 10, 0);

    expect(
      validateScheduledTaskFormValues(
        { ...values, startDate: '2026-09-21' },
        { now: localNow },
      ),
    ).toEqual({ startDate: ScheduledTaskValidationErrorCode.StartDateInPast });
    expect(
      validateScheduledTaskFormValues(
        { ...values, endDate: '2026-09-21' },
        { now: localNow },
      ),
    ).toEqual({ endDate: ScheduledTaskValidationErrorCode.EndDateInPast });
  });

  it('accepts a window starting on the clock today', () => {
    const localNow = new Date(2026, 8, 22, 10, 0);

    expect(
      validateScheduledTaskFormValues(
        { ...values, startDate: '2026-09-22', endDate: '2026-09-23' },
        { now: localNow },
      ),
    ).toEqual({});
  });

  it('accepts a single-day window where endDate equals startDate', () => {
    const localNow = new Date(2026, 8, 22, 10, 0);

    expect(
      validateScheduledTaskFormValues(
        { ...values, startDate: '2026-09-22', endDate: '2026-09-22' },
        { now: localNow },
      ),
    ).toEqual({});
  });

  it('exempts an unchanged original boundary loaded from an older task', () => {
    const localNow = new Date(2026, 8, 22, 10, 0);

    expect(
      validateScheduledTaskFormValues(
        { ...values, startDate: '2026-09-21', endDate: '2026-09-25' },
        {
          now: localNow,
          originalStartDate: '2026-09-21',
          originalEndDate: '2026-09-25',
        },
      ),
    ).toEqual({});
  });

  it('still rejects a boundary changed to a different past date', () => {
    const localNow = new Date(2026, 8, 22, 10, 0);

    expect(
      validateScheduledTaskFormValues(
        { ...values, startDate: '2026-09-20' },
        { now: localNow, originalStartDate: '2026-09-21' },
      ),
    ).toEqual({ startDate: ScheduledTaskValidationErrorCode.StartDateInPast });
    expect(
      validateScheduledTaskFormValues(
        { ...values, endDate: '2026-09-20' },
        { now: localNow, originalEndDate: '2026-09-21' },
      ),
    ).toEqual({ endDate: ScheduledTaskValidationErrorCode.EndDateInPast });
  });

  it('accepts date-only window boundaries for an hourly repeat', () => {
    const localNow = new Date(2026, 8, 22, 10, 0);

    expect(
      validateScheduledTaskFormValues(
        {
          ...values,
          repeat: ScheduledTaskRepeat.Hourly,
          minute: '5',
          startDate: '2026-09-22',
          endDate: '2026-09-23',
        },
        { now: localNow },
      ),
    ).toEqual({});
  });

  it('rejects an hourly boundary on an earlier day', () => {
    const localNow = new Date(2026, 8, 22, 10, 0);

    expect(
      validateScheduledTaskFormValues(
        {
          ...values,
          repeat: ScheduledTaskRepeat.Hourly,
          minute: '5',
          startDate: '2026-09-21',
        },
        { now: localNow },
      ),
    ).toEqual({ startDate: ScheduledTaskValidationErrorCode.StartDateInPast });
  });

  it('rejects a time-carrying boundary, which is not a whole day', () => {
    const localNow = new Date(2026, 8, 22, 10, 0);

    expect(
      validateScheduledTaskFormValues(
        {
          ...values,
          repeat: ScheduledTaskRepeat.Hourly,
          minute: '5',
          endDate: '2026-09-23T18:30',
        },
        { now: localNow },
      ),
    ).toEqual({ endDate: ScheduledTaskValidationErrorCode.EndDateInvalid });
  });
});

describe('validateScheduledTaskFormValues — time zone', () => {
  /* 2026-03-10T16:00Z is 17:00 in Europe/Berlin and 2026-03-11 01:00 in Asia/Tokyo. */
  const clock = new Date('2026-03-10T16:00:00.000Z');
  const oneTime = (
    timezone: string,
    runAt: string,
  ): ScheduledTaskCreateFormValues => ({
    ...values,
    repeat: ScheduledTaskRepeat.OneTime,
    timezone,
    runAt,
  });

  it('rejects a run-at that is past in the selected zone though it is future in another', () => {
    expect(
      validateScheduledTaskFormValues(
        oneTime('Asia/Tokyo', '2026-03-11T00:30'),
        {
          now: clock,
        },
      ).runAt,
    ).toBe(ScheduledTaskValidationErrorCode.RunAtInvalid);
    expect(
      validateScheduledTaskFormValues(
        oneTime('Europe/Berlin', '2026-03-11T00:30'),
        { now: clock },
      ).runAt,
    ).toBeUndefined();
  });

  it('applies the minimum lead in the selected zone', () => {
    const base = oneTime('Europe/Berlin', '2026-03-10T17:00');

    expect(validateScheduledTaskFormValues(base, { now: clock }).runAt).toBe(
      ScheduledTaskValidationErrorCode.RunAtInvalid,
    );
    expect(
      validateScheduledTaskFormValues(
        { ...base, runAt: '2026-03-10T17:01' },
        { now: clock },
      ).runAt,
    ).toBeUndefined();
  });

  it('rejects a run-at that is not a local date and time', () => {
    for (const runAt of ['', 'tomorrow', '2026-03-11', '2026-03-11T10:00Z']) {
      expect(
        validateScheduledTaskFormValues(oneTime('UTC', runAt), { now: clock })
          .runAt,
      ).toBe(ScheduledTaskValidationErrorCode.RunAtInvalid);
    }
  });

  it('uses today in the selected zone for the window start', () => {
    const recurring = (timezone: string): ScheduledTaskCreateFormValues => ({
      ...values,
      timezone,
      startDate: '2026-03-10',
    });

    expect(
      validateScheduledTaskFormValues(recurring('Asia/Tokyo'), { now: clock })
        .startDate,
    ).toBe(ScheduledTaskValidationErrorCode.StartDateInPast);
    expect(
      validateScheduledTaskFormValues(recurring('Europe/Berlin'), {
        now: clock,
      }).startDate,
    ).toBeUndefined();
  });

  it('exempts an unchanged original boundary in the selected zone', () => {
    expect(
      validateScheduledTaskFormValues(
        { ...values, timezone: 'Asia/Tokyo', startDate: '2026-03-10' },
        { now: clock, originalStartDate: '2026-03-10' },
      ).startDate,
    ).toBeUndefined();
  });

  it.each(['', 'Mars/Olympus', '+02:00'])(
    'reports an invalid zone %j on the zone field',
    (timezone) => {
      expect(
        validateScheduledTaskFormValues({ ...values, timezone }, { now: clock })
          .timezone,
      ).toBe(ScheduledTaskValidationErrorCode.TimezoneInvalid);
    },
  );

  it('accepts a valid zone', () => {
    expect(
      validateScheduledTaskFormValues(
        { ...values, timezone: 'America/St_Johns' },
        { now: clock },
      ).timezone,
    ).toBeUndefined();
  });
});
