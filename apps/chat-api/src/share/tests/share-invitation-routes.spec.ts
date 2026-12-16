import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';
import {
  LoginQueryDto,
  MAX_CALLBACK_URL_LENGTH,
} from '../../auth/dto/login-query.dto';
import { safeDecodeURIComponent } from '../../common/utils/uri';
import { ShareAccess } from '../dto/create-share-link.dto';
import {
  makeService,
  okResponse,
} from '../invitation/tests/share-invitation.fixtures';
import { getInvitationRoutePath } from '../utils/share-resource.util';

/*
 * chat-api cannot import the SPA's route enum across the Nx module boundary,
 * so the share-link prefixes in `share-resource.util.ts` are duplicated
 * literals. This spec reads `apps/chat/src/types/routes.ts` as text and fails
 * when either side changes alone, instead of the share link breaking silently.
 */
const FRONTEND_ROUTES_PATH = join(
  __dirname,
  '../../../../chat/src/types/routes.ts',
);

const INVITATION_ROUTES = [
  { member: 'SharedInvitation', sampleItemId: 'applications/bucket/app' },
  {
    member: 'ConversationSharedInvitation',
    sampleItemId: 'conversations/bucket/conversation',
  },
  {
    member: 'ProjectSharedInvitation',
    sampleItemId: 'projects/bucket/project',
  },
];

const readFrontendRoute = (source: string, member: string): string | null =>
  source.match(new RegExp(`^\\s*${member} = '([^']+)',`, 'm'))?.[1] ?? null;

describe('share-invitation routes match the frontend router', () => {
  it('finds the frontend route enum', () => {
    expect(existsSync(FRONTEND_ROUTES_PATH), FRONTEND_ROUTES_PATH).toBe(true);
  });

  it.each(INVITATION_ROUTES)(
    'ROUTES.$member equals the backend invitation route',
    ({ member, sampleItemId }) => {
      const source = readFileSync(FRONTEND_ROUTES_PATH, 'utf8');

      expect(readFrontendRoute(source, member), `ROUTES.${member}`).toBe(
        `${getInvitationRoutePath(sampleItemId)}/:invitationId`,
      );
    },
  );
});

describe('share link names its item', () => {
  it.each([
    {
      itemId: 'applications/bucket/app__1.0.0',
      expected:
        'https://example.com/catalog/shared/inv-1?item=applications%2Fbucket%2Fapp__1.0.0',
    },
    {
      itemId: 'applications/bucket/My%20app__1.0.0',
      expected:
        'https://example.com/catalog/shared/inv-1?item=applications%2Fbucket%2FMy%20app__1.0.0',
    },
    {
      itemId: 'applications/bucket/Мой агент__1.0.0',
      expected:
        'https://example.com/catalog/shared/inv-1?item=applications%2Fbucket%2F%D0%9C%D0%BE%D0%B9%20%D0%B0%D0%B3%D0%B5%D0%BD%D1%82__1.0.0',
    },
  ])(
    'appends the item id, encoded once, to the link of $itemId',
    async (sample) => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.shareResource).mockResolvedValue(
        okResponse({ invitationLink: '/v1/invitations/inv-1' }),
      );

      const { url } = await service.createShareLink(
        'token',
        'bucket',
        { itemId: sample.itemId, access: [ShareAccess.View] },
        'user-sub',
      );

      expect(url).toBe(sample.expected);
      expect(new URL(url).searchParams.get('item')).toBe(
        safeDecodeURIComponent(sample.itemId),
      );
    },
  );

  it.each([
    ['conversations/bucket/My%20chat', 'conversations/shared/inv-1'],
    ['projects/bucket/Q4 launch', 'projects/shared/inv-1'],
    ['prompts/bucket/Work/summarize', 'catalog/shared/inv-1'],
    ['skills/bucket/docs-helper', 'catalog/shared/inv-1'],
    ['toolsets/bucket/Search__1.0.0', 'catalog/shared/inv-1'],
    ['gpt-4o', 'catalog/shared/inv-1'],
  ])('leaves the link of %s without an item hint', async (itemId, route) => {
    const { service, dialClient } = makeService();
    vi.mocked(dialClient.client.shareResource).mockResolvedValue(
      okResponse({ invitationLink: '/v1/invitations/inv-1' }),
    );

    const { url } = await service.createShareLink(
      'token',
      'bucket',
      { itemId, access: [ShareAccess.View] },
      'user-sub',
    );

    expect(url).toBe(`https://example.com/${route}`);
  });

  describe('the length of the link', () => {
    const share = async (itemId: string) => {
      const { service, dialClient } = makeService();
      vi.mocked(dialClient.client.shareResource).mockResolvedValue(
        okResponse({ invitationLink: '/v1/invitations/inv-1' }),
      );
      const { url } = await service.createShareLink(
        'token',
        'bucket',
        { itemId, access: [ShareAccess.View] },
        'user-sub',
      );
      return url;
    };
    const asCallbackUrl = (url: string) => {
      const query = plainToInstance(LoginQueryDto, { callbackUrl: url });
      return validate(query, { whitelist: true, forbidNonWhitelisted: true });
    };

    it('leaves the hint out when a long non-ASCII application id would make the link longer than a login callback url', async () => {
      const folder = 'Ж'.repeat(200);
      const title = 'я'.repeat(200);
      const itemId = `applications/bucket/${folder}/${title}__1.0.0`;

      const url = await share(itemId);

      expect(url).toBe('https://example.com/catalog/shared/inv-1');
      expect(await asCallbackUrl(url)).toHaveLength(0);
      expect(
        `https://example.com/catalog/shared/inv-1?item=${encodeURIComponent(itemId)}`
          .length,
      ).toBeGreaterThan(MAX_CALLBACK_URL_LENGTH);
    });

    it('keeps the hint for a link just under the limit, and the link passes the login validation', async () => {
      const base = 'https://example.com/catalog/shared/inv-1?item=';
      const prefix = 'applications/bucket/';
      const room = MAX_CALLBACK_URL_LENGTH - base.length;
      const name = 'a'.repeat(room - encodeURIComponent(prefix).length);
      const url = await share(`${prefix}${name}`);

      expect(url.length).toBe(MAX_CALLBACK_URL_LENGTH);
      expect(url).toContain('?item=');
      expect(await asCallbackUrl(url)).toHaveLength(0);
    });

    it('drops the hint of a link one character over the limit', async () => {
      const base = 'https://example.com/catalog/shared/inv-1?item=';
      const prefix = 'applications/bucket/';
      const room = MAX_CALLBACK_URL_LENGTH - base.length;
      const name = 'a'.repeat(room - encodeURIComponent(prefix).length + 1);

      const url = await share(`${prefix}${name}`);

      expect(url).toBe('https://example.com/catalog/shared/inv-1');
    });
  });
});
