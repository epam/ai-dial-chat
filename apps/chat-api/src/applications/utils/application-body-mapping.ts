import { isQuickAppSchema } from '../../common/utils/application-schema';
import {
  composeLocalizedFields,
  toLocalizedValue,
  toDialDescription,
} from '../../common/utils/compose-localized-fields';
import type { CreateApplicationBodyDto } from '../dto/create-application.dto';
import type { UpdateApplicationBodyDto } from '../dto/update-application.dto';
import type { DialApplication } from '../types/dial-application';

/**
 * `endpoint`, `features`, `inputAttachmentTypes`, and `maxInputAttachments` are
 * top-level DIAL Core `Application` fields, not schema-specific configuration.
 * Only create lifts them out of a caller-supplied `applicationProperties` object
 * (`buildCreatedApplicationBody`) before it is sent (as `application_properties`) to
 * DIAL Core, so a create caller may pass them either at the top level of the request
 * body or nested inside `applicationProperties` without changing where they end up on
 * the DIAL Core resource. Update does not hoist: `mergeUpdatedApplicationBody` stores
 * `applicationProperties` verbatim.
 */
export interface HoistedApplicationFields {
  endpoint?: string;
  features?: Record<string, unknown>;
  inputAttachmentTypes?: string[];
  maxInputAttachments?: number;
  remainingProperties: Record<string, unknown>;
}

export const hoistApplicationFields = (
  applicationProperties: Record<string, unknown> | undefined,
): HoistedApplicationFields => {
  const {
    endpoint,
    features,
    inputAttachmentTypes,
    maxInputAttachments,
    ...remainingProperties
  } = applicationProperties ?? {};

  return {
    endpoint: typeof endpoint === 'string' ? endpoint : undefined,
    features:
      features != null ? (features as Record<string, unknown>) : undefined,
    inputAttachmentTypes: Array.isArray(inputAttachmentTypes)
      ? (inputAttachmentTypes as string[])
      : undefined,
    maxInputAttachments:
      typeof maxInputAttachments === 'number' ? maxInputAttachments : undefined,
    remainingProperties,
  };
};

/**
 * The camelCase fields of the SDK `Application` write schema that DIAL Core
 * accepts under both spellings (a `@JsonAlias` on the field) but answers a
 * stored application in snake_case (`display_version`, `icon_url`,
 * `description_keywords`, …), so each one may arrive under its snake alias.
 *
 * Only list a field here once Core aliases its camelCase name. `responsesDefaults`
 * and `responsesEndpoint` are deliberately absent: Core declares them without
 * an alias, so it rejects the camelCase spelling with a 400 ("Unrecognized
 * field") and they must stay under their snake keys (`responses_defaults`,
 * `responses_endpoint`).
 */
const CAMEL_CASE_APPLICATION_FIELDS = [
  'baseUrl',
  'catalogProperties',
  'catalogSchemaId',
  'createdAt',
  'defaultHeaders',
  'descriptionKeywords',
  'displayName',
  'displayVersion',
  'forwardAuthToken',
  'iconUrl',
  'inputAttachmentTypes',
  'maxInputAttachments',
  'maxRetryAttempts',
  'overrideName',
  'updatedAt',
  'userRoles',
] as const satisfies readonly (keyof DialApplication)[];

const toSnakeCase = (key: string): string =>
  key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/**
 * Converts a stored application, as DIAL Core returns it, to the camelCase
 * `Application` shape the SDK types: each snake alias of a camelCase field is
 * renamed and dropped, so a body built from it carries one key per field and
 * a stale snake key can never shadow a value written under the camelCase key.
 * When both spellings are present the camelCase value wins, as it does in
 * DIAL Core. Snake-only schema fields (`application_properties`,
 * `application_type_schema_id`, …) are left untouched.
 */
export const normalizeStoredApplication = (raw: unknown): DialApplication => {
  const body: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
  for (const camelKey of CAMEL_CASE_APPLICATION_FIELDS) {
    const snakeKey = toSnakeCase(camelKey);
    if (!(snakeKey in body)) continue;
    if (body[camelKey] === undefined) body[camelKey] = body[snakeKey];
    delete body[snakeKey];
  }
  return body as DialApplication;
};

/**
 * Builds the DIAL Core body of a new application from a create request.
 * Pure: no I/O, so the create flow decides the bucket, the duplicate check
 * and the storage path around it.
 * @param body - the validated create request
 * @param version - the version the application is created with
 */
export const buildCreatedApplicationBody = (
  body: CreateApplicationBodyDto,
  version: string,
): DialApplication => {
  const {
    endpoint,
    features,
    inputAttachmentTypes,
    maxInputAttachments,
    remainingProperties,
  } = body.preserveApplicationProperties
    ? { remainingProperties: body.applicationProperties ?? {} }
    : hoistApplicationFields(body.applicationProperties);

  const { displayName, description } = composeLocalizedFields(
    body.name,
    body.description,
    body.locales,
    body.primaryLocale,
  );
  const dialBody: DialApplication = {
    displayName: toLocalizedValue(displayName),
    displayVersion: version,
  };
  if (body.type) dialBody.application_type_schema_id = body.type;
  if (Object.keys(remainingProperties).length > 0)
    dialBody.application_properties = remainingProperties;
  if (description != null)
    dialBody.description = toDialDescription(description);
  if (body.iconUrl != null) dialBody.iconUrl = body.iconUrl;
  if (body.topics != null && body.topics.length > 0)
    dialBody.descriptionKeywords = body.topics;
  if (endpoint != null) dialBody.endpoint = endpoint;
  const effectiveFeatures = body.features ?? features;
  if (effectiveFeatures != null)
    dialBody.features = effectiveFeatures as (typeof dialBody)['features'];
  /*
   * Quick App creation has no `skills_supported` UI control in chat (unlike
   * the Admin app, which exposes one), so a chat-created Quick App would
   * otherwise never get the flag set and silently lose skills. Rather than
   * push this into every individual Quick App implementation or leave
   * skills broken, the BFF force-sets it here whenever the schema is a
   * Quick App — a deliberate coupling of generic application-write logic
   * to Quick-App-specific business rules, accepted as the least-bad of
   * those three options.
   *
   * `system_prompt_supported` is also written as `false` on creation only:
   * DIAL Core treats an unset flag as supported, so without it the chat
   * shows the system prompt field for a Quick App whose prompt is owned by
   * its orchestrator config. Updates leave it untouched. Explicit top-level
   * `features` are stored as supplied (e.g. copied from a template that
   * leaves the flag unset), so the default applies only without them.
   */
  if (isQuickAppSchema(body.type)) {
    dialBody.features = {
      ...(body.features == null ? { system_prompt_supported: false } : {}),
      ...dialBody.features,
      skills_supported: true,
    } as (typeof dialBody)['features'];
  }
  const attachmentTypes = body.inputAttachmentTypes ?? inputAttachmentTypes;
  const attachmentLimit = body.maxInputAttachments ?? maxInputAttachments;
  if (attachmentTypes != null) dialBody.inputAttachmentTypes = attachmentTypes;
  if (attachmentLimit != null) dialBody.maxInputAttachments = attachmentLimit;
  return dialBody;
};

/**
 * Merges an update request into the stored application body. Pure: no I/O,
 * so the update flow reads the stored body and saves the result around it.
 * @param stored - the stored application, normalized to camelCase
 * @param body - the validated update request
 */
export const mergeUpdatedApplicationBody = (
  stored: DialApplication,
  body: UpdateApplicationBodyDto,
): DialApplication => {
  /*
   * `application_type_schema_id` is never in the body and is always
   * carried through unchanged, so this update can never mutate an
   * application's schema type. `application_properties` is carried
   * through unchanged unless the body supplies `applicationProperties`,
   * in which case it is fully replaced below.
   */
  const { displayName, description } = composeLocalizedFields(
    body.name,
    body.description,
    body.locales,
    body.primaryLocale,
  );
  const mergedBody: DialApplication = {
    ...stored,
    /*
     * This is a full replacement, not a per-locale merge with whatever
     * the existing resource had — consistent with every other
     * General-step field.
     */
    displayName: toLocalizedValue(displayName),
  };
  if (description != null)
    mergedBody.description = toDialDescription(description);
  /*
   * An empty `iconUrl` is an explicit clear: the key is dropped from the
   * merged body so the fully replaced resource no longer carries an icon.
   * Omitted or `null` keeps the stored icon, like every other field here.
   */
  if (body.iconUrl === '') delete mergedBody.iconUrl;
  else if (body.iconUrl != null) mergedBody.iconUrl = body.iconUrl;
  if (body.topics != null && body.topics.length > 0) {
    mergedBody.descriptionKeywords = body.topics;
  }
  if (body.version != null) mergedBody.displayVersion = body.version;
  if (body.endpoint != null) mergedBody.endpoint = body.endpoint;
  if (body.features != null)
    mergedBody.features = body.features as (typeof mergedBody)['features'];
  if (body.inputAttachmentTypes != null)
    mergedBody.inputAttachmentTypes = body.inputAttachmentTypes;
  if (body.maxInputAttachments != null)
    mergedBody.maxInputAttachments = body.maxInputAttachments;
  /*
   * Same rationale as `createApplication` above: chat has no UI control
   * for `skills_supported`, so every update to a Quick App re-asserts the
   * flag, regardless of whether this request body touches `features` at
   * all — it's a standing guarantee, not a one-time default set only on
   * creation.
   */
  if (isQuickAppSchema(mergedBody.application_type_schema_id)) {
    mergedBody.features = {
      ...mergedBody.features,
      skills_supported: true,
    } as (typeof mergedBody)['features'];
  }

  /*
   * `applicationProperties` fully replaces the stored
   * `application_properties` when supplied (including `{}` — a
   * deliberate clear), rather than being merged with the previous
   * value — see the `applications-write-api` spec's "applicationProperties
   * replacement semantics". Unlike `createApplication`, this is stored
   * verbatim with NO hoisting of endpoint/features/inputAttachmentTypes/
   * maxInputAttachments out of it: a Quick App's own `application_properties`
   * may itself carry a schema-specific `features` key (e.g. `timestamp`),
   * and hoisting would silently move that key to the top-level DIAL Core
   * `features` field, destroying it. A caller that wants to set the
   * top-level fields uses this DTO's own separate `endpoint`/`features`/
   * `inputAttachmentTypes`/`maxInputAttachments` properties (handled
   * above), not `applicationProperties`.
   */
  if (body.applicationProperties != null) {
    mergedBody.application_properties = body.applicationProperties;
  }
  return mergedBody;
};
