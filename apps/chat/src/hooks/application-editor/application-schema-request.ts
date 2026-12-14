import type { JsonSchema } from '@epam/ai-dial-ui-kit';
import { getApplicationSchema } from '../../server-api/application-schemas';

/** Requests the full JSON schema of `schemaId`. */
export const requestApplicationSchema = async (
  schemaId: string,
): Promise<JsonSchema> =>
  // The DTO is the schema document the BFF returns verbatim; a failed request rejects.
  (await getApplicationSchema(schemaId)) as unknown as JsonSchema;
