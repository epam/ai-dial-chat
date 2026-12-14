import {
  BadGatewayException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  DialAnalyticsFailure,
  describeDialAnalyticsFailure,
  recordSignalFailure,
  signalFailureOf,
} from '../dial-analytics-failure';
import { DialAnalyticsFailureReason } from '../types/dial-analytics-failure-reason';

const withFailure = (failure: DialAnalyticsFailure) =>
  new ServiceUnavailableException('DIAL Analytics is currently unavailable', {
    cause: failure,
  });

describe('describeDialAnalyticsFailure', () => {
  it.each([
    [DialAnalyticsFailure.answered(503), 'DIAL Analytics answered 503'],
    [
      DialAnalyticsFailure.of(DialAnalyticsFailureReason.TimedOut),
      'DIAL Analytics timed out',
    ],
    [
      DialAnalyticsFailure.of(DialAnalyticsFailureReason.Aborted),
      'DIAL Analytics call was aborted by the caller',
    ],
    [
      DialAnalyticsFailure.of(DialAnalyticsFailureReason.Unreachable),
      'DIAL Analytics was unreachable',
    ],
    [
      DialAnalyticsFailure.of(DialAnalyticsFailureReason.UnreadableBody),
      'DIAL Analytics answered an unreadable body',
    ],
    [
      DialAnalyticsFailure.unexpected('RangeError'),
      'DIAL Analytics call failed with RangeError',
    ],
  ])('describes the %o reason', (failure, phrase) => {
    expect(describeDialAnalyticsFailure(withFailure(failure))).toBe(phrase);
  });

  it('describes nothing for an exception that did not come from an ADAS call', () => {
    expect(
      describeDialAnalyticsFailure(new BadGatewayException('elsewhere')),
    ).toBeUndefined();
    expect(
      describeDialAnalyticsFailure(
        new Error('wrapped', { cause: new Error('inner') }),
      ),
    ).toBeUndefined();
    expect(describeDialAnalyticsFailure('a string')).toBeUndefined();
    expect(describeDialAnalyticsFailure(undefined)).toBeUndefined();
  });

  it('keeps a control character in an error name out of the phrase', () => {
    const failure = DialAnalyticsFailure.unexpected('Bad\nName');

    expect(describeDialAnalyticsFailure(withFailure(failure))).toBe(
      'DIAL Analytics call failed with Bad Name',
    );
  });
});

describe('recordSignalFailure', () => {
  it('keeps the reason beside the error without changing the error', () => {
    const error = new Error('client went away');

    recordSignalFailure(error, DialAnalyticsFailureReason.Aborted);

    expect(signalFailureOf(error)).toBe(DialAnalyticsFailureReason.Aborted);
    expect(Object.keys(error)).toEqual([]);
    expect(error.message).toBe('client went away');
  });

  it('records nothing for a primitive rejection or an unrecorded error', () => {
    recordSignalFailure('gone', DialAnalyticsFailureReason.TimedOut);

    expect(signalFailureOf('gone')).toBeUndefined();
    expect(signalFailureOf(new Error('other'))).toBeUndefined();
  });
});
