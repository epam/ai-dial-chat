import { errors as joseErrors } from 'jose';
import { errors as oidcErrors } from 'openid-client';
import { describe, expect, it } from 'vitest';
import {
  describeErrorForLog,
  describeUpstreamErrorBodyForLog,
  describeUpstreamFailureForLog,
  LOG_TEXT_MAX_LENGTH,
  readErrorLogFields,
  readStackLogFields,
  redactStackForLog,
  sanitizeLogText,
} from '../log-safe';

const ID_TOKEN =
  'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEiLCJub25jZSI6Im4ifQ.c2lnbmF0dXJl';

describe('sanitizeLogText', () => {
  it.each([
    ['CR/LF', 'a\r\nFAKE b', 'a FAKE b'],
    ['other C0 controls, TAB and DEL', 'a\u0000\tb\u007fc', 'a b c'],
    ['C1 controls', 'a\u0085b\u009bc', 'a b c'],
    ['Unicode line and paragraph separators', 'a b c', 'a b c'],
    ['bidi overrides and isolates', 'a‮b⁦c', 'a b c'],
  ])('replaces %s with a single space', (_label, input, expected) => {
    expect(sanitizeLogText(input)).toBe(expected);
  });

  it('keeps printable text, including non-ASCII, unchanged', () => {
    expect(sanitizeLogText('access_denied — Zugriff verweigert ✓')).toBe(
      'access_denied — Zugriff verweigert ✓',
    );
  });

  it('caps the length and marks the cut', () => {
    const result = sanitizeLogText('x'.repeat(10_000));

    expect(result).toBe(`${'x'.repeat(LOG_TEXT_MAX_LENGTH)}…`);
  });

  it('honours an explicit cap without splitting a surrogate pair', () => {
    expect(sanitizeLogText('ab😀cd', 3)).toBe('ab😀…');
  });
});

describe('describeErrorForLog', () => {
  it('reads only the name and message of an RPError and never its jwt', () => {
    const error = new oidcErrors.RPError({
      message: 'failed to validate JWT signature',
      jwt: ID_TOKEN,
    });

    const summary = describeErrorForLog(error);

    expect(summary).toBe('RPError: failed to validate JWT signature');
    expect(summary).not.toContain(ID_TOKEN);
  });

  it('adds the OP error code and HTTP status of an OPError', () => {
    const error = new oidcErrors.OPError(
      { error: 'invalid_grant', error_description: 'Code\r\nnot valid' },
      { statusCode: 400 } as never,
    );

    expect(describeErrorForLog(error)).toBe(
      'OPError: invalid_grant (Code not valid) [error=invalid_grant, status=400]',
    );
  });

  it('redacts JWTs and bearer credentials embedded in a message', () => {
    const error = new Error(
      `rejected ${ID_TOKEN} with Authorization: Bearer opaque-token-123`,
    );

    const summary = describeErrorForLog(error);

    expect(summary).toBe(
      'Error: rejected [redacted-jwt] with Authorization: Bearer [redacted]',
    );
    expect(summary).not.toContain('opaque-token-123');
  });

  it('redacts a JWT that the 4096-character read limit cuts before its signature', () => {
    const longPayload = Buffer.from(
      JSON.stringify({
        sub: 'user-1',
        email: 'jane@corp.example',
        groups: Array.from({ length: 400 }, (_, i) => `group-${i}`),
      }),
    ).toString('base64url');
    const longToken = `eyJhbGciOiJSUzI1NiJ9.${longPayload}.c2lnbmF0dXJl`;
    expect(longToken.length).toBeGreaterThan(4096);

    const summary = describeErrorForLog(
      new Error(`id token rejected: ${longToken}`),
    );

    expect(summary).toBe('Error: id token rejected: [redacted-jwt]');
  });

  it.each([
    [
      'a code and a message',
      { code: 'ECONNREFUSED', message: 'connect ECONNREFUSED 10.0.0.1:443' },
      'TypeError: fetch failed [cause=ECONNREFUSED: connect ECONNREFUSED 10.0.0.1:443]',
    ],
    [
      'a code only, as an AggregateError of every address',
      { code: 'ENOTFOUND', message: '' },
      'TypeError: fetch failed [cause=ENOTFOUND]',
    ],
    [
      'a message only',
      { message: 'unable to verify the first certificate' },
      'TypeError: fetch failed [cause=unable to verify the first certificate]',
    ],
  ])(
    'keeps the cause of a fetch failure with %s',
    (_label, cause, expected) => {
      expect(
        describeErrorForLog(new TypeError('fetch failed', { cause })),
      ).toBe(expected);
    },
  );

  it('reads only the code and redacted message of a cause', () => {
    const summary = describeErrorForLog(
      new TypeError('fetch failed', {
        cause: {
          code: 'UND_ERR_CONNECT_TIMEOUT',
          message: `Connect Timeout Error\r\nBearer opaque-token-123`,
          headers: { authorization: `Bearer ${ID_TOKEN}` },
        },
      }),
    );

    expect(summary).toBe(
      'TypeError: fetch failed [cause=UND_ERR_CONNECT_TIMEOUT: Connect Timeout Error Bearer [redacted]]',
    );
    expect(summary).not.toContain(ID_TOKEN);
  });

  it('ignores a cause that is not an object', () => {
    expect(
      describeErrorForLog(new Error('boom', { cause: `raw ${ID_TOKEN}` })),
    ).toBe('Error: boom');
  });

  it('describes a jose error by its class name', () => {
    expect(
      describeErrorForLog(
        new joseErrors.JWTExpired('"exp" claim timestamp check failed', {}),
      ),
    ).toBe('JWTExpired: "exp" claim timestamp check failed');
  });

  it.each([
    ['undefined', undefined, 'unknown error'],
    ['null', null, 'unknown error'],
    ['a thrown string', `raw ${ID_TOKEN}`, 'non-error string'],
    ['an object without name or message', { jwt: ID_TOKEN }, 'Error'],
  ])('summarizes %s without its contents', (_label, value, expected) => {
    expect(describeErrorForLog(value)).toBe(expected);
  });
});

describe('redactStackForLog', () => {
  it('keeps the stack frames and redacts tokens in its first line', () => {
    const error = new Error(
      `rejected ${ID_TOKEN} with Bearer opaque-token-123`,
    );

    const stack = redactStackForLog(error);

    expect(stack).toMatch(
      /^Error: rejected \[redacted-jwt\] with Bearer \[redacted\]\n\s+at .+:\d+:\d+/,
    );
    expect(stack).not.toContain('opaque-token-123');
  });

  it('never reads properties other than the stack', () => {
    const error = new oidcErrors.RPError({
      message: 'unexpected JWT alg received',
      jwt: ID_TOKEN,
    });

    expect(redactStackForLog(error)).not.toContain(ID_TOKEN);
  });

  it.each([
    ['undefined', undefined],
    ['a thrown string', `raw ${ID_TOKEN}`],
    ['a plain object with a stack', { stack: ID_TOKEN }],
  ])('returns undefined for %s', (_label, value) => {
    expect(redactStackForLog(value)).toBeUndefined();
  });
});

describe('readErrorLogFields', () => {
  it('reads the name, redacted message and redacted stack of an Error', () => {
    const error = new Error(
      `rejected ${ID_TOKEN}\r\nwith Bearer opaque-token-123`,
    );

    const fields = readErrorLogFields(error);

    expect(fields?.type).toBe('Error');
    expect(fields?.message).toBe(
      'rejected [redacted-jwt]\r\nwith Bearer [redacted]',
    );
    expect(fields?.stacktrace).toBe(redactStackForLog(error));
    expect(JSON.stringify(fields)).not.toContain('opaque-token-123');
  });

  it('keeps a message longer than the 200-character log-line cap', () => {
    const message = 'x'.repeat(500);

    expect(readErrorLogFields(new Error(message))?.message).toBe(message);
  });

  it('never reads the jwt an RPError copies onto itself', () => {
    const fields = readErrorLogFields(
      new oidcErrors.RPError({
        message: 'unexpected JWT alg received',
        jwt: ID_TOKEN,
      }),
    );

    expect(fields?.type).toBe('RPError');
    expect(fields?.message).toBe('unexpected JWT alg received');
    expect(JSON.stringify(fields)).not.toContain(ID_TOKEN);
  });

  it.each([
    ['undefined', undefined],
    ['a thrown string', `raw ${ID_TOKEN}`],
    ['a plain object shaped like an error', { name: 'Error', message: 'x' }],
  ])('returns undefined for %s', (_label, value) => {
    expect(readErrorLogFields(value)).toBeUndefined();
  });
});

describe('readStackLogFields', () => {
  it.each([
    ['a plain error', new TypeError('fetch failed')],
    ['an error with a multi-line message', new Error('first\nsecond')],
    ['an error without a message', new RangeError()],
    [
      'an error carrying a token in its message',
      new Error(`rejected ${ID_TOKEN} with Bearer opaque-token-123`),
    ],
  ])(
    'gives for the stack of %s what readErrorLogFields gives for the error',
    (_label, error) => {
      expect(readStackLogFields(error.stack as string)).toEqual(
        readErrorLogFields(error),
      );
    },
  );

  it('reads the type and message of a Node error with a code', () => {
    expect(
      readStackLogFields(
        'TypeError [ERR_INVALID_URL]: Invalid URL\n    at new URL (node:internal/url:1:1)',
      ),
    ).toMatchObject({ type: 'TypeError', message: 'Invalid URL' });
  });

  it('redacts a JWT and a bearer credential in every field', () => {
    const fields = readStackLogFields(
      `Error: rejected ${ID_TOKEN}\n    at Bearer opaque-token-123 (x.ts:1:1)`,
    );

    expect(fields.message).toBe('rejected [redacted-jwt]');
    expect(fields.stacktrace).toBe(
      'Error: rejected [redacted-jwt]\n    at Bearer [redacted] (x.ts:1:1)',
    );
  });

  it('keeps a string that is not a stack as the message of an Error', () => {
    expect(readStackLogFields('upstream said no')).toEqual({
      type: 'Error',
      message: 'upstream said no',
      stacktrace: 'upstream said no',
    });
  });
});

describe('describeUpstreamErrorBodyForLog', () => {
  it('reads message, type and code from a DIAL error envelope only', () => {
    const body = {
      error: {
        message: 'Model\r\nnot found',
        type: 'invalid_request_error',
        code: 404,
        param: ID_TOKEN,
      },
      headers: { authorization: `Bearer ${ID_TOKEN}` },
    };

    const summary = describeUpstreamErrorBodyForLog(body);

    expect(summary).toBe(
      'message=Model not found, type=invalid_request_error, code=404',
    );
    expect(summary).not.toContain(ID_TOKEN);
  });

  it('reads a bare error object and a string error field', () => {
    expect(describeUpstreamErrorBodyForLog({ code: 'bad' })).toBe('code=bad');
    expect(describeUpstreamErrorBodyForLog({ error: 'Forbidden' })).toBe(
      'message=Forbidden',
    );
  });

  it('redacts credentials in a string body', () => {
    expect(
      describeUpstreamErrorBodyForLog(`denied for Bearer ${ID_TOKEN}`),
    ).toBe('denied for Bearer [redacted]');
  });

  it.each([
    ['undefined', undefined, 'empty body'],
    ['an empty string', '', 'empty body'],
    ['an array', [ID_TOKEN], 'array body'],
    ['a number', 42, 'non-object body number'],
    [
      'an object without known fields',
      { token: ID_TOKEN },
      'body without message or code',
    ],
  ])('summarizes %s without its contents', (_label, value, expected) => {
    expect(describeUpstreamErrorBodyForLog(value)).toBe(expected);
  });
});

describe('describeUpstreamFailureForLog', () => {
  it('describes an Error by name and message', () => {
    expect(describeUpstreamFailureForLog(new TypeError('fetch failed'))).toBe(
      'TypeError: fetch failed',
    );
  });

  it('describes an SDK error body by its message and code', () => {
    expect(
      describeUpstreamFailureForLog({
        error: { message: 'Not allowed', code: '403' },
      }),
    ).toBe('message=Not allowed, code=403');
  });
});
