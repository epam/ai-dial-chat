import type { JsonSchema } from '@epam/ai-dial-ui-kit';
import type { LoadedApplicationSchema } from '../../../models/application-editor';
import { getApplicationSchema } from '../../../server-api/application-schemas';

/** Requests the full JSON schema of `schemaId`. */
export const requestApplicationSchema = async (
  schemaId: string,
): Promise<JsonSchema> =>
  // The DTO is the schema document the BFF returns verbatim; a failed request rejects.
  (await getApplicationSchema(schemaId)) as unknown as JsonSchema;

/**
 * Requests the schema an edited app's Setup will render, for `loadSetup` to
 * return with the app's details; `undefined` without a schema id. Never
 * rejects: a failed request leaves `schema` unset and the Setup shows its
 * own load error, so it does not fail the whole `loadSetup`.
 */
export const loadApplicationSchema = async (
  schemaId: string | undefined,
): Promise<LoadedApplicationSchema | undefined> => {
  if (!schemaId) return undefined;
  try {
    return { schemaId, schema: await requestApplicationSchema(schemaId) };
  } catch {
    return { schemaId };
  }
};
