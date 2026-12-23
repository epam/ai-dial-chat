import type { components } from '@epam/ai-dial-typescript-sdk';
import { MAX_CALLBACK_URL_LENGTH } from '../../auth/dto/login-query.dto';
import { encodeDialResourcePath } from '../../common/utils/encode-dial-path';
import { safeDecodeURIComponent } from '../../common/utils/uri';
import {
  decodeSegment,
  isDotSegment,
} from '../../common/validators/dial-core-rules';
import { collectConversationAttachmentUrls } from '../../conversations/utils/conversation-attachments.util';
import {
  getConversationTitleFromName,
  isApplicationDeploymentPath,
} from '../../conversations/utils/conversation.utils';
import {
  encodeDialFilePath,
  toPlainDialPath,
} from '../../files/dial-resource-path.util';
import { isPromptResourceUrl } from '../../prompts/utils/prompt-mapper.util';
import { normalizeResourceUrl } from '../../publish/dependencies/publish-dependency.util';

type ResourceKind = components['schemas']['ResourceTypes'];

type Invitation = components['schemas']['Invitation'];

/*
 * `discardShared`/`revokeShared`/`getRecipientsCount` always receive an
 * `itemId` that is already a full DIAL Core resource url — the DTO's regex
 * validation enforces one of these prefixes before this ever runs — so
 * `resolveResourceKind` below always finds a match. This table exists purely
 * to translate that prefix into the `resourceTypes` filter
 * `getSharedResources` expects.
 */
const RESOURCE_KIND_BY_PREFIX: [prefix: string, kind: ResourceKind][] = [
  ['applications/', 'APPLICATION'],
  ['toolsets/', 'TOOL_SET'],
  ['conversations/', 'CONVERSATION'],
  ['skills/', 'SKILL'],
  ['prompts/', 'PROMPT'],
  ['projects/', 'PROJECT'],
];

export const resolveResourceKind = (itemId: string): ResourceKind => {
  const match = RESOURCE_KIND_BY_PREFIX.find(([prefix]) =>
    itemId.startsWith(prefix),
  );
  if (!match)
    throw new Error(`Unrecognized resource kind for itemId: ${itemId}`);
  return match[1];
};

/*
 * DIAL Core project ids the chat hands out are decoded: the projects module
 * rebuilds them from Core's decoded `name`/`parentPath` (`projects.mapper.ts`)
 * and encodes them itself at every Core call (`encodeDialResourcePath`). The
 * share module must do the same, or a project named `Q4 launch` reaches
 * Core's share API with a raw space, which Core's URI check rejects.
 */
const PROJECT_RESOURCE_PREFIX = 'projects/';

/** Kinds whose public `itemId` is the decoded path and must be re-encoded for Core. */
const hasDecodedItemId = (itemId: string): boolean =>
  isPromptResourceUrl(itemId) || itemId.startsWith(PROJECT_RESOURCE_PREFIX);

/*
 * Prompts and projects are the resource kinds whose public `itemId` is
 * deliberately decoded back to a raw, human-readable DIAL Core resource path
 * (`buildPromptId` rebuilds it from a `safeDecodeURIComponent`d metadata
 * url — see `urlToPromptPath` — so folder/prompt names with spaces stay
 * literal wherever the id is displayed). Every other kind's listing passes
 * DIAL Core's own metadata url straight through unchanged (conversations:
 * `conversation-listing.service.ts`; applications/toolsets: `raw.id` in
 * their mapper utils), so their `itemId` already matches whatever encoded
 * or unencoded form DIAL Core itself uses — re-encoding it here would risk
 * disagreeing with that native form. Only prompts and projects need
 * re-encoding back to DIAL Core's canonical form before this direct SDK call
 * boundary. A project name cannot contain `%` (`isValidDialEntityName`), so
 * `encodeDialResourcePath`'s decode-first step cannot alter one.
 *
 * TODO: once prompts stop decoding at listing time (aligning them with the
 * conversations pattern — using metadata's native `name`/`parentPath`
 * fields instead of deriving from a decoded path), this conditional goes
 * away entirely and `itemId` can be used as-is for every kind.
 */
export const toShareResourceUrl = (itemId: string): string =>
  hasDecodedItemId(itemId) ? encodeDialResourcePath(itemId) : itemId;

/*
 * The inverse of `toShareResourceUrl`, applied to an itemId read back out of
 * DIAL Core (e.g. an invitation's `resources[].url`). A prompt was stored
 * percent-encoded when the share link was created, but the frontend's
 * catalog item ids for prompts are the decoded, human-readable form
 * (`buildPromptId`) — so an accepted prompt invitation that redirected with
 * the encoded form matched nothing in the catalog and silently left the
 * details panel closed. A project invitation lands on the project view the
 * same way, so its id is decoded too. Every other kind's id is passed through
 * unchanged, for the same reason `toShareResourceUrl` leaves it alone.
 */
export const toPublicItemId = (itemId: string): string =>
  hasDecodedItemId(itemId)
    ? itemId.split('/').map(safeDecodeURIComponent).join('/')
    : itemId;

/*
 * The generated share link must point at a frontend route the SPA can
 * render (which then accepts the invitation and redirects into the shared
 * resource), not at DIAL Core's own `/v1/invitations/{id}` API path. Which
 * frontend route depends on the resource kind: catalog entities land on the
 * catalog accept-invitation route, conversations on the conversation one, so
 * each redirects into the right place after acceptance.
 *
 * These literals mirror `ROUTES.SharedInvitation`,
 * `ROUTES.ConversationSharedInvitation` and `ROUTES.ProjectSharedInvitation`
 * in `apps/chat/src/types/routes.ts`; chat-api cannot import that enum across
 * the Nx module boundary. `share/tests/share-invitation-routes.spec.ts`
 * compares both sides and fails when only one of them changes.
 */
const CATALOG_SHARE_INVITATION_ROUTE_PATH = '/catalog/shared';
const CONVERSATION_SHARE_INVITATION_ROUTE_PATH = '/conversations/shared';
const PROJECT_SHARE_INVITATION_ROUTE_PATH = '/projects/shared';

/** DIAL Core conversation resource paths always start with this prefix. */
export const CONVERSATION_RESOURCE_PREFIX = 'conversations/';
export const FILE_RESOURCE_PREFIX = 'files/';

export const getInvitationRoutePath = (itemId: string): string => {
  if (itemId.startsWith(CONVERSATION_RESOURCE_PREFIX)) {
    return CONVERSATION_SHARE_INVITATION_ROUTE_PATH;
  }
  if (itemId.startsWith(PROJECT_RESOURCE_PREFIX)) {
    return PROJECT_SHARE_INVITATION_ROUTE_PATH;
  }
  return CATALOG_SHARE_INVITATION_ROUTE_PATH;
};

/** Prefixes of the kinds an invitation can hold, from the one the recipient should land on to the one that only supports it. */
const SHARED_RESOURCE_PRIORITY = [
  CONVERSATION_RESOURCE_PREFIX,
  PROJECT_RESOURCE_PREFIX,
  'applications/',
  'skills/',
  'toolsets/',
  'prompts/',
];

/**
 * The position of a resource in the order the recipient is taken to: lower first, an unknown kind after the known
 * ones and before files.
 * @param resourceUrl - a resource url of an invitation
 */
const getSharedResourceRank = (resourceUrl: string): number => {
  if (resourceUrl.startsWith(FILE_RESOURCE_PREFIX)) {
    return SHARED_RESOURCE_PRIORITY.length + 1;
  }
  const rank = SHARED_RESOURCE_PRIORITY.findIndex((prefix) =>
    resourceUrl.startsWith(prefix),
  );
  return rank === -1 ? SHARED_RESOURCE_PRIORITY.length : rank;
};

/**
 * Picks the resource of an invitation the recipient is taken to. DIAL Core does not keep the order of an invitation's
 * resources, so the link's own hint wins when it names one of them, and otherwise the first resource of the highest-priority kind is used.
 * @param resources - resources of the peeked invitation
 * @param itemIdHint - the `item` of the share link, when the page sent it; ignored when longer than a share link can be (`MAX_CALLBACK_URL_LENGTH`), so it never fails the accept
 * @returns the chosen resource, or `undefined` when the invitation holds no resource with a url
 */
export const selectSharedResource = <T extends { url?: string }>(
  resources: T[],
  itemIdHint?: string,
): T | undefined => {
  const withUrl = resources.filter(
    (resource): resource is T & { url: string } => resource.url != null,
  );
  if (itemIdHint != null && itemIdHint.length <= MAX_CALLBACK_URL_LENGTH) {
    const decodedHint = safeDecodeURIComponent(itemIdHint);
    const hinted = withUrl.find(
      ({ url }) => safeDecodeURIComponent(url) === decodedHint,
    );
    if (hinted != null) return hinted;
  }

  let best: (T & { url: string }) | undefined;
  for (const resource of withUrl) {
    if (
      best == null ||
      getSharedResourceRank(resource.url) < getSharedResourceRank(best.url)
    ) {
      best = resource;
    }
  }
  return best;
};

/*
 * DIAL Core rejects `?accept=true` with 400 and a body like
 * `"Resource <id> already belong to you"` when the invited user already owns
 * (or previously accepted) the shared resource — e.g. opening your own share
 * link, or reopening a link you already accepted. That's not a real failure:
 * the user already has access, so the accept call is a no-op and the UI
 * should still open the resource's details panel rather than showing an
 * error. Detected by substring match since DIAL Core doesn't give this case
 * its own status code or a machine-readable error field.
 */
export const isAlreadyOwnedError = (errorBody: unknown): boolean =>
  typeof errorBody === 'string' &&
  errorBody.toLowerCase().includes('already belong');

/*
 * DIAL Core rejects `?accept=true` with 400 and a body like
 * `"Limit is exceeded on the number of accepted users for the invitation: <id>"`
 * (or `... for the resource: <url>`) once the share's `maxAcceptedUsers` is
 * reached. Like `isAlreadyOwnedError`, this case has no dedicated status code
 * or machine-readable field upstream, so it is detected by substring match.
 */
export const isAcceptedUsersLimitError = (errorBody: unknown): boolean =>
  typeof errorBody === 'string' &&
  errorBody.toLowerCase().includes('number of accepted users');

/**
 * Title of a shared conversation, derived from its DIAL Core resource url
 * (`conversations/{bucket}/{...folders}/{filename}`). Returns undefined for
 * any other resource kind or when the url carries no filename.
 */
export const getSharedConversationTitle = (
  resourceUrl: string,
): string | undefined => {
  if (!resourceUrl.startsWith(CONVERSATION_RESOURCE_PREFIX)) return undefined;
  const segments = resourceUrl.split('/');
  if (segments.length < 3) return undefined;
  const filename = safeDecodeURIComponent(segments.at(-1) ?? '');
  const folderPath = segments
    .slice(2, -1)
    .map(safeDecodeURIComponent)
    .join('/');
  const title = getConversationTitleFromName(
    filename,
    isApplicationDeploymentPath(folderPath),
  ).trim();
  return title || undefined;
};

/**
 * Whether a stored resource url has a `.` or `..` path segment, written literally or percent-encoded, after its
 * `?query` and `#fragment` are dropped. Such a url can walk out of its bucket when it is fetched or sent, so
 * sharing never treats it as a dependency: it is not listed, not read and not sent.
 * @param resourceUrl - a DIAL Core resource url as stored in an entity or a conversation
 */
export const hasDotPathSegment = (resourceUrl: string): boolean =>
  normalizeResourceUrl(resourceUrl)
    .split('/')
    .some((segment) => decodeSegment(segment).split('/').some(isDotSegment));

/**
 * The form in which two spellings of one resource url are equal: query, fragment and legacy prefix dropped, percent-decoded.
 * @param resourceUrl - a DIAL Core resource url in any encoding
 */
export const toComparableResourceUrl = (resourceUrl: string): string =>
  safeDecodeURIComponent(normalizeResourceUrl(resourceUrl));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * Collects unique DIAL file resources referenced by messages, stages, and
 * citations, each in DIAL Core's encoded form.
 * @param conversation - a stored conversation body
 */
export const collectConversationResourceUrls = (
  conversation: unknown,
): string[] => {
  const resourceUrls = new Set<string>();
  for (const value of collectConversationAttachmentUrls(conversation)) {
    const resourceUrl = normalizeResourceUrl(value);
    if (resourceUrl.startsWith(FILE_RESOURCE_PREFIX)) {
      /*
       * A generated file can be referenced raw (`files/b/my report.pdf`), and
       * DIAL Core rejects a share whose url holds a raw space. Decoding each
       * segment once and encoding it once gives one canonical url, so raw and
       * encoded spellings of the same file also collapse to one entry.
       */
      resourceUrls.add(encodeDialFilePath(toPlainDialPath(resourceUrl)));
    }
  }
  return [...resourceUrls];
};

/*
 * The only `application_properties.skills[]` entry shape that references a
 * separate DIAL resource this repo must grant access to. A quick app's
 * `application_properties` is authored by the embedded Quick Apps editor and
 * treated as opaque here — so this is a defensive literal match against
 * `type === 'dial-prompt'`, not an import of the editor's `QuickApp2Config`
 * type (which lives in the editor package, not this repo). Every other skill
 * entry shape (`type: 'custom'`, future kinds) carries inline content or no
 * resource url and is left alone.
 */
const DIAL_PROMPT_SKILL_TYPE = 'dial-prompt';

interface DialPromptSkillEntry {
  type?: unknown;
  url?: unknown;
}

/*
 * Collects unique prompt resource urls referenced by a quick app's
 * `application_properties.skills[]`. Only `type: 'dial-prompt'` entries carry
 * a separate DIAL prompt resource (`prompts/{bucket}/...`) that must be
 * granted alongside the app; other skill kinds and the `custom` system prompt
 * hold content inline and share nothing. `application_properties` is opaque
 * (authored by the embedded Quick Apps editor), so the walk is defensive — a
 * missing/malformed `skills` array yields no urls rather than throwing. Each
 * url is stripped of `#`-fragments, rejected if it contains a `..` traversal
 * segment, and normalized through `toShareResourceUrl` before deduping so
 * encoded/decoded variants of the same prompt collapse to one entry.
 */
export const collectApplicationPromptResourceUrls = (
  application: unknown,
): string[] => {
  if (!isRecord(application)) return [];
  const properties = application.application_properties;
  if (!isRecord(properties)) return [];

  const skills = properties.skills;
  if (!Array.isArray(skills)) return [];

  const resourceUrls = new Set<string>();
  for (const entry of skills as DialPromptSkillEntry[]) {
    if (!isRecord(entry)) continue;
    if (entry.type !== DIAL_PROMPT_SKILL_TYPE) continue;
    if (typeof entry.url !== 'string') continue;

    // Strip `#`-fragments — a fragment identifies a view, not a distinct resource.
    const resourceUrl = entry.url.split('#', 1)[0];
    if (!isPromptResourceUrl(resourceUrl)) continue;

    // Normalize before dedup so encoded/decoded variants collapse to one entry.
    const normalizedUrl = toShareResourceUrl(resourceUrl);

    /*
     * Drop `..` traversal segments. Decode the full url before splitting so a
     * `%2F`-encoded slash (e.g. `..%2F..%2Fother`) can't hide a `..` segment
     * from the check — `encodeDialResourcePath` decodes each segment but splits
     * on `/` first, so `%2F` inside a segment survives as a literal.
     */
    if (safeDecodeURIComponent(normalizedUrl).split('/').includes('..'))
      continue;

    resourceUrls.add(normalizedUrl);
  }

  return [...resourceUrls];
};

/*
 * Returns the app's uploaded icon as a DIAL file resource url, or `undefined`
 * when the icon is absent, a theme icon name, or an absolute URL. An uploaded
 * icon is stored as `files/{bucket}/...` in the author's bucket, so a share
 * recipient cannot download it unless it is granted alongside the app. Both
 * `iconUrl` and `icon_url` are read because DIAL Core's application schemas
 * carry either spelling. Query strings, `#`-fragments and `..` traversal
 * segments are rejected the same way as prompt urls.
 */
export const collectApplicationIconResourceUrl = (
  application: unknown,
): string | undefined => {
  if (!isRecord(application)) return undefined;
  const iconUrl = application.iconUrl ?? application.icon_url;
  if (typeof iconUrl !== 'string') return undefined;

  const resourceUrl = iconUrl.split(/[?#]/, 1)[0];
  if (!resourceUrl.startsWith(FILE_RESOURCE_PREFIX)) return undefined;
  if (safeDecodeURIComponent(resourceUrl).split('/').includes('..'))
    return undefined;

  return resourceUrl;
};

const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

/** Remaining lifetime of a DIAL Core invitation, each unit rounded up. */
export interface InvitationExpiry {
  expiresInDays: number;
  expiresInHours: number;
}

/**
 * Derives the share popover's expiry from a DIAL Core invitation, in whole
 * days and in whole hours, each rounded up. Hours let the popover describe a
 * per-role TTL shorter than a day, which whole days would round up to `1`.
 *
 * The reference time is `max(createdAt, nowMs)`: DIAL Core's own `createdAt`
 * keeps a BFF clock running behind DIAL Core from rounding a whole-unit TTL up
 * by an extra unit, while `nowMs` still reports remaining time when the BFF
 * clock runs ahead. Returns `undefined` when `expireAt` is unusable or not in
 * the future, so the caller omits the value instead of guessing one.
 */
export const deriveInvitationExpiry = (
  invitation: Pick<Invitation, 'createdAt' | 'expireAt'>,
  nowMs: number,
): InvitationExpiry | undefined => {
  const { createdAt, expireAt } = invitation;
  if (typeof expireAt !== 'number' || !Number.isFinite(expireAt))
    return undefined;

  const reference =
    typeof createdAt === 'number' && Number.isFinite(createdAt)
      ? Math.max(createdAt, nowMs)
      : nowMs;
  const remainingMs = expireAt - reference;
  if (remainingMs <= 0) return undefined;

  return {
    expiresInDays: Math.ceil(remainingMs / MS_PER_DAY),
    expiresInHours: Math.ceil(remainingMs / MS_PER_HOUR),
  };
};
