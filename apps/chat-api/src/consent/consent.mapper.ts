import type { components } from '@epam/ai-dial-typescript-sdk';
import type {
  ResourceConsentDocumentDto,
  ResourceConsentEntryDto,
} from './dto/resource-consent.dto';
import { ResourceAccess } from './types/resource-access.enum';

type CoreResourceAccess = components['schemas']['ResourceAccessType'];

type CoreConsentDocument = components['schemas']['ReviewConsentResponse'];

type CoreConsentStatusEntry =
  components['schemas']['ResourceConsentStatusEntry'];

/** The star: everything the calling user can reach, with the user's rights. */
export const STAR_RESOURCE_URL = '*';

const CORE_RESOURCE_ACCESS: Record<ResourceAccess, CoreResourceAccess> = {
  [ResourceAccess.Read]: 'READ',
  [ResourceAccess.Write]: 'WRITE',
};

const ACCESS_ORDER: readonly ResourceAccess[] = [
  ResourceAccess.Read,
  ResourceAccess.Write,
];

/** Translates Chat's rights into DIAL Core's `ResourceAccessType` spelling. */
export const toCoreResourceAccess = (
  access: readonly ResourceAccess[],
): CoreResourceAccess[] =>
  ACCESS_ORDER.filter((right) => access.includes(right)).map(
    (right) => CORE_RESOURCE_ACCESS[right],
  );

/*
 * Core's schema spells rights in upper case, while its documentation and
 * stored resource dependencies use lower case: read them case-insensitively,
 * and drop `SHARE`, which the star never gives.
 */
const parseResourceAccess = (
  values: readonly string[] | undefined,
): ResourceAccess[] => {
  const normalised = new Set(
    (values ?? []).map((value) => String(value).toLowerCase()),
  );
  return ACCESS_ORDER.filter((right) => normalised.has(right));
};

const mapEntry = (
  entry: CoreConsentStatusEntry & { url: string },
): ResourceConsentEntryDto => ({
  url: entry.url,
  access: parseResourceAccess(entry.access),
  consented: parseResourceAccess(entry.consented),
  covered: parseResourceAccess(entry.covered),
  ...(entry.required != null && { required: entry.required }),
});

const hasUrl = (
  entry: CoreConsentStatusEntry,
): entry is CoreConsentStatusEntry & { url: string } =>
  typeof entry.url === 'string' && entry.url.length > 0;

/**
 * Keeps what the consent question needs from Core's consent document: the
 * deployment consent flag and the resource-consent status. A missing flag
 * reads as "not given", and an entry without a URL is dropped.
 */
export const mapConsentDocumentToDto = (
  document: CoreConsentDocument,
): ResourceConsentDocumentDto => ({
  accepted: document.accepted ?? false,
  resourceConsentStatus: {
    adminConsented: document.resourceConsentStatus?.adminConsented ?? false,
    entries: (document.resourceConsentStatus?.entries ?? [])
      .filter(hasUrl)
      .map(mapEntry),
  },
});
