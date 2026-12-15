import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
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
      itemId: 'conversations/bucket/My%20chat',
      expected:
        'https://example.com/conversations/shared/inv-1?item=conversations%2Fbucket%2FMy%2520chat',
    },
    {
      itemId: 'projects/bucket/Q4 launch',
      expected:
        'https://example.com/projects/shared/inv-1?item=projects%2Fbucket%2FQ4%2520launch',
    },
  ])('appends the encoded item id to the link of $itemId', async (sample) => {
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
      sample.itemId.startsWith('projects/')
        ? 'projects/bucket/Q4%20launch'
        : sample.itemId,
    );
  });
});
