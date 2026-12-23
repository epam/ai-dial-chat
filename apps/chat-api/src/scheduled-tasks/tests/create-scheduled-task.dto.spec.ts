import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreateScheduledTaskBodyDto } from '../dto/create-scheduled-task.dto';

const BASE_BODY = {
  displayName: 'Daily summary of Cc {braces} and more',
  trigger: { date: '2026-07-24T09:00:00.000Z' },
  model: 'gpt-4.1-mini-2025-04-14',
  prompt: 'Summarize my inbox',
};

const invalidProperties = async (
  plain: Record<string, unknown>,
): Promise<string[]> => {
  const errors = await validate(
    plainToInstance(CreateScheduledTaskBodyDto, plain),
  );
  return errors.map((error) => error.property);
};

describe('CreateScheduledTaskBodyDto — text limits', () => {
  it('accepts a printable display name with letters the control-character check must not confuse', async () => {
    expect(await invalidProperties(BASE_BODY)).toEqual([]);
  });

  it('rejects a display name containing a line break', async () => {
    expect(
      await invalidProperties({ ...BASE_BODY, displayName: 'Daily\nsummary' }),
    ).toEqual(['displayName']);
  });

  it('rejects a display name over 256 characters', async () => {
    expect(
      await invalidProperties({ ...BASE_BODY, displayName: 'a'.repeat(257) }),
    ).toEqual(['displayName']);
  });

  it('rejects instructions over 50000 characters', async () => {
    expect(
      await invalidProperties({ ...BASE_BODY, prompt: 'a'.repeat(50001) }),
    ).toEqual(['prompt']);
  });
});

describe('scheduled-task skill arrays', () => {
  it.each([
    undefined,
    [],
    ['skills/public/report'],
    ['skills/public/report', 'skills/public/summary'],
  ])('accepts omitted, empty and valid arrays %j', async (skillUrls) => {
    expect(await invalidProperties({ ...BASE_BODY, skillUrls })).toEqual([]);
  });
  it.each([
    null,
    'skills/public/report',
    42,
    {},
    ['skills/public/report', 42],
    ['skills/public/report', 'skills/public/../secret'],
    ['skills/public/report', 'skills/public/%00secret'],
  ])('rejects malformed array or invalid entry %j', async (skillUrls) => {
    expect(await invalidProperties({ ...BASE_BODY, skillUrls })).toEqual([
      'skillUrls',
    ]);
  });
});

describe('scheduled-task timezone', () => {
  it.each([undefined, 'UTC', 'Europe/Berlin', 'Asia/Calcutta'])(
    'accepts omitted or valid zone %j',
    async (timezone) => {
      expect(await invalidProperties({ ...BASE_BODY, timezone })).toEqual([]);
    },
  );

  it.each([
    'Mars/Olympus',
    '+02:00',
    '',
    '../../etc/passwd',
    'A'.repeat(65),
    42,
  ])('rejects zone %j', async (timezone) => {
    expect(await invalidProperties({ ...BASE_BODY, timezone })).toEqual([
      'timezone',
    ]);
  });

  it('accepts an offset-less one-time date', async () => {
    expect(
      await invalidProperties({
        ...BASE_BODY,
        timezone: 'Europe/Berlin',
        trigger: { date: '2027-01-01T09:00:00' },
      }),
    ).toEqual([]);
  });
});

describe('scheduled-task dial budget', () => {
  it('accepts a body without dial', async () => {
    expect(await invalidProperties(BASE_BODY)).toEqual([]);
  });

  it('rejects a dial without budget, so dial alone says whether the budget is set', async () => {
    expect(await invalidProperties({ ...BASE_BODY, dial: {} })).toEqual([
      'dial',
    ]);
  });

  it.each([null, 'PRJ/team-a', 'ORG/personal', 'A.b-c/d_e:f@1'])(
    'accepts a null or valid dial budget id %j',
    async (budget) => {
      expect(
        await invalidProperties({ ...BASE_BODY, dial: { budget } }),
      ).toEqual([]);
    },
  );

  it.each([
    'a/b/c',
    7,
    '%/x',
    'PRJ/team%20a',
    'PRJ',
    '',
    'PRJ/ team',
    `${'a'.repeat(128)}/${'b'.repeat(128)}`,
    {},
    ['PRJ/team-a'],
  ])('rejects malformed dial budget %j', async (budget) => {
    expect(await invalidProperties({ ...BASE_BODY, dial: { budget } })).toEqual(
      ['dial'],
    );
  });

  it.each([null, 'PRJ/team-a', ['PRJ/team-a']])(
    'rejects a dial that is not an object (%j)',
    async (dial) => {
      expect(await invalidProperties({ ...BASE_BODY, dial })).toEqual(['dial']);
    },
  );
});
