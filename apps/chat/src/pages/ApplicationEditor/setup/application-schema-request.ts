import type { JsonSchema } from '@epam/ai-dial-ui-kit';
import { getApplicationSchema } from '../../../server-api/application-schemas';

/*
 * The schema request an edited schema app's `loadSetup` started, for the
 * `SchemaAppSetup` that mounts only once the page's skeleton is gone. One
 * slot: every edit session's `loadSetup` replaces it before its Setup
 * mounts, and the Setup takes it out, so no session reads another's schema.
 */
let prefetched: { schemaId: string; request: Promise<JsonSchema> } | undefined;

/** Requests the full JSON schema of `schemaId`. */
export const requestApplicationSchema = async (
  schemaId: string,
): Promise<JsonSchema> =>
  // The DTO is the schema document the BFF returns verbatim; a failed request rejects.
  (await getApplicationSchema(schemaId)) as unknown as JsonSchema;

/**
 * Starts requesting the schema the edited app's Setup will render, replacing
 * any earlier prefetch; without a schema id it only clears the slot. Settles
 * when the request does and never rejects: the Setup reports a failure itself.
 */
export const prefetchApplicationSchema = async (
  schemaId: string | undefined,
): Promise<void> => {
  prefetched = undefined;
  if (!schemaId) return;
  const request = requestApplicationSchema(schemaId);
  prefetched = { schemaId, request };
  try {
    await request;
  } catch {
    // Handed to the Setup as it is, which shows its load error.
  }
};

/** Returns the request `prefetchApplicationSchema` started for `schemaId` and clears the slot, or starts a new request. */
export const takePrefetchedApplicationSchema = (
  schemaId: string,
): Promise<JsonSchema> => {
  const slot = prefetched;
  prefetched = undefined;
  return slot?.schemaId === schemaId
    ? slot.request
    : requestApplicationSchema(schemaId);
};
