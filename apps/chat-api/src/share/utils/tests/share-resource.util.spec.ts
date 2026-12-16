import { describe, expect, it } from 'vitest';
import {
  collectApplicationIconResourceUrl,
  collectApplicationPromptResourceUrls,
  collectConversationResourceUrls,
  deriveInvitationExpiry,
  getInvitationRoutePath,
  getSharedConversationTitle,
  isAcceptedUsersLimitError,
  isAlreadyOwnedError,
  resolveResourceKind,
  toPublicItemId,
  toShareResourceUrl,
} from '../share-resource.util';

describe('resolveResourceKind', () => {
  it.each([
    ['applications/owner-bucket/my-app', 'APPLICATION'],
    ['toolsets/owner-bucket/my-toolset', 'TOOL_SET'],
    ['conversations/owner-bucket/my-chat', 'CONVERSATION'],
    ['skills/owner-bucket/team-a/docs-helper', 'SKILL'],
    ['prompts/owner-bucket/Work/AI/summarize', 'PROMPT'],
  ])('maps %s to %s', (itemId, kind) => {
    expect(resolveResourceKind(itemId)).toBe(kind);
  });

  it('throws for an unrecognized itemId prefix', () => {
    expect(() => resolveResourceKind('unknown/x/y')).toThrow(
      'Unrecognized resource kind for itemId: unknown/x/y',
    );
  });
});

describe('toShareResourceUrl', () => {
  it.each([
    [
      'percent-encodes a prompt resource id containing spaces',
      {
        itemId: 'prompts/owner-bucket/Work/AI/tone of voice',
        expected: 'prompts/owner-bucket/Work/AI/tone%20of%20voice',
      },
    ],
    [
      'leaves a full prompts/{bucket}/{path} itemId unmodified when already encoded',
      {
        itemId: 'prompts/my-bucket/Work/AI/summarize',
        expected: 'prompts/my-bucket/Work/AI/summarize',
      },
    ],
    [
      'leaves any non-prompt itemId untouched, with no per-kind qualification',
      {
        itemId: 'applications/other-bucket/my-app',
        expected: 'applications/other-bucket/my-app',
      },
    ],
    [
      'percent-encodes a project id with a space and URI-reserved characters',
      {
        itemId: 'projects/a1b2c3/marketing/Q4 launch #1?',
        expected: 'projects/a1b2c3/marketing/Q4%20launch%20%231%3F',
      },
    ],
    [
      'does not double-encode an already-encoded project id',
      {
        itemId: 'projects/a1b2c3/Q4%20launch',
        expected: 'projects/a1b2c3/Q4%20launch',
      },
    ],
    [
      'leaves a skill itemId with a space unmodified',
      {
        itemId: 'skills/owner-bucket/team a/docs helper',
        expected: 'skills/owner-bucket/team a/docs helper',
      },
    ],
  ])('%s', (_name, { itemId, expected }) => {
    expect(toShareResourceUrl(itemId)).toBe(expected);
  });
});

describe('toPublicItemId', () => {
  it('decodes a project url read back from DIAL Core to the id the projects module uses', () => {
    expect(toPublicItemId('projects/a1b2c3/marketing/Q4%20launch')).toBe(
      'projects/a1b2c3/marketing/Q4 launch',
    );
  });

  it('leaves a conversation url untouched', () => {
    expect(toPublicItemId('conversations/a1b2c3/My%20chat')).toBe(
      'conversations/a1b2c3/My%20chat',
    );
  });
});

describe('getInvitationRoutePath', () => {
  it('routes a conversation itemId to the conversation accept-invitation path', () => {
    expect(getInvitationRoutePath('conversations/bucket/my-chat.json')).toBe(
      '/conversations/shared',
    );
  });

  it('routes any other itemId to the catalog accept-invitation path', () => {
    expect(getInvitationRoutePath('applications/my-bucket/my-app')).toBe(
      '/catalog/shared',
    );
    expect(getInvitationRoutePath('prompts/my-bucket/Work/AI/summarize')).toBe(
      '/catalog/shared',
    );
  });
});

describe('isAlreadyOwnedError', () => {
  it('detects a DIAL Core "already belong to you" error body', () => {
    expect(isAlreadyOwnedError('Resource gpt-4o already belong to you')).toBe(
      true,
    );
  });

  it('is case-insensitive', () => {
    expect(isAlreadyOwnedError('RESOURCE ALREADY BELONG TO YOU')).toBe(true);
  });

  it('returns false for an unrelated error body', () => {
    expect(isAlreadyOwnedError('Invitation has expired')).toBe(false);
  });

  it('returns false for a non-string error body', () => {
    expect(isAlreadyOwnedError({ message: 'already belong' })).toBe(false);
  });
});

describe('isAcceptedUsersLimitError', () => {
  it.each([
    'Limit is exceeded on the number of accepted users for the invitation: abc123',
    'Limit is exceeded on the number of accepted users for the resource: gpt-4o',
  ])('detects the DIAL Core limit error body %s', (body) => {
    expect(isAcceptedUsersLimitError(body)).toBe(true);
  });

  it('returns false for an unrelated error body', () => {
    expect(
      isAcceptedUsersLimitError('Resource gpt-4o already belong to you'),
    ).toBe(false);
  });

  it('returns false for a non-string error body', () => {
    expect(
      isAcceptedUsersLimitError({ message: 'number of accepted users' }),
    ).toBe(false);
  });
});

describe('getSharedConversationTitle', () => {
  it('returns the decoded title of a conversation resource url', () => {
    expect(
      getSharedConversationTitle(
        'conversations/owner-bucket/folder/gpt-4o__Quarterly%20plan',
      ),
    ).toBe('Quarterly plan');
  });

  it('strips the version of an application deployment conversation', () => {
    expect(
      getSharedConversationTitle(
        'conversations/owner-bucket/applications/app-bucket/my-app__1.0.0__Ideas',
      ),
    ).toBe('Ideas');
  });

  it('returns undefined for a non-conversation resource url', () => {
    expect(getSharedConversationTitle('prompts/owner-bucket/My prompt')).toBe(
      undefined,
    );
  });
});

describe('collectConversationResourceUrls', () => {
  it('collects unique file attachments referenced by messages, stages, and citations', () => {
    const conversation = {
      messages: [
        {
          custom_content: {
            attachments: [
              { url: 'files/owner-bucket/report.pdf' },
              { url: 'https://example.com/public.pdf' },
              { data: 'aW5saW5l' },
            ],
            annotations: [
              {
                body: {
                  source: {
                    attachment: { url: 'files/owner-bucket/citation.pdf' },
                  },
                },
              },
            ],
          },
        },
        {
          custom_content: {
            attachments: [
              { url: 'files/owner-bucket/report.pdf' },
              { reference_url: 'files/owner-bucket/source.pdf#page=2' },
            ],
            stages: [
              {
                attachments: [{ url: 'files/owner-bucket/generated.csv' }],
              },
            ],
          },
        },
      ],
    };

    expect(collectConversationResourceUrls(conversation)).toEqual([
      'files/owner-bucket/report.pdf',
      'files/owner-bucket/citation.pdf',
      'files/owner-bucket/source.pdf',
      'files/owner-bucket/generated.csv',
    ]);
  });

  it('encodes a raw file url and collapses its raw and encoded spellings to one entry', () => {
    const conversation = {
      messages: [
        {
          custom_content: {
            attachments: [
              { url: 'files/owner-bucket/my report.pdf' },
              { url: 'files/owner-bucket/my%20report.pdf' },
              { url: 'files/owner-bucket/out/50%2525%20done.csv' },
            ],
          },
        },
      ],
    };

    expect(collectConversationResourceUrls(conversation)).toEqual([
      'files/owner-bucket/my%20report.pdf',
      'files/owner-bucket/out/50%2525%20done.csv',
    ]);
  });

  it('returns an empty array when the conversation has no messages', () => {
    expect(collectConversationResourceUrls({})).toEqual([]);
    expect(collectConversationResourceUrls(null)).toEqual([]);
    expect(collectConversationResourceUrls(undefined)).toEqual([]);
  });
});

describe('collectApplicationPromptResourceUrls', () => {
  it('returns the prompt url for a single dial-prompt skill', () => {
    expect(
      collectApplicationPromptResourceUrls({
        application_properties: {
          skills: [
            { type: 'dial-prompt', url: 'prompts/owner-bucket/my-prompt' },
          ],
        },
      }),
    ).toEqual(['prompts/owner-bucket/my-prompt']);
  });

  it('deduplicates repeated prompt urls in first-seen order', () => {
    expect(
      collectApplicationPromptResourceUrls({
        application_properties: {
          skills: [
            { type: 'dial-prompt', url: 'prompts/owner-bucket/first' },
            { type: 'dial-prompt', url: 'prompts/owner-bucket/second' },
            { type: 'dial-prompt', url: 'prompts/owner-bucket/first' },
          ],
        },
      }),
    ).toEqual(['prompts/owner-bucket/first', 'prompts/owner-bucket/second']);
  });

  it('deduplicates encoded and unencoded forms of the same prompt url', () => {
    expect(
      collectApplicationPromptResourceUrls({
        application_properties: {
          skills: [
            { type: 'dial-prompt', url: 'prompts/owner-bucket/My prompt' },
            { type: 'dial-prompt', url: 'prompts/owner-bucket/My%20prompt' },
          ],
        },
      }),
    ).toEqual(['prompts/owner-bucket/My%20prompt']);
  });

  it('ignores non-dial-prompt skill entries', () => {
    expect(
      collectApplicationPromptResourceUrls({
        application_properties: {
          skills: [
            { type: 'custom', content: 'inline' },
            { type: 'dial-prompt', url: 'prompts/owner-bucket/kept' },
            { type: 'unknown-kind', url: 'prompts/owner-bucket/dropped' },
          ],
        },
      }),
    ).toEqual(['prompts/owner-bucket/kept']);
  });

  it('drops urls that are not DIAL prompt resource urls', () => {
    expect(
      collectApplicationPromptResourceUrls({
        application_properties: {
          skills: [
            { type: 'dial-prompt', url: 'files/owner-bucket/report.pdf' },
            { type: 'dial-prompt', url: 'https://example.com/prompt' },
            { type: 'dial-prompt', url: 'prompts/owner-bucket/kept' },
          ],
        },
      }),
    ).toEqual(['prompts/owner-bucket/kept']);
  });

  it('strips a #-fragment suffix from a skill url', () => {
    expect(
      collectApplicationPromptResourceUrls({
        application_properties: {
          skills: [
            {
              type: 'dial-prompt',
              url: 'prompts/owner-bucket/my-prompt#variables',
            },
            { type: 'dial-prompt', url: 'prompts/owner-bucket/other' },
          ],
        },
      }),
    ).toEqual(['prompts/owner-bucket/my-prompt', 'prompts/owner-bucket/other']);
  });

  it.each([
    [
      'drops a skill url containing a `..` path-traversal segment',
      { url: 'prompts/owner-bucket/../../other-bucket/target' },
    ],
    [
      'drops a percent-encoded `..` traversal segment that decodes after normalization',
      { url: 'prompts/owner-bucket/%2E%2E/other-bucket/target' },
    ],
    [
      'drops a `..` traversal hidden behind a percent-encoded slash (`%2F`)',
      { url: 'prompts/owner-bucket/..%2F..%2Fother-bucket/target' },
    ],
  ])('%s', (_name, { url }) => {
    expect(
      collectApplicationPromptResourceUrls({
        application_properties: {
          skills: [
            { type: 'dial-prompt', url },
            { type: 'dial-prompt', url: 'prompts/owner-bucket/kept' },
          ],
        },
      }),
    ).toEqual(['prompts/owner-bucket/kept']);
  });

  it('skips entries whose url is not a string', () => {
    expect(
      collectApplicationPromptResourceUrls({
        application_properties: {
          skills: [
            { type: 'dial-prompt', url: 42 },
            { type: 'dial-prompt', url: { path: 'prompts/x/y' } },
            { type: 'dial-prompt', url: 'prompts/owner-bucket/kept' },
          ],
        },
      }),
    ).toEqual(['prompts/owner-bucket/kept']);
  });

  it('skips entries that are not objects', () => {
    expect(
      collectApplicationPromptResourceUrls({
        application_properties: {
          skills: [
            null,
            'prompts/owner-bucket/stray',
            { type: 'dial-prompt', url: 'prompts/owner-bucket/kept' },
          ],
        },
      }),
    ).toEqual(['prompts/owner-bucket/kept']);
  });

  it('returns [] when skills is not an array', () => {
    expect(
      collectApplicationPromptResourceUrls({
        application_properties: { skills: 'not-an-array' },
      }),
    ).toEqual([]);
  });

  it('returns [] when application_properties is not an object', () => {
    expect(
      collectApplicationPromptResourceUrls({
        application_properties: 'not-an-object',
      }),
    ).toEqual([]);
  });

  it('returns [] when application_properties is absent', () => {
    expect(collectApplicationPromptResourceUrls({})).toEqual([]);
  });

  it('returns [] when the application itself is not an object', () => {
    expect(collectApplicationPromptResourceUrls(null)).toEqual([]);
    expect(collectApplicationPromptResourceUrls(undefined)).toEqual([]);
    expect(collectApplicationPromptResourceUrls('string')).toEqual([]);
  });
});

describe('collectApplicationIconResourceUrl', () => {
  it('returns an uploaded iconUrl file resource', () => {
    expect(
      collectApplicationIconResourceUrl({
        iconUrl: 'files/owner-bucket/icons/app.png',
      }),
    ).toBe('files/owner-bucket/icons/app.png');
  });

  it('falls back to icon_url', () => {
    expect(
      collectApplicationIconResourceUrl({
        icon_url: 'files/owner-bucket/icons/app.png',
      }),
    ).toBe('files/owner-bucket/icons/app.png');
  });

  it('strips query strings and fragments', () => {
    expect(
      collectApplicationIconResourceUrl({
        iconUrl: 'files/owner-bucket/icons/app.png?v=2#view',
      }),
    ).toBe('files/owner-bucket/icons/app.png');
  });

  it.each([
    'https://example.com/app.png',
    'app-theme-icon.svg',
    'files/owner-bucket/../other/app.png',
    'files/owner-bucket/..%2Fother%2Fapp.png',
    '',
  ])('returns undefined for %s', (iconUrl) => {
    expect(collectApplicationIconResourceUrl({ iconUrl })).toBeUndefined();
  });

  it('returns undefined when the icon is absent or not a string', () => {
    expect(collectApplicationIconResourceUrl({})).toBeUndefined();
    expect(collectApplicationIconResourceUrl({ iconUrl: 42 })).toBeUndefined();
    expect(collectApplicationIconResourceUrl(null)).toBeUndefined();
  });
});

describe('deriveInvitationExpiry', () => {
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;
  const T = 1_790_000_000_000;

  it('returns the whole-day TTL of a freshly created invitation', () => {
    expect(
      deriveInvitationExpiry({ createdAt: T, expireAt: T + 7 * DAY }, T),
    ).toEqual({ expiresInDays: 7, expiresInHours: 168 });
  });

  it('rounds a partial day up while keeping the exact hours', () => {
    expect(
      deriveInvitationExpiry({ createdAt: T, expireAt: T + 36 * HOUR }, T),
    ).toEqual({ expiresInDays: 2, expiresInHours: 36 });
  });

  it('reports a TTL shorter than a day in hours', () => {
    expect(
      deriveInvitationExpiry({ createdAt: T, expireAt: T + HOUR }, T + 50),
    ).toEqual({ expiresInDays: 1, expiresInHours: 1 });
  });

  it('rounds a partial hour up', () => {
    expect(
      deriveInvitationExpiry({ createdAt: T, expireAt: T + 90 * 60_000 }, T),
    ).toEqual({ expiresInDays: 1, expiresInHours: 2 });
  });

  it('does not add a unit when the BFF clock runs behind DIAL Core', () => {
    expect(
      deriveInvitationExpiry(
        { createdAt: T, expireAt: T + 3 * DAY },
        T - 5_000,
      ),
    ).toEqual({ expiresInDays: 3, expiresInHours: 72 });
  });

  it('reports remaining time when the BFF clock runs ahead of createdAt', () => {
    expect(
      deriveInvitationExpiry(
        { createdAt: T, expireAt: T + 3 * DAY },
        T + 2 * DAY,
      ),
    ).toEqual({ expiresInDays: 1, expiresInHours: 24 });
  });

  it('falls back to the current time when createdAt is missing', () => {
    expect(deriveInvitationExpiry({ expireAt: T + 5 * DAY }, T)).toEqual({
      expiresInDays: 5,
      expiresInHours: 120,
    });
  });

  it.each([undefined, Number.NaN, Number.POSITIVE_INFINITY])(
    'returns undefined when expireAt is %s',
    (expireAt) => {
      expect(
        deriveInvitationExpiry({ createdAt: T, expireAt }, T),
      ).toBeUndefined();
    },
  );

  it('returns undefined when expireAt is not after the reference time', () => {
    expect(
      deriveInvitationExpiry({ createdAt: T, expireAt: T }, T),
    ).toBeUndefined();
    expect(
      deriveInvitationExpiry({ createdAt: T, expireAt: T - DAY }, T),
    ).toBeUndefined();
  });

  it('returns undefined when expireAt looks like epoch seconds', () => {
    expect(
      deriveInvitationExpiry(
        { expireAt: Math.floor(T / 1000) + 3 * 86_400 },
        T,
      ),
    ).toBeUndefined();
  });
});
