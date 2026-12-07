import { describe, expect, it } from 'vitest';
import {
  assertUpstreamCompletion,
  readFirstChoice,
  readFirstChoiceMessage,
} from '../utility-model-call';

const result = (status: number, error?: unknown) => ({
  response: { status, ok: status >= 200 && status < 300 },
  error,
});

describe('assertUpstreamCompletion', () => {
  it('does nothing on success', () => {
    expect(() =>
      assertUpstreamCompletion(result(200), 'Feature'),
    ).not.toThrow();
  });

  it('keeps a 403 as 403 with the subject in the message', () => {
    expect.assertions(2);
    try {
      assertUpstreamCompletion(result(403), 'Feature');
    } catch (error) {
      expect(error).toMatchObject({ status: 403 });
      expect((error as Error).message).toBe('Feature is not permitted');
    }
  });

  it('keeps a 429 as 429 with its body', () => {
    expect.assertions(2);
    try {
      assertUpstreamCompletion(result(429), 'Feature');
    } catch (error) {
      expect((error as { getStatus(): number }).getStatus()).toBe(429);
      expect((error as { getResponse(): unknown }).getResponse()).toEqual({
        statusCode: 429,
        error: 'Too Many Requests',
        message: 'Feature quota exceeded',
      });
    }
  });

  it('turns any other failed status into a 502 naming the subject', () => {
    expect.assertions(2);
    try {
      assertUpstreamCompletion(result(500), 'Feature');
    } catch (error) {
      expect(error).toMatchObject({ status: 502 });
      expect((error as Error).message).toBe('Feature failed');
    }
  });

  it('turns an error on an ok response into a 502', () => {
    expect(() =>
      assertUpstreamCompletion(result(200, { message: 'x' }), 'Feature'),
    ).toThrowError(expect.objectContaining({ status: 502 }));
  });
});

describe('readFirstChoice', () => {
  it('returns the finish reason and content of a normal body', () => {
    expect(
      readFirstChoice({
        choices: [
          { finish_reason: 'stop', message: { content: 'Hello' } },
          { finish_reason: 'length', message: { content: 'Other' } },
        ],
      }),
    ).toEqual({ finishReason: 'stop', content: 'Hello' });
  });

  it.each([
    ['null', null],
    ['a string', 'text'],
    ['a number', 5],
    ['an object without choices', {}],
    ['an empty choices list', { choices: [] }],
    ['choices that are not a list', { choices: 'x' }],
    ['a choice without a message', { choices: [{}] }],
  ])('returns undefined fields for %s', (_label, body) => {
    expect(readFirstChoice(body)).toEqual({
      finishReason: undefined,
      content: undefined,
    });
  });
});

describe('readFirstChoiceMessage', () => {
  it('returns the message of the first choice', () => {
    const message = { content: 'x', custom_content: { attachments: [] } };
    expect(
      readFirstChoiceMessage({ choices: [{ message }, { message: {} }] }),
    ).toBe(message);
  });

  it.each([
    ['null', null],
    ['a string', 'x'],
    ['no choices', {}],
    ['an empty list', { choices: [] }],
    ['a choice that is not an object', { choices: ['x'] }],
    ['a choice without a message', { choices: [{}] }],
  ])('returns undefined for %s', (_label, body) => {
    expect(readFirstChoiceMessage(body)).toBeUndefined();
  });
});
