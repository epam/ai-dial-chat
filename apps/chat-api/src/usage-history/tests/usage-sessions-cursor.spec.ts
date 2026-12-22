import { describe, expect, it } from 'vitest';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsModelCall } from '../types/usage-sessions-model-call';
import { UsageSessionsSort } from '../types/usage-sessions-sort';
import { UsageSessionsSource } from '../types/usage-sessions-source';
import { resolveUsageDayWindow, resolveUsageWindow } from '../usage-period';
import {
  checkSessionsCursor,
  decodeSessionsCursor,
  encodeSessionsCursor,
  FOREIGN_CURSOR_MESSAGE,
  isDecodableSessionsCursor,
  type SessionsCursorScope,
  sessionsCursorScope,
  sessionsCursorWindowEnd,
  type UsageSessionsCursor,
} from '../usage-sessions-cursor';

const NOW = new Date('2026-12-21T10:00:00.000Z');
const MONTH = resolveUsageWindow(UsageHistoryPeriod.Month, NOW);
const SCOPE: SessionsCursorScope = {
  span: { period: UsageHistoryPeriod.Month },
  from: MONTH.from,
  budget: { budget: 'engineering/alice' },
  sort: UsageSessionsSort.LatestDesc,
};

const cursorOf = (
  overrides: Partial<UsageSessionsCursor> = {},
): UsageSessionsCursor => ({
  scope: sessionsCursorScope(SCOPE),
  to: NOW.getTime(),
  source: UsageSessionsSource.Rollup,
  tokens: true,
  mcp: false,
  modelCall: UsageSessionsModelCall.Full,
  key: '2026-12-03 09:40:02.731',
  id: '7c1e9a20-4b3d-4f6e-8a1c-2d5e7f9a0b1c',
  ...overrides,
});

/* A cursor text of any JSON, as a client could forge one. */
const textOf = (json: unknown): string =>
  Buffer.from(JSON.stringify(json), 'utf8').toString('base64url');

const RAW = {
  v: 1,
  h: sessionsCursorScope(SCOPE),
  to: NOW.getTime(),
  src: 'rollup',
  tok: true,
  mcp: false,
  k: '2026-12-03 09:40:02.731',
  id: 'a',
};

describe('usage sessions cursor', () => {
  it('decodes what it encodes', () => {
    const cursor = cursorOf({ id: "o'brien/€" });
    const text = encodeSessionsCursor(cursor);

    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeSessionsCursor(text)).toEqual(cursor);
  });

  it.each([
    ['not a string', 7],
    ['an empty text', ''],
    ['a padded text', `${textOf(RAW)}=`],
    ['a text with other characters', `${textOf(RAW)}.`],
    ['a text longer than 8192 characters', 'a'.repeat(8193)],
    ['text that is not JSON', Buffer.from('not json').toString('base64url')],
    ['a JSON array', textOf([RAW])],
    ['JSON null', textOf(null)],
    ['another version', textOf({ ...RAW, v: 2 })],
    ['a missing key', textOf({ ...RAW, id: undefined })],
    ['an extra key', textOf({ ...RAW, extra: 1 })],
    ['a scope hash of another length', textOf({ ...RAW, h: 'abc' })],
    ['a window end that is not an integer', textOf({ ...RAW, to: 1.5 })],
    ['a negative window end', textOf({ ...RAW, to: -1 })],
    ['an unknown source', textOf({ ...RAW, src: 'hourly' })],
    ['a token flag that is not a boolean', textOf({ ...RAW, tok: 'yes' })],
    ['an MCP flag that is not a boolean', textOf({ ...RAW, mcp: 1 })],
    ['an empty key', textOf({ ...RAW, k: '' })],
    ['a key over 64 characters', textOf({ ...RAW, k: '1'.repeat(65) })],
    ['a numeric key', textOf({ ...RAW, k: 7 })],
    ['an empty id', textOf({ ...RAW, id: '' })],
  ])('refuses %s', (_label, text) => {
    expect(decodeSessionsCursor(text)).toBeUndefined();
  });

  /*
   * A log first page with a narrowed model-call rule adds `mc`; every other
   * cursor keeps the eight keys it had
   * (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D3).
   */
  describe('model-call rule', () => {
    const LOG_RAW = { ...RAW, src: 'log' };

    it.each([
      UsageSessionsModelCall.PricedOrOutcome,
      UsageSessionsModelCall.Priced,
    ])('round-trips the %s rule of a log cursor in mc', (modelCall) => {
      const cursor = cursorOf({
        source: UsageSessionsSource.Log,
        modelCall,
      });
      const text = encodeSessionsCursor(cursor);

      expect(JSON.parse(Buffer.from(text, 'base64url').toString())).toEqual({
        ...LOG_RAW,
        mc: modelCall,
        k: cursor.key,
        id: cursor.id,
      });
      expect(decodeSessionsCursor(text)).toEqual(cursor);
    });

    it('writes no mc for the whole rule, so the cursor keeps its bytes, and reads its absence as the whole rule', () => {
      const cursor = cursorOf({ source: UsageSessionsSource.Log });

      expect(cursor.modelCall).toBe(UsageSessionsModelCall.Full);
      expect(encodeSessionsCursor(cursor)).toBe(
        textOf({ ...LOG_RAW, k: cursor.key, id: cursor.id }),
      );
      expect(decodeSessionsCursor(encodeSessionsCursor(cursor))).toEqual(
        cursor,
      );
    });

    it.each([
      ['the whole rule, which is never written', { ...LOG_RAW, mc: 'full' }],
      ['an unknown rule', { ...LOG_RAW, mc: 'cheap' }],
      ['a rule that is not a string', { ...LOG_RAW, mc: 1 }],
      ['a rule on a rollup cursor', { ...RAW, mc: 'priced' }],
    ])('refuses a cursor with %s', (_name, json) => {
      expect(decodeSessionsCursor(textOf(json))).toBeUndefined();
    });
  });

  it('takes any session id that fits the cursor length, and none that does not', () => {
    const fits = encodeSessionsCursor(cursorOf({ id: 'i'.repeat(6000) }));
    const cjk = encodeSessionsCursor(cursorOf({ id: '\u4e2d'.repeat(2100) }));
    const escaped = encodeSessionsCursor(
      cursorOf({ id: '\u0001'.repeat(1400) }),
    );

    expect(isDecodableSessionsCursor(fits)).toBe(true);
    expect(isDecodableSessionsCursor(cjk)).toBe(false);
    expect(isDecodableSessionsCursor(escaped)).toBe(false);
  });

  describe('checkSessionsCursor', () => {
    it('accepts a cursor of the same scope inside the window', () => {
      expect(checkSessionsCursor(cursorOf(), SCOPE, MONTH)).toBeUndefined();
    });

    it('accepts the same scope with the budget keys in another order', () => {
      const scope = {
        ...SCOPE,
        budget: { policy: 'policies/company/pro', costObject: 'engineering' },
      };
      const cursor = cursorOf({
        scope: sessionsCursorScope({
          ...SCOPE,
          budget: { costObject: 'engineering', policy: 'policies/company/pro' },
        }),
      });

      expect(checkSessionsCursor(cursor, scope, MONTH)).toBeUndefined();
    });

    it.each<[string, Partial<SessionsCursorScope>]>([
      ['another period', { span: { period: UsageHistoryPeriod.Week } }],
      ['a date', { span: { date: '2026-12-21' } }],
      ['another month start', { from: new Date('2027-01-01T00:00:00.000Z') }],
      ['no budget', { budget: undefined }],
      ['another budget instance', { budget: { budget: 'engineering/bob' } }],
      [
        'a budget named by its policy',
        { budget: { costObject: 'engineering', policy: 'engineering/alice' } },
      ],
      ['another sort', { sort: UsageSessionsSort.LatestAsc }],
    ])('refuses a cursor sent with %s', (_label, change) => {
      expect(
        checkSessionsCursor(cursorOf(), { ...SCOPE, ...change }, MONTH),
      ).toBe(FOREIGN_CURSOR_MESSAGE);
    });

    it('refuses a window end before the window', () => {
      expect(
        checkSessionsCursor(
          cursorOf({ to: MONTH.from.getTime() - 1 }),
          SCOPE,
          MONTH,
        ),
      ).toBe(FOREIGN_CURSOR_MESSAGE);
    });

    it("accepts a window end a little after this replica's clock and reads up to the request instant", () => {
      const ahead = cursorOf({ to: NOW.getTime() + 2000 });

      expect(checkSessionsCursor(ahead, SCOPE, MONTH)).toBeUndefined();
      expect(sessionsCursorWindowEnd(ahead, MONTH)).toEqual(NOW);
      expect(sessionsCursorWindowEnd(cursorOf(), MONTH)).toEqual(NOW);
      expect(
        sessionsCursorWindowEnd(cursorOf({ to: NOW.getTime() - 1 }), MONTH),
      ).toEqual(new Date(NOW.getTime() - 1));
    });

    it.each([
      [UsageSessionsSort.LatestDesc, '2026-12-03 09:40:02', '0.5'],
      [UsageSessionsSort.SpendAsc, '-0.000001', '2026-12-03 09:40:02.731'],
      [UsageSessionsSort.RequestsDesc, '96', '9.5'],
    ])(
      'takes only a key of the sort: %s accepts %s and refuses %s',
      (sort, accepted, refused) => {
        const scope = { ...SCOPE, sort };
        const scoped = { scope: sessionsCursorScope(scope) };

        expect(
          checkSessionsCursor(
            cursorOf({ ...scoped, key: accepted }),
            scope,
            MONTH,
          ),
        ).toBeUndefined();
        expect(
          checkSessionsCursor(
            cursorOf({ ...scoped, key: refused }),
            scope,
            MONTH,
          ),
        ).toBe(FOREIGN_CURSOR_MESSAGE);
      },
    );

    it("keeps a past date's cursor valid on a later day", () => {
      const scope = { ...SCOPE, span: { date: '2026-12-03' } };
      const firstDay = resolveUsageDayWindow('2026-12-03', NOW);
      const cursor = cursorOf({
        scope: sessionsCursorScope({ ...scope, from: firstDay.from }),
        to: firstDay.to.getTime(),
      });
      const later = resolveUsageDayWindow(
        '2026-12-03',
        new Date('2026-12-28T08:00:00.000Z'),
      );

      expect(
        checkSessionsCursor(cursor, { ...scope, from: later.from }, later),
      ).toBeUndefined();
    });
  });
});
