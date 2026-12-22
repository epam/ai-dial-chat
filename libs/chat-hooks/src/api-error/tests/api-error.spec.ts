import { ResponseError } from '@epam/ai-dial-chat-api-client';
import { describe, expect, it, vi } from 'vitest';
import {
  getAcceptInvitationErrorItemName,
  getApiErrorDetails,
  getApiErrorMessage,
  isConversationNotFoundError,
} from '../api-error';

const VALID_TRACEPARENT =
  '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
const VALID_TRACE_ID = '4bf92f3577b34da6a3ce929d0e0e4736';

describe('isConversationNotFoundError', () => {
  it('returns true for a 404 API response', () => {
    expect(
      isConversationNotFoundError({ response: { status: 404, json: vi.fn() } }),
    ).toBe(true);
  });

  it('returns false for a 502 API response', () => {
    expect(
      isConversationNotFoundError({ response: { status: 502, json: vi.fn() } }),
    ).toBe(false);
  });

  it('returns false for other statuses', () => {
    expect(
      isConversationNotFoundError({ response: { status: 400, json: vi.fn() } }),
    ).toBe(false);
  });
});

describe('getApiErrorMessage', () => {
  it('joins validation messages from API error responses', async () => {
    const error = {
      response: {
        json: vi.fn().mockResolvedValue({
          message: ['First validation error', 'Second validation error'],
          error: 'Bad Request',
          statusCode: 400,
        }),
      },
    };

    await expect(getApiErrorMessage(error)).resolves.toBe(
      'First validation error\nSecond validation error',
    );
  });

  it('returns string messages from API error responses', async () => {
    const error = {
      response: {
        json: vi.fn().mockResolvedValue({
          message: 'Deployment is not available',
          error: 'Bad Request',
          statusCode: 400,
        }),
      },
    };

    await expect(getApiErrorMessage(error)).resolves.toBe(
      'Deployment is not available',
    );
  });

  it('falls back to normal Error messages', async () => {
    await expect(getApiErrorMessage(new Error('Network error'))).resolves.toBe(
      'Network error',
    );
  });
});

describe('getApiErrorDetails', () => {
  it('preserves a domain code without consuming the response', async () => {
    const response = new Response(
      JSON.stringify({
        message: 'Unsupported',
        code: 'scheduledTaskSkillUnsupported',
      }),
      { status: 400 },
    );
    await expect(getApiErrorDetails({ response })).resolves.toMatchObject({
      status: 400,
      code: 'scheduledTaskSkillUnsupported',
    });
    expect(response.bodyUsed).toBe(false);
  });
  it('preserves the domain code and the upstream code and reason alongside the message', async () => {
    const response = new Response(
      JSON.stringify({
        message: 'DIAL Core returned a server error',
        code: 'scheduledTaskAdminConsentRequired',
        upstreamCode: 'consent_revoked',
        upstreamMessage: 'Application consent revoked',
      }),
      { status: 502 },
    );

    await expect(getApiErrorDetails({ response })).resolves.toMatchObject({
      message: 'DIAL Core returned a server error',
      code: 'scheduledTaskAdminConsentRequired',
      upstreamCode: 'consent_revoked',
      upstreamMessage: 'Application consent revoked',
    });
  });

  it('reports the field a rejection is about', async () => {
    const response = new Response(
      JSON.stringify({
        message: 'Unsupported context file type: bad.pdf',
        code: 'unsupported-file-type',
        field: 'bad.pdf',
      }),
      { status: 400 },
    );

    await expect(getApiErrorDetails({ response })).resolves.toMatchObject({
      code: 'unsupported-file-type',
      field: 'bad.pdf',
    });
  });

  it.each([
    ['absent', {}],
    ['not a string', { field: 42 }],
    ['empty', { field: '' }],
  ])('omits the field when it is %s', async (_, extra) => {
    const response = new Response(
      JSON.stringify({
        message: 'Rejected',
        code: 'capacity-exceeded',
        ...extra,
      }),
      { status: 413 },
    );

    const details = await getApiErrorDetails({ response });

    expect(details).not.toHaveProperty('field');
  });

  it('omits non-string or empty upstream fields', async () => {
    const response = new Response(
      JSON.stringify({
        message: 'Failed',
        upstreamCode: 42,
        upstreamMessage: '',
      }),
      { status: 502 },
    );

    const details = await getApiErrorDetails({ response });

    expect(details).not.toHaveProperty('upstreamCode');
    expect(details).not.toHaveProperty('upstreamMessage');
    expect(details.message).toBe('Failed');
  });

  it('resolves message and traceId from a generated-client ResponseError-shaped body', async () => {
    const response = new Response(
      JSON.stringify({
        message: 'Deployment is not available',
        error: 'Bad Request',
        statusCode: 400,
        traceparent: VALID_TRACEPARENT,
      }),
      { status: 400, headers: { 'content-type': 'application/json' } },
    );

    await expect(getApiErrorDetails({ response })).resolves.toEqual({
      status: 400,
      message: 'Deployment is not available',
      traceId: VALID_TRACE_ID,
    });
  });

  it('falls back to the response header when the body has no traceparent', async () => {
    const response = new Response(
      JSON.stringify({ message: 'Deployment is not available' }),
      {
        status: 400,
        headers: {
          'content-type': 'application/json',
          traceparent: VALID_TRACEPARENT,
        },
      },
    );

    await expect(getApiErrorDetails({ response })).resolves.toEqual({
      status: 400,
      message: 'Deployment is not available',
      traceId: VALID_TRACE_ID,
    });
  });

  it('resolves a base.ts-shaped error (only a header traceparent) identically', async () => {
    const response = new Response('plain text error', {
      status: 500,
      headers: { traceparent: VALID_TRACEPARENT },
    });

    await expect(getApiErrorDetails({ response })).resolves.toEqual({
      status: 500,
      message: null,
      traceId: VALID_TRACE_ID,
    });
  });

  it('resolves the message unchanged when no trace context exists anywhere', async () => {
    const response = new Response(
      JSON.stringify({ message: 'Deployment is not available' }),
      { status: 400, headers: { 'content-type': 'application/json' } },
    );

    await expect(getApiErrorDetails({ response })).resolves.toEqual({
      status: 400,
      message: 'Deployment is not available',
      traceId: undefined,
    });
  });

  it('rejects an all-zero trace ID', async () => {
    const response = new Response(
      JSON.stringify({
        message: 'Deployment is not available',
        traceparent: '00-00000000000000000000000000000000-00f067aa0ba902b7-01',
      }),
      { status: 400, headers: { 'content-type': 'application/json' } },
    );

    await expect(getApiErrorDetails({ response })).resolves.toMatchObject({
      traceId: undefined,
    });
  });

  it('rejects a truncated or uppercase traceparent without throwing', async () => {
    const response = new Response(
      JSON.stringify({
        message: 'Deployment is not available',
        traceparent: '00-4BF92F3577B34DA6A3CE929D0E0E4736-00f067aa0ba902b7-01',
      }),
      { status: 400, headers: { 'content-type': 'application/json' } },
    );

    await expect(getApiErrorDetails({ response })).resolves.toMatchObject({
      traceId: undefined,
    });
  });

  it('returns null message without throwing when the body is not JSON', async () => {
    const response = new Response('not json', { status: 502 });

    await expect(getApiErrorDetails({ response })).resolves.toEqual({
      status: 502,
      message: null,
      traceId: undefined,
    });
  });

  it('does not double-consume the response stream', async () => {
    const response = new Response(
      JSON.stringify({ message: 'Deployment is not available' }),
      { status: 400, headers: { 'content-type': 'application/json' } },
    );

    await getApiErrorDetails({ response });

    await expect(response.clone().json()).resolves.toEqual({
      message: 'Deployment is not available',
    });
  });
});

describe('getAcceptInvitationErrorItemName', () => {
  const refused = (body: unknown) =>
    new ResponseError(new Response(JSON.stringify(body), { status: 409 }));

  it('returns the shared item title from the error body', async () => {
    await expect(
      getAcceptInvitationErrorItemName(
        refused({ itemName: 'Quarterly report' }),
      ),
    ).resolves.toBe('Quarterly report');
  });

  it('returns undefined for an empty title or a non-JSON body', async () => {
    await expect(
      getAcceptInvitationErrorItemName(refused({ itemName: '' })),
    ).resolves.toBeUndefined();
    await expect(
      getAcceptInvitationErrorItemName(
        new ResponseError(new Response('oops', { status: 500 })),
      ),
    ).resolves.toBeUndefined();
  });

  it('returns undefined for an error that is not a ResponseError', async () => {
    await expect(
      getAcceptInvitationErrorItemName(new Error('offline')),
    ).resolves.toBeUndefined();
  });
});
