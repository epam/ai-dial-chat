/* tslint:disable */
/* eslint-disable */
/**
 *
 * @export
 * @interface AcceptInvitationErrorDto
 */
export interface AcceptInvitationErrorDto {
  /**
   *
   * @type {number}
   * @memberof AcceptInvitationErrorDto
   */
  statusCode: number;
  /**
   *
   * @type {string}
   * @memberof AcceptInvitationErrorDto
   */
  error: string;
  /**
   *
   * @type {string}
   * @memberof AcceptInvitationErrorDto
   */
  message: string;
  /**
   * Why DIAL Core refused the invitation. `shareInvitationNotFound`: the link expired, was revoked, or never existed. `shareInvitationAcceptedUsersLimitReached`: the shared resource has already been accepted by its maximum number of users.
   * @type {ShareInvitationErrorCode}
   * @memberof AcceptInvitationErrorDto
   */
  code?: ShareInvitationErrorCode;
  /**
   * Title of the shared conversation, present with `shareInvitationAcceptedUsersLimitReached` when the invitation shares a conversation.
   * @type {string}
   * @memberof AcceptInvitationErrorDto
   */
  itemName?: string;
}

/**
 *
 * @export
 * @interface AcceptInvitationResponseDto
 */
export interface AcceptInvitationResponseDto {
  /**
   * Identifier (DIAL Core resource path) of the entity the invitation grants access to. A prompt path is returned decoded, matching the id its listing endpoints report.
   * @type {string}
   * @memberof AcceptInvitationResponseDto
   */
  itemId: string;
  /**
   * List-item summary of the shared model/application, resolved by id at accept time so the frontend can show its details panel without waiting on a bulk deployments list refresh. Omitted when itemId is a toolset, or when resolution failed (a best-effort step that never fails the accept call itself).
   * @type {DeploymentItemDto}
   * @memberof AcceptInvitationResponseDto
   */
  sharedDeployment?: DeploymentItemDto;
  /**
   * List-item summary of the shared toolset, resolved by id at accept time so the frontend can show its details panel without waiting on a bulk toolsets list refresh. Omitted when itemId is not a toolset, or when resolution failed (a best-effort step that never fails the accept call itself).
   * @type {DialToolsetDto}
   * @memberof AcceptInvitationResponseDto
   */
  sharedToolset?: DialToolsetDto;
  /**
   * List-item summary of the shared skill, resolved by id at accept time so the frontend can show its details panel without waiting on a bulk skills list refresh. Omitted when itemId is not a skill, or when resolution failed (a best-effort step that never fails the accept call itself).
   * @type {SkillMetadataItemDto}
   * @memberof AcceptInvitationResponseDto
   */
  sharedSkill?: SkillMetadataItemDto;
}
/**
 *
 * @export
 * @interface AnnotationBodyDto
 */
export interface AnnotationBodyDto {
  /**
   *
   * @type {AnnotationBodyDtoSelector}
   * @memberof AnnotationBodyDto
   */
  selector?: AnnotationBodyDtoSelector;
  /**
   * Title of the cited source
   * @type {string}
   * @memberof AnnotationBodyDto
   */
  title?: string;
  /**
   * Quoted excerpt from the cited source
   * @type {string}
   * @memberof AnnotationBodyDto
   */
  quote?: string;
  /**
   *
   * @type {AnnotationSourceDto}
   * @memberof AnnotationBodyDto
   */
  source?: AnnotationSourceDto;
}
/**
 * @type AnnotationBodyDtoSelector
 * Location in the cited document; PDF page numbers are 1-based
 * @export
 */
export type AnnotationBodyDtoSelector =
  AnnotationSelectorDto | Array<AnnotationSelectorDto>;
/**
 *
 * @export
 * @interface AnnotationDto
 */
export interface AnnotationDto {
  /**
   * Zero-based position in the list
   * @type {number}
   * @memberof AnnotationDto
   */
  index?: number;
  /**
   *
   * @type {AnnotationTargetDto}
   * @memberof AnnotationDto
   */
  target?: AnnotationTargetDto;
  /**
   *
   * @type {AnnotationBodyDto}
   * @memberof AnnotationDto
   */
  body?: AnnotationBodyDto;
}
/**
 *
 * @export
 * @interface AnnotationSelectorDto
 */
export interface AnnotationSelectorDto {
  /**
   * Selector discriminator, e.g. 'text_character_range', 'pdf_bbox', 'html_tag', 'excel_rc_range'
   * @type {string}
   * @memberof AnnotationSelectorDto
   */
  type?: string;
  /**
   *
   * @type {AnnotationSelectorDtoStart}
   * @memberof AnnotationSelectorDto
   */
  start?: AnnotationSelectorDtoStart;
  /**
   *
   * @type {AnnotationSelectorDtoEnd}
   * @memberof AnnotationSelectorDto
   */
  end?: AnnotationSelectorDtoEnd | null;
  /**
   * 1-based PDF page number
   * @type {number}
   * @memberof AnnotationSelectorDto
   */
  page?: number;
  /**
   * PDF bounding box left edge
   * @type {number}
   * @memberof AnnotationSelectorDto
   */
  x1?: number;
  /**
   * PDF bounding box top edge
   * @type {number}
   * @memberof AnnotationSelectorDto
   */
  y1?: number;
  /**
   * PDF bounding box right edge
   * @type {number}
   * @memberof AnnotationSelectorDto
   */
  x2?: number;
  /**
   * PDF bounding box bottom edge
   * @type {number}
   * @memberof AnnotationSelectorDto
   */
  y2?: number;
  /**
   * Inline tag name, e.g. 'cit'
   * @type {string}
   * @memberof AnnotationSelectorDto
   */
  tag?: string;
  /**
   * Inline tag's id attribute value
   * @type {string}
   * @memberof AnnotationSelectorDto
   */
  id?: string;
  /**
   * DOCX story name a character range lives in, e.g. 'body' (opaque — no closed set is confirmed)
   * @type {string}
   * @memberof AnnotationSelectorDto
   */
  story?: string;
  /**
   * DOCX source-tree element indices identifying the paragraph, matched element-wise
   * @type {Array<number>}
   * @memberof AnnotationSelectorDto
   */
  path?: Array<number>;
  /**
   * 1-based PPTX slide number
   * @type {number}
   * @memberof AnnotationSelectorDto
   */
  slide?: number;
  /**
   * PPTX shape identifier, compared as a string
   * @type {string}
   * @memberof AnnotationSelectorDto
   */
  shapeId?: string;
  /**
   * XLSX sheet name, matched exactly
   * @type {string}
   * @memberof AnnotationSelectorDto
   */
  sheet?: string;
  /**
   * Cited text for a DOCX/PPTX range, compared against the text resolved over `start`/`end`
   * @type {string}
   * @memberof AnnotationSelectorDto
   */
  text?: string;
}
/**
 * @type AnnotationSelectorDtoEnd
 * Range end. For `text_character_range`/`pdf_bbox`, an inclusive character offset. For `docx_text_range`/`pptx_text_range`, an already-exclusive character offset (confirmed against captured DIAL Core responses). For `excel_rc_range`, a 1-based cell address naming the range's last (inclusive) cell. `null` and omitted are equivalent
 * @export
 */
export type AnnotationSelectorDtoEnd = CellAddressDto | number;
/**
 * @type AnnotationSelectorDtoStart
 * Range start: a character offset (inclusive), or a 1-based cell address for an `excel_rc_range` selector
 * @export
 */
export type AnnotationSelectorDtoStart = CellAddressDto | number;
/**
 *
 * @export
 * @interface AnnotationSourceDto
 */
export interface AnnotationSourceDto {
  /**
   * Always 'attachment' for file-based sources
   * @type {string}
   * @memberof AnnotationSourceDto
   */
  type?: string;
  /**
   *
   * @type {AttachmentResourceDto}
   * @memberof AnnotationSourceDto
   */
  attachment?: AttachmentResourceDto;
}
/**
 *
 * @export
 * @interface AnnotationTargetDto
 */
export interface AnnotationTargetDto {
  /**
   *
   * @type {AnnotationSelectorDto}
   * @memberof AnnotationTargetDto
   */
  selector?: AnnotationSelectorDto;
}
/**
 *
 * @export
 * @interface AnnouncementItemDto
 */
export interface AnnouncementItemDto {
  /**
   * Announcement heading. Plain text; never interpreted as markup. Entries without one are dropped server-side.
   * @type {string}
   * @memberof AnnouncementItemDto
   */
  title: string;
  /**
   * Supporting copy, sanitized to a safe HTML subset. Null when unset or when sanitization removes everything.
   * @type {string}
   * @memberof AnnouncementItemDto
   */
  description: string | null;
  /**
   * Optional call to action. Null when the announcement is informational only. An entry whose link is present but invalid is dropped entirely rather than returned without it.
   * @type {AnnouncementLinkDto}
   * @memberof AnnouncementItemDto
   */
  link: AnnouncementLinkDto | null;
  /**
   * How urgent the announcement is, for clients that mark maintenance or outage notices. Always present: an entry configured without one, or with an unrecognized value, is returned as `info`. Clients should treat a value they do not recognize as `info`, since more levels may be added.
   * @type {AnnouncementSeverity}
   * @memberof AnnouncementItemDto
   */
  severity: AnnouncementSeverity;
}

/**
 *
 * @export
 * @interface AnnouncementLinkDto
 */
export interface AnnouncementLinkDto {
  /**
   * Visible label of the announcement call to action. Plain text; never interpreted as markup.
   * @type {string}
   * @memberof AnnouncementLinkDto
   */
  label: string;
  /**
   * Absolute http(s) URL the announcement links to. Opened in a new tab with rel="noopener noreferrer". Entries carrying other schemes are dropped server-side.
   * @type {string}
   * @memberof AnnouncementLinkDto
   */
  href: string;
}

/**
 * How urgent the announcement is, for clients that mark maintenance or outage notices. Always present: an entry configured without one, or with an unrecognized value, is returned as `info`. Clients should treat a value they do not recognize as `info`, since more levels may be added.
 * @export
 */
export const AnnouncementSeverity = {
  Info: 'info',
  Warning: 'warning',
} as const;
export type AnnouncementSeverity =
  (typeof AnnouncementSeverity)[keyof typeof AnnouncementSeverity];

/**
 *
 * @export
 * @interface ApplicationDetailsDto
 */
export interface ApplicationDetailsDto {
  /**
   * Display name reported by DIAL Core
   * @type {string}
   * @memberof ApplicationDetailsDto
   */
  displayName?: string;
  /**
   * Non-secret custom application properties reported by DIAL Core — a verbatim passthrough of the stored application_properties object, never merged with customAppFeatures or features.
   * @type {{ [key: string]: unknown }}
   * @memberof ApplicationDetailsDto
   */
  applicationProperties?: { [key: string]: unknown };
  /**
   * The raw top-level DIAL Core "features" JSON read from getCustomApplication — what the plain Custom App editor's Features textarea reads and writes through updateApplication's features field. Distinct from applicationProperties.features (a schema-specific key some applications, e.g. Quick Apps, store as part of their own config) and from features (allow-listed capability flags below).
   * @type {{ [key: string]: unknown }}
   * @memberof ApplicationDetailsDto
   */
  customAppFeatures?: { [key: string]: unknown };
  /**
   * Runtime environment for the function
   * @type {string}
   * @memberof ApplicationDetailsDto
   */
  functionRuntime?: string;
  /**
   * Current deployment status of the function
   * @type {string}
   * @memberof ApplicationDetailsDto
   */
  functionStatus?: string;
  /**
   * Custom route names exposed by the application
   * @type {Array<string>}
   * @memberof ApplicationDetailsDto
   */
  routes?: Array<string>;
  /**
   * Owner of the deployment as reported by DIAL Core
   * @type {string}
   * @memberof ApplicationDetailsDto
   */
  owner?: string;
  /**
   *
   * @type {DeploymentFeaturesDetailsDto}
   * @memberof ApplicationDetailsDto
   */
  features?: DeploymentFeaturesDetailsDto;
  /**
   * Accepted MIME types for input attachments
   * @type {Array<string>}
   * @memberof ApplicationDetailsDto
   */
  inputAttachmentTypes?: Array<string>;
  /**
   *
   * @type {ModelCatalogPropertiesDto}
   * @memberof ApplicationDetailsDto
   */
  catalogProperties?: ModelCatalogPropertiesDto;
  /**
   * URI of the custom application type schema, when present
   * @type {string}
   * @memberof ApplicationDetailsDto
   */
  applicationTypeSchemaId?: string;
  /**
   * Chat completion endpoint URL for custom applications
   * @type {string}
   * @memberof ApplicationDetailsDto
   */
  endpoint?: string;
  /**
   * Maximum number of input attachments for custom applications
   * @type {number}
   * @memberof ApplicationDetailsDto
   */
  maxInputAttachments?: number;
  /**
   * Timestamp of creation time from DIAL Core (e.g. 1714768496000)
   * @type {number}
   * @memberof ApplicationDetailsDto
   */
  createdAt?: number;
}
/**
 *
 * @export
 * @interface ApplicationDto
 */
export interface ApplicationDto {
  /**
   *
   * @type {string}
   * @memberof ApplicationDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationDto
   */
  object: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationDto
   */
  displayName?: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationDto
   */
  displayVersion?: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationDto
   */
  iconUrl?: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationDto
   */
  description?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof ApplicationDto
   */
  inputAttachmentTypes?: Array<string>;
  /**
   *
   * @type {number}
   * @memberof ApplicationDto
   */
  maxInputAttachments?: number;
}

/**
 * Why DIAL Core refused the save. `applicationDependentResourceMissing`: a resource the application depends on is no longer available.
 * @export
 */
export const ApplicationErrorCode = {
  ApplicationDependentResourceMissing: 'applicationDependentResourceMissing',
} as const;
export type ApplicationErrorCode =
  (typeof ApplicationErrorCode)[keyof typeof ApplicationErrorCode];

/**
 *
 * @export
 * @interface ApplicationErrorDto
 */
export interface ApplicationErrorDto {
  /**
   *
   * @type {number}
   * @memberof ApplicationErrorDto
   */
  statusCode: number;
  /**
   * HTTP status text. Absent from a plain `403 Forbidden`.
   * @type {string}
   * @memberof ApplicationErrorDto
   */
  error?: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationErrorDto
   */
  message: string;
  /**
   * Why DIAL Core refused the save. `applicationDependentResourceMissing`: a resource the application depends on is no longer available.
   * @type {ApplicationErrorCode}
   * @memberof ApplicationErrorDto
   */
  code?: ApplicationErrorCode;
}

/**
 *
 * @export
 * @interface ApplicationExternalServiceDto
 */
export interface ApplicationExternalServiceDto {
  /**
   *
   * @type {string}
   * @memberof ApplicationExternalServiceDto
   */
  displayName: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationExternalServiceDto
   */
  description?: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationExternalServiceDto
   */
  authenticationType: ApplicationExternalServiceDtoAuthenticationTypeEnum;
  /**
   * USER-level credential status ('SIGNED_IN' | 'SIGNED_OUT' | 'FAILED'), when Core reports one.
   * @type {string}
   * @memberof ApplicationExternalServiceDto
   */
  userLevelAuthStatus?: string;
  /**
   * APPLICATION-level status. For DIAL_NATIVE, indicates application consent managed by an administrator.
   * @type {string}
   * @memberof ApplicationExternalServiceDto
   */
  appLevelAuthStatus?: string;
  /**
   * GLOBAL-level credential status ('SIGNED_IN' | 'SIGNED_OUT' | 'FAILED'), when Core reports one.
   * @type {string}
   * @memberof ApplicationExternalServiceDto
   */
  globalAuthStatus?: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationExternalServiceDto
   */
  clientId?: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationExternalServiceDto
   */
  authorizationEndpoint?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof ApplicationExternalServiceDto
   */
  scopesSupported?: Array<string>;
  /**
   *
   * @type {string}
   * @memberof ApplicationExternalServiceDto
   */
  codeChallenge?: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationExternalServiceDto
   */
  codeChallengeMethod?: string;
  /**
   * RFC 8707 resource indicator DIAL Core sends on the token exchange; the client puts the same value on the authorization URL.
   * @type {string}
   * @memberof ApplicationExternalServiceDto
   */
  resource?: string;
  /**
   * External-service identifier within the application
   * @type {string}
   * @memberof ApplicationExternalServiceDto
   */
  id: string;
}

/**
 * @export
 */
export const ApplicationExternalServiceDtoAuthenticationTypeEnum = {
  None: 'NONE',
  ApiKey: 'API_KEY',
  Oauth: 'OAUTH',
  DialNative: 'DIAL_NATIVE',
} as const;
export type ApplicationExternalServiceDtoAuthenticationTypeEnum =
  (typeof ApplicationExternalServiceDtoAuthenticationTypeEnum)[keyof typeof ApplicationExternalServiceDtoAuthenticationTypeEnum];

/**
 *
 * @export
 * @interface ApplicationSchemaSummaryDto
 */
export interface ApplicationSchemaSummaryDto {
  /**
   *
   * @type {string}
   * @memberof ApplicationSchemaSummaryDto
   */
  id?: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationSchemaSummaryDto
   */
  displayName?: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationSchemaSummaryDto
   */
  viewerUrl?: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationSchemaSummaryDto
   */
  editorUrl?: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationSchemaSummaryDto
   */
  schemaEndpoint?: string;
  /**
   *
   * @type {string}
   * @memberof ApplicationSchemaSummaryDto
   */
  iconUrl?: string;
}
/**
 *
 * @export
 * @interface ApplicationSchemasResponseDto
 */
export interface ApplicationSchemasResponseDto {
  /**
   *
   * @type {Array<ApplicationSchemaSummaryDto>}
   * @memberof ApplicationSchemasResponseDto
   */
  schemas: Array<ApplicationSchemaSummaryDto>;
}
/**
 *
 * @export
 * @interface ApplicationValuesDependenciesRequestDto
 */
export interface ApplicationValuesDependenciesRequestDto {
  /**
   * The application type schema the values belong to.
   * @type {string}
   * @memberof ApplicationValuesDependenciesRequestDto
   */
  schemaId: string;
  /**
   * The application property values as the form holds them, keyed by schema property.
   * @type {{ [key: string]: unknown }}
   * @memberof ApplicationValuesDependenciesRequestDto
   */
  properties: { [key: string]: unknown };
}
/**
 *
 * @export
 * @interface ApplicationVisualizerDto
 */
export interface ApplicationVisualizerDto {
  /**
   * The postMessage protocol namespace, NOT a display label. Every message exchanged with the iframe is prefixed "${title}/…", and the visualizer application must be constructed with this identical string as its appName. A mismatch is a silent failure — the iframe loads but never receives data. Also used as the inline frame's header text.
   * @type {string}
   * @memberof ApplicationVisualizerDto
   */
  title: string;
  /**
   * Human-readable description of the visualizer. Accepted for schema parity; not consumed by the host UI.
   * @type {string}
   * @memberof ApplicationVisualizerDto
   */
  description?: string;
  /**
   * Icon URL or identifier for the visualizer. Accepted for schema parity; not consumed by the host UI.
   * @type {string}
   * @memberof ApplicationVisualizerDto
   */
  icon?: string;
  /**
   * MIME type(s) this entry claims, as a comma-separated list (e.g. "application/vnd.plotly.v1+json, application/vnd.vega.v5+json"). Optional, unlike the required field of the same name on CustomVisualizerDto: when omitted, the entry claims every attachment of the message that carries a URL. Attachments it does not claim render as ordinary attachment tiles.
   * @type {string}
   * @memberof ApplicationVisualizerDto
   */
  contentType?: string;
  /**
   * Absolute HTTP(S) URL of the visualizer iframe.
   * @type {string}
   * @memberof ApplicationVisualizerDto
   */
  url: string;
  /**
   * Milliseconds to wait for a send() request response before rejecting. Defaults to 10000 when unset. Does not bound the initial READY_TO_INTERACT handshake.
   * @type {number}
   * @memberof ApplicationVisualizerDto
   */
  requestTimeout?: number;
  /**
   * Suggested initial width of the visualizer surface in pixels.
   * @type {number}
   * @memberof ApplicationVisualizerDto
   */
  width?: number;
  /**
   * Suggested initial height of the visualizer surface in pixels. Also used by the host to size the inline frame in the message.
   * @type {number}
   * @memberof ApplicationVisualizerDto
   */
  height?: number;
  /**
   * Suggested height on mobile-sized screens in pixels. Also used by the host to size the inline frame on a mobile viewport.
   * @type {number}
   * @memberof ApplicationVisualizerDto
   */
  mobileHeight?: number;
  /**
   * Whether the host should pass auth info to the visualizer. Accepted for schema parity; inert, because 1.0 auth is server-side and the browser holds no access token.
   * @type {boolean}
   * @memberof ApplicationVisualizerDto
   */
  passAuthInfo?: boolean;
  /**
   * Whether the host should pass an explicit access token. Accepted for schema parity; inert, because 1.0 auth is server-side and the browser holds no access token.
   * @type {boolean}
   * @memberof ApplicationVisualizerDto
   */
  passExplicitToken?: boolean;
  /**
   * When true, the inline frame renders without its border, rounded corners, background, and header divider. Carried over from legacy Chat 0.x.
   * @type {boolean}
   * @memberof ApplicationVisualizerDto
   */
  borderless?: boolean;
  /**
   * When true, the inline frame hides its header title text; the header actions stay visible. Carried over from legacy Chat 0.x.
   * @type {boolean}
   * @memberof ApplicationVisualizerDto
   */
  withoutTitle?: boolean;
}
/**
 *
 * @export
 * @interface ApplicationsResponseDto
 */
export interface ApplicationsResponseDto {
  /**
   *
   * @type {Array<ApplicationDto>}
   * @memberof ApplicationsResponseDto
   */
  data: Array<ApplicationDto>;
}
/**
 *
 * @export
 * @interface ArchiveItemDto
 */
export interface ArchiveItemDto {
  /**
   * DIAL Core bucket name
   * @type {string}
   * @memberof ArchiveItemDto
   */
  bucket: string;
  /**
   * File or folder path within the bucket
   * @type {string}
   * @memberof ArchiveItemDto
   */
  path: string;
  /**
   * Display name for archive entry; a single path segment (no "/", "\", "." or "..")
   * @type {string}
   * @memberof ArchiveItemDto
   */
  name: string;
  /**
   *
   * @type {string}
   * @memberof ArchiveItemDto
   */
  nodeType: ArchiveItemDtoNodeTypeEnum;
}

/**
 * @export
 */
export const ArchiveItemDtoNodeTypeEnum = {
  Item: 'item',
  Folder: 'folder',
} as const;
export type ArchiveItemDtoNodeTypeEnum =
  (typeof ArchiveItemDtoNodeTypeEnum)[keyof typeof ArchiveItemDtoNodeTypeEnum];

/**
 *
 * @export
 * @interface AttachGenerationDto
 */
export interface AttachGenerationDto {
  /**
   * Plain conversation sub-path (not percent-encoded, bucket-stripped), e.g. "gpt-4o__My Chat".
   * @type {string}
   * @memberof AttachGenerationDto
   */
  path: string;
}
/**
 *
 * @export
 * @interface AttachmentDto
 */
export interface AttachmentDto {
  /**
   * Zero-based position in the list
   * @type {number}
   * @memberof AttachmentDto
   */
  index?: number;
  /**
   * MIME type of the attachment
   * @type {string}
   * @memberof AttachmentDto
   */
  type: string;
  /**
   * Display name of the attachment
   * @type {string}
   * @memberof AttachmentDto
   */
  title: string;
  /**
   * Inline base-64 encoded content
   * @type {string}
   * @memberof AttachmentDto
   */
  data?: string;
  /**
   * Remote URL of the attachment content
   * @type {string}
   * @memberof AttachmentDto
   */
  url?: string;
  /**
   * MIME type of the reference resource
   * @type {string}
   * @memberof AttachmentDto
   */
  referenceType?: string;
  /**
   * URL of the reference resource
   * @type {string}
   * @memberof AttachmentDto
   */
  referenceUrl?: string;
}
/**
 *
 * @export
 * @interface AttachmentResourceDto
 */
export interface AttachmentResourceDto {
  /**
   * MIME type of the attached file
   * @type {string}
   * @memberof AttachmentResourceDto
   */
  type?: string;
  /**
   * Remote URL pointing to the file content
   * @type {string}
   * @memberof AttachmentResourceDto
   */
  url?: string;
  /**
   * Human-readable display name for the file
   * @type {string}
   * @memberof AttachmentResourceDto
   */
  title?: string;
}
/**
 *
 * @export
 * @interface BackgroundGenerationDto
 */
export interface BackgroundGenerationDto {
  /**
   * Client-supplied generation id of the request that started the background job; identifies this message across saves.
   * @type {string}
   * @memberof BackgroundGenerationDto
   */
  generationId: string;
  /**
   * pending while the job runs or its result is not saved yet; completed, stopped or failed once the final state is saved.
   * @type {BackgroundGenerationStatus}
   * @memberof BackgroundGenerationDto
   */
  status: BackgroundGenerationStatus;
  /**
   * Server time (epoch ms) at which the pending placeholder was saved.
   * @type {number}
   * @memberof BackgroundGenerationDto
   */
  startedAt: number;
}

/**
 * pending while the job runs or its result is not saved yet; completed, stopped or failed once the final state is saved.
 * @export
 */
export const BackgroundGenerationStatus = {
  Pending: 'pending',
  Completed: 'completed',
  Stopped: 'stopped',
  Failed: 'failed',
} as const;
export type BackgroundGenerationStatus =
  (typeof BackgroundGenerationStatus)[keyof typeof BackgroundGenerationStatus];

/**
 *
 * @export
 * @interface BudgetStatsDto
 */
export interface BudgetStatsDto {
  /**
   * The cost object the budget applies in. A cost object can hold several budgets, so more than one entry may carry the same value.
   * @type {string}
   * @memberof BudgetStatsDto
   */
  costObject: string;
  /**
   * The path of the budget's policy.
   * @type {string}
   * @memberof BudgetStatsDto
   */
  policy: string;
  /**
   * The priority of the budget's policy, lower first; absent when the policy sets none.
   * @type {number}
   * @memberof BudgetStatsDto
   */
  priority?: number;
  /**
   * The human-readable name of the budget's policy. DIAL Core falls back to the policy path when the policy sets none (epam/ai-dial-core#2283); an older DIAL Core omits the field. Use `policy` as the identifier — the display name need not be unique.
   * @type {string}
   * @memberof BudgetStatsDto
   */
  displayName?: string;
  /**
   *
   * @type {BudgetStatsDtoObject}
   * @memberof BudgetStatsDto
   */
  object?: BudgetStatsDtoObject;
  /**
   * The budget's limit and the caller's spend against it for the current day of DIAL Core's rate-limit schedule time zone (not necessarily UTC). A `total` at or above 9007199254740992 (2^53) is the unlimited sentinel — see UserLimitStatsResponseDto.minuteCostStats.
   * @type {LimitStatsDto}
   * @memberof BudgetStatsDto
   */
  day: LimitStatsDto;
  /**
   * The budget's limit and the caller's spend against it for the current month of DIAL Core's rate-limit schedule time zone (not necessarily UTC). A `total` at or above 9007199254740992 (2^53) is the unlimited sentinel — see UserLimitStatsResponseDto.minuteCostStats.
   * @type {LimitStatsDto}
   * @memberof BudgetStatsDto
   */
  month: LimitStatsDto;
}
/**
 * @type BudgetStatsDtoObject
 * The models the budget's policy covers: `"*"` for every deployment, or the sorted deployment names. The list is not filtered by what the caller can access. Absent from a DIAL Core older than epam/ai-dial-core#2284.
 * @export
 */
export type BudgetStatsDtoObject = Array<string> | string;
/**
 *
 * @export
 * @interface CatalogCreationPermissionsDto
 */
export interface CatalogCreationPermissionsDto {
  /**
   * Creation types the caller may create, in the fixed order custom-app, schema-app, toolset, prompt, skill. Evaluated from CATALOG_CREATION_ROLES; a type without a rule is always present. Controls client creation workflows only.
   * @type {Array<CatalogCreationType>}
   * @memberof CatalogCreationPermissionsDto
   */
  allowedTypes: Array<CatalogCreationType>;
  /**
   * Exact application schema ids whose CATALOG_CREATION_ROLES rule the caller fails, in configuration order. Reported independently of the schema-app type; creating a schema app requires both.
   * @type {Array<string>}
   * @memberof CatalogCreationPermissionsDto
   */
  restrictedSchemaIds: Array<string>;
}

/**
 * Creation types the caller may create, in the fixed order custom-app, schema-app, toolset, prompt, skill. Evaluated from CATALOG_CREATION_ROLES; a type without a rule is always present. Controls client creation workflows only.
 * @export
 */
export const CatalogCreationType = {
  CustomApp: 'custom-app',
  SchemaApp: 'schema-app',
  Toolset: 'toolset',
  Prompt: 'prompt',
  Skill: 'skill',
} as const;
export type CatalogCreationType =
  (typeof CatalogCreationType)[keyof typeof CatalogCreationType];

/**
 * Host element the stage attaches to (composer-anchor-v1).
 * @export
 */
export const CelebrationAnchor = {
  Composer: 'composer',
} as const;
export type CelebrationAnchor =
  (typeof CelebrationAnchor)[keyof typeof CelebrationAnchor];

/**
 * Edge of anchorRect aligned with the same edge of the composer (composer-anchor-v1).
 * @export
 */
export const CelebrationAnchorEdge = {
  Top: 'top',
  Bottom: 'bottom',
} as const;
export type CelebrationAnchorEdge =
  (typeof CelebrationAnchorEdge)[keyof typeof CelebrationAnchorEdge];

/**
 * What happens when no composer is eligible (composer-anchor-v1).
 * @export
 */
export const CelebrationAnchorFallback = {
  StageAnchor: 'stage-anchor',
  Poster: 'poster',
} as const;
export type CelebrationAnchorFallback =
  (typeof CelebrationAnchorFallback)[keyof typeof CelebrationAnchorFallback];

/**
 *
 * @export
 * @interface CelebrationAnchorRectDto
 */
export interface CelebrationAnchorRectDto {
  /**
   * Left edge.
   * @type {number}
   * @memberof CelebrationAnchorRectDto
   */
  x: number;
  /**
   * Top edge.
   * @type {number}
   * @memberof CelebrationAnchorRectDto
   */
  y: number;
  /**
   * Width, at least 120.
   * @type {number}
   * @memberof CelebrationAnchorRectDto
   */
  width: number;
  /**
   * Height, at least 24.
   * @type {number}
   * @memberof CelebrationAnchorRectDto
   */
  height: number;
}
/**
 *
 * @export
 * @interface CelebrationAnchorScaleDto
 */
export interface CelebrationAnchorScaleDto {
  /**
   * Smallest scale; also the scale of the synthetic anchor.
   * @type {number}
   * @memberof CelebrationAnchorScaleDto
   */
  min: number;
  /**
   * Largest scale.
   * @type {number}
   * @memberof CelebrationAnchorScaleDto
   */
  max: number;
}
/**
 *
 * @export
 * @interface CelebrationAssetDto
 */
export interface CelebrationAssetDto {
  /**
   * Asset ID, unique across the catalog; ends with the first 16 hex characters of its SHA-256.
   * @type {string}
   * @memberof CelebrationAssetDto
   */
  assetId: string;
  /**
   * Media type the asset is served with.
   * @type {CelebrationMediaType}
   * @memberof CelebrationAssetDto
   */
  mediaType: CelebrationMediaType;
  /**
   * Exact byte length of the uncompressed asset.
   * @type {number}
   * @memberof CelebrationAssetDto
   */
  bytes: number;
  /**
   * Lowercase hex SHA-256 of the uncompressed asset.
   * @type {string}
   * @memberof CelebrationAssetDto
   */
  sha256: string;
}

/**
 *
 * @export
 * @interface CelebrationCatalogDto
 */
export interface CelebrationCatalogDto {
  /**
   * Schema version of the published celebration index.
   * @type {number}
   * @memberof CelebrationCatalogDto
   */
  schemaVersion: number;
  /**
   * Catalog revision. Changes whenever the published index changes; every pack resolved from this index reports it as catalogRevision.
   * @type {string}
   * @memberof CelebrationCatalogDto
   */
  revision: string;
  /**
   * Every published pack version, in index order.
   * @type {Array<CelebrationCatalogPackDto>}
   * @memberof CelebrationCatalogDto
   */
  packs: Array<CelebrationCatalogPackDto>;
  /**
   * Default pack per event ID. Each value names a listed pack whose eventId equals the key; invalid entries are dropped.
   * @type {{ [key: string]: CelebrationPackRefDto; }}
   * @memberof CelebrationCatalogDto
   */
  defaults: { [key: string]: CelebrationPackRefDto };
}
/**
 *
 * @export
 * @interface CelebrationCatalogPackDto
 */
export interface CelebrationCatalogPackDto {
  /**
   * Pack ID, lowercase kebab-case.
   * @type {string}
   * @memberof CelebrationCatalogPackDto
   */
  packId: string;
  /**
   * Pack version, strict semver.
   * @type {string}
   * @memberof CelebrationCatalogPackDto
   */
  version: string;
  /**
   * Celebration event the pack belongs to.
   * @type {string}
   * @memberof CelebrationCatalogPackDto
   */
  eventId: string;
}
/**
 *
 * @export
 * @interface CelebrationDecorationDto
 */
export interface CelebrationDecorationDto {
  /**
   * Decoration template ID.
   * @type {string}
   * @memberof CelebrationDecorationDto
   */
  template: string;
  /**
   * Asset ID of the trigger image.
   * @type {string}
   * @memberof CelebrationDecorationDto
   */
  posterAssetId: string;
  /**
   * Label ID of the trigger accessible name.
   * @type {string}
   * @memberof CelebrationDecorationDto
   */
  labelId: string;
}
/**
 *
 * @export
 * @interface CelebrationDeliveryDto
 */
export interface CelebrationDeliveryDto {
  /**
   * Where scenes come from. Sourced from UI_EVENT_DELIVERY_MODE; bundled unless it is prefer-external.
   * @type {CelebrationDeliveryMode}
   * @memberof CelebrationDeliveryDto
   */
  mode: CelebrationDeliveryMode;
  /**
   * Operator revision of this policy, from UI_EVENT_DELIVERY_REVISION; changing it restarts a playing scene. Defaults to "0".
   * @type {string}
   * @memberof CelebrationDeliveryDto
   */
  revision: string;
  /**
   * Scenes of compiled events that may come from a pack, from UI_EVENT_EXTERNAL_SCENES. Empty by default.
   * @type {Array<CelebrationExternalSceneDto>}
   * @memberof CelebrationDeliveryDto
   */
  externalScenes: Array<CelebrationExternalSceneDto>;
  /**
   * Event IDs without a compiled module that may come entirely from a pack, from UI_EVENT_EXTERNAL_EVENTS. Empty by default.
   * @type {Array<string>}
   * @memberof CelebrationDeliveryDto
   */
  externalEvents: Array<string>;
}

/**
 * Where scenes come from. Sourced from UI_EVENT_DELIVERY_MODE; bundled unless it is prefer-external.
 * @export
 */
export const CelebrationDeliveryMode = {
  Bundled: 'bundled',
  PreferExternal: 'prefer-external',
} as const;
export type CelebrationDeliveryMode =
  (typeof CelebrationDeliveryMode)[keyof typeof CelebrationDeliveryMode];

/**
 *
 * @export
 * @interface CelebrationEventDto
 */
export interface CelebrationEventDto {
  /**
   * Label ID of the notification title.
   * @type {string}
   * @memberof CelebrationEventDto
   */
  titleLabelId: string;
  /**
   * Scenes the trigger plays, each a declared scene ID.
   * @type {Array<string>}
   * @memberof CelebrationEventDto
   */
  clickSceneIds: Array<string>;
  /**
   * Asset ID of the event icon.
   * @type {string}
   * @memberof CelebrationEventDto
   */
  iconAssetId?: string;
  /**
   * The static trigger.
   * @type {CelebrationDecorationDto}
   * @memberof CelebrationEventDto
   */
  decoration: CelebrationDecorationDto;
}
/**
 *
 * @export
 * @interface CelebrationExternalSceneDto
 */
export interface CelebrationExternalSceneDto {
  /**
   * Celebration event ID.
   * @type {string}
   * @memberof CelebrationExternalSceneDto
   */
  eventId: string;
  /**
   * Scene ID within the event.
   * @type {string}
   * @memberof CelebrationExternalSceneDto
   */
  sceneId: string;
}

/**
 * Media type the asset is served with.
 * @export
 */
export const CelebrationMediaType = {
  ApplicationJson: 'application/json',
  ImageSvgxml: 'image/svg+xml',
  ImagePng: 'image/png',
  ImageWebp: 'image/webp',
} as const;
export type CelebrationMediaType =
  (typeof CelebrationMediaType)[keyof typeof CelebrationMediaType];

/**
 *
 * @export
 * @interface CelebrationPackDto
 */
export interface CelebrationPackDto {
  /**
   * Pack ID.
   * @type {string}
   * @memberof CelebrationPackDto
   */
  packId: string;
  /**
   * Pack version.
   * @type {string}
   * @memberof CelebrationPackDto
   */
  version: string;
  /**
   * Celebration event ID.
   * @type {string}
   * @memberof CelebrationPackDto
   */
  eventId: string;
  /**
   * Revision of the celebration index the pack was resolved from.
   * @type {string}
   * @memberof CelebrationPackDto
   */
  catalogRevision: string;
  /**
   * Capabilities the pack as a whole requires.
   * @type {Array<string>}
   * @memberof CelebrationPackDto
   */
  requiredCapabilities: Array<string>;
  /**
   * Every asset the pack declares.
   * @type {Array<CelebrationAssetDto>}
   * @memberof CelebrationPackDto
   */
  assets: Array<CelebrationAssetDto>;
  /**
   * Pack labels as locale → label ID → plain text. Includes en whenever it is non-empty.
   * @type {{ [key: string]: { [key: string]: string; }; }}
   * @memberof CelebrationPackDto
   */
  labels: { [key: string]: { [key: string]: string } };
  /**
   * Event-level fields; present only for an external-only event.
   * @type {CelebrationEventDto}
   * @memberof CelebrationPackDto
   */
  event?: CelebrationEventDto;
  /**
   * Scenes in declaration order.
   * @type {Array<CelebrationSceneDto>}
   * @memberof CelebrationPackDto
   */
  scenes: Array<CelebrationSceneDto>;
}
/**
 *
 * @export
 * @interface CelebrationPackRefDto
 */
export interface CelebrationPackRefDto {
  /**
   * Pack ID, lowercase kebab-case.
   * @type {string}
   * @memberof CelebrationPackRefDto
   */
  packId: string;
  /**
   * Pack version, strict semver.
   * @type {string}
   * @memberof CelebrationPackRefDto
   */
  version: string;
}
/**
 *
 * @export
 * @interface CelebrationPlacementDto
 */
export interface CelebrationPlacementDto {
  /**
   * Placement template ID. Templates other than viewport-stage-v1 and composer-anchor-v1 are passed as the ID alone, and clients without the matching capability skip the scene.
   * @type {string}
   * @memberof CelebrationPlacementDto
   */
  template: string;
  /**
   * How the stage scales into the viewport (viewport-stage-v1).
   * @type {CelebrationStageFit}
   * @memberof CelebrationPlacementDto
   */
  fit?: CelebrationStageFit;
  /**
   * Where the stage sits in the viewport, in logical terms (viewport-stage-v1).
   * @type {CelebrationStageAlign}
   * @memberof CelebrationPlacementDto
   */
  align?: CelebrationStageAlign;
  /**
   * Host element the stage attaches to (composer-anchor-v1).
   * @type {CelebrationAnchor}
   * @memberof CelebrationPlacementDto
   */
  anchor?: CelebrationAnchor;
  /**
   * The reference composer the motion is authored around, in stage coordinates (composer-anchor-v1).
   * @type {CelebrationAnchorRectDto}
   * @memberof CelebrationPlacementDto
   */
  anchorRect?: CelebrationAnchorRectDto;
  /**
   * Edge of anchorRect aligned with the same edge of the composer (composer-anchor-v1).
   * @type {CelebrationAnchorEdge}
   * @memberof CelebrationPlacementDto
   */
  edge?: CelebrationAnchorEdge;
  /**
   * Bounds of composerWidth / anchorRect.width (composer-anchor-v1).
   * @type {CelebrationAnchorScaleDto}
   * @memberof CelebrationPlacementDto
   */
  scale?: CelebrationAnchorScaleDto;
  /**
   * What happens when no composer is eligible (composer-anchor-v1).
   * @type {CelebrationAnchorFallback}
   * @memberof CelebrationPlacementDto
   */
  fallback?: CelebrationAnchorFallback;
}

/**
 * How the scene adapts to a right-to-left host.
 * @export
 */
export const CelebrationSceneDirection = {
  None: 'none',
  Mirror: 'mirror',
  Variant: 'variant',
} as const;
export type CelebrationSceneDirection =
  (typeof CelebrationSceneDirection)[keyof typeof CelebrationSceneDirection];

/**
 *
 * @export
 * @interface CelebrationSceneDto
 */
export interface CelebrationSceneDto {
  /**
   * Scene ID; a scene that replaces a bundled scene uses its bundled ID.
   * @type {string}
   * @memberof CelebrationSceneDto
   */
  id: string;
  /**
   * Label ID of the notification text shown with the scene.
   * @type {string}
   * @memberof CelebrationSceneDto
   */
  labelId: string;
  /**
   * Renderer capability ID.
   * @type {string}
   * @memberof CelebrationSceneDto
   */
  renderer: string;
  /**
   * Capabilities the client must support to play the scene.
   * @type {Array<string>}
   * @memberof CelebrationSceneDto
   */
  requiredCapabilities: Array<string>;
  /**
   * Scene placement.
   * @type {CelebrationPlacementDto}
   * @memberof CelebrationSceneDto
   */
  placement: CelebrationPlacementDto;
  /**
   * How the scene adapts to a right-to-left host.
   * @type {CelebrationSceneDirection}
   * @memberof CelebrationSceneDto
   */
  direction: CelebrationSceneDirection;
  /**
   * Scene timing.
   * @type {CelebrationTimingDto}
   * @memberof CelebrationSceneDto
   */
  timing: CelebrationTimingDto;
  /**
   * Asset ID of the static poster.
   * @type {string}
   * @memberof CelebrationSceneDto
   */
  posterAssetId: string;
  /**
   * How long the poster stays, from 1000 to maxLifetimeMs.
   * @type {number}
   * @memberof CelebrationSceneDto
   */
  posterDurationMs: number;
  /**
   * One to eight variants, in declaration order.
   * @type {Array<CelebrationVariantDto>}
   * @memberof CelebrationSceneDto
   */
  variants: Array<CelebrationVariantDto>;
}

/**
 * Where the stage sits in the viewport, in logical terms (viewport-stage-v1).
 * @export
 */
export const CelebrationStageAlign = {
  Center: 'center',
  Top: 'top',
  Bottom: 'bottom',
  TopStart: 'top-start',
  TopEnd: 'top-end',
  BottomStart: 'bottom-start',
  BottomEnd: 'bottom-end',
} as const;
export type CelebrationStageAlign =
  (typeof CelebrationStageAlign)[keyof typeof CelebrationStageAlign];

/**
 * How the stage scales into the viewport (viewport-stage-v1).
 * @export
 */
export const CelebrationStageFit = {
  Contain: 'contain',
  Cover: 'cover',
} as const;
export type CelebrationStageFit =
  (typeof CelebrationStageFit)[keyof typeof CelebrationStageFit];

/**
 *
 * @export
 * @interface CelebrationTimingDto
 */
export interface CelebrationTimingDto {
  /**
   * Authored story length.
   * @type {number}
   * @memberof CelebrationTimingDto
   */
  playbackDurationMs: number;
  /**
   * Time allowed for the player and animation data, at most 2000.
   * @type {number}
   * @memberof CelebrationTimingDto
   */
  loadTimeoutMs: number;
  /**
   * Time from loadAnimation to renderer readiness, at most 250.
   * @type {number}
   * @memberof CelebrationTimingDto
   */
  readyTimeoutMs: number;
  /**
   * Total lifetime from mount, at least load + ready + playback and at most 32000.
   * @type {number}
   * @memberof CelebrationTimingDto
   */
  maxLifetimeMs: number;
}

/**
 * Required color scheme.
 * @export
 */
export const CelebrationVariantColorScheme = {
  Light: 'light',
  Dark: 'dark',
} as const;
export type CelebrationVariantColorScheme =
  (typeof CelebrationVariantColorScheme)[keyof typeof CelebrationVariantColorScheme];

/**
 *
 * @export
 * @interface CelebrationVariantConditionsDto
 */
export interface CelebrationVariantConditionsDto {
  /**
   * Required host layout.
   * @type {CelebrationVariantLayout}
   * @memberof CelebrationVariantConditionsDto
   */
  layout?: CelebrationVariantLayout;
  /**
   * Required text direction.
   * @type {CelebrationVariantDirection}
   * @memberof CelebrationVariantConditionsDto
   */
  direction?: CelebrationVariantDirection;
  /**
   * Required color scheme.
   * @type {CelebrationVariantColorScheme}
   * @memberof CelebrationVariantConditionsDto
   */
  colorScheme?: CelebrationVariantColorScheme;
}

/**
 * Required text direction.
 * @export
 */
export const CelebrationVariantDirection = {
  Ltr: 'ltr',
  Rtl: 'rtl',
} as const;
export type CelebrationVariantDirection =
  (typeof CelebrationVariantDirection)[keyof typeof CelebrationVariantDirection];

/**
 *
 * @export
 * @interface CelebrationVariantDto
 */
export interface CelebrationVariantDto {
  /**
   * Conditions the variant requires.
   * @type {CelebrationVariantConditionsDto}
   * @memberof CelebrationVariantDto
   */
  when: CelebrationVariantConditionsDto;
  /**
   * Asset ID of the Lottie JSON.
   * @type {string}
   * @memberof CelebrationVariantDto
   */
  animationAssetId: string;
  /**
   * Placement for this variant instead of the scene's, with the same template; lets a mobile variant use its own reference composer.
   * @type {CelebrationPlacementDto}
   * @memberof CelebrationVariantDto
   */
  placement?: CelebrationPlacementDto;
}

/**
 * Required host layout.
 * @export
 */
export const CelebrationVariantLayout = {
  Mobile: 'mobile',
  Desktop: 'desktop',
} as const;
export type CelebrationVariantLayout =
  (typeof CelebrationVariantLayout)[keyof typeof CelebrationVariantLayout];

/**
 *
 * @export
 * @interface CellAddressDto
 */
export interface CellAddressDto {
  /**
   * 1-based row number
   * @type {number}
   * @memberof CellAddressDto
   */
  row?: number;
  /**
   * 1-based column number
   * @type {number}
   * @memberof CellAddressDto
   */
  col?: number;
}
/**
 *
 * @export
 * @interface ChatCompletionChoiceDto
 */
export interface ChatCompletionChoiceDto {
  /**
   *
   * @type {number}
   * @memberof ChatCompletionChoiceDto
   */
  index: number;
  /**
   *
   * @type {ChatCompletionChoiceDtoMessage}
   * @memberof ChatCompletionChoiceDto
   */
  message: ChatCompletionChoiceDtoMessage;
}
/**
 *
 * @export
 * @interface ChatCompletionChoiceDtoMessage
 */
export interface ChatCompletionChoiceDtoMessage {
  /**
   *
   * @type {string}
   * @memberof ChatCompletionChoiceDtoMessage
   */
  role?: string;
  /**
   *
   * @type {string}
   * @memberof ChatCompletionChoiceDtoMessage
   */
  content?: string;
}
/**
 *
 * @export
 * @interface ChatCompletionDto
 */
export interface ChatCompletionDto {
  /**
   * DIAL Core deployment name (may contain slashes and special characters)
   * @type {string}
   * @memberof ChatCompletionDto
   */
  deployment: string;
  /**
   * Ordered chat messages to send to DIAL Core
   * @type {Array<MessageDto>}
   * @memberof ChatCompletionDto
   */
  messages: Array<MessageDto>;
  /**
   * Sampling temperature
   * @type {number}
   * @memberof ChatCompletionDto
   */
  temperature?: number;
  /**
   * Maximum number of tokens to generate
   * @type {number}
   * @memberof ChatCompletionDto
   */
  maxTokens?: number;
}
/**
 *
 * @export
 * @interface ChatCompletionResponseDto
 */
export interface ChatCompletionResponseDto {
  /**
   *
   * @type {string}
   * @memberof ChatCompletionResponseDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof ChatCompletionResponseDto
   */
  object: string;
  /**
   *
   * @type {Array<ChatCompletionChoiceDto>}
   * @memberof ChatCompletionResponseDto
   */
  choices: Array<ChatCompletionChoiceDto>;
}
/**
 *
 * @export
 * @interface ChatConfigDto
 */
export interface ChatConfigDto {
  /**
   * Budget id Chat charges its own DIAL Core calls to. Missing means the DIAL Core default. May name a budget the user no longer holds.
   * @type {string}
   * @memberof ChatConfigDto
   */
  budget?: string;
}
/**
 *
 * @export
 * @interface Check200Response
 */
export interface Check200Response {
  /**
   * Health status
   * @type {string}
   * @memberof Check200Response
   */
  status?: string;
  /**
   * Current server time in ISO format
   * @type {string}
   * @memberof Check200Response
   */
  timestamp?: string;
  /**
   * Application version. Sourced from CHAT_VERSION; falls back to the workspace root package.json version — the one the release pipeline stamps — when that env var is unset or blank. Matches the appVersion reported by the client config endpoint.
   * @type {string}
   * @memberof Check200Response
   */
  version?: string;
  /**
   * Stable identifier for the running deployment, derived from a hash of the served frontend build, or of the application version when no frontend is bundled (BFF-only image). Changes when a new deployment replaces the frontend static assets or the version, letting long-lived clients detect that a reload will pick up a newer build.
   * @type {string}
   * @memberof Check200Response
   */
  buildId?: string;
}
/**
 *
 * @export
 * @interface ClientAppConfigDto
 */
export interface ClientAppConfigDto {
  /**
   *
   * @type {string}
   * @memberof ClientAppConfigDto
   */
  schemaVersion: string;
  /**
   * Canonical SHA-256 of the schema the payload was published against.
   * @type {string}
   * @memberof ClientAppConfigDto
   */
  schemaSha256: string;
  /**
   *
   * @type {string}
   * @memberof ClientAppConfigDto
   */
  revisionId: string;
  /**
   *
   * @type {string}
   * @memberof ClientAppConfigDto
   */
  publishedAt: string;
  /**
   * The application's published payload. Chat does not validate it against the application's schema; the application does.
   * @type {{ [key: string]: unknown }}
   * @memberof ClientAppConfigDto
   */
  payload: { [key: string]: unknown };
}
/**
 *
 * @export
 * @interface ClientConfigDto
 */
export interface ClientConfigDto {
  /**
   * Whether a text refinement model is configured. Missing means unavailable.
   * @type {boolean}
   * @memberof ClientConfigDto
   */
  aiTextRefinementAvailable?: boolean;
  /**
   * Whether an icon generation model is configured. Independent of the text refinement model. Missing means unavailable.
   * @type {boolean}
   * @memberof ClientConfigDto
   */
  iconGenerationAvailable?: boolean;
  /**
   * Maximum files per skill, including the root SKILL.md.
   * @type {number}
   * @memberof ClientConfigDto
   */
  skillUploadMaxFiles?: number;
  /**
   * Maximum number of context files in a project, including retained files on edit.
   * @type {number}
   * @memberof ClientConfigDto
   */
  projectContextMaxFiles?: number;
  /**
   * Maximum Unicode code points in project instructions for saving and refinement.
   * @type {number}
   * @memberof ClientConfigDto
   */
  projectInstructionsMaxLength?: number;
  /**
   * Maximum bytes per skill file, including SKILL.md.
   * @type {number}
   * @memberof ClientConfigDto
   */
  skillFileUploadMaxBytes?: number;
  /**
   * Maximum total bytes per skill, including SKILL.md.
   * @type {number}
   * @memberof ClientConfigDto
   */
  skillUploadMaxTotalBytes?: number;
  /**
   * Active start-page celebration module ID selected by UI_EVENT. Null when UI_EVENT is absent or none. Event IDs are open-ended; clients ignore IDs not present in their local registry.
   * @type {string}
   * @memberof ClientConfigDto
   */
  activeEventId: string | null;
  /**
   * Version string of the running chat application. Sourced from CHAT_VERSION; falls back to the workspace root package.json version — the one the release pipeline stamps — when that env var is unset or blank. Always a non-empty string.
   * @type {string}
   * @memberof ClientConfigDto
   */
  appVersion: string;
  /**
   * Deployment ID of the ASR model. Null when ASR is not configured.
   * @type {string}
   * @memberof ClientConfigDto
   */
  asrModelId: string | null;
  /**
   * Maximum audio file size in bytes accepted by the transcription endpoint.
   * @type {number}
   * @memberof ClientConfigDto
   */
  transcribeSizeLimitBytes: number;
  /**
   * Operator-configured default deployment ID. Null when not configured.
   * @type {string}
   * @memberof ClientConfigDto
   */
  defaultDeploymentId?: string | null;
  /**
   * Public-facing DIAL Core base URL reachable from the browser. Null when DIAL_CORE_EXTERNAL_URL is not configured.
   * @type {string}
   * @memberof ClientConfigDto
   */
  dialCoreExternalUrl?: string | null;
  /**
   * Isolated-origin URL of the deployed MCP Apps sandbox-proxy app. Null when MCP_APP_SANDBOX_URL is not configured.
   * @type {string}
   * @memberof ClientConfigDto
   */
  mcpAppSandboxUrl?: string | null;
  /**
   * Admin-controlled color theme override for MCP App Views. Null when MCP_APP_THEME is not configured — each client uses its own active theme.
   * @type {string}
   * @memberof ClientConfigDto
   */
  mcpAppTheme?: ClientConfigDtoMcpAppThemeEnum | null;
  /**
   * Host application identifier sent to MCP App Views in hostContext.userAgent. Null when MCP_APP_USER_AGENT is not configured — the client then falls back to the browser's navigator.userAgent.
   * @type {string}
   * @memberof ClientConfigDto
   */
  mcpAppUserAgent?: string | null;
  /**
   * Host application identifier sent to every mounted MCP App as hostInfo.name during its ui/initialize handshake. Null when MCP_APP_HOST_NAME is not configured — defaults to "ai-dial-chat" on the client.
   * @type {string}
   * @memberof ClientConfigDto
   */
  mcpAppHostName?: string | null;
  /**
   * Which File Manager tabs are shown to users, as a set in the fixed order all, my_files, shared, organization. all is present only with at least two source tabs; a configured list with no source tab falls back to all four. Defaults to the All tab plus the three source tabs.
   * @type {Array<string>}
   * @memberof ClientConfigDto
   */
  fileManagerTabs: Array<string>;
  /**
   * Whether the chat-overlay embedded runtime mode is enabled. Sourced from OVERLAY_ENABLED.
   * @type {boolean}
   * @memberof ClientConfigDto
   */
  overlayEnabled: boolean;
  /**
   * Host origins allowed to embed this app. Sourced from ALLOWED_IFRAME_ORIGINS, the same list used for CSP frame-ancestors/frame-src.
   * @type {Array<string>}
   * @memberof ClientConfigDto
   */
  overlayAllowedOrigins: Array<string>;
  /**
   * Trusted HTTP(S) connection origins from ALLOWED_CONNECT_ORIGINS, including leading *. subdomain patterns. PDF previews use browser credentials for matching external origins and reject redirects. Empty by default; upstream credentialed CORS and browser cookie policy still apply.
   * @type {Array<string>}
   * @memberof ClientConfigDto
   */
  allowedConnectOrigins?: Array<string>;
  /**
   * Cross-origin image origins from CONTENT_IMAGE_ALLOWED_ORIGINS, including leading *. subdomain patterns, that Markdown, message attachments and HTML previews may fetch. Empty by default: every external content image is blocked and shown as a placeholder. Server-only UI image hosts are never included.
   * @type {Array<string>}
   * @memberof ClientConfigDto
   */
  contentImageAllowedOrigins?: Array<string>;
  /**
   * When set, the complete list of OverlayFeature values that are enabled (replace semantics). Sourced from ENABLED_UI_FEATURES, filtered to recognized values. When null, the compiled-in DEFAULT_ENABLED_UI_FEATURES baseline is used. Does not affect an overlay host that supplies its own enabledFeatures.
   * @type {Array<string>}
   * @memberof ClientConfigDto
   */
  enabledUiFeatures: Array<string> | null;
  /**
   * Operator-authored HTML announcement message shown in a dismissible top-of-app banner. Null when ANNOUNCEMENT_HTML_MESSAGE is not configured.
   * @type {string}
   * @memberof ClientConfigDto
   */
  announcementHtml?: string | null;
  /**
   * Plain-text heading shown in bold at the start of the announcement banner line. Never interpreted as markup. Null when ANNOUNCEMENT_TITLE is not configured or is blank.
   * @type {string}
   * @memberof ClientConfigDto
   */
  announcementTitle?: string | null;
  /**
   * Supporting copy shown after the announcement banner title. Sanitized server-side to a safe HTML subset; anchors are forced to target="_blank" with rel="noopener noreferrer". Null when ANNOUNCEMENT_DESCRIPTION is not configured, is blank, or sanitizes away entirely.
   * @type {string}
   * @memberof ClientConfigDto
   */
  announcementDescription?: string | null;
  /**
   * Announcements listed in the popover behind the banner's "+N announcements" pill, in configured order. Empty when ANNOUNCEMENTS is unset or contained no valid entries. Sourced from ANNOUNCEMENTS.
   * @type {Array<AnnouncementItemDto>}
   * @memberof ClientConfigDto
   */
  announcements: Array<AnnouncementItemDto>;
  /**
   * Onboarding hints the client shows once, step by step, to a user who has not seen them, in configured order. Empty when ONBOARDING_HINTS is unset or contained no valid entries.
   * @type {Array<OnboardingHintDto>}
   * @memberof ClientConfigDto
   */
  onboardingHints: Array<OnboardingHintDto>;
  /**
   * Plain-text copy shown below the greeting heading on the new-chat start screen. Never interpreted as markup. Null when WELCOME_SCREEN_DESCRIPTION is not configured or is blank.
   * @type {string}
   * @memberof ClientConfigDto
   */
  welcomeScreenDescription?: string | null;
  /**
   * Operator-authored HTML footer message shown below the chat input (desktop) and in the mobile user panel. Empty string when FOOTER_HTML_MESSAGE is not configured. Sanitized server-side; supports %%VERSION%% token.
   * @type {string}
   * @memberof ClientConfigDto
   */
  footerHtmlMessage: string;
  /**
   * Registry of MIME → visualizer iframe mappings. Sourced from CUSTOM_VISUALIZERS. Empty when unset — the feature is dark by default.
   * @type {Array<CustomVisualizerDto>}
   * @memberof ClientConfigDto
   */
  customVisualizers: Array<CustomVisualizerDto>;
  /**
   * Registry of application id → grouped visualizer mappings, keyed by a message's effective deployment id. Sourced from APPLICATION_VISUALIZERS. Every attachment an entry claims is delivered to one iframe together; an entry takes precedence over customVisualizers for the attachments it claims. The origin of each entry URL must also appear in ALLOWED_IFRAME_ORIGINS or the browser blocks the iframe. Each entry's passAuthInfo and passExplicitToken are accepted for configuration parity and are not consumed — auth is server-side and the browser holds no access token. Empty when unset — the feature is dark by default.
   * @type {{ [key: string]: ApplicationVisualizerDto; }}
   * @memberof ClientConfigDto
   */
  applicationVisualizers: { [key: string]: ApplicationVisualizerDto };
  /**
   * Public client-owned variables from CUSTOM_CLIENT_VARIABLES. Arbitrary JSON object; empty when unset or invalid. The BFF does not interpret its keys. Never put secrets here.
   * @type {{ [key: string]: unknown }}
   * @memberof ClientConfigDto
   */
  customVariables: { [key: string]: unknown };
  /**
   * Allowed claim/category names selectable as a publication access rule's source. Sourced from PUBLICATION_FILTER_SOURCES; falls back to the legacy default when unset or empty.
   * @type {Array<string>}
   * @memberof ClientConfigDto
   */
  publicationFilterSources: Array<string>;
  /**
   * Additional content locales (canonical BCP-47 tags) a toolset's or application's Name/Description can be translated into. Sourced from ADDITIONAL_CONTENT_LOCALES, or the deprecated AVAILABLE_LOCALES when that is absent; empty when neither is set. May include the primary locale, which the client drops.
   * @type {Array<string>}
   * @memberof ClientConfigDto
   */
  additionalContentLocales: Array<string>;
  /**
   * Maximum attachment/upload file size in bytes. Sourced from FILE_UPLOAD_MAX_BYTES — the same variable that bounds the POST /api/v1/files Multer limit — so the client can reject an oversized file before attempting to upload it.
   * @type {number}
   * @memberof ClientConfigDto
   */
  maxAttachmentFileSizeBytes: number;
  /**
   * Percentage (1–99) of a capped day/week/month usage limit at which the composer shows its usage banner. Sourced from USAGE_LIMITS_WARNING_THRESHOLD_PERCENT; governs the banner only, not the usage dial.
   * @type {number}
   * @memberof ClientConfigDto
   */
  usageLimitsWarningThresholdPercent: number;
  /**
   * DIAL Core's spendingLimits.mode as the operator declares it (DIAL Core does not report it). Sourced from SPENDING_LIMITS_MODE or managed config; off by default. off: Settings → Usage shows no budgets and presents the role cost limit as today. shadow: budgets are shown as not yet enforced, and the role cost limit still decides. enforce: Settings → Usage shows only the budgets, and the role cost limit is withheld from the usage banner and dial. The client falls back to off when the usage response carries no costObject.
   * @type {SpendingLimitsMode}
   * @memberof ClientConfigDto
   */
  spendingLimitsMode: SpendingLimitsMode;
  /**
   * Operator default for the seasonal-celebrations switch, applied to users who have not saved a choice of their own; a saved choice overrides it. Sourced from UI_EVENT_ENABLED_BY_DEFAULT; true unless it is false, 0 or no. Has no visible effect while activeEventId is null.
   * @type {boolean}
   * @memberof ClientConfigDto
   */
  celebrationsEnabledByDefault: boolean;
  /**
   * Operator policy for external celebration packs, from UI_EVENT_DELIVERY_MODE, UI_EVENT_DELIVERY_REVISION, UI_EVENT_EXTERNAL_SCENES and UI_EVENT_EXTERNAL_EVENTS. The default is bundled with empty lists, in which case the client makes no celebration request.
   * @type {CelebrationDeliveryDto}
   * @memberof ClientConfigDto
   */
  celebrationDelivery: CelebrationDeliveryDto;
  /**
   * Maximum size in bytes of one project context file. Sourced from PROJECT_CONTEXT_FILE_MAX_BYTES, which POST /api/v1/projects enforces.
   * @type {number}
   * @memberof ClientConfigDto
   */
  projectContextFileMaxBytes: number;
  /**
   * Maximum combined size in bytes of a project's context files. Sourced from PROJECT_CONTEXT_TOTAL_MAX_BYTES, which POST /api/v1/projects enforces.
   * @type {number}
   * @memberof ClientConfigDto
   */
  projectContextTotalMaxBytes: number;
  /**
   * Lower-case file extensions, without a dot, accepted as project context files. Sourced from PROJECT_CONTEXT_ALLOWED_EXTENSIONS, which POST /api/v1/projects enforces.
   * @type {Array<string>}
   * @memberof ClientConfigDto
   */
  projectContextAllowedExtensions: Array<string>;
  /**
   * The caller's resolved catalog creation permissions, evaluated from the server-only CATALOG_CREATION_ROLES and the session roles. Independent of enabledUiFeatures, which it never filters. Never carries role names or the raw policy.
   * @type {CatalogCreationPermissionsDto}
   * @memberof ClientConfigDto
   */
  catalogCreationPermissions: CatalogCreationPermissionsDto;
  /**
   * Whether GET /api/v1/model-catalog is configured (MODEL_CATALOG_API_KEY is set). Missing means unavailable. Never carries the key.
   * @type {boolean}
   * @memberof ClientConfigDto
   */
  modelCatalogAvailable?: boolean;
  /**
   * Public base URL of the themes host (THEMES_PUBLIC_URL without a trailing slash). Clients recognise absolute deployment icon URLs under it and load them through GET /api/themes/icon instead, so one icon is requested under one URL. Missing when THEMES_PUBLIC_URL is not configured; the in-cluster THEMES_CONFIG_URL is never exposed.
   * @type {string}
   * @memberof ClientConfigDto
   */
  themesBaseUrl?: string;
}

/**
 * @export
 */
export const ClientConfigDtoMcpAppThemeEnum = {
  Light: 'light',
  Dark: 'dark',
} as const;
export type ClientConfigDtoMcpAppThemeEnum =
  (typeof ClientConfigDtoMcpAppThemeEnum)[keyof typeof ClientConfigDtoMcpAppThemeEnum];

/**
 *
 * @export
 * @interface ClientConfigManagedMetadataDto
 */
export interface ClientConfigManagedMetadataDto {
  /**
   * The Config Studio instance this deployment maps the application identifier to.
   * @type {string}
   * @memberof ClientConfigManagedMetadataDto
   */
  instanceId: string;
  /**
   * The managed state at resolution: `fresh` and `degraded` are usable; `stale`, `unavailable` and `not_published` mean no managed value or policy applied.
   * @type {ManagedConfigState}
   * @memberof ClientConfigManagedMetadataDto
   */
  state: ManagedConfigState;
  /**
   * The applied revision; present only in a usable state.
   * @type {string}
   * @memberof ClientConfigManagedMetadataDto
   */
  revisionId?: string;
  /**
   * The schema version of the applied revision; present only in a usable state.
   * @type {string}
   * @memberof ClientConfigManagedMetadataDto
   */
  schemaVersion?: string;
  /**
   * When the applied revision was published; present only in a usable state.
   * @type {string}
   * @memberof ClientConfigManagedMetadataDto
   */
  publishedAt?: string;
}

/**
 *
 * @export
 * @interface ClientConfigMetadataDto
 */
export interface ClientConfigMetadataDto {
  /**
   * ISO timestamp when the config was resolved.
   * @type {string}
   * @memberof ClientConfigMetadataDto
   */
  resolvedAt: string;
  /**
   * Cache TTL in seconds applied to this response.
   * @type {number}
   * @memberof ClientConfigMetadataDto
   */
  cacheTtlSeconds: number;
  /**
   * When the browser should refresh this response while its tab is visible. Present only when the deployment applies managed configuration; without it, the browser does not refresh on a timer.
   * @type {string}
   * @memberof ClientConfigMetadataDto
   */
  nextRefreshAt?: string;
  /**
   * The managed snapshot state behind this response, when the deployment applies managed configuration for this application identifier.
   * @type {ClientConfigManagedMetadataDto}
   * @memberof ClientConfigMetadataDto
   */
  managed?: ClientConfigManagedMetadataDto;
}
/**
 *
 * @export
 * @interface ClientConfigResponseDto
 */
export interface ClientConfigResponseDto {
  /**
   * Application identifier.
   * @type {string}
   * @memberof ClientConfigResponseDto
   */
  appId: string;
  /**
   * Feature flags — boolean per feature key.
   * @type {object}
   * @memberof ClientConfigResponseDto
   */
  features: object;
  /**
   * Non-boolean configuration values.
   * @type {ClientConfigDto}
   * @memberof ClientConfigResponseDto
   */
  config: ClientConfigDto;
  /**
   * Resolution metadata.
   * @type {ClientConfigMetadataDto}
   * @memberof ClientConfigResponseDto
   */
  metadata?: ClientConfigMetadataDto;
  /**
   * The published Config Studio payload of an application other than ai-dial-chat, unchanged. Present only when the deployment applies managed configuration and the snapshot is usable.
   * @type {ClientAppConfigDto}
   * @memberof ClientConfigResponseDto
   */
  appConfig?: ClientAppConfigDto;
}
/**
 *
 * @export
 * @interface CommitApplicationVersionDto
 */
export interface CommitApplicationVersionDto {
  /**
   * Full id of the snapshot `forkApplicationVersion` returned. Must be in the caller's own bucket.
   * @type {string}
   * @memberof CommitApplicationVersionDto
   */
  snapshotId: string;
}
/**
 *
 * @export
 * @interface ContentDocumentResponseDto
 */
export interface ContentDocumentResponseDto {
  /**
   *
   * @type {string}
   * @memberof ContentDocumentResponseDto
   */
  path: string;
  /**
   *
   * @type {string}
   * @memberof ContentDocumentResponseDto
   */
  title: string;
  /**
   *
   * @type {string}
   * @memberof ContentDocumentResponseDto
   */
  date: string | null;
  /**
   * Document Markdown exactly as stored in the repository. Untrusted: clients must sanitize their rendering and rewrite relative links themselves.
   * @type {string}
   * @memberof ContentDocumentResponseDto
   */
  markdown: string;
  /**
   * Page of the document on the hosting provider.
   * @type {string}
   * @memberof ContentDocumentResponseDto
   */
  webUrl: string;
}
/**
 *
 * @export
 * @interface ContentDocumentSummaryDto
 */
export interface ContentDocumentSummaryDto {
  /**
   *
   * @type {string}
   * @memberof ContentDocumentSummaryDto
   */
  path: string;
  /**
   * First H1 of the document, or its file name without extension.
   * @type {string}
   * @memberof ContentDocumentSummaryDto
   */
  title: string;
  /**
   * Created or updated commit date; null when the source has no dates or the date is unknown.
   * @type {string}
   * @memberof ContentDocumentSummaryDto
   */
  date: string | null;
}
/**
 *
 * @export
 * @interface ContentSourceFeedDto
 */
export interface ContentSourceFeedDto {
  /**
   * Heading text whose section a feed client uses as the document summary.
   * @type {string}
   * @memberof ContentSourceFeedDto
   */
  summaryHeading?: string;
}

/**
 *
 * @export
 */
export const ContentSourceKind = {
  File: 'file',
  Directory: 'directory',
} as const;
export type ContentSourceKind =
  (typeof ContentSourceKind)[keyof typeof ContentSourceKind];

/**
 *
 * @export
 * @interface ContentSourceResponseDto
 */
export interface ContentSourceResponseDto {
  /**
   *
   * @type {string}
   * @memberof ContentSourceResponseDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof ContentSourceResponseDto
   */
  title: string;
  /**
   *
   * @type {ContentSourceKind}
   * @memberof ContentSourceResponseDto
   */
  kind: ContentSourceKind;
  /**
   *
   * @type {ContentSourceFeedDto}
   * @memberof ContentSourceResponseDto
   */
  feed: ContentSourceFeedDto;
  /**
   * Repository page of the source on the hosting provider.
   * @type {string}
   * @memberof ContentSourceResponseDto
   */
  webUrl: string;
  /**
   *
   * @type {Array<ContentDocumentSummaryDto>}
   * @memberof ContentSourceResponseDto
   */
  documents: Array<ContentDocumentSummaryDto>;
}

/**
 *
 * @export
 * @interface ConversationAttachmentMissingErrorDto
 */
export interface ConversationAttachmentMissingErrorDto {
  /**
   *
   * @type {number}
   * @memberof ConversationAttachmentMissingErrorDto
   */
  statusCode: number;
  /**
   *
   * @type {string}
   * @memberof ConversationAttachmentMissingErrorDto
   */
  error: string;
  /**
   *
   * @type {string}
   * @memberof ConversationAttachmentMissingErrorDto
   */
  message: string;
  /**
   *
   * @type {ConversationErrorCode}
   * @memberof ConversationAttachmentMissingErrorDto
   */
  code: ConversationErrorCode;
  /**
   * Urls of the attachment files that no longer exist
   * @type {Array<string>}
   * @memberof ConversationAttachmentMissingErrorDto
   */
  missingFiles: Array<string>;
}

/**
 *
 * @export
 * @interface ConversationDeletionFailureDto
 */
export interface ConversationDeletionFailureDto {
  /**
   * Conversation ID that failed to delete
   * @type {string}
   * @memberof ConversationDeletionFailureDto
   */
  id: string;
  /**
   * Stable application error code
   * @type {string}
   * @memberof ConversationDeletionFailureDto
   */
  code: ConversationDeletionFailureDtoCodeEnum;
}

/**
 * @export
 */
export const ConversationDeletionFailureDtoCodeEnum = {
  NotFound: 'NOT_FOUND',
  Forbidden: 'FORBIDDEN',
  UpstreamError: 'UPSTREAM_ERROR',
  Unknown: 'UNKNOWN',
} as const;
export type ConversationDeletionFailureDtoCodeEnum =
  (typeof ConversationDeletionFailureDtoCodeEnum)[keyof typeof ConversationDeletionFailureDtoCodeEnum];

/**
 *
 * @export
 * @interface ConversationDeletionResultDto
 */
export interface ConversationDeletionResultDto {
  /**
   * Total number of IDs received in the request (after deduplication)
   * @type {number}
   * @memberof ConversationDeletionResultDto
   */
  requested: number;
  /**
   * Number of conversations successfully deleted from DIAL Core
   * @type {number}
   * @memberof ConversationDeletionResultDto
   */
  deleted: number;
  /**
   * Number of IDs that were already absent from DIAL Core (counted as success)
   * @type {number}
   * @memberof ConversationDeletionResultDto
   */
  alreadyAbsent: number;
  /**
   * Items that could not be deleted
   * @type {Array<ConversationDeletionFailureDto>}
   * @memberof ConversationDeletionResultDto
   */
  failed: Array<ConversationDeletionFailureDto>;
}

/**
 * Present when the request was refused by a chat-api rule rather than by DIAL Core. `conversationDuplicateModelHidden`: the conversation's current model is hidden through `HIDDEN_ENTITY_TAGS`, so it cannot be duplicated. `conversationModelHidden`: the model a completion, share or publish would use is hidden through `HIDDEN_ENTITY_TAGS`.
 * @export
 */
export const ConversationErrorCode = {
  ConversationDuplicateModelHidden: 'conversationDuplicateModelHidden',
  ConversationModelHidden: 'conversationModelHidden',
  ConversationAttachmentMissing: 'conversationAttachmentMissing',
} as const;
export type ConversationErrorCode =
  (typeof ConversationErrorCode)[keyof typeof ConversationErrorCode];

/**
 *
 * @export
 * @interface ConversationListItemDto
 */
export interface ConversationListItemDto {
  /**
   * Full DIAL Core resource URL used as the stable conversation identifier.
   * @type {string}
   * @memberof ConversationListItemDto
   */
  id: string;
  /**
   * Cached display title, or the filename-derived title while background title resolution is pending.
   * @type {string}
   * @memberof ConversationListItemDto
   */
  title: string;
  /**
   * True when the title has not been resolved from the stored conversation yet, or its cached value expired. Resolve it with POST /conversations/titles.
   * @type {boolean}
   * @memberof ConversationListItemDto
   */
  isTitlePending?: boolean;
  /**
   * Unix epoch milliseconds of the resource creation, as reported by DIAL Core metadata. Absent when DIAL Core does not report it, and always absent for conversations shared with the current user.
   * @type {number}
   * @memberof ConversationListItemDto
   */
  createdAt?: number;
  /**
   * Unix epoch milliseconds of the last update.
   * @type {number}
   * @memberof ConversationListItemDto
   */
  updatedAt: number;
  /**
   * True when this conversation was shared with the current user by another user.
   * @type {boolean}
   * @memberof ConversationListItemDto
   */
  sharedWithMe: boolean;
  /**
   * True when this conversation was published to the organisation and is visible to the current user.
   * @type {boolean}
   * @memberof ConversationListItemDto
   */
  publishedWithMe: boolean;
  /**
   * True when the user has pinned this conversation.
   * @type {boolean}
   * @memberof ConversationListItemDto
   */
  isPinned: boolean;
  /**
   * True when the current user does not have WRITE permission on this conversation.
   * @type {boolean}
   * @memberof ConversationListItemDto
   */
  isReadonly: boolean;
  /**
   * True when this conversation is a DIAL Scheduler run in the caller's own bucket (its resource path matches the `.scheduler/{scheduleId}/{filename}` reserved segment, with `{filename}` shaped `{deploymentId}__{title}__{runId}`). Always false for published and shared conversations, even when their path has that shape.
   * @type {boolean}
   * @memberof ConversationListItemDto
   */
  isScheduledTask: boolean;
  /**
   * DIAL Scheduler schedule identifier. Present only when `isScheduledTask` is true.
   * @type {string}
   * @memberof ConversationListItemDto
   */
  scheduleId?: string;
  /**
   * DIAL Scheduler run identifier. Present only when `isScheduledTask` is true.
   * @type {string}
   * @memberof ConversationListItemDto
   */
  runId?: string;
  /**
   * True when the conversation holds an answer the user has not seen. A scheduler-created conversation always carries it (true until first opened); a regular conversation in the caller's own bucket carries it, as true, only when it was updated after the user's read-before baseline and has not been viewed since. Omitted otherwise, including for published and shared conversations.
   * @type {boolean}
   * @memberof ConversationListItemDto
   */
  isUnread?: boolean;
}
/**
 *
 * @export
 * @interface ConversationListResponseDto
 */
export interface ConversationListResponseDto {
  /**
   *
   * @type {Array<ConversationListItemDto>}
   * @memberof ConversationListResponseDto
   */
  items: Array<ConversationListItemDto>;
  /**
   * Cursor for the next page. Present only when more results exist. Pass as `nextToken` in the next request.
   * @type {string}
   * @memberof ConversationListResponseDto
   */
  nextToken?: string;
}
/**
 *
 * @export
 * @interface ConversationMessageCustomContentDto
 */
export interface ConversationMessageCustomContentDto {
  /**
   * DIAL API attachments to include with the message
   * @type {Array<AttachmentDto>}
   * @memberof ConversationMessageCustomContentDto
   */
  attachments?: Array<AttachmentDto>;
  /**
   * Assistant "thinking step" output streamed alongside the message text
   * @type {Array<StageDto>}
   * @memberof ConversationMessageCustomContentDto
   */
  stages?: Array<StageDto>;
  /**
   * Citations/annotations attached to the message text
   * @type {Array<AnnotationDto>}
   * @memberof ConversationMessageCustomContentDto
   */
  annotations?: Array<AnnotationDto>;
  /**
   * JSON schema describing an embedded form widget
   * @type {object}
   * @memberof ConversationMessageCustomContentDto
   */
  formSchema?: object;
  /**
   * Form/button submission value (e.g. `{ button: 1 }`).
   * @type {object}
   * @memberof ConversationMessageCustomContentDto
   */
  configurationValue?: object;
  /**
   * Legacy field: the JSON schema `configuration_value` was submitted against, which the earlier DIAL Chat stored on user messages. Conversation reads return it as stored. A completion request accepts it and does not copy it onto the user message it creates; creating a conversation stores it on the first message as given.
   * @type {object}
   * @memberof ConversationMessageCustomContentDto
   */
  configurationSchema?: object;
  /**
   * Key-value map of form field values submitted via an embedded form widget.
   * @type {object}
   * @memberof ConversationMessageCustomContentDto
   */
  formValue?: object;
  /**
   * Opaque app-managed state to echo back verbatim on the next turn, per the DIAL stateful-app contract.
   * @type {object}
   * @memberof ConversationMessageCustomContentDto
   */
  state?: object;
  /**
   * Skills used with this message, each entry carrying the skill resource URL (DIAL Core PR #1956)
   * @type {Array<RequestSkillDto>}
   * @memberof ConversationMessageCustomContentDto
   */
  skills?: Array<RequestSkillDto>;
  /**
   * Status event discriminator when role is status
   * @type {string}
   * @memberof ConversationMessageCustomContentDto
   */
  eventType?: ConversationMessageCustomContentDtoEventTypeEnum;
  /**
   * Deployment active before a model_changed event
   * @type {object}
   * @memberof ConversationMessageCustomContentDto
   */
  previousDeploymentId?: object | null;
  /**
   * Deployment selected after a model_changed event
   * @type {string}
   * @memberof ConversationMessageCustomContentDto
   */
  newDeploymentId?: string;
}

/**
 * @export
 */
export const ConversationMessageCustomContentDtoEventTypeEnum = {
  ModelChanged: 'model_changed',
} as const;
export type ConversationMessageCustomContentDtoEventTypeEnum =
  (typeof ConversationMessageCustomContentDtoEventTypeEnum)[keyof typeof ConversationMessageCustomContentDtoEventTypeEnum];

/**
 *
 * @export
 * @interface ConversationMessageDto
 */
export interface ConversationMessageDto {
  /**
   * Unique message identifier
   * @type {string}
   * @memberof ConversationMessageDto
   */
  id?: string;
  /**
   *
   * @type {string}
   * @memberof ConversationMessageDto
   */
  role: ConversationMessageDtoRoleEnum;
  /**
   *
   * @type {string}
   * @memberof ConversationMessageDto
   */
  content: string;
  /**
   *
   * @type {string}
   * @memberof ConversationMessageDto
   */
  timestamp: string;
  /**
   *
   * @type {ConversationMessageCustomContentDto}
   * @memberof ConversationMessageDto
   */
  customContent?: ConversationMessageCustomContentDto;
  /**
   * Error message when the generation ended in error. Presence signals a terminal error state; absence means the generation succeeded or is still in progress.
   * @type {string}
   * @memberof ConversationMessageDto
   */
  streamErrorMessage?: string;
  /**
   * DIAL Responses API id for this message, set only when the generation was routed through the Responses adapter. On the stateless path it is diagnostic only; on the background path it is also the key used to recover, replay, stop and clean up the DIAL Core job. Never sent as previous_response_id/conversation.
   * @type {string}
   * @memberof ConversationMessageDto
   */
  responseId?: string;
  /**
   * Present only on an assistant message produced by a DIAL Core background Responses job. Server-owned: client saves cannot change it while its status is pending.
   * @type {BackgroundGenerationDto}
   * @memberof ConversationMessageDto
   */
  backgroundGeneration?: BackgroundGenerationDto;
  /**
   * Present only while a Chat Completions or stateless Responses generation is producing this assistant message. Server-owned: it holds the conversation until expiresAt, and client saves cannot create, change or drop it.
   * @type {ForegroundGenerationDto}
   * @memberof ConversationMessageDto
   */
  foregroundGeneration?: ForegroundGenerationDto;
  /**
   * Deployment that produced this message. Present on assistant and status messages.
   * @type {string}
   * @memberof ConversationMessageDto
   */
  deploymentId?: string;
  /**
   * Raw custom fields in the DIAL wire format. `configuration` carries a key-value dictionary an assistant message uses to set tools-menu toggle values.
   * @type {{ [key: string]: unknown }}
   * @memberof ConversationMessageDto
   */
  customFields?: { [key: string]: unknown };
}

/**
 * @export
 */
export const ConversationMessageDtoRoleEnum = {
  User: 'user',
  Assistant: 'assistant',
  Status: 'status',
} as const;
export type ConversationMessageDtoRoleEnum =
  (typeof ConversationMessageDtoRoleEnum)[keyof typeof ConversationMessageDtoRoleEnum];

/**
 *
 * @export
 * @interface ConversationMetadataDto
 */
export interface ConversationMetadataDto {
  /**
   *
   * @type {string}
   * @memberof ConversationMetadataDto
   */
  name: string;
  /**
   *
   * @type {string}
   * @memberof ConversationMetadataDto
   */
  author?: string;
  /**
   *
   * @type {string}
   * @memberof ConversationMetadataDto
   */
  parentPath: string;
  /**
   *
   * @type {string}
   * @memberof ConversationMetadataDto
   */
  bucket: string;
  /**
   *
   * @type {string}
   * @memberof ConversationMetadataDto
   */
  url: string;
  /**
   *
   * @type {string}
   * @memberof ConversationMetadataDto
   */
  nodeType: string;
  /**
   *
   * @type {string}
   * @memberof ConversationMetadataDto
   */
  resourceType: string;
  /**
   *
   * @type {string}
   * @memberof ConversationMetadataDto
   */
  etag?: string;
  /**
   *
   * @type {number}
   * @memberof ConversationMetadataDto
   */
  createdAt?: number;
  /**
   *
   * @type {number}
   * @memberof ConversationMetadataDto
   */
  updatedAt?: number;
  /**
   *
   * @type {Array<string>}
   * @memberof ConversationMetadataDto
   */
  permissions?: Array<string>;
}
/**
 *
 * @export
 * @interface ConversationModelDto
 */
export interface ConversationModelDto {
  /**
   *
   * @type {string}
   * @memberof ConversationModelDto
   */
  id: string;
}
/**
 *
 * @export
 * @interface ConversationModelHiddenErrorDto
 */
export interface ConversationModelHiddenErrorDto {
  /**
   *
   * @type {number}
   * @memberof ConversationModelHiddenErrorDto
   */
  statusCode: number;
  /**
   *
   * @type {string}
   * @memberof ConversationModelHiddenErrorDto
   */
  error: string;
  /**
   *
   * @type {string}
   * @memberof ConversationModelHiddenErrorDto
   */
  message: string;
  /**
   * Present when the request was refused by a chat-api rule rather than by DIAL Core. `conversationDuplicateModelHidden`: the conversation's current model is hidden through `HIDDEN_ENTITY_TAGS`, so it cannot be duplicated. `conversationModelHidden`: the model a completion, share or publish would use is hidden through `HIDDEN_ENTITY_TAGS`.
   * @type {ConversationErrorCode}
   * @memberof ConversationModelHiddenErrorDto
   */
  code?: ConversationErrorCode;
}

/**
 *
 * @export
 * @interface ConversationResponseDto
 */
export interface ConversationResponseDto {
  /**
   *
   * @type {string}
   * @memberof ConversationResponseDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof ConversationResponseDto
   */
  folderId: string;
  /**
   *
   * @type {string}
   * @memberof ConversationResponseDto
   */
  name: string;
  /**
   *
   * @type {ConversationModelDto}
   * @memberof ConversationResponseDto
   */
  model: ConversationModelDto;
  /**
   *
   * @type {string}
   * @memberof ConversationResponseDto
   */
  prompt: string;
  /**
   *
   * @type {number}
   * @memberof ConversationResponseDto
   */
  temperature: number;
  /**
   * Optional Responses-API output-token cap, forwarded verbatim as max_output_tokens. Never derived from deployment limits or Chat Completions defaults. Documentation-only decorator — the actual positive-safe-integer check runs at the Responses request-building boundary (ResponsesAdapter.buildRequest via isValidMaxOutputTokens), not through nested DTO validation on save (see design.md Decision 4 of the support-responses-generation-parameters change).
   * @type {number}
   * @memberof ConversationResponseDto
   */
  maxOutputTokens?: number;
  /**
   *
   * @type {Array<ConversationMessageDto>}
   * @memberof ConversationResponseDto
   */
  messages: Array<ConversationMessageDto>;
  /**
   *
   * @type {number}
   * @memberof ConversationResponseDto
   */
  lastActivityDate: number;
  /**
   *
   * @type {number}
   * @memberof ConversationResponseDto
   */
  updatedAt: number;
  /**
   *
   * @type {Array<string>}
   * @memberof ConversationResponseDto
   */
  selectedAddons: Array<string>;
  /**
   *
   * @type {string}
   * @memberof ConversationResponseDto
   */
  assistantModelId: string;
  /**
   *
   * @type {string}
   * @memberof ConversationResponseDto
   */
  responseFormat?: ConversationResponseDtoResponseFormatEnum;
  /**
   * When true, automatic LLM conversation naming has already run for this conversation.
   * @type {boolean}
   * @memberof ConversationResponseDto
   */
  llmNamingDone?: boolean;
  /**
   * Open, feature-keyed container for conversation-level view state. Currently defines exactly one key, `annotations`, holding the pool of html_tag citation annotations accumulated across the conversation. Any other key is opaque and preserved as-is.
   * @type {{ [key: string]: unknown }}
   * @memberof ConversationResponseDto
   */
  customViewState?: { [key: string]: unknown };
}

/**
 * @export
 */
export const ConversationResponseDtoResponseFormatEnum = {
  Markdown: 'markdown',
  PlainText: 'plain_text',
} as const;
export type ConversationResponseDtoResponseFormatEnum =
  (typeof ConversationResponseDtoResponseFormatEnum)[keyof typeof ConversationResponseDtoResponseFormatEnum];

/**
 *
 * @export
 * @interface ConversationStarterDto
 */
export interface ConversationStarterDto {
  /**
   * Starter button label
   * @type {string}
   * @memberof ConversationStarterDto
   */
  title: string;
  /**
   * Text inserted into the chat input
   * @type {string}
   * @memberof ConversationStarterDto
   */
  text: string;
}
/**
 *
 * @export
 * @interface ConversationStartersDto
 */
export interface ConversationStartersDto {
  /**
   * Optional text shown above the conversation starter buttons
   * @type {string}
   * @memberof ConversationStartersDto
   */
  introText?: string;
  /**
   * When true, starter buttons submit immediately after selection
   * @type {boolean}
   * @memberof ConversationStartersDto
   */
  autoSubmit?: boolean;
  /**
   * When true, the chat input is disabled and users can only use starters
   * @type {boolean}
   * @memberof ConversationStartersDto
   */
  chatMessageInputDisabled?: boolean;
  /**
   * Conversation starter buttons configured by the application
   * @type {Array<ConversationStarterDto>}
   * @memberof ConversationStartersDto
   */
  starters: Array<ConversationStarterDto>;
}
/**
 *
 * @export
 * @interface ConversationTitleDto
 */
export interface ConversationTitleDto {
  /**
   * The exact conversation resource URL supplied in the request.
   * @type {string}
   * @memberof ConversationTitleDto
   */
  id: string;
  /**
   * Current display title without conversation messages.
   * @type {string}
   * @memberof ConversationTitleDto
   */
  title: string;
}
/**
 *
 * @export
 * @interface ConversationTitleStreamDoneEventDto
 */
export interface ConversationTitleStreamDoneEventDto {
  /**
   *
   * @type {string}
   * @memberof ConversationTitleStreamDoneEventDto
   */
  type: ConversationTitleStreamDoneEventDtoTypeEnum;
  /**
   * `complete` when every distinct ID has an outcome; `budget` when the request lifetime ended and IDs without an outcome may be requested again.
   * @type {ConversationTitleStreamDoneReason}
   * @memberof ConversationTitleStreamDoneEventDto
   */
  reason: ConversationTitleStreamDoneReason;
  /**
   * Item outcome events emitted (title, unavailable, item_error).
   * @type {number}
   * @memberof ConversationTitleStreamDoneEventDto
   */
  processed: number;
  /**
   * Distinct requested IDs.
   * @type {number}
   * @memberof ConversationTitleStreamDoneEventDto
   */
  total: number;
}

/**
 * @export
 */
export const ConversationTitleStreamDoneEventDtoTypeEnum = {
  Done: 'done',
} as const;
export type ConversationTitleStreamDoneEventDtoTypeEnum =
  (typeof ConversationTitleStreamDoneEventDtoTypeEnum)[keyof typeof ConversationTitleStreamDoneEventDtoTypeEnum];

/**
 * `complete` when every distinct ID has an outcome; `budget` when the request lifetime ended and IDs without an outcome may be requested again.
 * @export
 */
export const ConversationTitleStreamDoneReason = {
  Complete: 'complete',
  Budget: 'budget',
} as const;
export type ConversationTitleStreamDoneReason =
  (typeof ConversationTitleStreamDoneReason)[keyof typeof ConversationTitleStreamDoneReason];

/**
 * Paired with `status`: 401/unauthenticated, 502/upstream_error, 503/unavailable.
 * @export
 */
export const ConversationTitleStreamErrorCode = {
  Unauthenticated: 'unauthenticated',
  UpstreamError: 'upstream_error',
  Unavailable: 'unavailable',
} as const;
export type ConversationTitleStreamErrorCode =
  (typeof ConversationTitleStreamErrorCode)[keyof typeof ConversationTitleStreamErrorCode];

/**
 *
 * @export
 * @interface ConversationTitleStreamErrorEventDto
 */
export interface ConversationTitleStreamErrorEventDto {
  /**
   *
   * @type {string}
   * @memberof ConversationTitleStreamErrorEventDto
   */
  type: ConversationTitleStreamErrorEventDtoTypeEnum;
  /**
   * HTTP-equivalent status of the stream-fatal failure; the response status was already 200.
   * @type {number}
   * @memberof ConversationTitleStreamErrorEventDto
   */
  status: ConversationTitleStreamErrorEventDtoStatusEnum;
  /**
   * Paired with `status`: 401/unauthenticated, 502/upstream_error, 503/unavailable.
   * @type {ConversationTitleStreamErrorCode}
   * @memberof ConversationTitleStreamErrorEventDto
   */
  code: ConversationTitleStreamErrorCode;
}

/**
 * @export
 */
export const ConversationTitleStreamErrorEventDtoTypeEnum = {
  Error: 'error',
} as const;
export type ConversationTitleStreamErrorEventDtoTypeEnum =
  (typeof ConversationTitleStreamErrorEventDtoTypeEnum)[keyof typeof ConversationTitleStreamErrorEventDtoTypeEnum];

/**
 * @export
 */
export const ConversationTitleStreamErrorEventDtoStatusEnum = {
  NUMBER_401: 401,
  NUMBER_502: 502,
  NUMBER_503: 503,
} as const;
export type ConversationTitleStreamErrorEventDtoStatusEnum =
  (typeof ConversationTitleStreamErrorEventDtoStatusEnum)[keyof typeof ConversationTitleStreamErrorEventDtoStatusEnum];

/**
 * @type ConversationTitleStreamEventDto
 * One `data:` JSON payload of the conversation title stream, discriminated by `type`.
 * @export
 */
export type ConversationTitleStreamEventDto =
  | ({ type: 'done' } & ConversationTitleStreamDoneEventDto)
  | ({ type: 'error' } & ConversationTitleStreamErrorEventDto)
  | ({ type: 'item_error' } & ConversationTitleStreamItemErrorEventDto)
  | ({ type: 'title' } & ConversationTitleStreamTitleEventDto)
  | ({ type: 'unavailable' } & ConversationTitleStreamUnavailableEventDto);

/**
 * Why this attempted item failed. It is not retried by the stream.
 * @export
 */
export const ConversationTitleStreamItemErrorCode = {
  UpstreamError: 'upstream_error',
  Timeout: 'timeout',
} as const;
export type ConversationTitleStreamItemErrorCode =
  (typeof ConversationTitleStreamItemErrorCode)[keyof typeof ConversationTitleStreamItemErrorCode];

/**
 *
 * @export
 * @interface ConversationTitleStreamItemErrorEventDto
 */
export interface ConversationTitleStreamItemErrorEventDto {
  /**
   *
   * @type {string}
   * @memberof ConversationTitleStreamItemErrorEventDto
   */
  type: ConversationTitleStreamItemErrorEventDtoTypeEnum;
  /**
   * The exact conversation resource URL supplied in the request.
   * @type {string}
   * @memberof ConversationTitleStreamItemErrorEventDto
   */
  id: string;
  /**
   * Why this attempted item failed. It is not retried by the stream.
   * @type {ConversationTitleStreamItemErrorCode}
   * @memberof ConversationTitleStreamItemErrorEventDto
   */
  code: ConversationTitleStreamItemErrorCode;
}

/**
 * @export
 */
export const ConversationTitleStreamItemErrorEventDtoTypeEnum = {
  ItemError: 'item_error',
} as const;
export type ConversationTitleStreamItemErrorEventDtoTypeEnum =
  (typeof ConversationTitleStreamItemErrorEventDtoTypeEnum)[keyof typeof ConversationTitleStreamItemErrorEventDtoTypeEnum];

/**
 *
 * @export
 * @interface ConversationTitleStreamTitleEventDto
 */
export interface ConversationTitleStreamTitleEventDto {
  /**
   *
   * @type {string}
   * @memberof ConversationTitleStreamTitleEventDto
   */
  type: ConversationTitleStreamTitleEventDtoTypeEnum;
  /**
   * The exact conversation resource URL supplied in the request.
   * @type {string}
   * @memberof ConversationTitleStreamTitleEventDto
   */
  id: string;
  /**
   * Current display title without conversation messages.
   * @type {string}
   * @memberof ConversationTitleStreamTitleEventDto
   */
  title: string;
}

/**
 * @export
 */
export const ConversationTitleStreamTitleEventDtoTypeEnum = {
  Title: 'title',
} as const;
export type ConversationTitleStreamTitleEventDtoTypeEnum =
  (typeof ConversationTitleStreamTitleEventDtoTypeEnum)[keyof typeof ConversationTitleStreamTitleEventDtoTypeEnum];

/**
 *
 * @export
 * @interface ConversationTitleStreamUnavailableEventDto
 */
export interface ConversationTitleStreamUnavailableEventDto {
  /**
   *
   * @type {string}
   * @memberof ConversationTitleStreamUnavailableEventDto
   */
  type: ConversationTitleStreamUnavailableEventDtoTypeEnum;
  /**
   * The exact conversation resource URL supplied in the request. The conversation is missing or inaccessible; which one is not disclosed.
   * @type {string}
   * @memberof ConversationTitleStreamUnavailableEventDto
   */
  id: string;
}

/**
 * @export
 */
export const ConversationTitleStreamUnavailableEventDtoTypeEnum = {
  Unavailable: 'unavailable',
} as const;
export type ConversationTitleStreamUnavailableEventDtoTypeEnum =
  (typeof ConversationTitleStreamUnavailableEventDtoTypeEnum)[keyof typeof ConversationTitleStreamUnavailableEventDtoTypeEnum];

/**
 *
 * @export
 * @interface ConversationTitlesBodyDto
 */
export interface ConversationTitlesBodyDto {
  /**
   * Full DIAL Core conversation resource URLs. Duplicate IDs are read once. Missing or inaccessible conversations are omitted.
   * @type {Array<string>}
   * @memberof ConversationTitlesBodyDto
   */
  ids: Array<string>;
}
/**
 *
 * @export
 * @interface ConversationTitlesResponseDto
 */
export interface ConversationTitlesResponseDto {
  /**
   *
   * @type {Array<ConversationTitleDto>}
   * @memberof ConversationTitlesResponseDto
   */
  items: Array<ConversationTitleDto>;
}
/**
 *
 * @export
 * @interface ConversationsConfigDto
 */
export interface ConversationsConfigDto {
  /**
   * Pinned conversation identifiers.
   * @type {Array<string>}
   * @memberof ConversationsConfigDto
   */
  pinnedIds: Array<string>;
}
/**
 *
 * @export
 * @interface CopyCatalogEntityToOrgUnitDto
 */
export interface CopyCatalogEntityToOrgUnitDto {
  /**
   * Plain-text destination folder relative to the public bucket, never empty: the public root is not an org unit. DIAL Core decides whether the caller may write there.
   * @type {string}
   * @memberof CopyCatalogEntityToOrgUnitDto
   */
  folderPath: string;
  /**
   * Optional version label. For an application or a toolset whose stored name ends in `__{version}` the copy is named with this version, as a publication of it would be; otherwise the stored name is kept.
   * @type {string}
   * @memberof CopyCatalogEntityToOrgUnitDto
   */
  version?: string;
}
/**
 *
 * @export
 * @interface CopyFilesDto
 */
export interface CopyFilesDto {
  /**
   *
   * @type {Array<CopyItemDto>}
   * @memberof CopyFilesDto
   */
  items: Array<CopyItemDto>;
}
/**
 *
 * @export
 * @interface CopyFilesResponseDto
 */
export interface CopyFilesResponseDto {
  /**
   *
   * @type {Array<CopyItemResultDto>}
   * @memberof CopyFilesResponseDto
   */
  results: Array<CopyItemResultDto>;
}
/**
 *
 * @export
 * @interface CopyItemDto
 */
export interface CopyItemDto {
  /**
   * DIAL Core bucket name
   * @type {string}
   * @memberof CopyItemDto
   */
  bucket: string;
  /**
   * Relative source path within bucket
   * @type {string}
   * @memberof CopyItemDto
   */
  sourcePath: string;
  /**
   * Relative destination path within bucket
   * @type {string}
   * @memberof CopyItemDto
   */
  destinationPath: string;
  /**
   * Whether to overwrite an existing destination resource
   * @type {boolean}
   * @memberof CopyItemDto
   */
  overwrite?: boolean;
  /**
   *
   * @type {string}
   * @memberof CopyItemDto
   */
  nodeType: CopyItemDtoNodeTypeEnum;
  /**
   * Display name (last segment) for error messages
   * @type {string}
   * @memberof CopyItemDto
   */
  name: string;
}

/**
 * @export
 */
export const CopyItemDtoNodeTypeEnum = {
  Item: 'item',
  Folder: 'folder',
} as const;
export type CopyItemDtoNodeTypeEnum =
  (typeof CopyItemDtoNodeTypeEnum)[keyof typeof CopyItemDtoNodeTypeEnum];

/**
 *
 * @export
 * @interface CopyItemResultDto
 */
export interface CopyItemResultDto {
  /**
   * Source path from request
   * @type {string}
   * @memberof CopyItemResultDto
   */
  sourcePath: string;
  /**
   * Destination path from request
   * @type {string}
   * @memberof CopyItemResultDto
   */
  destinationPath: string;
  /**
   * true when all Core copyResource calls succeeded
   * @type {boolean}
   * @memberof CopyItemResultDto
   */
  success: boolean;
  /**
   * Human-readable error reason when success is false
   * @type {string}
   * @memberof CopyItemResultDto
   */
  error?: string;
}
/**
 *
 * @export
 * @interface CreateApplicationBodyDto
 */
export interface CreateApplicationBodyDto {
  /**
   *
   * @type {string}
   * @memberof CreateApplicationBodyDto
   */
  name: string;
  /**
   * Omit for plain custom applications with no schema type
   * @type {string}
   * @memberof CreateApplicationBodyDto
   */
  type?: string;
  /**
   *
   * @type {string}
   * @memberof CreateApplicationBodyDto
   */
  description?: string;
  /**
   * An absolute https?:// URL, or a DIAL file id (files/{bucket}/{path}) picked through the file manager.
   * @type {string}
   * @memberof CreateApplicationBodyDto
   */
  iconUrl?: string;
  /**
   *
   * @type {string}
   * @memberof CreateApplicationBodyDto
   */
  version?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof CreateApplicationBodyDto
   */
  topics?: Array<string>;
  /**
   *
   * @type {object}
   * @memberof CreateApplicationBodyDto
   */
  applicationProperties?: object;
  /**
   * Never overwrite an existing application: when the name/version path is taken, create at the next free path (name-2, name-3, ...), checked atomically by DIAL Core; 409 only when every candidate is taken.
   * @type {boolean}
   * @memberof CreateApplicationBodyDto
   */
  createOnly?: boolean;
  /**
   * Plain-text personal folder to create the application in, relative to the caller's bucket. Omit or leave empty for the root. createOnly candidates stay in this folder.
   * @type {string}
   * @memberof CreateApplicationBodyDto
   */
  folderPath?: string;
  /**
   * Store applicationProperties verbatim, including schema-specific features. Use top-level attachment fields for Core capabilities.
   * @type {boolean}
   * @memberof CreateApplicationBodyDto
   */
  preserveApplicationProperties?: boolean;
  /**
   * Top-level DIAL Core application features, stored as supplied. Takes precedence over features hoisted from applicationProperties and turns off the Quick App system_prompt_supported default.
   * @type {object}
   * @memberof CreateApplicationBodyDto
   */
  features?: object;
  /**
   *
   * @type {Array<string>}
   * @memberof CreateApplicationBodyDto
   */
  inputAttachmentTypes?: Array<string>;
  /**
   *
   * @type {number}
   * @memberof CreateApplicationBodyDto
   */
  maxInputAttachments?: number;
  /**
   *
   * @type {Array<LocaleTextEntryDto>}
   * @memberof CreateApplicationBodyDto
   */
  locales?: Array<LocaleTextEntryDto>;
  /**
   *
   * @type {string}
   * @memberof CreateApplicationBodyDto
   */
  primaryLocale?: string;
}
/**
 *
 * @export
 * @interface CreateConversationDto
 */
export interface CreateConversationDto {
  /**
   * The first message to start the conversation. May be empty when custom_content carries attachments, form_value, or configuration_value.
   * @type {string}
   * @memberof CreateConversationDto
   */
  firstMessage: string;
  /**
   * ID of the catalog item (model or application) to use for this conversation. May contain percent-encoded bytes.
   * @type {string}
   * @memberof CreateConversationDto
   */
  deploymentId: string;
  /**
   * Extra DIAL payload attached to the first user message
   * @type {MessageCustomContentDto}
   * @memberof CreateConversationDto
   */
  customContent?: MessageCustomContentDto;
}
/**
 *
 * @export
 * @interface CreateFolderDto
 */
export interface CreateFolderDto {
  /**
   * DIAL Core bucket name
   * @type {string}
   * @memberof CreateFolderDto
   */
  bucket: string;
  /**
   * Parent folder path within bucket (no leading slash, no ..)
   * @type {string}
   * @memberof CreateFolderDto
   */
  parentPath?: string;
  /**
   * Folder name
   * @type {string}
   * @memberof CreateFolderDto
   */
  name: string;
}
/**
 *
 * @export
 * @interface CreateFolderResponseDto
 */
export interface CreateFolderResponseDto {
  /**
   *
   * @type {string}
   * @memberof CreateFolderResponseDto
   */
  name: string;
  /**
   *
   * @type {string}
   * @memberof CreateFolderResponseDto
   */
  path: string;
  /**
   *
   * @type {string}
   * @memberof CreateFolderResponseDto
   */
  parentPath: string;
  /**
   *
   * @type {string}
   * @memberof CreateFolderResponseDto
   */
  bucket: string;
  /**
   *
   * @type {string}
   * @memberof CreateFolderResponseDto
   */
  nodeType: string;
  /**
   *
   * @type {string}
   * @memberof CreateFolderResponseDto
   */
  folderId: string;
}
/**
 *
 * @export
 * @interface CreateProjectResponseDto
 */
export interface CreateProjectResponseDto {
  /**
   * DIAL Core resource id, `projects/{bucket}/{path}` without a trailing slash.
   * @type {string}
   * @memberof CreateProjectResponseDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof CreateProjectResponseDto
   */
  name: string;
  /**
   *
   * @type {string}
   * @memberof CreateProjectResponseDto
   */
  bucket: string;
  /**
   * Path of the project within its bucket.
   * @type {string}
   * @memberof CreateProjectResponseDto
   */
  path: string;
  /**
   * Aggregate ETag of the created project, when DIAL Core returns one.
   * @type {string}
   * @memberof CreateProjectResponseDto
   */
  etag?: string;
}
/**
 *
 * @export
 * @interface CreatePromptDto
 */
export interface CreatePromptDto {
  /**
   * Prompt name. At most 255 UTF-8 bytes, no leading or trailing whitespace, and none of : ; , = / \ { } % & " ? # or control characters; not . or ..
   * @type {string}
   * @memberof CreatePromptDto
   */
  name: string;
  /**
   * Optional description
   * @type {string}
   * @memberof CreatePromptDto
   */
  description?: string;
  /**
   * Prompt text. May contain {{variableName}} placeholders.
   * @type {string}
   * @memberof CreatePromptDto
   */
  content: string;
  /**
   * Parent folder path. Empty string or omit for root.
   * @type {string}
   * @memberof CreatePromptDto
   */
  folderId?: string;
}
/**
 *
 * @export
 * @interface CreatePromptFolderDto
 */
export interface CreatePromptFolderDto {
  /**
   * Folder name. At most 255 UTF-8 bytes, no leading or trailing whitespace, and none of : ; , = / \ { } % & " ? # or control characters; not . or ..
   * @type {string}
   * @memberof CreatePromptFolderDto
   */
  name: string;
  /**
   * Parent folder path. Omit or leave empty to create at root.
   * @type {string}
   * @memberof CreatePromptFolderDto
   */
  parentId?: string;
}
/**
 *
 * @export
 * @interface CreateScheduledTaskBodyDto
 */
export interface CreateScheduledTaskBodyDto {
  /**
   *
   * @type {string}
   * @memberof CreateScheduledTaskBodyDto
   */
  displayName: string;
  /**
   *
   * @type {ScheduleTriggerDto}
   * @memberof CreateScheduledTaskBodyDto
   */
  trigger: ScheduleTriggerDto;
  /**
   * IANA time zone the trigger is evaluated in. Cron fields and offset-less datetimes are local wall time in this zone. Omission means UTC; an update that omits it resets the zone to UTC.
   * @type {string}
   * @memberof CreateScheduledTaskBodyDto
   */
  timezone?: string;
  /**
   *
   * @type {string}
   * @memberof CreateScheduledTaskBodyDto
   */
  model: string;
  /**
   * Instructions; may be empty when the effective task has a skill.
   * @type {string}
   * @memberof CreateScheduledTaskBodyDto
   */
  prompt: string;
  /**
   * DIAL skill references with paths of at most 1024 decoded characters each. Omission preserves saved skills on update; an empty array removes them.
   * @type {Array<string>}
   * @memberof CreateScheduledTaskBodyDto
   */
  skillUrls?: Array<string>;
  /**
   *
   * @type {string}
   * @memberof CreateScheduledTaskBodyDto
   */
  description?: string;
  /**
   * Schedule properties of the task; `properties.dial.budget` is its budget. Without `properties.dial`, a new task follows the Scheduled tasks default and an updated task keeps its budget.
   * @type {ScheduledTaskPropertiesBodyDto}
   * @memberof CreateScheduledTaskBodyDto
   */
  properties?: ScheduledTaskPropertiesBodyDto;
}
/**
 *
 * @export
 * @interface CreateShareLinkDto
 */
export interface CreateShareLinkDto {
  /**
   * Identifier (DIAL Core resource path) of the entity to share.
   * @type {string}
   * @memberof CreateShareLinkDto
   */
  itemId: string;
  /**
   * Access levels granted to holders of the share link. Edit access implies view access, so this is `[View, Edit]` rather than `[Edit]` alone.
   * @type {Array<string>}
   * @memberof CreateShareLinkDto
   */
  access: Array<CreateShareLinkDtoAccessEnum>;
  /**
   * Whether the link also grants what the shared item uses. Applies to conversations only and defaults to `true`; `false` shares the conversation and its attachment files without its agents, toolsets and skills, which DIAL Core counts accepted users against separately. Ignored for every other kind of item.
   * @type {boolean}
   * @memberof CreateShareLinkDto
   */
  includeDependencies?: boolean;
}

/**
 * @export
 */
export const CreateShareLinkDtoAccessEnum = {
  View: 'view',
  Edit: 'edit',
} as const;
export type CreateShareLinkDtoAccessEnum =
  (typeof CreateShareLinkDtoAccessEnum)[keyof typeof CreateShareLinkDtoAccessEnum];

/**
 *
 * @export
 * @interface CreateToolsetBodyDto
 */
export interface CreateToolsetBodyDto {
  /**
   *
   * @type {string}
   * @memberof CreateToolsetBodyDto
   */
  name: string;
  /**
   *
   * @type {string}
   * @memberof CreateToolsetBodyDto
   */
  version?: string;
  /**
   *
   * @type {string}
   * @memberof CreateToolsetBodyDto
   */
  description?: string;
  /**
   * An absolute https?:// URL, or a DIAL file id (files/{bucket}/{path}) picked through the file manager.
   * @type {string}
   * @memberof CreateToolsetBodyDto
   */
  iconUrl?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof CreateToolsetBodyDto
   */
  topics?: Array<string>;
  /**
   *
   * @type {Array<LocaleTextEntryDto>}
   * @memberof CreateToolsetBodyDto
   */
  locales?: Array<LocaleTextEntryDto>;
  /**
   *
   * @type {string}
   * @memberof CreateToolsetBodyDto
   */
  primaryLocale?: string;
  /**
   *
   * @type {string}
   * @memberof CreateToolsetBodyDto
   */
  endpoint: string;
  /**
   *
   * @type {string}
   * @memberof CreateToolsetBodyDto
   */
  transport: CreateToolsetBodyDtoTransportEnum;
  /**
   *
   * @type {Array<string>}
   * @memberof CreateToolsetBodyDto
   */
  allowedTools?: Array<string>;
  /**
   *
   * @type {string}
   * @memberof CreateToolsetBodyDto
   */
  reference?: string;
  /**
   *
   * @type {ToolsetAuthSettingsBodyDto}
   * @memberof CreateToolsetBodyDto
   */
  authSettings: ToolsetAuthSettingsBodyDto;
  /**
   * Plain-text personal folder to create the toolset in, relative to the caller's bucket. Omit or leave empty for the root.
   * @type {string}
   * @memberof CreateToolsetBodyDto
   */
  folderPath?: string;
  /**
   * Never overwrite an existing toolset: answer 409 when `{name}__{version}` is already taken in the folder.
   * @type {boolean}
   * @memberof CreateToolsetBodyDto
   */
  createOnly?: boolean;
}

/**
 * @export
 */
export const CreateToolsetBodyDtoTransportEnum = {
  Http: 'HTTP',
  Sse: 'SSE',
} as const;
export type CreateToolsetBodyDtoTransportEnum =
  (typeof CreateToolsetBodyDtoTransportEnum)[keyof typeof CreateToolsetBodyDtoTransportEnum];

/**
 *
 * @export
 * @interface CreatedApplicationDto
 */
export interface CreatedApplicationDto {
  /**
   *
   * @type {string}
   * @memberof CreatedApplicationDto
   */
  id: string;
  /**
   *
   * @type {CreatedApplicationDtoDisplayName}
   * @memberof CreatedApplicationDto
   */
  displayName?: CreatedApplicationDtoDisplayName;
  /**
   *
   * @type {string}
   * @memberof CreatedApplicationDto
   */
  object?: string;
}
/**
 * @type CreatedApplicationDtoDisplayName
 *
 * @export
 */
export type CreatedApplicationDtoDisplayName =
  string | { [key: string]: string };
/**
 *
 * @export
 * @interface CreatedScheduledTaskDto
 */
export interface CreatedScheduledTaskDto {
  /**
   *
   * @type {string}
   * @memberof CreatedScheduledTaskDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof CreatedScheduledTaskDto
   */
  displayName: string;
  /**
   *
   * @type {ScheduleTriggerDto}
   * @memberof CreatedScheduledTaskDto
   */
  trigger: ScheduleTriggerDto;
  /**
   * IANA time zone the trigger is evaluated in. Always present on responses (UTC for tasks saved without one); declared optional so existing clients and fixtures stay valid.
   * @type {string}
   * @memberof CreatedScheduledTaskDto
   */
  timezone?: string;
  /**
   *
   * @type {string}
   * @memberof CreatedScheduledTaskDto
   */
  nextRunTime?: string;
  /**
   *
   * @type {string}
   * @memberof CreatedScheduledTaskDto
   */
  createdAt?: string;
  /**
   *
   * @type {string}
   * @memberof CreatedScheduledTaskDto
   */
  updatedAt?: string;
  /**
   *
   * @type {string}
   * @memberof CreatedScheduledTaskDto
   */
  triggerType?: CreatedScheduledTaskDtoTriggerTypeEnum;
  /**
   *
   * @type {boolean}
   * @memberof CreatedScheduledTaskDto
   */
  isActive?: boolean;
  /**
   * True when the schedule can no longer produce a future run: either a one-time (date-trigger) schedule whose newest run terminated with Success or Error, or a recurring schedule whose cron activity window has closed with no upcoming run. Undefined when the run-history check failed; computed by ScheduledTasksService, not by fromUpstreamSchedule (which cannot see runs).
   * @type {boolean}
   * @memberof CreatedScheduledTaskDto
   */
  isCompleted?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof CreatedScheduledTaskDto
   */
  isDeleted?: boolean;
  /**
   *
   * @type {string}
   * @memberof CreatedScheduledTaskDto
   */
  serviceId?: string;
  /**
   *
   * @type {string}
   * @memberof CreatedScheduledTaskDto
   */
  createdBy?: string;
  /**
   *
   * @type {string}
   * @memberof CreatedScheduledTaskDto
   */
  description?: string;
  /**
   *
   * @type {string}
   * @memberof CreatedScheduledTaskDto
   */
  model?: string;
  /**
   *
   * @type {string}
   * @memberof CreatedScheduledTaskDto
   */
  prompt?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof CreatedScheduledTaskDto
   */
  skillUrls?: Array<string>;
  /**
   * The task's schedule properties: `dial.budget` is the task's explicit budget, or `null` when it follows the Scheduled tasks default. Absent on list items, which carry no stored properties.
   * @type {ScheduledTaskPropertiesDto}
   * @memberof CreatedScheduledTaskDto
   */
  properties?: ScheduledTaskPropertiesDto;
  /**
   * Set to true only on an update response when the task was paused before the update and the BFF could not pause it again, so it is active.
   * @type {boolean}
   * @memberof CreatedScheduledTaskDto
   */
  repauseFailed?: boolean;
}

/**
 * @export
 */
export const CreatedScheduledTaskDtoTriggerTypeEnum = {
  Cron: 'cron',
  Date: 'date',
} as const;
export type CreatedScheduledTaskDtoTriggerTypeEnum =
  (typeof CreatedScheduledTaskDtoTriggerTypeEnum)[keyof typeof CreatedScheduledTaskDtoTriggerTypeEnum];

/**
 *
 * @export
 * @interface CustomApiResponseDto
 */
export interface CustomApiResponseDto {
  /**
   * Opaque JSON value returned by the configured Core operation. Documented as a free-form object; the actual value may also be an array, string, number, boolean, or null — see the generated-typing note on this field.
   * @type {{ [key: string]: unknown }}
   * @memberof CustomApiResponseDto
   */
  data: { [key: string]: unknown };
}
/**
 *
 * @export
 * @interface CustomVisualizerDto
 */
export interface CustomVisualizerDto {
  /**
   * The postMessage protocol namespace, NOT a display label. Every message exchanged with the iframe is prefixed "${title}/…", and the visualizer application must be constructed with this identical string as its appName. A mismatch is a silent failure — the iframe loads but never receives data.
   * @type {string}
   * @memberof CustomVisualizerDto
   */
  title: string;
  /**
   * Human-readable description of the visualizer. Accepted for schema parity; not consumed by the host UI.
   * @type {string}
   * @memberof CustomVisualizerDto
   */
  description?: string;
  /**
   * Icon URL or identifier for the visualizer. Accepted for schema parity; not consumed by the host UI.
   * @type {string}
   * @memberof CustomVisualizerDto
   */
  icon?: string;
  /**
   * MIME type(s) this entry matches. Accepts a comma-separated list of MIME types (e.g. "application/vnd.plotly.v1+json, application/vnd.vega.v5+json").
   * @type {string}
   * @memberof CustomVisualizerDto
   */
  contentType: string;
  /**
   * Absolute HTTP(S) URL of the visualizer iframe.
   * @type {string}
   * @memberof CustomVisualizerDto
   */
  url: string;
  /**
   * Milliseconds to wait for a send() request response before rejecting. Defaults to 10000 when unset. Does not bound the initial READY_TO_INTERACT handshake.
   * @type {number}
   * @memberof CustomVisualizerDto
   */
  requestTimeout?: number;
  /**
   * Suggested initial width of the canvas panel in pixels.
   * @type {number}
   * @memberof CustomVisualizerDto
   */
  width?: number;
  /**
   * Suggested initial height of the canvas panel in pixels.
   * @type {number}
   * @memberof CustomVisualizerDto
   */
  height?: number;
  /**
   * Suggested canvas panel height on mobile-sized screens in pixels.
   * @type {number}
   * @memberof CustomVisualizerDto
   */
  mobileHeight?: number;
  /**
   * Whether the host should pass auth info to the visualizer. Accepted for schema parity; auth forwarding is not yet wired.
   * @type {boolean}
   * @memberof CustomVisualizerDto
   */
  passAuthInfo?: boolean;
  /**
   * Whether the host should pass an explicit access token. Accepted for schema parity; auth forwarding is not yet wired.
   * @type {boolean}
   * @memberof CustomVisualizerDto
   */
  passExplicitToken?: boolean;
}
/**
 *
 * @export
 * @interface DefaultBudgetResponseDto
 */
export interface DefaultBudgetResponseDto {
  /**
   * The caller's default budget as DIAL Core reports it; DIAL Core sends `null` when the default was cleared or none is set.
   * @type {string}
   * @memberof DefaultBudgetResponseDto
   */
  budget?: string | null;
}
/**
 *
 * @export
 * @interface DeleteAllConversationsBodyDto
 */
export interface DeleteAllConversationsBodyDto {
  /**
   * Must be `true` to confirm intentional deletion of all conversations.
   * @type {boolean}
   * @memberof DeleteAllConversationsBodyDto
   */
  confirm: boolean;
}
/**
 *
 * @export
 * @interface DeleteConversationsBodyDto
 */
export interface DeleteConversationsBodyDto {
  /**
   * Stable DIAL Core conversation IDs to delete. 1–100 IDs. Duplicates are silently deduplicated.
   * @type {Array<string>}
   * @memberof DeleteConversationsBodyDto
   */
  ids: Array<string>;
}
/**
 *
 * @export
 * @interface DeleteFilesDto
 */
export interface DeleteFilesDto {
  /**
   *
   * @type {Array<DeleteItemDto>}
   * @memberof DeleteFilesDto
   */
  items: Array<DeleteItemDto>;
}
/**
 *
 * @export
 * @interface DeleteFilesResponseDto
 */
export interface DeleteFilesResponseDto {
  /**
   *
   * @type {Array<DeleteItemResultDto>}
   * @memberof DeleteFilesResponseDto
   */
  results: Array<DeleteItemResultDto>;
}
/**
 *
 * @export
 * @interface DeleteItemDto
 */
export interface DeleteItemDto {
  /**
   * DIAL Core bucket name
   * @type {string}
   * @memberof DeleteItemDto
   */
  bucket: string;
  /**
   * File or folder path within the bucket
   * @type {string}
   * @memberof DeleteItemDto
   */
  path: string;
  /**
   * Display name (used in error messages)
   * @type {string}
   * @memberof DeleteItemDto
   */
  name: string;
  /**
   *
   * @type {string}
   * @memberof DeleteItemDto
   */
  nodeType: DeleteItemDtoNodeTypeEnum;
}

/**
 * @export
 */
export const DeleteItemDtoNodeTypeEnum = {
  Item: 'item',
  Folder: 'folder',
} as const;
export type DeleteItemDtoNodeTypeEnum =
  (typeof DeleteItemDtoNodeTypeEnum)[keyof typeof DeleteItemDtoNodeTypeEnum];

/**
 *
 * @export
 * @interface DeleteItemResultDto
 */
export interface DeleteItemResultDto {
  /**
   * Same path from the request
   * @type {string}
   * @memberof DeleteItemResultDto
   */
  path: string;
  /**
   * true when DIAL Core returned 2xx or 404
   * @type {boolean}
   * @memberof DeleteItemResultDto
   */
  success: boolean;
  /**
   * Human-readable error reason when success is false
   * @type {string}
   * @memberof DeleteItemResultDto
   */
  error?: string;
}
/**
 *
 * @export
 * @interface DeploymentConfigurationDto
 */
export interface DeploymentConfigurationDto {
  /**
   * JSON Schema type (typically "object")
   * @type {string}
   * @memberof DeploymentConfigurationDto
   */
  type?: string;
  /**
   * Human-readable schema title
   * @type {string}
   * @memberof DeploymentConfigurationDto
   */
  title?: string;
  /**
   * Named configuration properties supported by this deployment
   * @type {{ [key: string]: unknown }}
   * @memberof DeploymentConfigurationDto
   */
  properties?: { [key: string]: unknown };
  /**
   * Whether additional properties are allowed
   * @type {object}
   * @memberof DeploymentConfigurationDto
   */
  additionalProperties?: object;
  /**
   * When true, the application does not accept free-form text input; users interact only via form/action buttons.
   * @type {boolean}
   * @memberof DeploymentConfigurationDto
   */
  isChatMessageInputDisabled?: boolean;
}
/**
 *
 * @export
 * @interface DeploymentDetailsDto
 */
export interface DeploymentDetailsDto {
  /**
   * The requested deployment id
   * @type {string}
   * @memberof DeploymentDetailsDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof DeploymentDetailsDto
   */
  type: DeploymentDetailsDtoTypeEnum;
  /**
   *
   * @type {ModelDetailsDto}
   * @memberof DeploymentDetailsDto
   */
  modelDetails?: ModelDetailsDto;
  /**
   *
   * @type {ApplicationDetailsDto}
   * @memberof DeploymentDetailsDto
   */
  applicationDetails?: ApplicationDetailsDto;
  /**
   *
   * @type {ToolsetDetailsDto}
   * @memberof DeploymentDetailsDto
   */
  toolsetDetails?: ToolsetDetailsDto;
}

/**
 * @export
 */
export const DeploymentDetailsDtoTypeEnum = {
  Model: 'model',
  Application: 'application',
  Toolset: 'toolset',
} as const;
export type DeploymentDetailsDtoTypeEnum =
  (typeof DeploymentDetailsDtoTypeEnum)[keyof typeof DeploymentDetailsDtoTypeEnum];

/**
 *
 * @export
 * @interface DeploymentFeaturesDetailsDto
 */
export interface DeploymentFeaturesDetailsDto {
  /**
   * Supports the /rate endpoint
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  rate?: boolean;
  /**
   * Supports MCP requests
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  mcp?: boolean;
  /**
   * Supports the /tokenize endpoint
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  tokenize?: boolean;
  /**
   * Supports the /truncate_prompt endpoint
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  truncatePrompt?: boolean;
  /**
   * Exposes a JSON Schema configuration endpoint
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  hasConfigurationSchema?: boolean;
  /**
   * Supports a custom system prompt
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  systemPrompt?: boolean;
  /**
   * Supports tools/functions in chat completion requests
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  tools?: boolean;
  /**
   * Supports the seed parameter
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  seed?: boolean;
  /**
   * Supports URL attachments
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  urlAttachments?: boolean;
  /**
   * Supports folder attachments
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  folderAttachments?: boolean;
  /**
   * Supports resuming conversations
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  allowResume?: boolean;
  /**
   * Accessible using a per-request API key
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  accessibleByPerRequestKey?: boolean;
  /**
   * Supports content parts in messages
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  contentParts?: boolean;
  /**
   * Supports the temperature parameter
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  temperature?: boolean;
  /**
   * Supports LLM prompt caching
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  cache?: boolean;
  /**
   * Supports automatic prompt caching
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  autoCaching?: boolean;
  /**
   * Supports parallel tool calls
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  parallelToolCalls?: boolean;
  /**
   * Supports assistant attachments in the request
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  assistantAttachmentsInRequest?: boolean;
  /**
   * Supports chat completion requests
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  chatCompletion?: boolean;
  /**
   * Supports the responses API
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  responsesApi?: boolean;
  /**
   * Supports Anthropic Messages, derived from DIAL Core declared-interface metadata
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  anthropicMessages?: boolean;
  /**
   * Supports custom skills in chat requests
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  skillsSupported?: boolean;
  /**
   * Supports the max_tokens parameter
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  maxTokensSupported?: boolean;
  /**
   * Supports the max_completion_tokens parameter
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  maxCompletionTokensSupported?: boolean;
  /**
   * Supports a custom temperature value
   * @type {boolean}
   * @memberof DeploymentFeaturesDetailsDto
   */
  customTemperatureSupported?: boolean;
  /**
   * Supported reasoning-effort levels, e.g. ["low","medium","high"]
   * @type {Array<string>}
   * @memberof DeploymentFeaturesDetailsDto
   */
  reasoningEfforts?: Array<string>;
}
/**
 *
 * @export
 * @interface DeploymentFeaturesDto
 */
export interface DeploymentFeaturesDto {
  /**
   * Whether the deployment supports a custom system prompt
   * @type {boolean}
   * @memberof DeploymentFeaturesDto
   */
  systemPrompt: boolean;
  /**
   * Whether the deployment supports temperature control
   * @type {boolean}
   * @memberof DeploymentFeaturesDto
   */
  temperature: boolean;
  /**
   * Whether the deployment supports attaching folders from the file manager
   * @type {boolean}
   * @memberof DeploymentFeaturesDto
   */
  folderAttachments?: boolean;
  /**
   * Whether the deployment supports the MCP protocol
   * @type {boolean}
   * @memberof DeploymentFeaturesDto
   */
  mcp?: boolean;
  /**
   * Whether the deployment supports the Responses API
   * @type {boolean}
   * @memberof DeploymentFeaturesDto
   */
  responsesApi?: boolean;
  /**
   * Whether the deployment supports chat completion requests
   * @type {boolean}
   * @memberof DeploymentFeaturesDto
   */
  chatCompletion?: boolean;
  /**
   * Whether the deployment supports custom skills in chat requests
   * @type {boolean}
   * @memberof DeploymentFeaturesDto
   */
  skillsSupported?: boolean;
  /**
   * Whether the deployment supports tools/functions in chat completion requests
   * @type {boolean}
   * @memberof DeploymentFeaturesDto
   */
  tools?: boolean;
  /**
   * Whether parallel tool calls are enabled; DIAL Core defaults it to true, so it means something only for a model with tools
   * @type {boolean}
   * @memberof DeploymentFeaturesDto
   */
  parallelToolCalls?: boolean;
  /**
   * Whether the deployment supports prompt caching
   * @type {boolean}
   * @memberof DeploymentFeaturesDto
   */
  cache?: boolean;
  /**
   * Whether the deployment caches prompts automatically
   * @type {boolean}
   * @memberof DeploymentFeaturesDto
   */
  autoCaching?: boolean;
  /**
   * Reasoning efforts the deployment accepts, as DIAL Core sends them; absent when it sends none
   * @type {Array<string>}
   * @memberof DeploymentFeaturesDto
   */
  reasoningEfforts?: Array<string>;
}
/**
 *
 * @export
 * @interface DeploymentItemDto
 */
export interface DeploymentItemDto {
  /**
   * Unique stable identifier from DIAL Core
   * @type {string}
   * @memberof DeploymentItemDto
   */
  id: string;
  /**
   *
   * @type {DeploymentItemDtoDisplayName}
   * @memberof DeploymentItemDto
   */
  displayName: DeploymentItemDtoDisplayName;
  /**
   *
   * @type {string}
   * @memberof DeploymentItemDto
   */
  type: DeploymentItemDtoTypeEnum;
  /**
   * Icon URL from DIAL Core
   * @type {string}
   * @memberof DeploymentItemDto
   */
  iconUrl?: string;
  /**
   *
   * @type {DeploymentItemDtoDescription}
   * @memberof DeploymentItemDto
   */
  description?: DeploymentItemDtoDescription;
  /**
   * Interface types supported by this deployment
   * @type {Array<string>}
   * @memberof DeploymentItemDto
   */
  interfaces?: Array<string>;
  /**
   * Display version from DIAL Core
   * @type {string}
   * @memberof DeploymentItemDto
   */
  displayVersion?: string;
  /**
   * Identifies the versions of one application saved by one owner in one folder: the owner bucket, the folder and the base name without the `__<version>` suffix of the stored id. Absent for models and for ids without a version suffix.
   * @type {string}
   * @memberof DeploymentItemDto
   */
  versionGroupId?: string;
  /**
   * Whether this deployment is featured (configured via env)
   * @type {boolean}
   * @memberof DeploymentItemDto
   */
  isFeatured?: boolean;
  /**
   * Whether this deployment is hidden (configured via env)
   * @type {boolean}
   * @memberof DeploymentItemDto
   */
  isHidden?: boolean;
  /**
   * Timestamp of last update time from DIAL Core (e.g. 1714768496000)
   * @type {number}
   * @memberof DeploymentItemDto
   */
  updatedAt?: number;
  /**
   * Timestamp of creation time from DIAL Core (e.g. 1714768496000)
   * @type {number}
   * @memberof DeploymentItemDto
   */
  createdAt?: number;
  /**
   * Application type schema id from DIAL Core (present only for application deployments)
   * @type {string}
   * @memberof DeploymentItemDto
   */
  applicationTypeSchemaId?: string;
  /**
   * Custom Viewer URL from DIAL Core viewer_url (present only for application deployments that configure one)
   * @type {string}
   * @memberof DeploymentItemDto
   */
  viewerUrl?: string;
  /**
   * Accepted MIME types for input attachments from DIAL Core (e.g. ["audio/*", "image/*"])
   * @type {Array<string>}
   * @memberof DeploymentItemDto
   */
  inputAttachmentTypes?: Array<string>;
  /**
   * Feature flags from DIAL Core controlling which per-conversation settings are available
   * @type {DeploymentFeaturesDto}
   * @memberof DeploymentItemDto
   */
  features?: DeploymentFeaturesDto;
  /**
   * Topics associated with this deployment from DIAL Core (e.g. ["topic1", "topic2"])
   * @type {Array<string>}
   * @memberof DeploymentItemDto
   */
  topics?: Array<string>;
  /**
   * Provider of the model as DIAL Core reports it (e.g. "aws"); undefined when DIAL Core sends none
   * @type {string}
   * @memberof DeploymentItemDto
   */
  provider?: string;
  /**
   * The model type DIAL Core configures (chat completion, completion, embeddings), from `capabilities`; says whether the model takes text input. Absent when DIAL Core sends none of the three.
   * @type {DeploymentModelKindsDto}
   * @memberof DeploymentItemDto
   */
  modelKinds?: DeploymentModelKindsDto;
  /**
   * Maximum number of attachments allowed per message; undefined when not specified by DIAL Core
   * @type {number}
   * @memberof DeploymentItemDto
   */
  maxInputAttachments?: number;
  /**
   * Whether this deployment is installed by the current user (from user config)
   * @type {boolean}
   * @memberof DeploymentItemDto
   */
  isInstalled?: boolean;
  /**
   * Owner of the deployment as reported by DIAL Core
   * @type {string}
   * @memberof DeploymentItemDto
   */
  owner?: string;
  /**
   * True when the deployment owner matches the current session user (computed post-cache)
   * @type {boolean}
   * @memberof DeploymentItemDto
   */
  isMy?: boolean;
  /**
   * True when the current user may edit this deployment — owns it, or was granted WRITE access via a share invitation
   * @type {boolean}
   * @memberof DeploymentItemDto
   */
  canEdit?: boolean;
  /**
   * True when this deployment is shared with the current user (READ or WRITE) and not owned by them
   * @type {boolean}
   * @memberof DeploymentItemDto
   */
  sharedWithMe?: boolean;
  /**
   * Parent folder path for application-type deployments (absent for root-level or non-application items)
   * @type {string}
   * @memberof DeploymentItemDto
   */
  applicationFolder?: string;
  /**
   * Quick Apps conversation starter settings from application properties
   * @type {ConversationStartersDto}
   * @memberof DeploymentItemDto
   */
  conversationStarters?: ConversationStartersDto;
  /**
   * Reference from DIAL Core; some conversations/messages address this deployment by reference instead of id
   * @type {string}
   * @memberof DeploymentItemDto
   */
  reference?: string;
}

/**
 * @export
 */
export const DeploymentItemDtoTypeEnum = {
  Model: 'model',
  Application: 'application',
  Toolset: 'toolset',
} as const;
export type DeploymentItemDtoTypeEnum =
  (typeof DeploymentItemDtoTypeEnum)[keyof typeof DeploymentItemDtoTypeEnum];

/**
 * @type DeploymentItemDtoDescription
 * Description from DIAL Core
 * @export
 */
export type DeploymentItemDtoDescription = string | { [key: string]: string };
/**
 * @type DeploymentItemDtoDisplayName
 * Display name, falls back to id when absent. Either a plain string, or a map of locale code to translated value when additional locales are configured.
 * @export
 */
export type DeploymentItemDtoDisplayName = string | { [key: string]: string };
/**
 *
 * @export
 * @interface DeploymentLimitsResponseDto
 */
export interface DeploymentLimitsResponseDto {
  /**
   *
   * @type {LimitStatsDto}
   * @memberof DeploymentLimitsResponseDto
   */
  hourRequestStats?: LimitStatsDto;
  /**
   *
   * @type {LimitStatsDto}
   * @memberof DeploymentLimitsResponseDto
   */
  dayRequestStats?: LimitStatsDto;
  /**
   *
   * @type {LimitStatsDto}
   * @memberof DeploymentLimitsResponseDto
   */
  minuteTokenStats?: LimitStatsDto;
  /**
   *
   * @type {LimitStatsDto}
   * @memberof DeploymentLimitsResponseDto
   */
  dayTokenStats?: LimitStatsDto;
  /**
   *
   * @type {LimitStatsDto}
   * @memberof DeploymentLimitsResponseDto
   */
  weekTokenStats?: LimitStatsDto;
  /**
   *
   * @type {LimitStatsDto}
   * @memberof DeploymentLimitsResponseDto
   */
  monthTokenStats?: LimitStatsDto;
  /**
   *
   * @type {LimitStatsDto}
   * @memberof DeploymentLimitsResponseDto
   */
  minuteCostStats?: LimitStatsDto;
  /**
   *
   * @type {LimitStatsDto}
   * @memberof DeploymentLimitsResponseDto
   */
  dayCostStats?: LimitStatsDto;
  /**
   *
   * @type {LimitStatsDto}
   * @memberof DeploymentLimitsResponseDto
   */
  weekCostStats?: LimitStatsDto;
  /**
   *
   * @type {LimitStatsDto}
   * @memberof DeploymentLimitsResponseDto
   */
  monthCostStats?: LimitStatsDto;
}
/**
 *
 * @export
 * @interface DeploymentModelKindsDto
 */
export interface DeploymentModelKindsDto {
  /**
   * Whether the model is configured for chat completion
   * @type {boolean}
   * @memberof DeploymentModelKindsDto
   */
  chatCompletion?: boolean;
  /**
   * Whether the model is configured for text completion
   * @type {boolean}
   * @memberof DeploymentModelKindsDto
   */
  completion?: boolean;
  /**
   * Whether the model is configured for embeddings
   * @type {boolean}
   * @memberof DeploymentModelKindsDto
   */
  embeddings?: boolean;
}
/**
 *
 * @export
 * @interface DeploymentsConfigDto
 */
export interface DeploymentsConfigDto {
  /**
   * Installed deployment identifiers.
   * @type {Array<string>}
   * @memberof DeploymentsConfigDto
   */
  installed: Array<string>;
  /**
   *
   * @type {string}
   * @memberof DeploymentsConfigDto
   */
  selectedId?: string | null;
}
/**
 *
 * @export
 * @interface DeploymentsResponseDto
 */
export interface DeploymentsResponseDto {
  /**
   *
   * @type {Array<DeploymentItemDto>}
   * @memberof DeploymentsResponseDto
   */
  deployments: Array<DeploymentItemDto>;
}
/**
 *
 * @export
 * @interface DialModelCapabilitiesDto
 */
export interface DialModelCapabilitiesDto {
  /**
   *
   * @type {Array<string>}
   * @memberof DialModelCapabilitiesDto
   */
  scaleTypes?: Array<string>;
  /**
   *
   * @type {boolean}
   * @memberof DialModelCapabilitiesDto
   */
  completion?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelCapabilitiesDto
   */
  chatCompletion?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelCapabilitiesDto
   */
  embeddings?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelCapabilitiesDto
   */
  fineTune?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelCapabilitiesDto
   */
  inference?: boolean;
}
/**
 *
 * @export
 * @interface DialModelDto
 */
export interface DialModelDto {
  /**
   *
   * @type {string}
   * @memberof DialModelDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof DialModelDto
   */
  object: string;
  /**
   *
   * @type {string}
   * @memberof DialModelDto
   */
  model?: string;
  /**
   *
   * @type {DialModelDtoDisplayName}
   * @memberof DialModelDto
   */
  displayName?: DialModelDtoDisplayName;
  /**
   *
   * @type {string}
   * @memberof DialModelDto
   */
  displayVersion?: string;
  /**
   *
   * @type {string}
   * @memberof DialModelDto
   */
  iconUrl?: string;
  /**
   *
   * @type {DialModelDtoDescription}
   * @memberof DialModelDto
   */
  description?: DialModelDtoDescription;
  /**
   *
   * @type {string}
   * @memberof DialModelDto
   */
  reference?: string;
  /**
   *
   * @type {string}
   * @memberof DialModelDto
   */
  owner?: string;
  /**
   *
   * @type {string}
   * @memberof DialModelDto
   */
  status?: string;
  /**
   *
   * @type {number}
   * @memberof DialModelDto
   */
  createdAt?: number;
  /**
   *
   * @type {number}
   * @memberof DialModelDto
   */
  updatedAt?: number;
  /**
   *
   * @type {DialModelFeaturesDto}
   * @memberof DialModelDto
   */
  features?: DialModelFeaturesDto;
  /**
   *
   * @type {Array<string>}
   * @memberof DialModelDto
   */
  inputAttachmentTypes?: Array<string>;
  /**
   *
   * @type {number}
   * @memberof DialModelDto
   */
  maxInputAttachments?: number;
  /**
   *
   * @type {{ [key: string]: unknown }}
   * @memberof DialModelDto
   */
  defaults?: { [key: string]: unknown };
  /**
   *
   * @type {{ [key: string]: unknown }}
   * @memberof DialModelDto
   */
  responsesDefaults?: { [key: string]: unknown };
  /**
   * Curated catalog display metadata from DIAL Core, forwarded as sent
   * @type {{ [key: string]: unknown }}
   * @memberof DialModelDto
   */
  catalogProperties?: { [key: string]: unknown };
  /**
   *
   * @type {Array<string>}
   * @memberof DialModelDto
   */
  descriptionKeywords?: Array<string>;
  /**
   *
   * @type {number}
   * @memberof DialModelDto
   */
  maxRetryAttempts?: number;
  /**
   *
   * @type {string}
   * @memberof DialModelDto
   */
  lifecycleStatus?: string;
  /**
   * Provider that hosts the model, free-form text forwarded from DIAL Core unvalidated
   * @type {string}
   * @memberof DialModelDto
   */
  provider?: string;
  /**
   * Date the model is deprecated but still served, documented by DIAL Core as YYYY-MM-DD and forwarded unvalidated
   * @type {string}
   * @memberof DialModelDto
   */
  deprecationDate?: string;
  /**
   * Date the provider stops serving the model, documented by DIAL Core as YYYY-MM-DD and forwarded unvalidated
   * @type {string}
   * @memberof DialModelDto
   */
  endOfService?: string;
  /**
   *
   * @type {DialModelCapabilitiesDto}
   * @memberof DialModelDto
   */
  capabilities?: DialModelCapabilitiesDto;
  /**
   *
   * @type {string}
   * @memberof DialModelDto
   */
  tokenizerModel?: string;
  /**
   *
   * @type {DialModelLimitsDto}
   * @memberof DialModelDto
   */
  limits?: DialModelLimitsDto;
  /**
   *
   * @type {DialModelPricingDto}
   * @memberof DialModelDto
   */
  pricing?: DialModelPricingDto;
  /**
   *
   * @type {Array<string>}
   * @memberof DialModelDto
   */
  interfaces?: Array<string>;
}
/**
 * @type DialModelDtoDescription
 *
 * @export
 */
export type DialModelDtoDescription = string | { [key: string]: string };
/**
 * @type DialModelDtoDisplayName
 *
 * @export
 */
export type DialModelDtoDisplayName = string | { [key: string]: string };
/**
 *
 * @export
 * @interface DialModelFeaturesDto
 */
export interface DialModelFeaturesDto {
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  rate?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  tokenize?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  truncatePrompt?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  _configuration?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  systemPrompt?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  tools?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  seed?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  urlAttachments?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  folderAttachments?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  allowResume?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  accessibleByPerRequestKey?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  contentParts?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  temperature?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  cache?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  autoCaching?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  parallelToolCalls?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  assistantAttachmentsInRequest?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  mcp?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  chatCompletion?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  responsesApi?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  maxTokensSupported?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  maxCompletionTokensSupported?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialModelFeaturesDto
   */
  customTemperatureSupported?: boolean;
  /**
   *
   * @type {Array<string>}
   * @memberof DialModelFeaturesDto
   */
  reasoningEfforts?: Array<string>;
}
/**
 *
 * @export
 * @interface DialModelLimitsDto
 */
export interface DialModelLimitsDto {
  /**
   *
   * @type {number}
   * @memberof DialModelLimitsDto
   */
  maxPromptTokens?: number;
  /**
   *
   * @type {number}
   * @memberof DialModelLimitsDto
   */
  maxCompletionTokens?: number;
}
/**
 *
 * @export
 * @interface DialModelListResponseDto
 */
export interface DialModelListResponseDto {
  /**
   *
   * @type {Array<DialModelDto>}
   * @memberof DialModelListResponseDto
   */
  data: Array<DialModelDto>;
}
/**
 *
 * @export
 * @interface DialModelPricingDto
 */
export interface DialModelPricingDto {
  /**
   *
   * @type {string}
   * @memberof DialModelPricingDto
   */
  unit?: string;
  /**
   *
   * @type {string}
   * @memberof DialModelPricingDto
   */
  prompt?: string;
  /**
   *
   * @type {string}
   * @memberof DialModelPricingDto
   */
  completion?: string;
}
/**
 *
 * @export
 * @interface DialToolsetAuthSettingsDto
 */
export interface DialToolsetAuthSettingsDto {
  /**
   *
   * @type {string}
   * @memberof DialToolsetAuthSettingsDto
   */
  authenticationType: DialToolsetAuthSettingsDtoAuthenticationTypeEnum;
  /**
   * Whether DIAL Core dynamically registered the OAuth client instead of using user-provided client configuration
   * @type {boolean}
   * @memberof DialToolsetAuthSettingsDto
   */
  dynamicallyRegistered?: boolean;
  /**
   *
   * @type {string}
   * @memberof DialToolsetAuthSettingsDto
   */
  apiKeyHeader?: string;
  /**
   *
   * @type {string}
   * @memberof DialToolsetAuthSettingsDto
   */
  clientId?: string;
  /**
   * Last characters of the stored OAuth client secret, as returned by DIAL Core. Never the secret itself.
   * @type {string}
   * @memberof DialToolsetAuthSettingsDto
   */
  clientSecretHint?: string;
  /**
   *
   * @type {string}
   * @memberof DialToolsetAuthSettingsDto
   */
  redirectUri?: string;
  /**
   *
   * @type {string}
   * @memberof DialToolsetAuthSettingsDto
   */
  authorizationEndpoint?: string;
  /**
   *
   * @type {string}
   * @memberof DialToolsetAuthSettingsDto
   */
  tokenEndpoint?: string;
  /**
   *
   * @type {string}
   * @memberof DialToolsetAuthSettingsDto
   */
  codeChallenge?: string;
  /**
   *
   * @type {string}
   * @memberof DialToolsetAuthSettingsDto
   */
  codeChallengeMethod?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof DialToolsetAuthSettingsDto
   */
  scopesSupported?: Array<string>;
  /**
   * RFC 8707 resource indicator DIAL Core sends on the token exchange; the client puts the same value on the authorization URL.
   * @type {string}
   * @memberof DialToolsetAuthSettingsDto
   */
  resource?: string;
  /**
   *
   * @type {string}
   * @memberof DialToolsetAuthSettingsDto
   */
  globalAuthStatus?: DialToolsetAuthSettingsDtoGlobalAuthStatusEnum;
  /**
   *
   * @type {string}
   * @memberof DialToolsetAuthSettingsDto
   */
  userLevelAuthStatus?: DialToolsetAuthSettingsDtoUserLevelAuthStatusEnum;
}

/**
 * @export
 */
export const DialToolsetAuthSettingsDtoAuthenticationTypeEnum = {
  Oauth: 'OAUTH',
  ApiKey: 'API_KEY',
  None: 'NONE',
} as const;
export type DialToolsetAuthSettingsDtoAuthenticationTypeEnum =
  (typeof DialToolsetAuthSettingsDtoAuthenticationTypeEnum)[keyof typeof DialToolsetAuthSettingsDtoAuthenticationTypeEnum];

/**
 * @export
 */
export const DialToolsetAuthSettingsDtoGlobalAuthStatusEnum = {
  SignedIn: 'SIGNED_IN',
  SignedOut: 'SIGNED_OUT',
} as const;
export type DialToolsetAuthSettingsDtoGlobalAuthStatusEnum =
  (typeof DialToolsetAuthSettingsDtoGlobalAuthStatusEnum)[keyof typeof DialToolsetAuthSettingsDtoGlobalAuthStatusEnum];

/**
 * @export
 */
export const DialToolsetAuthSettingsDtoUserLevelAuthStatusEnum = {
  SignedIn: 'SIGNED_IN',
  SignedOut: 'SIGNED_OUT',
} as const;
export type DialToolsetAuthSettingsDtoUserLevelAuthStatusEnum =
  (typeof DialToolsetAuthSettingsDtoUserLevelAuthStatusEnum)[keyof typeof DialToolsetAuthSettingsDtoUserLevelAuthStatusEnum];

/**
 *
 * @export
 * @interface DialToolsetDto
 */
export interface DialToolsetDto {
  /**
   *
   * @type {string}
   * @memberof DialToolsetDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof DialToolsetDto
   */
  toolset: string;
  /**
   *
   * @type {DialToolsetDtoDisplayName}
   * @memberof DialToolsetDto
   */
  displayName?: DialToolsetDtoDisplayName;
  /**
   *
   * @type {string}
   * @memberof DialToolsetDto
   */
  displayVersion?: string;
  /**
   * Identifies the versions of one toolset saved by one owner in one folder: the owner bucket, the folder and the base name without the `__<version>` suffix of the stored id. Absent for an id without a version suffix.
   * @type {string}
   * @memberof DialToolsetDto
   */
  versionGroupId?: string;
  /**
   *
   * @type {DialToolsetDtoDescription}
   * @memberof DialToolsetDto
   */
  description?: DialToolsetDtoDescription;
  /**
   *
   * @type {string}
   * @memberof DialToolsetDto
   */
  iconUrl?: string;
  /**
   *
   * @type {string}
   * @memberof DialToolsetDto
   */
  owner?: string;
  /**
   *
   * @type {string}
   * @memberof DialToolsetDto
   */
  object?: string;
  /**
   *
   * @type {string}
   * @memberof DialToolsetDto
   */
  status?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof DialToolsetDto
   */
  descriptionKeywords?: Array<string>;
  /**
   *
   * @type {string}
   * @memberof DialToolsetDto
   */
  reference?: string;
  /**
   *
   * @type {number}
   * @memberof DialToolsetDto
   */
  maxRetryAttempts?: number;
  /**
   *
   * @type {number}
   * @memberof DialToolsetDto
   */
  createdAt?: number;
  /**
   *
   * @type {number}
   * @memberof DialToolsetDto
   */
  updatedAt?: number;
  /**
   *
   * @type {DialToolsetFeaturesDto}
   * @memberof DialToolsetDto
   */
  features?: DialToolsetFeaturesDto;
  /**
   *
   * @type {string}
   * @memberof DialToolsetDto
   */
  endpoint?: string;
  /**
   *
   * @type {string}
   * @memberof DialToolsetDto
   */
  transport?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof DialToolsetDto
   */
  allowedTools?: Array<string>;
  /**
   *
   * @type {DialToolsetAuthSettingsDto}
   * @memberof DialToolsetDto
   */
  authSettings?: DialToolsetAuthSettingsDto;
  /**
   * Whether this toolset is hidden (its description keywords carry a HIDDEN_ENTITY_TAGS tag)
   * @type {boolean}
   * @memberof DialToolsetDto
   */
  isHidden?: boolean;
  /**
   * Whether this toolset is installed by the current user
   * @type {boolean}
   * @memberof DialToolsetDto
   */
  isInstalled?: boolean;
  /**
   * True when the toolset id/path belongs to the current session user bucket
   * @type {boolean}
   * @memberof DialToolsetDto
   */
  isMy?: boolean;
  /**
   * True when the current user may edit this toolset — owns it, or was granted WRITE access via a share invitation
   * @type {boolean}
   * @memberof DialToolsetDto
   */
  canEdit?: boolean;
  /**
   * True when this toolset is shared with the current user (READ or WRITE) and not owned by them
   * @type {boolean}
   * @memberof DialToolsetDto
   */
  sharedWithMe?: boolean;
}
/**
 * @type DialToolsetDtoDescription
 *
 * @export
 */
export type DialToolsetDtoDescription = string | { [key: string]: string };
/**
 * @type DialToolsetDtoDisplayName
 * Human-readable name. In `listToolsets` results this is always populated: `displayName` when set, otherwise the last path segment of `id`. Either a plain string, or a map of locale code to translated value when additional locales are configured.
 * @export
 */
export type DialToolsetDtoDisplayName = string | { [key: string]: string };
/**
 *
 * @export
 * @interface DialToolsetFeaturesDto
 */
export interface DialToolsetFeaturesDto {
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  rate?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  tokenize?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  truncatePrompt?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  _configuration?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  systemPrompt?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  tools?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  seed?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  urlAttachments?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  folderAttachments?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  allowResume?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  accessibleByPerRequestKey?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  contentParts?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  temperature?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  cache?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  autoCaching?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  parallelToolCalls?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  assistantAttachmentsInRequest?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  mcp?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  chatCompletion?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  responsesApi?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  maxTokensSupported?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  maxCompletionTokensSupported?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof DialToolsetFeaturesDto
   */
  customTemperatureSupported?: boolean;
  /**
   *
   * @type {Array<string>}
   * @memberof DialToolsetFeaturesDto
   */
  reasoningEfforts?: Array<string>;
}
/**
 *
 * @export
 * @interface DialToolsetListResponseDto
 */
export interface DialToolsetListResponseDto {
  /**
   *
   * @type {Array<DialToolsetDto>}
   * @memberof DialToolsetListResponseDto
   */
  data: Array<DialToolsetDto>;
}
/**
 *
 * @export
 * @interface DiscardSharedCatalogItemDto
 */
export interface DiscardSharedCatalogItemDto {
  /**
   * Identifier of the catalog item, skill, conversation, or prompt to discard access to — a full DIAL Core resource path.
   * @type {string}
   * @memberof DiscardSharedCatalogItemDto
   */
  itemId: string;
}
/**
 *
 * @export
 * @interface DiscardSharedCatalogItemResponseDto
 */
export interface DiscardSharedCatalogItemResponseDto {
  /**
   * true when the discard call succeeded
   * @type {boolean}
   * @memberof DiscardSharedCatalogItemResponseDto
   */
  success: boolean;
}
/**
 *
 * @export
 * @interface DiscardSharedDto
 */
export interface DiscardSharedDto {
  /**
   *
   * @type {Array<DiscardSharedItemDto>}
   * @memberof DiscardSharedDto
   */
  items: Array<DiscardSharedItemDto>;
}
/**
 *
 * @export
 * @interface DiscardSharedItemDto
 */
export interface DiscardSharedItemDto {
  /**
   * DIAL Core bucket name
   * @type {string}
   * @memberof DiscardSharedItemDto
   */
  bucket: string;
  /**
   * Relative path within bucket
   * @type {string}
   * @memberof DiscardSharedItemDto
   */
  path: string;
}
/**
 *
 * @export
 * @interface DiscardSharedResponseDto
 */
export interface DiscardSharedResponseDto {
  /**
   * true when the Core discard call succeeded
   * @type {boolean}
   * @memberof DiscardSharedResponseDto
   */
  success: boolean;
}
/**
 *
 * @export
 * @interface DownloadArchiveDto
 */
export interface DownloadArchiveDto {
  /**
   *
   * @type {Array<ArchiveItemDto>}
   * @memberof DownloadArchiveDto
   */
  items: Array<ArchiveItemDto>;
}
/**
 *
 * @export
 * @interface DuplicateConversationErrorDto
 */
export interface DuplicateConversationErrorDto {
  /**
   *
   * @type {number}
   * @memberof DuplicateConversationErrorDto
   */
  statusCode: number;
  /**
   *
   * @type {string}
   * @memberof DuplicateConversationErrorDto
   */
  error: string;
  /**
   *
   * @type {string}
   * @memberof DuplicateConversationErrorDto
   */
  message: string;
  /**
   * Present when the request was refused by a chat-api rule rather than by DIAL Core. `conversationDuplicateModelHidden`: the conversation's current model is hidden through `HIDDEN_ENTITY_TAGS`, so it cannot be duplicated. `conversationModelHidden`: the model a completion, share or publish would use is hidden through `HIDDEN_ENTITY_TAGS`.
   * @type {ConversationErrorCode}
   * @memberof DuplicateConversationErrorDto
   */
  code?: ConversationErrorCode;
}

/**
 *
 * @export
 * @interface DuplicateConversationResponseDto
 */
export interface DuplicateConversationResponseDto {
  /**
   * Path of the newly created duplicate conversation
   * @type {string}
   * @memberof DuplicateConversationResponseDto
   */
  newPath: string;
}
/**
 *
 * @export
 * @interface ExternalServiceAuthResultDto
 */
export interface ExternalServiceAuthResultDto {
  /**
   *
   * @type {boolean}
   * @memberof ExternalServiceAuthResultDto
   */
  success: boolean;
}
/**
 *
 * @export
 * @interface ExternalServiceAuthSettingsBodyDto
 */
export interface ExternalServiceAuthSettingsBodyDto {
  /**
   *
   * @type {string}
   * @memberof ExternalServiceAuthSettingsBodyDto
   */
  authenticationType: ExternalServiceAuthSettingsBodyDtoAuthenticationTypeEnum;
  /**
   * API_KEY: the header the stored key is sent under. The key itself is never part of the definition.
   * @type {string}
   * @memberof ExternalServiceAuthSettingsBodyDto
   */
  apiKeyHeader?: string;
  /**
   * OAUTH: the client id.
   * @type {string}
   * @memberof ExternalServiceAuthSettingsBodyDto
   */
  clientId?: string;
  /**
   * OAUTH: the client secret. Write-only: never returned, never logged.
   * @type {string}
   * @memberof ExternalServiceAuthSettingsBodyDto
   */
  clientSecret?: string;
  /**
   *
   * @type {string}
   * @memberof ExternalServiceAuthSettingsBodyDto
   */
  authorizationEndpoint?: string;
  /**
   *
   * @type {string}
   * @memberof ExternalServiceAuthSettingsBodyDto
   */
  tokenEndpoint?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof ExternalServiceAuthSettingsBodyDto
   */
  scopesSupported?: Array<string>;
  /**
   * OAUTH: the RFC 8707 resource indicator DIAL Core sends on the token exchange. An empty string clears it. The PUT replaces the whole service, so leaving it out erases a stored value — resend it when editing a service.
   * @type {string}
   * @memberof ExternalServiceAuthSettingsBodyDto
   */
  resource?: string;
}

/**
 * @export
 */
export const ExternalServiceAuthSettingsBodyDtoAuthenticationTypeEnum = {
  ApiKey: 'API_KEY',
  Oauth: 'OAUTH',
} as const;
export type ExternalServiceAuthSettingsBodyDtoAuthenticationTypeEnum =
  (typeof ExternalServiceAuthSettingsBodyDtoAuthenticationTypeEnum)[keyof typeof ExternalServiceAuthSettingsBodyDtoAuthenticationTypeEnum];

/**
 *
 * @export
 * @interface ExternalServiceDefinitionBodyDto
 */
export interface ExternalServiceDefinitionBodyDto {
  /**
   *
   * @type {string}
   * @memberof ExternalServiceDefinitionBodyDto
   */
  displayName: string;
  /**
   *
   * @type {string}
   * @memberof ExternalServiceDefinitionBodyDto
   */
  description?: string;
  /**
   *
   * @type {ExternalServiceAuthSettingsBodyDto}
   * @memberof ExternalServiceDefinitionBodyDto
   */
  authSettings: ExternalServiceAuthSettingsBodyDto;
}
/**
 *
 * @export
 * @interface ExternalServiceLogoutBodyDto
 */
export interface ExternalServiceLogoutBodyDto {
  /**
   *
   * @type {string}
   * @memberof ExternalServiceLogoutBodyDto
   */
  credentialsLevel: ExternalServiceLogoutBodyDtoCredentialsLevelEnum;
  /**
   *
   * @type {string}
   * @memberof ExternalServiceLogoutBodyDto
   */
  authenticationType: ExternalServiceLogoutBodyDtoAuthenticationTypeEnum;
}

/**
 * @export
 */
export const ExternalServiceLogoutBodyDtoCredentialsLevelEnum = {
  Global: 'GLOBAL',
  Application: 'APPLICATION',
  User: 'USER',
} as const;
export type ExternalServiceLogoutBodyDtoCredentialsLevelEnum =
  (typeof ExternalServiceLogoutBodyDtoCredentialsLevelEnum)[keyof typeof ExternalServiceLogoutBodyDtoCredentialsLevelEnum];

/**
 * @export
 */
export const ExternalServiceLogoutBodyDtoAuthenticationTypeEnum = {
  None: 'NONE',
  ApiKey: 'API_KEY',
  Oauth: 'OAUTH',
} as const;
export type ExternalServiceLogoutBodyDtoAuthenticationTypeEnum =
  (typeof ExternalServiceLogoutBodyDtoAuthenticationTypeEnum)[keyof typeof ExternalServiceLogoutBodyDtoAuthenticationTypeEnum];

/**
 *
 * @export
 * @interface ExternalServiceSigninBodyDto
 */
export interface ExternalServiceSigninBodyDto {
  /**
   *
   * @type {string}
   * @memberof ExternalServiceSigninBodyDto
   */
  credentialsLevel: ExternalServiceSigninBodyDtoCredentialsLevelEnum;
  /**
   *
   * @type {string}
   * @memberof ExternalServiceSigninBodyDto
   */
  authenticationType: ExternalServiceSigninBodyDtoAuthenticationTypeEnum;
  /**
   * API key value (API_KEY auth).
   * @type {string}
   * @memberof ExternalServiceSigninBodyDto
   */
  apiKey?: string;
  /**
   * OAuth authorization code (OAUTH auth).
   * @type {string}
   * @memberof ExternalServiceSigninBodyDto
   */
  code?: string;
  /**
   * OAuth redirect URI used for the code exchange.
   * @type {string}
   * @memberof ExternalServiceSigninBodyDto
   */
  redirectUri?: string;
  /**
   * Whether the user consents to the application using this credential while they are offline. Required for on-behalf-of use (e.g. scheduled runs).
   * @type {boolean}
   * @memberof ExternalServiceSigninBodyDto
   */
  offlineUsageConsent?: boolean;
}

/**
 * @export
 */
export const ExternalServiceSigninBodyDtoCredentialsLevelEnum = {
  Global: 'GLOBAL',
  Application: 'APPLICATION',
  User: 'USER',
} as const;
export type ExternalServiceSigninBodyDtoCredentialsLevelEnum =
  (typeof ExternalServiceSigninBodyDtoCredentialsLevelEnum)[keyof typeof ExternalServiceSigninBodyDtoCredentialsLevelEnum];

/**
 * @export
 */
export const ExternalServiceSigninBodyDtoAuthenticationTypeEnum = {
  None: 'NONE',
  ApiKey: 'API_KEY',
  Oauth: 'OAUTH',
} as const;
export type ExternalServiceSigninBodyDtoAuthenticationTypeEnum =
  (typeof ExternalServiceSigninBodyDtoAuthenticationTypeEnum)[keyof typeof ExternalServiceSigninBodyDtoAuthenticationTypeEnum];

/**
 *
 * @export
 * @interface FileMetadataResponseDto
 */
export interface FileMetadataResponseDto {
  /**
   * File name without path
   * @type {string}
   * @memberof FileMetadataResponseDto
   */
  name?: string;
  /**
   * Node type, expected "item" for files
   * @type {string}
   * @memberof FileMetadataResponseDto
   */
  nodeType?: string;
  /**
   *
   * @type {string}
   * @memberof FileMetadataResponseDto
   */
  bucket?: string;
  /**
   *
   * @type {string}
   * @memberof FileMetadataResponseDto
   */
  parentPath?: string;
  /**
   * DIAL Core resource URL
   * @type {string}
   * @memberof FileMetadataResponseDto
   */
  url?: string;
  /**
   *
   * @type {string}
   * @memberof FileMetadataResponseDto
   */
  resourceType?: string;
  /**
   * ETag; not available for folders
   * @type {string}
   * @memberof FileMetadataResponseDto
   */
  etag?: string;
  /**
   *
   * @type {number}
   * @memberof FileMetadataResponseDto
   */
  contentLength?: number;
  /**
   *
   * @type {string}
   * @memberof FileMetadataResponseDto
   */
  contentType?: string;
  /**
   * Creation time in Unix milliseconds; not supported by all storage providers
   * @type {number}
   * @memberof FileMetadataResponseDto
   */
  createdAt?: number;
  /**
   * Last-modified time in Unix milliseconds
   * @type {number}
   * @memberof FileMetadataResponseDto
   */
  updatedAt?: number;
  /**
   * READ | WRITE | SHARE
   * @type {Array<string>}
   * @memberof FileMetadataResponseDto
   */
  permissions?: Array<string>;
  /**
   * Author; not available for folders
   * @type {string}
   * @memberof FileMetadataResponseDto
   */
  author?: string;
}
/**
 *
 * @export
 * @interface FileUploadResponseDto
 */
export interface FileUploadResponseDto {
  /**
   * DIAL Core URL of the uploaded file
   * @type {string}
   * @memberof FileUploadResponseDto
   */
  url: string;
}
/**
 *
 * @export
 * @interface ForegroundGenerationDto
 */
export interface ForegroundGenerationDto {
  /**
   * Client-supplied generation id of the request that started the generation; identifies this message across writes.
   * @type {string}
   * @memberof ForegroundGenerationDto
   */
  generationId: string;
  /**
   * Server time (epoch ms) at which the start-state write was built.
   * @type {number}
   * @memberof ForegroundGenerationDto
   */
  startedAt: number;
  /**
   * Server time (epoch ms) after which the marker no longer holds the conversation.
   * @type {number}
   * @memberof ForegroundGenerationDto
   */
  expiresAt: number;
  /**
   * Server time (epoch ms) at which a Stop was stored on the marker; the generation stops at its next re-read.
   * @type {number}
   * @memberof ForegroundGenerationDto
   */
  stopRequestedAt?: number;
}
/**
 *
 * @export
 * @interface ForkApplicationVersionDto
 */
export interface ForkApplicationVersionDto {
  /**
   * The new version
   * @type {string}
   * @memberof ForkApplicationVersionDto
   */
  version: string;
  /**
   * Plain-text personal folder for the new version, relative to the caller's bucket. Empty string is the root.
   * @type {string}
   * @memberof ForkApplicationVersionDto
   */
  folderPath: string;
}
/**
 *
 * @export
 * @interface GenerateDescriptionRequestDto
 */
export interface GenerateDescriptionRequestDto {
  /**
   * Kind of entity the Description is for
   * @type {MetadataGenerationEntityType}
   * @memberof GenerateDescriptionRequestDto
   */
  entityType: MetadataGenerationEntityType;
  /**
   * Nonblank entity name as typed in the editor, at most 256 Unicode code points
   * @type {string}
   * @memberof GenerateDescriptionRequestDto
   */
  name: string;
  /**
   * Tags as typed in the editor: at most 20 items of at most 64 Unicode code points each
   * @type {Array<string>}
   * @memberof GenerateDescriptionRequestDto
   */
  topics?: Array<string>;
  /**
   * BCP 47 tag of the language to write in, usually the editor UI language. Missing means the language of the name, else English
   * @type {string}
   * @memberof GenerateDescriptionRequestDto
   */
  language?: string;
}

/**
 *
 * @export
 * @interface GenerateIconRequestDto
 */
export interface GenerateIconRequestDto {
  /**
   * Kind of entity the icon is for; prompts and skills have no icon
   * @type {MetadataGenerationIconEntityType}
   * @memberof GenerateIconRequestDto
   */
  entityType: MetadataGenerationIconEntityType;
  /**
   * Nonblank entity name as typed in the editor, at most 256 Unicode code points
   * @type {string}
   * @memberof GenerateIconRequestDto
   */
  name: string;
  /**
   * Description as typed in the editor, at most 2000 Unicode code points
   * @type {string}
   * @memberof GenerateIconRequestDto
   */
  description?: string;
  /**
   * Tags as typed in the editor: at most 20 items of at most 64 Unicode code points each
   * @type {Array<string>}
   * @memberof GenerateIconRequestDto
   */
  topics?: Array<string>;
}

/**
 *
 * @export
 * @interface GenerateTitleResponseDto
 */
export interface GenerateTitleResponseDto {
  /**
   * Sanitised LLM-generated title suggestion for the conversation. Not persisted — the caller confirms the rename separately.
   * @type {string}
   * @memberof GenerateTitleResponseDto
   */
  name: string;
}
/**
 *
 * @export
 * @interface GeneratedDescriptionDto
 */
export interface GeneratedDescriptionDto {
  /**
   * Plain-text, single-line Description of at most 500 characters
   * @type {string}
   * @memberof GeneratedDescriptionDto
   */
  description: string;
}
/**
 *
 * @export
 * @interface GeneratedIconDto
 */
export interface GeneratedIconDto {
  /**
   * DIAL file reference of the newly written icon in the caller bucket, in the form an entity icon field stores
   * @type {string}
   * @memberof GeneratedIconDto
   */
  iconUrl: string;
}
/**
 *
 * @export
 * @interface GetExternalServiceResponseDto
 */
export interface GetExternalServiceResponseDto {
  /**
   *
   * @type {string}
   * @memberof GetExternalServiceResponseDto
   */
  displayName: string;
  /**
   *
   * @type {string}
   * @memberof GetExternalServiceResponseDto
   */
  description?: string;
  /**
   *
   * @type {string}
   * @memberof GetExternalServiceResponseDto
   */
  authenticationType: GetExternalServiceResponseDtoAuthenticationTypeEnum;
  /**
   * USER-level credential status ('SIGNED_IN' | 'SIGNED_OUT' | 'FAILED'), when Core reports one.
   * @type {string}
   * @memberof GetExternalServiceResponseDto
   */
  userLevelAuthStatus?: string;
  /**
   * APPLICATION-level status. For DIAL_NATIVE, indicates application consent managed by an administrator.
   * @type {string}
   * @memberof GetExternalServiceResponseDto
   */
  appLevelAuthStatus?: string;
  /**
   * GLOBAL-level credential status ('SIGNED_IN' | 'SIGNED_OUT' | 'FAILED'), when Core reports one.
   * @type {string}
   * @memberof GetExternalServiceResponseDto
   */
  globalAuthStatus?: string;
  /**
   *
   * @type {string}
   * @memberof GetExternalServiceResponseDto
   */
  clientId?: string;
  /**
   *
   * @type {string}
   * @memberof GetExternalServiceResponseDto
   */
  authorizationEndpoint?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof GetExternalServiceResponseDto
   */
  scopesSupported?: Array<string>;
  /**
   *
   * @type {string}
   * @memberof GetExternalServiceResponseDto
   */
  codeChallenge?: string;
  /**
   *
   * @type {string}
   * @memberof GetExternalServiceResponseDto
   */
  codeChallengeMethod?: string;
  /**
   * RFC 8707 resource indicator DIAL Core sends on the token exchange; the client puts the same value on the authorization URL.
   * @type {string}
   * @memberof GetExternalServiceResponseDto
   */
  resource?: string;
}

/**
 * @export
 */
export const GetExternalServiceResponseDtoAuthenticationTypeEnum = {
  None: 'NONE',
  ApiKey: 'API_KEY',
  Oauth: 'OAUTH',
  DialNative: 'DIAL_NATIVE',
} as const;
export type GetExternalServiceResponseDtoAuthenticationTypeEnum =
  (typeof GetExternalServiceResponseDtoAuthenticationTypeEnum)[keyof typeof GetExternalServiceResponseDtoAuthenticationTypeEnum];

/**
 *
 * @export
 * @interface GetOfflineCredentialsResponseDto
 */
export interface GetOfflineCredentialsResponseDto {
  /**
   *
   * @type {boolean}
   * @memberof GetOfflineCredentialsResponseDto
   */
  available: boolean;
  /**
   *
   * @type {boolean}
   * @memberof GetOfflineCredentialsResponseDto
   */
  connected: boolean;
  /**
   *
   * @type {OfflineCredentialsConnectDto}
   * @memberof GetOfflineCredentialsResponseDto
   */
  connect?: OfflineCredentialsConnectDto;
  /**
   * Consent state of the DIAL_NATIVE scheduler external service: 'signed_out' when the administrator's application consent is missing or revoked, 'signed_in' when it is in place, and 'unknown' when the consent read itself failed (the offline-credentials status is still valid).
   * @type {SchedulerServiceConsentStatus}
   * @memberof GetOfflineCredentialsResponseDto
   */
  schedulerServiceConsent: SchedulerServiceConsentStatus;
}

/**
 *
 * @export
 * @interface GrantResourceConsentDto
 */
export interface GrantResourceConsentDto {
  /**
   * Rights to consent to on the application's star (`*`): everything the user can reach, with the user's rights, limited to these.
   * @type {Array<ResourceAccess>}
   * @memberof GrantResourceConsentDto
   */
  access: Array<ResourceAccess>;
}
/**
 *
 * @export
 * @interface LimitStatsDto
 */
export interface LimitStatsDto {
  /**
   *
   * @type {number}
   * @memberof LimitStatsDto
   */
  total: number;
  /**
   *
   * @type {number}
   * @memberof LimitStatsDto
   */
  used: number;
  /**
   * Optional ISO-8601 instant with an explicit UTC designator marking the exclusive end of this stat's current calendar accumulation period — at that instant the period rolls over and DIAL Core begins reporting against a fresh window. Its presence establishes that the day, week, and month stats are calendar periods anchored to UTC boundaries (UTC midnight, UTC week start, UTC month start), not trailing windows. DIAL Core may omit it on a given stat, and its absence is not an error. The BFF forwards the value verbatim and never parses, reformats, converts, clamps, drops, or synthesizes it.
   * @type {string}
   * @memberof LimitStatsDto
   */
  resetsAt?: string;
}
/**
 *
 * @export
 * @interface ListFilesItemDto
 */
export interface ListFilesItemDto {
  /**
   *
   * @type {string}
   * @memberof ListFilesItemDto
   */
  name: string;
  /**
   *
   * @type {string}
   * @memberof ListFilesItemDto
   */
  path: string;
  /**
   *
   * @type {string}
   * @memberof ListFilesItemDto
   */
  folderId: string;
  /**
   *
   * @type {string}
   * @memberof ListFilesItemDto
   */
  nodeType: ListFilesItemDtoNodeTypeEnum;
  /**
   *
   * @type {string}
   * @memberof ListFilesItemDto
   */
  bucket: string;
  /**
   *
   * @type {string}
   * @memberof ListFilesItemDto
   */
  parentPath?: string;
  /**
   *
   * @type {string}
   * @memberof ListFilesItemDto
   */
  url?: string;
  /**
   *
   * @type {number}
   * @memberof ListFilesItemDto
   */
  contentLength?: number;
  /**
   *
   * @type {string}
   * @memberof ListFilesItemDto
   */
  contentType?: string;
  /**
   * Unix timestamp ms
   * @type {number}
   * @memberof ListFilesItemDto
   */
  updatedAt?: number;
  /**
   *
   * @type {Array<string>}
   * @memberof ListFilesItemDto
   */
  permissions?: Array<string>;
  /**
   *
   * @type {string}
   * @memberof ListFilesItemDto
   */
  resourceType?: string;
  /**
   *
   * @type {string}
   * @memberof ListFilesItemDto
   */
  author?: string;
}

/**
 * @export
 */
export const ListFilesItemDtoNodeTypeEnum = {
  Item: 'item',
  Folder: 'folder',
} as const;
export type ListFilesItemDtoNodeTypeEnum =
  (typeof ListFilesItemDtoNodeTypeEnum)[keyof typeof ListFilesItemDtoNodeTypeEnum];

/**
 *
 * @export
 * @interface ListFilesResponseDto
 */
export interface ListFilesResponseDto {
  /**
   *
   * @type {string}
   * @memberof ListFilesResponseDto
   */
  bucket: string;
  /**
   *
   * @type {string}
   * @memberof ListFilesResponseDto
   */
  path: string;
  /**
   *
   * @type {Array<ListFilesItemDto>}
   * @memberof ListFilesResponseDto
   */
  items: Array<ListFilesItemDto>;
  /**
   *
   * @type {string}
   * @memberof ListFilesResponseDto
   */
  nextToken?: string;
  /**
   * READ/WRITE/SHARE permissions on the listed folder
   * @type {Array<string>}
   * @memberof ListFilesResponseDto
   */
  permissions?: Array<string>;
}
/**
 *
 * @export
 * @interface ListMcpAppToolsResponseDto
 */
export interface ListMcpAppToolsResponseDto {
  /**
   *
   * @type {Array<McpAppToolSummaryDto>}
   * @memberof ListMcpAppToolsResponseDto
   */
  tools: Array<McpAppToolSummaryDto>;
}
/**
 *
 * @export
 * @interface ListMcpToolNamesResponseDto
 */
export interface ListMcpToolNamesResponseDto {
  /**
   *
   * @type {Array<string>}
   * @memberof ListMcpToolNamesResponseDto
   */
  toolNames: Array<string>;
}
/**
 *
 * @export
 * @interface ListProjectsResponseDto
 */
export interface ListProjectsResponseDto {
  /**
   * Every project visible to the caller across the personal, organization and shared sources, de-duplicated by id. Order is unspecified.
   * @type {Array<ProjectDto>}
   * @memberof ListProjectsResponseDto
   */
  items: Array<ProjectDto>;
  /**
   * Sources that failed or were truncated at the page cap, so `items` may be missing projects from them. Empty when every source answered in full.
   * @type {Array<ProjectSource>}
   * @memberof ListProjectsResponseDto
   */
  incompleteSources: Array<ProjectSource>;
}
/**
 *
 * @export
 * @interface ListScheduledTaskRunsResponseDto
 */
export interface ListScheduledTaskRunsResponseDto {
  /**
   *
   * @type {Array<ScheduledTaskRunDto>}
   * @memberof ListScheduledTaskRunsResponseDto
   */
  items: Array<ScheduledTaskRunDto>;
  /**
   * Total number of runs upstream, across all pages.
   * @type {number}
   * @memberof ListScheduledTaskRunsResponseDto
   */
  count?: number;
  /**
   * Page size used by the upstream DIAL Scheduler response.
   * @type {number}
   * @memberof ListScheduledTaskRunsResponseDto
   */
  limit?: number;
  /**
   * Offset of `items` within the full upstream result set.
   * @type {number}
   * @memberof ListScheduledTaskRunsResponseDto
   */
  offset?: number;
  /**
   * Upstream URL for the next page, or null if this is the last page.
   * @type {string}
   * @memberof ListScheduledTaskRunsResponseDto
   */
  next?: string | null;
  /**
   * Upstream URL for the previous page, or null if this is the first page.
   * @type {string}
   * @memberof ListScheduledTaskRunsResponseDto
   */
  previous?: string | null;
}
/**
 *
 * @export
 * @interface ListScheduledTasksResponseDto
 */
export interface ListScheduledTasksResponseDto {
  /**
   *
   * @type {Array<ScheduledTaskDto>}
   * @memberof ListScheduledTasksResponseDto
   */
  items: Array<ScheduledTaskDto>;
  /**
   * Total number of schedules upstream, across all pages.
   * @type {number}
   * @memberof ListScheduledTasksResponseDto
   */
  count?: number;
  /**
   * Page size used by the upstream DIAL Scheduler response.
   * @type {number}
   * @memberof ListScheduledTasksResponseDto
   */
  limit?: number;
  /**
   * Offset of `items` within the full upstream result set.
   * @type {number}
   * @memberof ListScheduledTasksResponseDto
   */
  offset?: number;
  /**
   * Upstream URL for the next page, or null if this is the last page.
   * @type {string}
   * @memberof ListScheduledTasksResponseDto
   */
  next?: string | null;
  /**
   * Upstream URL for the previous page, or null if this is the first page.
   * @type {string}
   * @memberof ListScheduledTasksResponseDto
   */
  previous?: string | null;
}
/**
 *
 * @export
 * @interface LocaleTextEntryDto
 */
export interface LocaleTextEntryDto {
  /**
   *
   * @type {string}
   * @memberof LocaleTextEntryDto
   */
  language: string;
  /**
   *
   * @type {string}
   * @memberof LocaleTextEntryDto
   */
  name?: string;
  /**
   *
   * @type {string}
   * @memberof LocaleTextEntryDto
   */
  description?: string;
}

/**
 * The managed state at resolution: `fresh` and `degraded` are usable; `stale`, `unavailable` and `not_published` mean no managed value or policy applied.
 * @export
 */
export const ManagedConfigState = {
  Fresh: 'fresh',
  Degraded: 'degraded',
  Stale: 'stale',
  Unavailable: 'unavailable',
  NotPublished: 'not_published',
} as const;
export type ManagedConfigState =
  (typeof ManagedConfigState)[keyof typeof ManagedConfigState];

/**
 *
 * @export
 * @interface McpAppToolCallRequestDto
 */
export interface McpAppToolCallRequestDto {
  /**
   *
   * @type {string}
   * @memberof McpAppToolCallRequestDto
   */
  toolName: string;
  /**
   *
   * @type {object}
   * @memberof McpAppToolCallRequestDto
   */
  arguments: object;
  /**
   * Which of Core's MCP proxy route prefixes to use for this deployment.
   * @type {string}
   * @memberof McpAppToolCallRequestDto
   */
  kind: McpAppToolCallRequestDtoKindEnum;
}

/**
 * @export
 */
export const McpAppToolCallRequestDtoKindEnum = {
  Toolset: 'toolset',
  Application: 'application',
} as const;
export type McpAppToolCallRequestDtoKindEnum =
  (typeof McpAppToolCallRequestDtoKindEnum)[keyof typeof McpAppToolCallRequestDtoKindEnum];

/**
 *
 * @export
 * @interface McpAppToolCallResponseDto
 */
export interface McpAppToolCallResponseDto {
  /**
   * Unwrapped `result` field of the tool's JSON-RPC response.
   * @type {object}
   * @memberof McpAppToolCallResponseDto
   */
  result: object;
}
/**
 *
 * @export
 * @interface McpAppToolSummaryDto
 */
export interface McpAppToolSummaryDto {
  /**
   *
   * @type {string}
   * @memberof McpAppToolSummaryDto
   */
  toolName: string;
  /**
   *
   * @type {string}
   * @memberof McpAppToolSummaryDto
   */
  resourceUri: string;
  /**
   * Names listed in the tool's `inputSchema.required`; omitted when the tool declares none.
   * @type {Array<string>}
   * @memberof McpAppToolSummaryDto
   */
  requiredArguments?: Array<string>;
}
/**
 *
 * @export
 * @interface MessageCustomContentDto
 */
export interface MessageCustomContentDto {
  /**
   * DIAL API attachments to include with the message
   * @type {Array<AttachmentDto>}
   * @memberof MessageCustomContentDto
   */
  attachments?: Array<AttachmentDto>;
  /**
   * Assistant "thinking step" output streamed alongside the message text
   * @type {Array<StageDto>}
   * @memberof MessageCustomContentDto
   */
  stages?: Array<StageDto>;
  /**
   * Citations/annotations attached to the message text
   * @type {Array<AnnotationDto>}
   * @memberof MessageCustomContentDto
   */
  annotations?: Array<AnnotationDto>;
  /**
   * JSON schema describing an embedded form widget
   * @type {object}
   * @memberof MessageCustomContentDto
   */
  formSchema?: object;
  /**
   * Form/button submission value (e.g. `{ button: 1 }`).
   * @type {object}
   * @memberof MessageCustomContentDto
   */
  configurationValue?: object;
  /**
   * Legacy field: the JSON schema `configuration_value` was submitted against, which the earlier DIAL Chat stored on user messages. Conversation reads return it as stored. A completion request accepts it and does not copy it onto the user message it creates; creating a conversation stores it on the first message as given.
   * @type {object}
   * @memberof MessageCustomContentDto
   */
  configurationSchema?: object;
  /**
   * Key-value map of form field values submitted via an embedded form widget.
   * @type {object}
   * @memberof MessageCustomContentDto
   */
  formValue?: object;
  /**
   * Opaque app-managed state to echo back verbatim on the next turn, per the DIAL stateful-app contract.
   * @type {object}
   * @memberof MessageCustomContentDto
   */
  state?: object;
  /**
   * Skills used with this message, each entry carrying the skill resource URL (DIAL Core PR #1956)
   * @type {Array<RequestSkillDto>}
   * @memberof MessageCustomContentDto
   */
  skills?: Array<RequestSkillDto>;
}
/**
 *
 * @export
 * @interface MessageDto
 */
export interface MessageDto {
  /**
   * Unique message identifier
   * @type {string}
   * @memberof MessageDto
   */
  id?: string;
  /**
   * Message author role
   * @type {string}
   * @memberof MessageDto
   */
  role: MessageDtoRoleEnum;
  /**
   * Message text content
   * @type {string}
   * @memberof MessageDto
   */
  content: string;
  /**
   * ISO-8601 timestamp of when the message was created
   * @type {string}
   * @memberof MessageDto
   */
  timestamp?: string;
  /**
   * Extra DIAL payload attached to the message
   * @type {MessageCustomContentDto}
   * @memberof MessageDto
   */
  customContent?: MessageCustomContentDto;
}

/**
 * @export
 */
export const MessageDtoRoleEnum = {
  System: 'system',
  User: 'user',
  Assistant: 'assistant',
} as const;
export type MessageDtoRoleEnum =
  (typeof MessageDtoRoleEnum)[keyof typeof MessageDtoRoleEnum];

/**
 * Kind of entity the Description is for
 * @export
 */
export const MetadataGenerationEntityType = {
  Application: 'application',
  Toolset: 'toolset',
  Prompt: 'prompt',
  Skill: 'skill',
} as const;
export type MetadataGenerationEntityType =
  (typeof MetadataGenerationEntityType)[keyof typeof MetadataGenerationEntityType];

/**
 * Kind of entity the icon is for; prompts and skills have no icon
 * @export
 */
export const MetadataGenerationIconEntityType = {
  Application: 'application',
  Toolset: 'toolset',
} as const;
export type MetadataGenerationIconEntityType =
  (typeof MetadataGenerationIconEntityType)[keyof typeof MetadataGenerationIconEntityType];

/**
 *
 * @export
 * @interface ModelCapabilitiesDto
 */
export interface ModelCapabilitiesDto {
  /**
   * True if the model is a completion
   * @type {boolean}
   * @memberof ModelCapabilitiesDto
   */
  completion?: boolean;
  /**
   * True if the model is a chat completion
   * @type {boolean}
   * @memberof ModelCapabilitiesDto
   */
  chatCompletion?: boolean;
  /**
   * True if the model is an embedding
   * @type {boolean}
   * @memberof ModelCapabilitiesDto
   */
  embeddings?: boolean;
  /**
   * True if it is a fine-tuned model
   * @type {boolean}
   * @memberof ModelCapabilitiesDto
   */
  fineTune?: boolean;
  /**
   * True if the model can be deployed
   * @type {boolean}
   * @memberof ModelCapabilitiesDto
   */
  inference?: boolean;
  /**
   * Scale types of the model (defaults to ["standard"])
   * @type {Array<string>}
   * @memberof ModelCapabilitiesDto
   */
  scaleTypes?: Array<string>;
}
/**
 *
 * @export
 * @interface ModelCatalogEntryDto
 */
export interface ModelCatalogEntryDto {
  /**
   *
   * @type {string}
   * @memberof ModelCatalogEntryDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof ModelCatalogEntryDto
   */
  object: string;
  /**
   *
   * @type {string}
   * @memberof ModelCatalogEntryDto
   */
  model?: string;
  /**
   *
   * @type {DialModelDtoDisplayName}
   * @memberof ModelCatalogEntryDto
   */
  displayName?: DialModelDtoDisplayName;
  /**
   *
   * @type {string}
   * @memberof ModelCatalogEntryDto
   */
  displayVersion?: string;
  /**
   *
   * @type {string}
   * @memberof ModelCatalogEntryDto
   */
  iconUrl?: string;
  /**
   *
   * @type {DialModelDtoDescription}
   * @memberof ModelCatalogEntryDto
   */
  description?: DialModelDtoDescription;
  /**
   *
   * @type {string}
   * @memberof ModelCatalogEntryDto
   */
  reference?: string;
  /**
   *
   * @type {string}
   * @memberof ModelCatalogEntryDto
   */
  owner?: string;
  /**
   *
   * @type {string}
   * @memberof ModelCatalogEntryDto
   */
  status?: string;
  /**
   *
   * @type {number}
   * @memberof ModelCatalogEntryDto
   */
  createdAt?: number;
  /**
   *
   * @type {number}
   * @memberof ModelCatalogEntryDto
   */
  updatedAt?: number;
  /**
   *
   * @type {DialModelFeaturesDto}
   * @memberof ModelCatalogEntryDto
   */
  features?: DialModelFeaturesDto;
  /**
   *
   * @type {Array<string>}
   * @memberof ModelCatalogEntryDto
   */
  inputAttachmentTypes?: Array<string>;
  /**
   *
   * @type {number}
   * @memberof ModelCatalogEntryDto
   */
  maxInputAttachments?: number;
  /**
   *
   * @type {Array<string>}
   * @memberof ModelCatalogEntryDto
   */
  descriptionKeywords?: Array<string>;
  /**
   *
   * @type {string}
   * @memberof ModelCatalogEntryDto
   */
  lifecycleStatus?: string;
  /**
   * Provider that hosts the model, free-form text forwarded from DIAL Core unvalidated
   * @type {string}
   * @memberof ModelCatalogEntryDto
   */
  provider?: string;
  /**
   * Date the model is deprecated but still served, documented by DIAL Core as YYYY-MM-DD and forwarded unvalidated
   * @type {string}
   * @memberof ModelCatalogEntryDto
   */
  deprecationDate?: string;
  /**
   * Date the provider stops serving the model, documented by DIAL Core as YYYY-MM-DD and forwarded unvalidated
   * @type {string}
   * @memberof ModelCatalogEntryDto
   */
  endOfService?: string;
  /**
   *
   * @type {DialModelCapabilitiesDto}
   * @memberof ModelCatalogEntryDto
   */
  capabilities?: DialModelCapabilitiesDto;
  /**
   *
   * @type {DialModelLimitsDto}
   * @memberof ModelCatalogEntryDto
   */
  limits?: DialModelLimitsDto;
  /**
   *
   * @type {DialModelPricingDto}
   * @memberof ModelCatalogEntryDto
   */
  pricing?: DialModelPricingDto;
  /**
   *
   * @type {Array<string>}
   * @memberof ModelCatalogEntryDto
   */
  interfaces?: Array<string>;
  /**
   * Known model catalog properties allow-listed from DIAL Core catalog_properties, with validated custom routes
   * @type {ModelCatalogPropertiesWithRoutesDto}
   * @memberof ModelCatalogEntryDto
   */
  catalogProperties?: ModelCatalogPropertiesWithRoutesDto;
  /**
   * Normalized supported API names from DIAL Core declarations, with legacy OpenAI fallback when metadata is unavailable; no interface defaults or headers
   * @type {Array<string>}
   * @memberof ModelCatalogEntryDto
   */
  supportedInterfaces?: Array<string>;
}
/**
 *
 * @export
 * @interface ModelCatalogListResponseDto
 */
export interface ModelCatalogListResponseDto {
  /**
   *
   * @type {Array<ModelCatalogEntryDto>}
   * @memberof ModelCatalogListResponseDto
   */
  data: Array<ModelCatalogEntryDto>;
}
/**
 *
 * @export
 * @interface ModelCatalogPropertiesDto
 */
export interface ModelCatalogPropertiesDto {
  /**
   * Model vendor for catalog display
   * @type {string}
   * @memberof ModelCatalogPropertiesDto
   */
  vendor?: string;
  /**
   * Model license for catalog display
   * @type {string}
   * @memberof ModelCatalogPropertiesDto
   */
  license?: string;
  /**
   * Model knowledge cutoff date for catalog display
   * @type {string}
   * @memberof ModelCatalogPropertiesDto
   */
  knowledgeCutoffDate?: string;
  /**
   * Model parameter count for catalog display
   * @type {string}
   * @memberof ModelCatalogPropertiesDto
   */
  parameters?: string;
}
/**
 *
 * @export
 * @interface ModelCatalogPropertiesWithRoutesDto
 */
export interface ModelCatalogPropertiesWithRoutesDto {
  /**
   * Model vendor for catalog display
   * @type {string}
   * @memberof ModelCatalogPropertiesWithRoutesDto
   */
  vendor?: string;
  /**
   * Model license for catalog display
   * @type {string}
   * @memberof ModelCatalogPropertiesWithRoutesDto
   */
  license?: string;
  /**
   * Model knowledge cutoff date for catalog display
   * @type {string}
   * @memberof ModelCatalogPropertiesWithRoutesDto
   */
  knowledgeCutoffDate?: string;
  /**
   * Model parameter count for catalog display
   * @type {string}
   * @memberof ModelCatalogPropertiesWithRoutesDto
   */
  parameters?: string;
  /**
   * Validated custom routes from DIAL Core catalog_properties.customRoutes
   * @type {Array<ModelCustomRouteDto>}
   * @memberof ModelCatalogPropertiesWithRoutesDto
   */
  customRoutes?: Array<ModelCustomRouteDto>;
}
/**
 *
 * @export
 * @interface ModelCustomRouteDto
 */
export interface ModelCustomRouteDto {
  /**
   *
   * @type {ModelCustomRouteDtoName}
   * @memberof ModelCustomRouteDto
   */
  name: ModelCustomRouteDtoName;
  /**
   * HTTP method, or WEBSOCKET for a WebSocket connection
   * @type {ModelCustomRouteMethod}
   * @memberof ModelCustomRouteDto
   */
  method: ModelCustomRouteMethod;
  /**
   * Path relative to the DIAL Core external URL; may carry a query
   * @type {string}
   * @memberof ModelCustomRouteDto
   */
  path: string;
  /**
   *
   * @type {ModelCustomRouteDtoDescription}
   * @memberof ModelCustomRouteDto
   */
  description?: ModelCustomRouteDtoDescription;
  /**
   * Example JSON request body, for POST, PUT and PATCH routes
   * @type {{ [key: string]: unknown }}
   * @memberof ModelCustomRouteDto
   */
  requestExample?: { [key: string]: unknown };
}

/**
 * @type ModelCustomRouteDtoDescription
 * Route description: a string, or a map of locale code to translated text
 * @export
 */
export type ModelCustomRouteDtoDescription = string | { [key: string]: string };
/**
 * @type ModelCustomRouteDtoName
 * Route name: a string, or a map of locale code to translated name
 * @export
 */
export type ModelCustomRouteDtoName = string | { [key: string]: string };

/**
 * HTTP method, or WEBSOCKET for a WebSocket connection
 * @export
 */
export const ModelCustomRouteMethod = {
  Get: 'GET',
  Post: 'POST',
  Put: 'PUT',
  Patch: 'PATCH',
  Delete: 'DELETE',
  Websocket: 'WEBSOCKET',
} as const;
export type ModelCustomRouteMethod =
  (typeof ModelCustomRouteMethod)[keyof typeof ModelCustomRouteMethod];

/**
 *
 * @export
 * @interface ModelDetailsDto
 */
export interface ModelDetailsDto {
  /**
   *
   * @type {ModelCapabilitiesDto}
   * @memberof ModelDetailsDto
   */
  capabilities?: ModelCapabilitiesDto;
  /**
   * Lifecycle status of the model
   * @type {string}
   * @memberof ModelDetailsDto
   */
  lifecycleStatus?: string;
  /**
   * Provider that hosts the model, free-form text forwarded from DIAL Core unvalidated
   * @type {string}
   * @memberof ModelDetailsDto
   */
  provider?: string;
  /**
   * Date the model is deprecated but still served, documented by DIAL Core as YYYY-MM-DD and forwarded unvalidated
   * @type {string}
   * @memberof ModelDetailsDto
   */
  deprecationDate?: string;
  /**
   * Date the provider stops serving the model, documented by DIAL Core as YYYY-MM-DD and forwarded unvalidated
   * @type {string}
   * @memberof ModelDetailsDto
   */
  endOfService?: string;
  /**
   * Name of the model whose tokenization algorithm this model uses
   * @type {string}
   * @memberof ModelDetailsDto
   */
  tokenizerModel?: string;
  /**
   *
   * @type {ModelLimitsDto}
   * @memberof ModelDetailsDto
   */
  limits?: ModelLimitsDto;
  /**
   * Pricing as reported by DIAL Core: `unit` names the billing unit and every other key holds a scalar price or conditional pricing tree
   * @type {{ [key: string]: ModelDetailsDtoPricingValue; }}
   * @memberof ModelDetailsDto
   */
  pricing?: { [key: string]: ModelDetailsDtoPricingValue };
  /**
   *
   * @type {DeploymentFeaturesDetailsDto}
   * @memberof ModelDetailsDto
   */
  features?: DeploymentFeaturesDetailsDto;
  /**
   * Known model catalog properties allow-listed from DIAL Core catalog_properties, with validated custom routes
   * @type {ModelCatalogPropertiesWithRoutesDto}
   * @memberof ModelDetailsDto
   */
  catalogProperties?: ModelCatalogPropertiesWithRoutesDto;
  /**
   * Owner of the deployment as reported by DIAL Core
   * @type {string}
   * @memberof ModelDetailsDto
   */
  owner?: string;
  /**
   * Accepted MIME types for input attachments
   * @type {Array<string>}
   * @memberof ModelDetailsDto
   */
  inputAttachmentTypes?: Array<string>;
  /**
   * Default max_tokens value applied when a request omits it
   * @type {number}
   * @memberof ModelDetailsDto
   */
  defaultMaxTokens?: number;
  /**
   * Timestamp of creation time from DIAL Core (e.g. 1714768496000)
   * @type {number}
   * @memberof ModelDetailsDto
   */
  createdAt?: number;
}
/**
 * @type ModelDetailsDtoPricingValue
 *
 * @export
 */
export type ModelDetailsDtoPricingValue = ModelPricingRateDto | string;
/**
 *
 * @export
 * @interface ModelLimitsDto
 */
export interface ModelLimitsDto {
  /**
   * Maximum number of tokens allowed in a completion request and response combined
   * @type {number}
   * @memberof ModelLimitsDto
   */
  maxTotalTokens?: number;
  /**
   * Maximum number of tokens allowed in a completion request
   * @type {number}
   * @memberof ModelLimitsDto
   */
  maxPromptTokens?: number;
  /**
   * Maximum number of tokens allowed in a completion response
   * @type {number}
   * @memberof ModelLimitsDto
   */
  maxCompletionTokens?: number;
}
/**
 *
 * @export
 * @interface ModelPricingRateDto
 */
export interface ModelPricingRateDto {
  /**
   *
   * @type {ModelPricingRateDtoIfFalse}
   * @memberof ModelPricingRateDto
   */
  ifFalse?: ModelPricingRateDtoIfFalse;
  /**
   *
   * @type {ModelPricingRateDtoIfTrue}
   * @memberof ModelPricingRateDto
   */
  ifTrue?: ModelPricingRateDtoIfTrue;
  /**
   * Per-unit price for this pricing branch
   * @type {string}
   * @memberof ModelPricingRateDto
   */
  rate?: string;
  /**
   * Condition selecting the applicable pricing branch
   * @type {{ [key: string]: unknown }}
   * @memberof ModelPricingRateDto
   */
  test?: { [key: string]: unknown };
}
/**
 * @type ModelPricingRateDtoIfFalse
 * Price applied when `test` fails: a per-unit price or a nested pricing branch
 * @export
 */
export type ModelPricingRateDtoIfFalse = ModelPricingRateDto | string;
/**
 * @type ModelPricingRateDtoIfTrue
 * Price applied when `test` holds: a per-unit price or a nested pricing branch
 * @export
 */
export type ModelPricingRateDtoIfTrue = ModelPricingRateDto | string;
/**
 *
 * @export
 * @interface MoveFilesDto
 */
export interface MoveFilesDto {
  /**
   *
   * @type {Array<MoveItemDto>}
   * @memberof MoveFilesDto
   */
  items: Array<MoveItemDto>;
}
/**
 *
 * @export
 * @interface MoveFilesResponseDto
 */
export interface MoveFilesResponseDto {
  /**
   *
   * @type {Array<MoveItemResultDto>}
   * @memberof MoveFilesResponseDto
   */
  results: Array<MoveItemResultDto>;
}
/**
 *
 * @export
 * @interface MoveItemDto
 */
export interface MoveItemDto {
  /**
   * DIAL Core bucket name
   * @type {string}
   * @memberof MoveItemDto
   */
  bucket: string;
  /**
   * Relative source path within bucket
   * @type {string}
   * @memberof MoveItemDto
   */
  sourcePath: string;
  /**
   * Relative destination path within bucket
   * @type {string}
   * @memberof MoveItemDto
   */
  destinationPath: string;
  /**
   * Whether to overwrite an existing destination resource
   * @type {boolean}
   * @memberof MoveItemDto
   */
  overwrite?: boolean;
  /**
   *
   * @type {string}
   * @memberof MoveItemDto
   */
  nodeType: MoveItemDtoNodeTypeEnum;
  /**
   * Display name (last segment) for error messages
   * @type {string}
   * @memberof MoveItemDto
   */
  name: string;
}

/**
 * @export
 */
export const MoveItemDtoNodeTypeEnum = {
  Item: 'item',
  Folder: 'folder',
} as const;
export type MoveItemDtoNodeTypeEnum =
  (typeof MoveItemDtoNodeTypeEnum)[keyof typeof MoveItemDtoNodeTypeEnum];

/**
 *
 * @export
 * @interface MoveItemResultDto
 */
export interface MoveItemResultDto {
  /**
   * Source path from request
   * @type {string}
   * @memberof MoveItemResultDto
   */
  sourcePath: string;
  /**
   * Destination path from request
   * @type {string}
   * @memberof MoveItemResultDto
   */
  destinationPath: string;
  /**
   * true when all Core moveResource calls succeeded
   * @type {boolean}
   * @memberof MoveItemResultDto
   */
  success: boolean;
  /**
   * Human-readable error reason when success is false
   * @type {string}
   * @memberof MoveItemResultDto
   */
  error?: string;
}
/**
 *
 * @export
 * @interface MovePromptDto
 */
export interface MovePromptDto {
  /**
   * Target folder path. Empty string to move to root.
   * @type {string}
   * @memberof MovePromptDto
   */
  targetFolderId: string;
}
/**
 *
 * @export
 * @interface MoveResourceDto
 */
export interface MoveResourceDto {
  /**
   * Plain-text destination folder relative to the caller's bucket. Empty string moves the resource to the root.
   * @type {string}
   * @memberof MoveResourceDto
   */
  folderPath: string;
}
/**
 *
 * @export
 * @interface MoveSkillDto
 */
export interface MoveSkillDto {
  /**
   * Plain-text destination folder relative to the caller's bucket. Empty string moves the resource to the root.
   * @type {string}
   * @memberof MoveSkillDto
   */
  folderPath: string;
  /**
   * The skill's resource path within the caller's own bucket
   * @type {string}
   * @memberof MoveSkillDto
   */
  path: string;
}
/**
 *
 * @export
 * @interface MutatedToolsetDto
 */
export interface MutatedToolsetDto {
  /**
   *
   * @type {string}
   * @memberof MutatedToolsetDto
   */
  id: string;
}
/**
 *
 * @export
 * @interface OfflineCredentialsAuthResultDto
 */
export interface OfflineCredentialsAuthResultDto {
  /**
   *
   * @type {boolean}
   * @memberof OfflineCredentialsAuthResultDto
   */
  success: boolean;
}
/**
 *
 * @export
 * @interface OfflineCredentialsConnectDto
 */
export interface OfflineCredentialsConnectDto {
  /**
   *
   * @type {string}
   * @memberof OfflineCredentialsConnectDto
   */
  authorizationEndpoint: string;
  /**
   *
   * @type {string}
   * @memberof OfflineCredentialsConnectDto
   */
  clientId: string;
  /**
   *
   * @type {string}
   * @memberof OfflineCredentialsConnectDto
   */
  redirectUri?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof OfflineCredentialsConnectDto
   */
  scopes: Array<string>;
}
/**
 *
 * @export
 * @interface OfflineCredentialsSigninBodyDto
 */
export interface OfflineCredentialsSigninBodyDto {
  /**
   * OAuth authorization code.
   * @type {string}
   * @memberof OfflineCredentialsSigninBodyDto
   */
  code: string;
  /**
   * OAuth redirect URI used for the code exchange. Must resolve to the configured AUTH_CALLBACK_BASE_URL or AUTH_ADDITIONAL_CALLBACK_BASE_URLS origin and one of the app's own callback paths.
   * @type {string}
   * @memberof OfflineCredentialsSigninBodyDto
   */
  redirectUri: string;
}
/**
 *
 * @export
 * @interface OnboardingHintDto
 */
export interface OnboardingHintDto {
  /**
   * Stable identifier of the hint. The client remembers which ids a user has seen, so changing an id shows that hint again. Letters, digits, ".", "_" and "-", at most 64 characters; duplicates after the first are dropped server-side.
   * @type {string}
   * @memberof OnboardingHintDto
   */
  id: string;
  /**
   * The UI element the hint points at: a built-in anchor (an OnboardingHintTarget value) or an extra target the deployment accepts through ONBOARDING_HINT_EXTRA_TARGETS. A hint whose target is in neither list is dropped server-side. The client resolves the target and skips the hint while that element is not on screen; a client that cannot resolve a target never shows its hint.
   * @type {string}
   * @memberof OnboardingHintDto
   */
  target: string;
  /**
   * Hint heading. Plain text; never interpreted as markup. Entries without one are dropped server-side.
   * @type {string}
   * @memberof OnboardingHintDto
   */
  title: string;
  /**
   * Supporting copy under the heading. Plain text; never interpreted as markup. Null when unset or blank.
   * @type {string}
   * @memberof OnboardingHintDto
   */
  description: string | null;
  /**
   * Pages the hint is shown on. Empty when unset: the hint is then shown on the home page (new chat and conversations) only. Unknown names are dropped server-side.
   * @type {Array<OnboardingHintPage>}
   * @memberof OnboardingHintDto
   */
  pages: Array<OnboardingHintPage>;
}

/**
 * Pages the hint is shown on. Empty when unset: the hint is then shown on the home page (new chat and conversations) only. Unknown names are dropped server-side.
 * @export
 */
export const OnboardingHintPage = {
  Home: 'home',
  Projects: 'projects',
  ScheduledTasks: 'scheduled-tasks',
  Catalog: 'catalog',
  FileManager: 'file-manager',
  Settings: 'settings',
  Usage: 'usage',
  Editors: 'editors',
} as const;
export type OnboardingHintPage =
  (typeof OnboardingHintPage)[keyof typeof OnboardingHintPage];

/**
 * The built-in UI elements an onboarding hint can point at. A deployment can accept extra target names through ONBOARDING_HINT_EXTRA_TARGETS, so OnboardingHintDto.target is a plain string.
 * @export
 */
export const OnboardingHintTarget = {
  NewChat: 'new-chat',
  Navigation: 'navigation',
  Projects: 'projects',
  ScheduledTasks: 'scheduled-tasks',
  Catalog: 'catalog',
  FileManager: 'file-manager',
  ConversationInput: 'conversation-input',
  AddAttachment: 'add-attachment',
  SendMessage: 'send-message',
  ModelSelector: 'model-selector',
  VoiceInput: 'voice-input',
  ConversationStarters: 'conversation-starters',
  ConversationMessages: 'conversation-messages',
  SourcesPanelToggle: 'sources-panel-toggle',
  SidebarToggle: 'sidebar-toggle',
  Chats: 'chats',
  ChatsSearch: 'chats-search',
  ChatsFilter: 'chats-filter',
  UserMenu: 'user-menu',
  Usage: 'usage',
  ProjectsCreate: 'projects-create',
  ProjectsSearch: 'projects-search',
  ProjectChats: 'project-chats',
  ProjectDetails: 'project-details',
  ScheduledTasksCreate: 'scheduled-tasks-create',
  ScheduledTasksSearch: 'scheduled-tasks-search',
  SettingsSections: 'settings-sections',
  CatalogCreate: 'catalog-create',
  CatalogSearch: 'catalog-search',
  CatalogTabs: 'catalog-tabs',
  CatalogViewMode: 'catalog-view-mode',
  CatalogFilter: 'catalog-filter',
  CatalogSort: 'catalog-sort',
  CatalogCard: 'catalog-card',
  CatalogFavorite: 'catalog-favorite',
  MessageActions: 'message-actions',
  CatalogDetails: 'catalog-details',
  CatalogDetailsUseInChat: 'catalog-details-use-in-chat',
  CatalogDetailsManage: 'catalog-details-manage',
  CatalogDetailsCredentials: 'catalog-details-credentials',
  CatalogDetailsShare: 'catalog-details-share',
  CatalogDetailsPublish: 'catalog-details-publish',
  CatalogDetailsTabs: 'catalog-details-tabs',
  ProjectFormSubmit: 'project-form-submit',
  ProjectFormContext: 'project-form-context',
  ProjectViewEdit: 'project-view-edit',
  ProjectViewMoreActions: 'project-view-more-actions',
  ProjectViewPin: 'project-view-pin',
  ProjectViewPublish: 'project-view-publish',
  ProjectContextSearch: 'project-context-search',
  ProjectsSort: 'projects-sort',
  ScheduledTaskFormSubmit: 'scheduled-task-form-submit',
  ScheduledTaskConfiguration: 'scheduled-task-configuration',
  ScheduledTaskRepeat: 'scheduled-task-repeat',
  ScheduledTaskModel: 'scheduled-task-model',
  ScheduledTaskStartNow: 'scheduled-task-start-now',
  ScheduledTaskEdit: 'scheduled-task-edit',
  ScheduledTaskHistory: 'scheduled-task-history',
  ScheduledTaskActive: 'scheduled-task-active',
  ScheduledTasksSort: 'scheduled-tasks-sort',
  SettingsExtensions: 'settings-extensions',
  SettingsExtensionsLogIn: 'settings-extensions-log-in',
  SettingsTheme: 'settings-theme',
  SettingsLanguage: 'settings-language',
  DuplicateSharedChat: 'duplicate-shared-chat',
  SourcesPanel: 'sources-panel',
  SourcesDownloadAll: 'sources-download-all',
  ProjectChatBack: 'project-chat-back',
  ToolsSelector: 'tools-selector',
  EditorSetup: 'editor-setup',
  ActiveChat: 'active-chat',
  ActiveChatActions: 'active-chat-actions',
  ProjectOutputs: 'project-outputs',
  ProjectChatList: 'project-chat-list',
  ScheduledTaskDetails: 'scheduled-task-details',
  ScheduledTaskSkills: 'scheduled-task-skills',
  ScheduledTaskInstructions: 'scheduled-task-instructions',
  ScheduledTaskRefineInstructions: 'scheduled-task-refine-instructions',
  ScheduledTaskTimezone: 'scheduled-task-timezone',
  ScheduledTaskStartDate: 'scheduled-task-start-date',
} as const;
export type OnboardingHintTarget =
  (typeof OnboardingHintTarget)[keyof typeof OnboardingHintTarget];

/**
 * `folderReferenceNeedsRequest`: the application, or an application dependency to be copied, refers to a folder of files and the caller is not a DIAL admin, so it has to go through a publication request.
 * @export
 */
export const OrgUnitCopyErrorCode = {
  FolderReferenceNeedsRequest: 'folderReferenceNeedsRequest',
} as const;
export type OrgUnitCopyErrorCode =
  (typeof OrgUnitCopyErrorCode)[keyof typeof OrgUnitCopyErrorCode];

/**
 *
 * @export
 * @interface OrgUnitCopyErrorDto
 */
export interface OrgUnitCopyErrorDto {
  /**
   *
   * @type {number}
   * @memberof OrgUnitCopyErrorDto
   */
  statusCode: number;
  /**
   *
   * @type {string}
   * @memberof OrgUnitCopyErrorDto
   */
  error: string;
  /**
   *
   * @type {string}
   * @memberof OrgUnitCopyErrorDto
   */
  message: string;
  /**
   * `folderReferenceNeedsRequest`: the application, or an application dependency to be copied, refers to a folder of files and the caller is not a DIAL admin, so it has to go through a publication request.
   * @type {OrgUnitCopyErrorCode}
   * @memberof OrgUnitCopyErrorDto
   */
  code: OrgUnitCopyErrorCode;
}

/**
 *
 * @export
 * @interface OrgUnitDto
 */
export interface OrgUnitDto {
  /**
   * Core unit id
   * @type {string}
   * @memberof OrgUnitDto
   */
  id: string;
  /**
   * Unit name; also the last segment of its folder
   * @type {string}
   * @memberof OrgUnitDto
   */
  name: string;
  /**
   * Display name; falls back to `name` when Core has none
   * @type {string}
   * @memberof OrgUnitDto
   */
  displayName: string;
  /**
   * Decoded unit address without a trailing slash
   * @type {string}
   * @memberof OrgUnitDto
   */
  path: string;
  /**
   * Unit folder exactly as DIAL Core returns it: url-encoded, with a trailing slash
   * @type {string}
   * @memberof OrgUnitDto
   */
  folder: string;
  /**
   * Core's namespace-to-actions map for the caller in this unit; `{}` when the caller only reaches the unit through its parent
   * @type {{ [key: string]: Array<string>; }}
   * @memberof OrgUnitDto
   */
  permissions: { [key: string]: Array<string> };
}
/**
 *
 * @export
 * @interface OrgUnitsResponseDto
 */
export interface OrgUnitsResponseDto {
  /**
   * `false` when DIAL Core has org units turned off
   * @type {boolean}
   * @memberof OrgUnitsResponseDto
   */
  enabled: boolean;
  /**
   * `true` when Core reports full admin access for the caller; `false` otherwise
   * @type {boolean}
   * @memberof OrgUnitsResponseDto
   */
  hasAdminAccess: boolean;
  /**
   *
   * @type {Array<OrgUnitDto>}
   * @memberof OrgUnitsResponseDto
   */
  units: Array<OrgUnitDto>;
}
/**
 *
 * @export
 * @interface ProjectArtifactItemDto
 */
export interface ProjectArtifactItemDto {
  /**
   * File basename for display, without its containing folders.
   * @type {string}
   * @memberof ProjectArtifactItemDto
   */
  name: string;
  /**
   * Full path relative to the project artifacts folder, used for downloads and identity; no segment starts with a dot. Always returned by this BFF; optional for older-server compatibility.
   * @type {string}
   * @memberof ProjectArtifactItemDto
   */
  path?: string;
  /**
   * Last update time, in epoch milliseconds.
   * @type {number}
   * @memberof ProjectArtifactItemDto
   */
  updatedAt?: number;
  /**
   * Display name of the file's last writer, from DIAL Core.
   * @type {string}
   * @memberof ProjectArtifactItemDto
   */
  author?: string;
}
/**
 *
 * @export
 * @interface ProjectArtifactListResponseDto
 */
export interface ProjectArtifactListResponseDto {
  /**
   * Visible files at every depth under artifacts, newest first; dotfiles and files inside dot-folders are excluded.
   * @type {Array<ProjectArtifactItemDto>}
   * @memberof ProjectArtifactListResponseDto
   */
  items: Array<ProjectArtifactItemDto>;
}
/**
 *
 * @export
 * @interface ProjectContextFileDto
 */
export interface ProjectContextFileDto {
  /**
   *
   * @type {string}
   * @memberof ProjectContextFileDto
   */
  name: string;
  /**
   * Size in bytes.
   * @type {number}
   * @memberof ProjectContextFileDto
   */
  size: number;
}
/**
 *
 * @export
 * @interface ProjectConversationItemDto
 */
export interface ProjectConversationItemDto {
  /**
   * Locator of the conversation, `projects/{bucket}/{projectPath}/.conversations/{name}`; it is the conversation id.
   * @type {string}
   * @memberof ProjectConversationItemDto
   */
  id: string;
  /**
   * File name under the project `.conversations/` folder.
   * @type {string}
   * @memberof ProjectConversationItemDto
   */
  name: string;
  /**
   * Display title: the stored body's `name`, or the title derived from the file name when the body cannot be read or is not read yet (`isTitlePending`).
   * @type {string}
   * @memberof ProjectConversationItemDto
   */
  title: string;
  /**
   * Display name of the conversation's last writer, from DIAL Core.
   * @type {string}
   * @memberof ProjectConversationItemDto
   */
  author?: string;
  /**
   * Last update time, in epoch milliseconds.
   * @type {number}
   * @memberof ProjectConversationItemDto
   */
  updatedAt?: number;
  /**
   * Whether the conversation changed after the caller's read baseline and since the caller last viewed it; `false` when the caller's read state cannot be read or the title is pending.
   * @type {boolean}
   * @memberof ProjectConversationItemDto
   */
  isUnread: boolean;
  /**
   * Present and `true` when the body was not read for this listing: `title` is the file-name title and `isUnread` is `false`. `POST /api/v1/projects/:id/conversations/titles` resolves both.
   * @type {boolean}
   * @memberof ProjectConversationItemDto
   */
  isTitlePending?: boolean;
}
/**
 *
 * @export
 * @interface ProjectConversationListResponseDto
 */
export interface ProjectConversationListResponseDto {
  /**
   * Every conversation of the project, newest first. Titles of the first 20 and of cached ones are resolved; the rest carry `isTitlePending`.
   * @type {Array<ProjectConversationItemDto>}
   * @memberof ProjectConversationListResponseDto
   */
  items: Array<ProjectConversationItemDto>;
}
/**
 *
 * @export
 * @interface ProjectConversationTitlesBodyDto
 */
export interface ProjectConversationTitlesBodyDto {
  /**
   * File names under the project `.conversations/` folder, as listed in `name`. Duplicates are resolved once; names the project does not hold are omitted.
   * @type {Array<string>}
   * @memberof ProjectConversationTitlesBodyDto
   */
  names: Array<string>;
}
/**
 *
 * @export
 * @interface ProjectConversationTitlesResponseDto
 */
export interface ProjectConversationTitlesResponseDto {
  /**
   * The requested conversations the project holds, in request order, with their titles and read state resolved.
   * @type {Array<ProjectConversationItemDto>}
   * @memberof ProjectConversationTitlesResponseDto
   */
  items: Array<ProjectConversationItemDto>;
}

/**
 *
 * @export
 */
export const ProjectCreateErrorCode = {
  InvalidName: 'invalid-name',
  NameTaken: 'name-taken',
  InvalidFileName: 'invalid-file-name',
  DuplicateFileName: 'duplicate-file-name',
  UnsupportedFileType: 'unsupported-file-type',
  FileTooLarge: 'file-too-large',
  CapacityExceeded: 'capacity-exceeded',
  TooManyFiles: 'too-many-files',
  ProjectChanged: 'project-changed',
  IfMatchRequired: 'if-match-required',
  ProjectTooLarge: 'project-too-large',
  UnknownFile: 'unknown-file',
  ProjectStorageFull: 'project-storage-full',
} as const;
export type ProjectCreateErrorCode =
  (typeof ProjectCreateErrorCode)[keyof typeof ProjectCreateErrorCode];

/**
 *
 * @export
 * @interface ProjectCreateErrorDto
 */
export interface ProjectCreateErrorDto {
  /**
   *
   * @type {number}
   * @memberof ProjectCreateErrorDto
   */
  statusCode: number;
  /**
   *
   * @type {ScheduledTaskValidationErrorDtoMessage}
   * @memberof ProjectCreateErrorDto
   */
  message: ScheduledTaskValidationErrorDtoMessage;
  /**
   *
   * @type {string}
   * @memberof ProjectCreateErrorDto
   */
  error: string;
  /**
   *
   * @type {ProjectCreateErrorCode}
   * @memberof ProjectCreateErrorDto
   */
  code?: ProjectCreateErrorCode;
  /**
   * `name`, or the name of the rejected context file.
   * @type {string}
   * @memberof ProjectCreateErrorDto
   */
  field?: string;
}

/**
 *
 * @export
 * @interface ProjectDetailsDto
 */
export interface ProjectDetailsDto {
  /**
   * DIAL Core resource id, `projects/{bucket}/{path}` without a trailing slash.
   * @type {string}
   * @memberof ProjectDetailsDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof ProjectDetailsDto
   */
  name: string;
  /**
   *
   * @type {string}
   * @memberof ProjectDetailsDto
   */
  bucket: string;
  /**
   * Path of the project within its bucket.
   * @type {string}
   * @memberof ProjectDetailsDto
   */
  path: string;
  /**
   * Grouping folder path the project sits in, when nested.
   * @type {string}
   * @memberof ProjectDetailsDto
   */
  parentPath?: string;
  /**
   *
   * @type {ProjectSource}
   * @memberof ProjectDetailsDto
   */
  source: ProjectSource;
  /**
   *
   * @type {string}
   * @memberof ProjectDetailsDto
   */
  author?: string;
  /**
   * Creation time, epoch milliseconds.
   * @type {number}
   * @memberof ProjectDetailsDto
   */
  createdAt?: number;
  /**
   * Last update time, epoch milliseconds.
   * @type {number}
   * @memberof ProjectDetailsDto
   */
  updatedAt?: number;
  /**
   * Plain-text description from `PROJECT.md`; empty when absent.
   * @type {string}
   * @memberof ProjectDetailsDto
   */
  description: string;
  /**
   * Markdown instructions from `PROJECT.md`; empty when absent.
   * @type {string}
   * @memberof ProjectDetailsDto
   */
  instructions: string;
  /**
   * Files directly under `context/`, sorted by name.
   * @type {Array<ProjectContextFileDto>}
   * @memberof ProjectDetailsDto
   */
  contextFiles: Array<ProjectContextFileDto>;
  /**
   * Aggregate ETag of the version these details were read from. It changes on every write, project conversation writes included.
   * @type {string}
   * @memberof ProjectDetailsDto
   */
  etag: string;
  /**
   * Version of the project content (`PROJECT.md`, `context/` and every other non-conversation file). A conversation write leaves it unchanged. Send it as `If-Match` on update and delete.
   * @type {string}
   * @memberof ProjectDetailsDto
   */
  contentVersion: string;
  /**
   * Number of conversations stored in the project.
   * @type {number}
   * @memberof ProjectDetailsDto
   */
  conversationCount: number;
  /**
   * Whether the caller may change the project's instructions and context files and write its conversations — `true` in the caller's own bucket, and for a project shared with them with `WRITE`.
   * @type {boolean}
   * @memberof ProjectDetailsDto
   */
  canEdit: boolean;
  /**
   * Whether the caller may rename, delete, share and publish the project — `true` only in the caller's own bucket. Implies `canEdit`.
   * @type {boolean}
   * @memberof ProjectDetailsDto
   */
  canManage: boolean;
}

/**
 *
 * @export
 * @interface ProjectDto
 */
export interface ProjectDto {
  /**
   * DIAL Core resource id, `projects/{bucket}/{path}` without a trailing slash.
   * @type {string}
   * @memberof ProjectDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof ProjectDto
   */
  name: string;
  /**
   *
   * @type {string}
   * @memberof ProjectDto
   */
  bucket: string;
  /**
   * Path of the project within its bucket.
   * @type {string}
   * @memberof ProjectDto
   */
  path: string;
  /**
   * Grouping folder path the project sits in, when nested.
   * @type {string}
   * @memberof ProjectDto
   */
  parentPath?: string;
  /**
   *
   * @type {ProjectSource}
   * @memberof ProjectDto
   */
  source: ProjectSource;
  /**
   *
   * @type {string}
   * @memberof ProjectDto
   */
  author?: string;
  /**
   * Creation time, epoch milliseconds.
   * @type {number}
   * @memberof ProjectDto
   */
  createdAt?: number;
  /**
   * Last update time, epoch milliseconds.
   * @type {number}
   * @memberof ProjectDto
   */
  updatedAt?: number;
}

/**
 *
 * @export
 */
export const ProjectSource = {
  Personal: 'personal',
  Shared: 'shared',
  Organization: 'organization',
} as const;
export type ProjectSource = (typeof ProjectSource)[keyof typeof ProjectSource];

/**
 *
 * @export
 */
export const ProjectWatchAction = {
  Create: 'CREATE',
  Update: 'UPDATE',
  Delete: 'DELETE',
} as const;
export type ProjectWatchAction =
  (typeof ProjectWatchAction)[keyof typeof ProjectWatchAction];

/**
 *
 * @export
 * @interface ProjectWatchEventDto
 */
export interface ProjectWatchEventDto {
  /**
   * Id of the watched project the event is about.
   * @type {string}
   * @memberof ProjectWatchEventDto
   */
  id: string;
  /**
   *
   * @type {ProjectWatchAction}
   * @memberof ProjectWatchEventDto
   */
  action: ProjectWatchAction;
  /**
   * Epoch ms at which DIAL Core published the event; within milliseconds of the stored `updatedAt`, but not equal to it.
   * @type {number}
   * @memberof ProjectWatchEventDto
   */
  timestamp: number;
  /**
   * The project's new aggregate ETag; absent on `DELETE`.
   * @type {string}
   * @memberof ProjectWatchEventDto
   */
  etag?: string;
}

/**
 *
 * @export
 * @interface ProjectsConfigDto
 */
export interface ProjectsConfigDto {
  /**
   * Pinned project identifiers (`projects/{bucket}/{path}`).
   * @type {Array<string>}
   * @memberof ProjectsConfigDto
   */
  pinnedIds: Array<string>;
}
/**
 *
 * @export
 * @interface PromptFolderResponseDto
 */
export interface PromptFolderResponseDto {
  /**
   * Folder path within the prompts namespace
   * @type {string}
   * @memberof PromptFolderResponseDto
   */
  id: string;
  /**
   * Last path segment (display name)
   * @type {string}
   * @memberof PromptFolderResponseDto
   */
  name: string;
}
/**
 *
 * @export
 * @interface PromptListResponseDto
 */
export interface PromptListResponseDto {
  /**
   *
   * @type {Array<PromptResponseDto>}
   * @memberof PromptListResponseDto
   */
  prompts: Array<PromptResponseDto>;
  /**
   *
   * @type {Array<PromptFolderResponseDto>}
   * @memberof PromptListResponseDto
   */
  folders: Array<PromptFolderResponseDto>;
  /**
   *
   * @type {Array<PromptResponseDto>}
   * @memberof PromptListResponseDto
   */
  sharedWithMe: Array<PromptResponseDto>;
  /**
   *
   * @type {Array<PromptResponseDto>}
   * @memberof PromptListResponseDto
   */
  publicPrompts?: Array<PromptResponseDto>;
  /**
   *
   * @type {Array<PromptFolderResponseDto>}
   * @memberof PromptListResponseDto
   */
  publicFolders?: Array<PromptFolderResponseDto>;
}
/**
 *
 * @export
 * @interface PromptResponseDto
 */
export interface PromptResponseDto {
  /**
   * Full DIAL Core resource path identifying the prompt (`prompts/{bucket}/{path}`), the same shape every other resource type exposes. For a prompt shared with the caller, `bucket` is the owner bucket, not the caller bucket.
   * @type {string}
   * @memberof PromptResponseDto
   */
  id: string;
  /**
   * Display name
   * @type {string}
   * @memberof PromptResponseDto
   */
  name: string;
  /**
   * Optional description
   * @type {string}
   * @memberof PromptResponseDto
   */
  description?: string;
  /**
   * Prompt text content
   * @type {string}
   * @memberof PromptResponseDto
   */
  content: string;
  /**
   * Parent folder path; empty string means root
   * @type {string}
   * @memberof PromptResponseDto
   */
  folderId: string;
  /**
   * Resource author reported by DIAL Core, when it is known
   * @type {string}
   * @memberof PromptResponseDto
   */
  author?: string;
  /**
   * Creation timestamp (Unix ms)
   * @type {number}
   * @memberof PromptResponseDto
   */
  createdAt: number;
  /**
   * Last update timestamp (Unix ms)
   * @type {number}
   * @memberof PromptResponseDto
   */
  updatedAt: number;
  /**
   * Whether the prompt belongs to the requestor
   * @type {boolean}
   * @memberof PromptResponseDto
   */
  isMy?: boolean;
  /**
   * Whether the requestor may update the prompt. Organisation prompts are always read-only.
   * @type {boolean}
   * @memberof PromptResponseDto
   */
  canEdit?: boolean;
  /**
   * Whether another user shared the prompt with the requestor
   * @type {boolean}
   * @memberof PromptResponseDto
   */
  sharedWithMe?: boolean;
  /**
   * READ/WRITE/SHARE permissions applicable to the requestor
   * @type {Array<string>}
   * @memberof PromptResponseDto
   */
  permissions?: Array<string>;
}
/**
 *
 * @export
 * @interface PromptsConfigDto
 */
export interface PromptsConfigDto {
  /**
   * Favorited prompt resource ids (`prompts/{bucket}/{path}`).
   * @type {Array<string>}
   * @memberof PromptsConfigDto
   */
  installed: Array<string>;
}
/**
 *
 * @export
 * @interface ProviderInfoDto
 */
export interface ProviderInfoDto {
  /**
   *
   * @type {string}
   * @memberof ProviderInfoDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof ProviderInfoDto
   */
  label: string;
}
/**
 *
 * @export
 * @interface PublicPromptListResponseDto
 */
export interface PublicPromptListResponseDto {
  /**
   *
   * @type {Array<PromptResponseDto>}
   * @memberof PublicPromptListResponseDto
   */
  prompts: Array<PromptResponseDto>;
  /**
   *
   * @type {Array<PromptFolderResponseDto>}
   * @memberof PublicPromptListResponseDto
   */
  folders: Array<PromptFolderResponseDto>;
}
/**
 *
 * @export
 * @interface PublishCatalogEntityDto
 */
export interface PublishCatalogEntityDto {
  /**
   * Destination folder under the Organization/public bucket, forwarded to DIAL Core as `targetFolder`.
   * @type {string}
   * @memberof PublishCatalogEntityDto
   */
  folderPath: string;
  /**
   * Optional version label. When omitted, versioned resource ids recover it from their {name}__{version} suffix; unversioned resources use an empty version.
   * @type {string}
   * @memberof PublishCatalogEntityDto
   */
  version?: string;
  /**
   * Display author recorded on the publication as `displayAuthor`, surfaced in the catalog as the published entity's "Hosted by" value. Omitted, blank, or whitespace-only falls back to the session's own display name, which is what every caller got before this field existed.
   * @type {string}
   * @memberof PublishCatalogEntityDto
   */
  author?: string;
  /**
   * Access-restriction rules combined with AND, forwarded to DIAL Core unchanged. When omitted, the request to DIAL Core carries no rules and the target folder keeps its stored rules; `[]` clears them. Refused with 403 while the `features.orgUnitsEnabled` flag is on for the caller.
   * @type {Array<PublishRuleDto>}
   * @memberof PublishCatalogEntityDto
   */
  rules?: Array<PublishRuleDto>;
  /**
   * Publish the entity together with the publisher's own credentials for it. DIAL Core honours it by copying the credential onto the published copy, so members of the organization use the entity without authorising individually. Omitted or `false` sends exactly the request every caller sent before this field existed. The flag grants no additional authorization: Core still derives the actor from the bearer token, enforces target-folder write access, and holds the publication `PENDING` until an administrator approves it. No credential value ever crosses the wire — only this boolean.
   * @type {boolean}
   * @memberof PublishCatalogEntityDto
   */
  publishCredentials?: boolean;
}

/**
 * `target-exists`: the published copy of this resource would land on a path that is already taken. `publish-in-progress`: another publish of the same application has not finished yet.
 * @export
 */
export const PublishConflictCode = {
  TargetExists: 'target-exists',
  PublishInProgress: 'publish-in-progress',
} as const;
export type PublishConflictCode =
  (typeof PublishConflictCode)[keyof typeof PublishConflictCode];

/**
 *
 * @export
 * @interface PublishConflictDto
 */
export interface PublishConflictDto {
  /**
   *
   * @type {number}
   * @memberof PublishConflictDto
   */
  statusCode: number;
  /**
   *
   * @type {string}
   * @memberof PublishConflictDto
   */
  message: string;
  /**
   *
   * @type {string}
   * @memberof PublishConflictDto
   */
  error: string;
  /**
   * `target-exists`: the published copy of this resource would land on a path that is already taken. `publish-in-progress`: another publish of the same application has not finished yet.
   * @type {PublishConflictCode}
   * @memberof PublishConflictDto
   */
  code: PublishConflictCode;
}

/**
 *
 * @export
 * @interface PublishConversationDto
 */
export interface PublishConversationDto {
  /**
   * Destination folder under the Organization/public bucket, forwarded to DIAL Core as `targetFolder`.
   * @type {string}
   * @memberof PublishConversationDto
   */
  folderPath: string;
  /**
   * Display author recorded on the publication as `displayAuthor`. Omitted, blank, or whitespace-only falls back to the session's own display name, which is what every caller got before this field existed.
   * @type {string}
   * @memberof PublishConversationDto
   */
  author?: string;
  /**
   * Access-restriction rules combined with AND, forwarded to DIAL Core unchanged. When omitted, the request to DIAL Core carries no rules and the target folder keeps its stored rules; `[]` clears them. Refused with 403 while the `features.orgUnitsEnabled` flag is on for the caller.
   * @type {Array<PublishRuleDto>}
   * @memberof PublishConversationDto
   */
  rules?: Array<PublishRuleDto>;
}
/**
 *
 * @export
 * @interface PublishConversationResultDto
 */
export interface PublishConversationResultDto {
  /**
   *
   * @type {string}
   * @memberof PublishConversationResultDto
   */
  path: string;
  /**
   *
   * @type {string}
   * @memberof PublishConversationResultDto
   */
  folderPath: string;
  /**
   *
   * @type {string}
   * @memberof PublishConversationResultDto
   */
  publishedAt: string;
  /**
   *
   * @type {string}
   * @memberof PublishConversationResultDto
   */
  publishedBy: string;
}
/**
 *
 * @export
 * @interface PublishHistoryEntryDto
 */
export interface PublishHistoryEntryDto {
  /**
   *
   * @type {string}
   * @memberof PublishHistoryEntryDto
   */
  entityId: string;
  /**
   *
   * @type {string}
   * @memberof PublishHistoryEntryDto
   */
  entityType: PublishHistoryEntryDtoEntityTypeEnum;
  /**
   *
   * @type {string}
   * @memberof PublishHistoryEntryDto
   */
  folderPath: string;
  /**
   *
   * @type {string}
   * @memberof PublishHistoryEntryDto
   */
  version: string;
  /**
   *
   * @type {string}
   * @memberof PublishHistoryEntryDto
   */
  publishedAt: string;
  /**
   *
   * @type {string}
   * @memberof PublishHistoryEntryDto
   */
  publishedBy: string;
  /**
   * Whether this publication requested that the publisher's own credential for the entity be published alongside it. Reports what was requested, not what DIAL Core ultimately applied — Core is the authority on that. A publication that predates the field reports `false`.
   * @type {boolean}
   * @memberof PublishHistoryEntryDto
   */
  publishCredentials: boolean;
}

/**
 * @export
 */
export const PublishHistoryEntryDtoEntityTypeEnum = {
  Model: 'model',
  Toolset: 'toolset',
  Application: 'application',
  Prompt: 'prompt',
  Skill: 'skill',
  Project: 'project',
} as const;
export type PublishHistoryEntryDtoEntityTypeEnum =
  (typeof PublishHistoryEntryDtoEntityTypeEnum)[keyof typeof PublishHistoryEntryDtoEntityTypeEnum];

/**
 *
 * @export
 * @interface PublishResultDto
 */
export interface PublishResultDto {
  /**
   *
   * @type {string}
   * @memberof PublishResultDto
   */
  entityId: string;
  /**
   *
   * @type {string}
   * @memberof PublishResultDto
   */
  entityType: PublishResultDtoEntityTypeEnum;
  /**
   *
   * @type {string}
   * @memberof PublishResultDto
   */
  folderPath: string;
  /**
   *
   * @type {string}
   * @memberof PublishResultDto
   */
  version: string;
  /**
   *
   * @type {string}
   * @memberof PublishResultDto
   */
  publishedAt: string;
  /**
   *
   * @type {string}
   * @memberof PublishResultDto
   */
  publishedBy: string;
}

/**
 * @export
 */
export const PublishResultDtoEntityTypeEnum = {
  Model: 'model',
  Toolset: 'toolset',
  Application: 'application',
  Prompt: 'prompt',
  Skill: 'skill',
  Project: 'project',
} as const;
export type PublishResultDtoEntityTypeEnum =
  (typeof PublishResultDtoEntityTypeEnum)[keyof typeof PublishResultDtoEntityTypeEnum];

/**
 *
 * @export
 * @interface PublishRuleDto
 */
export interface PublishRuleDto {
  /**
   * Claim/category name this rule matches against.
   * @type {string}
   * @memberof PublishRuleDto
   */
  source: string;
  /**
   *
   * @type {string}
   * @memberof PublishRuleDto
   */
  function: PublishRuleDtoFunctionEnum;
  /**
   * Values combined with OR; exactly one pattern when function is REGEX.
   * @type {Array<string>}
   * @memberof PublishRuleDto
   */
  targets: Array<string>;
}

/**
 * @export
 */
export const PublishRuleDtoFunctionEnum = {
  Equal: 'EQUAL',
  Contain: 'CONTAIN',
  Regex: 'REGEX',
} as const;
export type PublishRuleDtoFunctionEnum =
  (typeof PublishRuleDtoFunctionEnum)[keyof typeof PublishRuleDtoFunctionEnum];

/**
 *
 * @export
 * @interface PublishRulesResultDto
 */
export interface PublishRulesResultDto {
  /**
   * The requested folder's own access-restriction rules, or an empty array when the folder has none configured.
   * @type {Array<PublishRuleDto>}
   * @memberof PublishRulesResultDto
   */
  rules: Array<PublishRuleDto>;
}
/**
 *
 * @export
 * @interface PublishTargetCheckDto
 */
export interface PublishTargetCheckDto {
  /**
   * True when the caller can read a resource at the target. False means none was found, not that none is there: a copy hidden from the caller by access rules, or one still pending approval, is not detected. The publish endpoint answers `409` for those.
   * @type {boolean}
   * @memberof PublishTargetCheckDto
   */
  taken: boolean;
}
/**
 *
 * @export
 * @interface RateMessageDto
 */
export interface RateMessageDto {
  /**
   * Identifier of the conversation being rated
   * @type {string}
   * @memberof RateMessageDto
   */
  conversationId: string;
  /**
   * Identifier of the assistant response message being rated
   * @type {string}
   * @memberof RateMessageDto
   */
  responseId: string;
  /**
   * Model deployment ID that produced the response
   * @type {string}
   * @memberof RateMessageDto
   */
  modelId: string;
  /**
   * Rating value — 1 (like/thumbs-up), -1 (dislike/thumbs-down), or null to clear a previously sent rating. DIAL Core's `/v1/{modelId}/rate` only accepts a boolean `rate`: this value is mapped to `true` for 1 and to `false` for both -1 and null, since DIAL Core has no separate state for "cleared".
   * @type {number}
   * @memberof RateMessageDto
   */
  rate: RateMessageDtoRateEnum | null;
  /**
   * Optional free-text comment from the user
   * @type {string}
   * @memberof RateMessageDto
   */
  comment?: string;
}

/**
 * @export
 */
export const RateMessageDtoRateEnum = {
  NUMBER_1: 1,
  NUMBER_MINUS_1: -1,
} as const;
export type RateMessageDtoRateEnum =
  (typeof RateMessageDtoRateEnum)[keyof typeof RateMessageDtoRateEnum];

/**
 *
 * @export
 * @interface RefineTextRequestDto
 */
export interface RefineTextRequestDto {
  /**
   * Server-owned rewriting purpose
   * @type {TextRefinementPurpose}
   * @memberof RefineTextRequestDto
   */
  purpose: TextRefinementPurpose;
  /**
   * Exact nonblank draft. Unicode code point limits: skill/project Description 4000, task Description 500, application/toolset/prompt Description 2000, application Name 256, skill/task/prompt Instructions 32000, project Instructions use projectInstructionsMaxLength (default 32000, maximum 100000).
   * @type {string}
   * @memberof RefineTextRequestDto
   */
  text: string;
}

/**
 *
 * @export
 * @interface RefineTextResponseDto
 */
export interface RefineTextResponseDto {
  /**
   * Complete refined draft, bounded by the same purpose-specific Unicode limits as the input.
   * @type {string}
   * @memberof RefineTextResponseDto
   */
  text: string;
}
/**
 *
 * @export
 * @interface RenameConversationBodyDto
 */
export interface RenameConversationBodyDto {
  /**
   * New title for the conversation
   * @type {string}
   * @memberof RenameConversationBodyDto
   */
  newTitle: string;
}
/**
 *
 * @export
 * @interface RenameConversationResponseDto
 */
export interface RenameConversationResponseDto {
  /**
   * Sanitised stored display name of the renamed conversation
   * @type {string}
   * @memberof RenameConversationResponseDto
   */
  name: string;
}
/**
 *
 * @export
 * @interface RenameFilesDto
 */
export interface RenameFilesDto {
  /**
   *
   * @type {Array<RenameItemDto>}
   * @memberof RenameFilesDto
   */
  items: Array<RenameItemDto>;
}
/**
 *
 * @export
 * @interface RenameFilesResponseDto
 */
export interface RenameFilesResponseDto {
  /**
   *
   * @type {Array<RenameItemResultDto>}
   * @memberof RenameFilesResponseDto
   */
  results: Array<RenameItemResultDto>;
}
/**
 *
 * @export
 * @interface RenameItemDto
 */
export interface RenameItemDto {
  /**
   * DIAL Core bucket name
   * @type {string}
   * @memberof RenameItemDto
   */
  bucket: string;
  /**
   * Relative source path within bucket
   * @type {string}
   * @memberof RenameItemDto
   */
  sourcePath: string;
  /**
   * Relative destination path within bucket
   * @type {string}
   * @memberof RenameItemDto
   */
  destinationPath: string;
  /**
   *
   * @type {string}
   * @memberof RenameItemDto
   */
  nodeType: RenameItemDtoNodeTypeEnum;
  /**
   * Display name (last segment) for error messages
   * @type {string}
   * @memberof RenameItemDto
   */
  name: string;
}

/**
 * @export
 */
export const RenameItemDtoNodeTypeEnum = {
  Item: 'item',
  Folder: 'folder',
} as const;
export type RenameItemDtoNodeTypeEnum =
  (typeof RenameItemDtoNodeTypeEnum)[keyof typeof RenameItemDtoNodeTypeEnum];

/**
 *
 * @export
 * @interface RenameItemResultDto
 */
export interface RenameItemResultDto {
  /**
   * Source path from request
   * @type {string}
   * @memberof RenameItemResultDto
   */
  sourcePath: string;
  /**
   * Destination path from request
   * @type {string}
   * @memberof RenameItemResultDto
   */
  destinationPath: string;
  /**
   * true when all Core moveResource calls succeeded
   * @type {boolean}
   * @memberof RenameItemResultDto
   */
  success: boolean;
  /**
   * Human-readable error reason when success is false
   * @type {string}
   * @memberof RenameItemResultDto
   */
  error?: string;
}
/**
 *
 * @export
 * @interface RenamePromptFolderDto
 */
export interface RenamePromptFolderDto {
  /**
   * New folder name. At most 255 UTF-8 bytes, no leading or trailing whitespace, and none of : ; , = / \ { } % & " ? # or control characters; not . or ..
   * @type {string}
   * @memberof RenamePromptFolderDto
   */
  name: string;
}
/**
 *
 * @export
 * @interface ReportClientChannelDto
 */
export interface ReportClientChannelDto {
  /**
   * The `id` of the RPC request being answered.
   * @type {string}
   * @memberof ReportClientChannelDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof ReportClientChannelDto
   */
  result: ReportClientChannelDtoResultEnum;
}

/**
 * @export
 */
export const ReportClientChannelDtoResultEnum = {
  Success: 'success',
  Denied: 'denied',
} as const;
export type ReportClientChannelDtoResultEnum =
  (typeof ReportClientChannelDtoResultEnum)[keyof typeof ReportClientChannelDtoResultEnum];

/**
 *
 * @export
 * @interface RequestSkillDto
 */
export interface RequestSkillDto {
  /**
   * The skill's resource URL (skills/{bucket}/{path})
   * @type {string}
   * @memberof RequestSkillDto
   */
  url: string;
}

/**
 * Rights the application declares for this entry.
 * @export
 */
export const ResourceAccess = {
  Read: 'read',
  Write: 'write',
} as const;
export type ResourceAccess =
  (typeof ResourceAccess)[keyof typeof ResourceAccess];

/**
 *
 * @export
 * @interface ResourceConsentDocumentDto
 */
export interface ResourceConsentDocumentDto {
  /**
   * Whether the deployment consent (`features.consentRequired`) is accepted or not required.
   * @type {boolean}
   * @memberof ResourceConsentDocumentDto
   */
  accepted: boolean;
  /**
   * The calling user's resource-consent status for the application.
   * @type {ResourceConsentStatusDto}
   * @memberof ResourceConsentDocumentDto
   */
  resourceConsentStatus: ResourceConsentStatusDto;
}
/**
 *
 * @export
 * @interface ResourceConsentEntryDto
 */
export interface ResourceConsentEntryDto {
  /**
   * The entry: `*` for the star, otherwise a declared resource or folder URL.
   * @type {string}
   * @memberof ResourceConsentEntryDto
   */
  url: string;
  /**
   * Rights the application declares for this entry.
   * @type {Array<ResourceAccess>}
   * @memberof ResourceConsentEntryDto
   */
  access: Array<ResourceAccess>;
  /**
   * Rights the calling user has consented to.
   * @type {Array<ResourceAccess>}
   * @memberof ResourceConsentEntryDto
   */
  consented: Array<ResourceAccess>;
  /**
   * Rights the application actually gets: the administrator's approval or the user's consent, within the declared ones.
   * @type {Array<ResourceAccess>}
   * @memberof ResourceConsentEntryDto
   */
  covered: Array<ResourceAccess>;
  /**
   * Whether the application declares the entry `required`.
   * @type {boolean}
   * @memberof ResourceConsentEntryDto
   */
  required?: boolean;
}
/**
 *
 * @export
 * @interface ResourceConsentStatusDto
 */
export interface ResourceConsentStatusDto {
  /**
   * Whether an administrator approved the application's resource dependencies.
   * @type {boolean}
   * @memberof ResourceConsentStatusDto
   */
  adminConsented: boolean;
  /**
   * One entry per declared resource dependency, and one for a consented star the list does not declare.
   * @type {Array<ResourceConsentEntryDto>}
   * @memberof ResourceConsentStatusDto
   */
  entries: Array<ResourceConsentEntryDto>;
}
/**
 *
 * @export
 * @interface ResourceDependenciesResultDto
 */
export interface ResourceDependenciesResultDto {
  /**
   *
   * @type {Array<ResourceDependencyDto>}
   * @memberof ResourceDependenciesResultDto
   */
  dependencies: Array<ResourceDependencyDto>;
}
/**
 *
 * @export
 * @interface ResourceDependencyDto
 */
export interface ResourceDependencyDto {
  /**
   * The dependency's DIAL Core resource url, as stored in the reference.
   * @type {string}
   * @memberof ResourceDependencyDto
   */
  id: string;
  /**
   * Display name, percent-decoded, without a trailing `__version`.
   * @type {string}
   * @memberof ResourceDependencyDto
   */
  name: string;
  /**
   * Present only for a versioned dependency.
   * @type {string}
   * @memberof ResourceDependencyDto
   */
  version?: string;
  /**
   *
   * @type {string}
   * @memberof ResourceDependencyDto
   */
  type: ResourceDependencyDtoTypeEnum;
  /**
   * Percent-decoded folder path of the dependency inside its owner's bucket; empty at the bucket root.
   * @type {string}
   * @memberof ResourceDependencyDto
   */
  location: string;
}

/**
 * @export
 */
export const ResourceDependencyDtoTypeEnum = {
  Application: 'application',
  Toolset: 'toolset',
  Prompt: 'prompt',
  Skill: 'skill',
  File: 'file',
} as const;
export type ResourceDependencyDtoTypeEnum =
  (typeof ResourceDependencyDtoTypeEnum)[keyof typeof ResourceDependencyDtoTypeEnum];

/**
 *
 * @export
 * @interface ResourceFolderDto
 */
export interface ResourceFolderDto {
  /**
   * Folder name, decoded
   * @type {string}
   * @memberof ResourceFolderDto
   */
  name: string;
  /**
   * Plain-text folder path relative to the bucket
   * @type {string}
   * @memberof ResourceFolderDto
   */
  path: string;
}
/**
 *
 * @export
 * @interface ResourceFoldersResponseDto
 */
export interface ResourceFoldersResponseDto {
  /**
   *
   * @type {Array<ResourceFolderDto>}
   * @memberof ResourceFoldersResponseDto
   */
  folders: Array<ResourceFolderDto>;
}
/**
 *
 * @export
 * @interface ResourceIdResponseDto
 */
export interface ResourceIdResponseDto {
  /**
   * Full resource id `{type}/{bucket}/{path}`
   * @type {string}
   * @memberof ResourceIdResponseDto
   */
  id: string;
}

/**
 * Kind of the entity that already holds the displayed name and version.
 * @export
 */
export const ResourceNameConflictCode = {
  NameTakenAgent: 'name-taken-agent',
  NameTakenToolset: 'name-taken-toolset',
} as const;
export type ResourceNameConflictCode =
  (typeof ResourceNameConflictCode)[keyof typeof ResourceNameConflictCode];

/**
 *
 * @export
 * @interface ResourceNameConflictDto
 */
export interface ResourceNameConflictDto {
  /**
   *
   * @type {number}
   * @memberof ResourceNameConflictDto
   */
  statusCode: number;
  /**
   *
   * @type {string}
   * @memberof ResourceNameConflictDto
   */
  message: string;
  /**
   *
   * @type {string}
   * @memberof ResourceNameConflictDto
   */
  error: string;
  /**
   * Kind of the entity that already holds the displayed name and version.
   * @type {ResourceNameConflictCode}
   * @memberof ResourceNameConflictDto
   */
  code?: ResourceNameConflictCode;
}

/**
 *
 * @export
 * @interface RevokeAccessDto
 */
export interface RevokeAccessDto {
  /**
   *
   * @type {Array<RevokeAccessItemDto>}
   * @memberof RevokeAccessDto
   */
  items: Array<RevokeAccessItemDto>;
}
/**
 *
 * @export
 * @interface RevokeAccessItemDto
 */
export interface RevokeAccessItemDto {
  /**
   * DIAL Core bucket name
   * @type {string}
   * @memberof RevokeAccessItemDto
   */
  bucket: string;
  /**
   * Relative path within bucket
   * @type {string}
   * @memberof RevokeAccessItemDto
   */
  path: string;
}
/**
 *
 * @export
 * @interface RevokeAccessResponseDto
 */
export interface RevokeAccessResponseDto {
  /**
   * true when the Core revoke call succeeded
   * @type {boolean}
   * @memberof RevokeAccessResponseDto
   */
  success: boolean;
}
/**
 *
 * @export
 * @interface RevokeSharedAccessDto
 */
export interface RevokeSharedAccessDto {
  /**
   * Identifier of the owned catalog item, skill, conversation, or prompt to revoke all shared access to — a full DIAL Core resource path.
   * @type {string}
   * @memberof RevokeSharedAccessDto
   */
  itemId: string;
}
/**
 *
 * @export
 * @interface RevokeSharedAccessResponseDto
 */
export interface RevokeSharedAccessResponseDto {
  /**
   * true when the revoke call succeeded
   * @type {boolean}
   * @memberof RevokeSharedAccessResponseDto
   */
  success: boolean;
}
/**
 *
 * @export
 * @interface SaveConversationBodyDto
 */
export interface SaveConversationBodyDto {
  /**
   * Full conversation object to persist
   * @type {ConversationResponseDto}
   * @memberof SaveConversationBodyDto
   */
  conversation: ConversationResponseDto;
  /**
   * Id of the generation whose rejected terminal save this request recovers. When the stored conversation still holds that generation's live foreground marker, the body's copy of the marked message is stored and the marker is removed; otherwise the field is ignored.
   * @type {string}
   * @memberof SaveConversationBodyDto
   */
  settlesGenerationId?: string;
}
/**
 *
 * @export
 * @interface SaveScheduledTaskBudgetsRequestDto
 */
export interface SaveScheduledTaskBudgetsRequestDto {
  /**
   * Tasks whose budget changes, 1 to 500 per request, each task id at most once.
   * @type {Array<ScheduledTaskBudgetChoiceDto>}
   * @memberof SaveScheduledTaskBudgetsRequestDto
   */
  tasks: Array<ScheduledTaskBudgetChoiceDto>;
}
/**
 *
 * @export
 * @interface SaveScheduledTaskBudgetsResponseDto
 */
export interface SaveScheduledTaskBudgetsResponseDto {
  /**
   * Schedules whose budget was written, including one whose re-pause then failed.
   * @type {Array<string>}
   * @memberof SaveScheduledTaskBudgetsResponseDto
   */
  updated: Array<string>;
  /**
   * The subset of `updated` that was paused and is active now because pausing it again failed. Their budget is saved.
   * @type {Array<string>}
   * @memberof SaveScheduledTaskBudgetsResponseDto
   */
  repauseFailed: Array<string>;
  /**
   *
   * @type {Array<ScheduledTaskBudgetFailureDto>}
   * @memberof SaveScheduledTaskBudgetsResponseDto
   */
  failed: Array<ScheduledTaskBudgetFailureDto>;
}
/**
 *
 * @export
 * @interface ScheduleCronDto
 */
export interface ScheduleCronDto {
  /**
   * Cron field map using supported Scheduler keys (year, month, day, week, day_of_week, hour, minute, second).
   * @type {{ [key: string]: string; }}
   * @memberof ScheduleCronDto
   */
  fields: { [key: string]: string };
  /**
   * Start of the activity window during which this cron trigger fires. Omitted when unset.
   * @type {string}
   * @memberof ScheduleCronDto
   */
  startDate?: string;
  /**
   * End of the activity window during which this cron trigger fires. Omitted when unset.
   * @type {string}
   * @memberof ScheduleCronDto
   */
  endDate?: string;
}
/**
 *
 * @export
 * @interface ScheduleTriggerDto
 */
export interface ScheduleTriggerDto {
  /**
   *
   * @type {string}
   * @memberof ScheduleTriggerDto
   */
  date?: string;
  /**
   *
   * @type {ScheduleCronDto}
   * @memberof ScheduleTriggerDto
   */
  cron?: ScheduleCronDto;
}
/**
 *
 * @export
 * @interface ScheduledTaskBudgetChoiceDto
 */
export interface ScheduledTaskBudgetChoiceDto {
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskBudgetChoiceDto
   */
  id: string;
  /**
   * `null` makes the task follow the Scheduled tasks default; a string pins it to a budget the caller holds.
   * @type {string}
   * @memberof ScheduledTaskBudgetChoiceDto
   */
  budget: string | null;
}

/**
 * `signInRequired` when DIAL Scheduler answered 403; `upstreamError` for anything else, including a schedule that is missing, deleted meanwhile or finished.
 * @export
 */
export const ScheduledTaskBudgetFailureCode = {
  SignInRequired: 'signInRequired',
  UpstreamError: 'upstreamError',
} as const;
export type ScheduledTaskBudgetFailureCode =
  (typeof ScheduledTaskBudgetFailureCode)[keyof typeof ScheduledTaskBudgetFailureCode];

/**
 *
 * @export
 * @interface ScheduledTaskBudgetFailureDto
 */
export interface ScheduledTaskBudgetFailureDto {
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskBudgetFailureDto
   */
  id: string;
  /**
   * `signInRequired` when DIAL Scheduler answered 403; `upstreamError` for anything else, including a schedule that is missing, deleted meanwhile or finished.
   * @type {ScheduledTaskBudgetFailureCode}
   * @memberof ScheduledTaskBudgetFailureDto
   */
  code: ScheduledTaskBudgetFailureCode;
}

/**
 *
 * @export
 * @interface ScheduledTaskBudgetItemDto
 */
export interface ScheduledTaskBudgetItemDto {
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskBudgetItemDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskBudgetItemDto
   */
  displayName: string;
  /**
   * The task's explicit budget, or `null` when it follows the Scheduled tasks default.
   * @type {string}
   * @memberof ScheduledTaskBudgetItemDto
   */
  budget: string | null;
}
/**
 *
 * @export
 * @interface ScheduledTaskBudgetListDto
 */
export interface ScheduledTaskBudgetListDto {
  /**
   *
   * @type {Array<ScheduledTaskBudgetItemDto>}
   * @memberof ScheduledTaskBudgetListDto
   */
  tasks: Array<ScheduledTaskBudgetItemDto>;
}
/**
 *
 * @export
 * @interface ScheduledTaskDialDto
 */
export interface ScheduledTaskDialDto {
  /**
   * Budget the task runs are paid from. `null` makes the task follow the Scheduled tasks default; a budget id pins the task to a budget, which in a request body must be one the caller holds. Required whenever `dial` is present.
   * @type {string}
   * @memberof ScheduledTaskDialDto
   */
  budget: string | null;
}
/**
 *
 * @export
 * @interface ScheduledTaskDto
 */
export interface ScheduledTaskDto {
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskDto
   */
  displayName: string;
  /**
   *
   * @type {ScheduleTriggerDto}
   * @memberof ScheduledTaskDto
   */
  trigger: ScheduleTriggerDto;
  /**
   * IANA time zone the trigger is evaluated in. Always present on responses (UTC for tasks saved without one); declared optional so existing clients and fixtures stay valid.
   * @type {string}
   * @memberof ScheduledTaskDto
   */
  timezone?: string;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskDto
   */
  nextRunTime?: string;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskDto
   */
  createdAt?: string;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskDto
   */
  updatedAt?: string;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskDto
   */
  triggerType?: ScheduledTaskDtoTriggerTypeEnum;
  /**
   *
   * @type {boolean}
   * @memberof ScheduledTaskDto
   */
  isActive?: boolean;
  /**
   * True when the schedule can no longer produce a future run: either a one-time (date-trigger) schedule whose newest run terminated with Success or Error, or a recurring schedule whose cron activity window has closed with no upcoming run. Undefined when the run-history check failed; computed by ScheduledTasksService, not by fromUpstreamSchedule (which cannot see runs).
   * @type {boolean}
   * @memberof ScheduledTaskDto
   */
  isCompleted?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof ScheduledTaskDto
   */
  isDeleted?: boolean;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskDto
   */
  serviceId?: string;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskDto
   */
  createdBy?: string;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskDto
   */
  description?: string;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskDto
   */
  model?: string;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskDto
   */
  prompt?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof ScheduledTaskDto
   */
  skillUrls?: Array<string>;
  /**
   * The task's schedule properties: `dial.budget` is the task's explicit budget, or `null` when it follows the Scheduled tasks default. Absent on list items, which carry no stored properties.
   * @type {ScheduledTaskPropertiesDto}
   * @memberof ScheduledTaskDto
   */
  properties?: ScheduledTaskPropertiesDto;
  /**
   * Set to true only on an update response when the task was paused before the update and the BFF could not pause it again, so it is active.
   * @type {boolean}
   * @memberof ScheduledTaskDto
   */
  repauseFailed?: boolean;
}

/**
 * @export
 */
export const ScheduledTaskDtoTriggerTypeEnum = {
  Cron: 'cron',
  Date: 'date',
} as const;
export type ScheduledTaskDtoTriggerTypeEnum =
  (typeof ScheduledTaskDtoTriggerTypeEnum)[keyof typeof ScheduledTaskDtoTriggerTypeEnum];

/**
 *
 * @export
 */
export const ScheduledTaskErrorCode = {
  ScheduledTaskSkillUnsupported: 'scheduledTaskSkillUnsupported',
  ScheduledTaskInstructionsOrSkillRequired:
    'scheduledTaskInstructionsOrSkillRequired',
  ScheduledTaskDeploymentUnavailable: 'scheduledTaskDeploymentUnavailable',
  ScheduledTaskAdminConsentRequired: 'scheduledTaskAdminConsentRequired',
  BudgetNotHeld: 'budgetNotHeld',
} as const;
export type ScheduledTaskErrorCode =
  (typeof ScheduledTaskErrorCode)[keyof typeof ScheduledTaskErrorCode];

/**
 *
 * @export
 * @interface ScheduledTaskPropertiesBodyDto
 */
export interface ScheduledTaskPropertiesBodyDto {
  /**
   * DIAL settings of the task (`properties.dial` of the schedule). Present, it sets the budget; omitted, a new task follows the Scheduled tasks default and an updated task keeps its budget.
   * @type {ScheduledTaskDialDto}
   * @memberof ScheduledTaskPropertiesBodyDto
   */
  dial?: ScheduledTaskDialDto;
}
/**
 *
 * @export
 * @interface ScheduledTaskPropertiesDto
 */
export interface ScheduledTaskPropertiesDto {
  /**
   * DIAL settings of the task (`properties.dial` of the schedule).
   * @type {ScheduledTaskDialDto}
   * @memberof ScheduledTaskPropertiesDto
   */
  dial: ScheduledTaskDialDto;
}
/**
 *
 * @export
 * @interface ScheduledTaskRunDto
 */
export interface ScheduledTaskRunDto {
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskRunDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskRunDto
   */
  status: ScheduledTaskRunDtoStatusEnum;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskRunDto
   */
  startTime: string;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskRunDto
   */
  endTime?: string | null;
  /**
   *
   * @type {number}
   * @memberof ScheduledTaskRunDto
   */
  durationSeconds?: number;
  /**
   * Conversation resource url of the run, each path segment percent-encoded once (the form of a conversation list id).
   * @type {string}
   * @memberof ScheduledTaskRunDto
   */
  conversationId?: string;
  /**
   * Failure stage reported by DIAL Scheduler. Only a string result.stage is exposed.
   * @type {string}
   * @memberof ScheduledTaskRunDto
   */
  resultStage?: string;
  /**
   * Failure details reported by DIAL Scheduler (result.error_text) for a failed run. Only a non-blank string is exposed; the rest of the upstream result is not.
   * @type {string}
   * @memberof ScheduledTaskRunDto
   */
  errorText?: string;
}

/**
 * @export
 */
export const ScheduledTaskRunDtoStatusEnum = {
  Success: 'Success',
  Error: 'Error',
  InProgress: 'InProgress',
  Missed: 'Missed',
} as const;
export type ScheduledTaskRunDtoStatusEnum =
  (typeof ScheduledTaskRunDtoStatusEnum)[keyof typeof ScheduledTaskRunDtoStatusEnum];

/**
 *
 * @export
 * @interface ScheduledTaskValidationErrorDto
 */
export interface ScheduledTaskValidationErrorDto {
  /**
   *
   * @type {number}
   * @memberof ScheduledTaskValidationErrorDto
   */
  statusCode: number;
  /**
   *
   * @type {ScheduledTaskValidationErrorDtoMessage}
   * @memberof ScheduledTaskValidationErrorDto
   */
  message: ScheduledTaskValidationErrorDtoMessage;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskValidationErrorDto
   */
  error: string;
  /**
   *
   * @type {ScheduledTaskErrorCode}
   * @memberof ScheduledTaskValidationErrorDto
   */
  code?: ScheduledTaskErrorCode;
  /**
   *
   * @type {string}
   * @memberof ScheduledTaskValidationErrorDto
   */
  field?: string;
  /**
   * DIAL Scheduler's own error reason, trimmed and capped at 1000 characters. Never present for 401/403/404.
   * @type {string}
   * @memberof ScheduledTaskValidationErrorDto
   */
  upstreamMessage?: string;
  /**
   * DIAL Scheduler's own error code (matches ^[A-Za-z0-9_.:-]{1,128}$). Never present for 401/403/404.
   * @type {string}
   * @memberof ScheduledTaskValidationErrorDto
   */
  upstreamCode?: string;
}

/**
 * @type ScheduledTaskValidationErrorDtoMessage
 *
 * @export
 */
export type ScheduledTaskValidationErrorDtoMessage = Array<string> | string;
/**
 *
 * @export
 * @interface SchedulerConfigDto
 */
export interface SchedulerConfigDto {
  /**
   * Scheduled tasks default: the budget DIAL Scheduler charges a task that follows Default. Missing means the DIAL Core default. May name a budget the user no longer holds.
   * @type {string}
   * @memberof SchedulerConfigDto
   */
  budget?: string;
}

/**
 * Consent state of the DIAL_NATIVE scheduler external service: 'signed_out' when the administrator's application consent is missing or revoked, 'signed_in' when it is in place, and 'unknown' when the consent read itself failed (the offline-credentials status is still valid).
 * @export
 */
export const SchedulerServiceConsentStatus = {
  SignedIn: 'signed_in',
  SignedOut: 'signed_out',
  Unknown: 'unknown',
} as const;
export type SchedulerServiceConsentStatus =
  (typeof SchedulerServiceConsentStatus)[keyof typeof SchedulerServiceConsentStatus];

/**
 *
 * @export
 * @interface SendCompletionDto
 */
export interface SendCompletionDto {
  /**
   * Client-generated UUID identifying this generation attempt.
   * @type {string}
   * @memberof SendCompletionDto
   */
  generationId: string;
  /**
   * Plain conversation path (not percent-encoded), {deploymentId}__{name}__{uuid}. May contain slashes.
   * @type {string}
   * @memberof SendCompletionDto
   */
  path: string;
  /**
   * DIAL Core deployment name to use for completion
   * @type {string}
   * @memberof SendCompletionDto
   */
  model: string;
  /**
   * How the message should be inserted into history. append = new user+assistant turn; continue_last_user = conversation already ends with a user message; regenerate = replace assistant at messageIndex; edit = replace user message at messageIndex.
   * @type {string}
   * @memberof SendCompletionDto
   */
  mode: SendCompletionDtoModeEnum;
  /**
   * The new user message to send. May be empty when custom_content carries attachments, form_value, or configuration_value.
   * @type {string}
   * @memberof SendCompletionDto
   */
  message?: string;
  /**
   * Zero-based message index for regenerate and edit modes. Ignored for append/continue_last_user.
   * @type {number}
   * @memberof SendCompletionDto
   */
  messageIndex?: number;
  /**
   * Extra DIAL payload attached to the user message
   * @type {MessageCustomContentDto}
   * @memberof SendCompletionDto
   */
  customContent?: MessageCustomContentDto;
  /**
   * Active DIAL Core client-channel id (from `POST /v1/client-channel/subscribe`), forwarded to DIAL Core so a mid-completion `toolset/signin` event can be correlated to this request. Omitted when no channel is active yet.
   * @type {string}
   * @memberof SendCompletionDto
   */
  clientChannelId?: string;
}

/**
 * @export
 */
export const SendCompletionDtoModeEnum = {
  Append: 'append',
  ContinueLastUser: 'continue_last_user',
  Regenerate: 'regenerate',
  Edit: 'edit',
} as const;
export type SendCompletionDtoModeEnum =
  (typeof SendCompletionDtoModeEnum)[keyof typeof SendCompletionDtoModeEnum];

/**
 *
 * @export
 * @interface ShareDependenciesDto
 */
export interface ShareDependenciesDto {
  /**
   * `false` when the dependencies of an application could not be fully read, so the lists may be incomplete.
   * @type {boolean}
   * @memberof ShareDependenciesDto
   */
  isComplete: boolean;
  /**
   * Dependencies in the bucket that owns the item (for a normal share, the sharer’s own) that the invitation covers, in the order they were found.
   * @type {Array<ResourceDependencyDto>}
   * @memberof ShareDependenciesDto
   */
  shared: Array<ResourceDependencyDto>;
  /**
   * Dependencies that were not sent to DIAL Core, each with the reason.
   * @type {Array<ShareNotSharedDependencyDto>}
   * @memberof ShareDependenciesDto
   */
  notShared: Array<ShareNotSharedDependencyDto>;
  /**
   * `true` when `shared` holds an application whose own dependencies were not read, so they are not granted: every application of an application share, a second-level application of a conversation share.
   * @type {boolean}
   * @memberof ShareDependenciesDto
   */
  hasUnexpandedApplications?: boolean;
}

/**
 * `shareDependencyNotFound`: an application the shared item uses no longer exists. `shareDependencyRejected`: DIAL Core refused to share an application the shared item uses, for example because its schema names a file outside the sharer’s bucket. `shareApplicationFileRejected`: DIAL Core refused to share the application itself because its schema names a file that is public or belongs to another user.
 * @export
 */
export const ShareDependencyErrorCode = {
  ShareDependencyNotFound: 'shareDependencyNotFound',
  ShareDependencyRejected: 'shareDependencyRejected',
  ShareApplicationFileRejected: 'shareApplicationFileRejected',
} as const;
export type ShareDependencyErrorCode =
  (typeof ShareDependencyErrorCode)[keyof typeof ShareDependencyErrorCode];

/**
 *
 * @export
 * @interface ShareDependencyErrorDto
 */
export interface ShareDependencyErrorDto {
  /**
   *
   * @type {number}
   * @memberof ShareDependencyErrorDto
   */
  statusCode: number;
  /**
   *
   * @type {string}
   * @memberof ShareDependencyErrorDto
   */
  error: string;
  /**
   *
   * @type {string}
   * @memberof ShareDependencyErrorDto
   */
  message: string;
  /**
   * `shareDependencyNotFound`: an application the shared item uses no longer exists. `shareDependencyRejected`: DIAL Core refused to share an application the shared item uses, for example because its schema names a file outside the sharer’s bucket. `shareApplicationFileRejected`: DIAL Core refused to share the application itself because its schema names a file that is public or belongs to another user.
   * @type {ShareDependencyErrorCode}
   * @memberof ShareDependencyErrorDto
   */
  code: ShareDependencyErrorCode;
  /**
   * DIAL Core resource url of the application the code is about: a dependency application, or the shared application for `shareApplicationFileRejected`.
   * @type {string}
   * @memberof ShareDependencyErrorDto
   */
  resourceUrl?: string;
}

/**
 * Why DIAL Core refused the invitation. `shareInvitationNotFound`: the link expired, was revoked, or never existed. `shareInvitationAcceptedUsersLimitReached`: the shared resource has already been accepted by its maximum number of users.
 * @export
 */
export const ShareInvitationErrorCode = {
  ShareInvitationNotFound: 'shareInvitationNotFound',
  ShareInvitationAcceptedUsersLimitReached:
    'shareInvitationAcceptedUsersLimitReached',
} as const;
export type ShareInvitationErrorCode =
  (typeof ShareInvitationErrorCode)[keyof typeof ShareInvitationErrorCode];

/**
 *
 * @export
 * @interface ShareLinkResponseDto
 */
export interface ShareLinkResponseDto {
  /**
   * Absolute shareable URL for the entity.
   * @type {string}
   * @memberof ShareLinkResponseDto
   */
  url: string;
  /**
   * Days until the DIAL Core invitation expires, rounded up. Omitted when DIAL Core does not report a usable expiry.
   * @type {number}
   * @memberof ShareLinkResponseDto
   */
  expiresInDays?: number;
  /**
   * Hours until the DIAL Core invitation expires, rounded up. Lets a client describe a TTL shorter than a day, which `expiresInDays` rounds up to 1. Omitted together with `expiresInDays`.
   * @type {number}
   * @memberof ShareLinkResponseDto
   */
  expiresInHours?: number;
  /**
   * Access levels granted to holders of the share link. Edit access implies view access, so this is `[View, Edit]` rather than `[Edit]` alone.
   * @type {Array<string>}
   * @memberof ShareLinkResponseDto
   */
  access: Array<ShareLinkResponseDtoAccessEnum>;
  /**
   * What the link grants besides the item and what it does not. Present for an application or a conversation, absent for every other kind of item.
   * @type {ShareDependenciesDto}
   * @memberof ShareLinkResponseDto
   */
  dependencies?: ShareDependenciesDto;
}

/**
 * @export
 */
export const ShareLinkResponseDtoAccessEnum = {
  View: 'view',
  Edit: 'edit',
} as const;
export type ShareLinkResponseDtoAccessEnum =
  (typeof ShareLinkResponseDtoAccessEnum)[keyof typeof ShareLinkResponseDtoAccessEnum];

/**
 *
 * @export
 * @interface ShareNotSharedDependencyDto
 */
export interface ShareNotSharedDependencyDto {
  /**
   *
   * @type {ResourceDependencyDto}
   * @memberof ShareNotSharedDependencyDto
   */
  dependency: ResourceDependencyDto;
  /**
   * `notOwned`: the dependency is in another user’s bucket, so the sharer cannot grant access to it. `unavailable`: a dependency application of a conversation no longer exists or DIAL Core refuses to share it, so the link leaves it out, together with what only it refers to.
   * @type {ShareNotSharedReason}
   * @memberof ShareNotSharedDependencyDto
   */
  reason: ShareNotSharedReason;
}

/**
 * `notOwned`: the dependency is in another user’s bucket, so the sharer cannot grant access to it. `unavailable`: a dependency application of a conversation no longer exists or DIAL Core refuses to share it, so the link leaves it out, together with what only it refers to.
 * @export
 */
export const ShareNotSharedReason = {
  NotOwned: 'notOwned',
  Unavailable: 'unavailable',
} as const;
export type ShareNotSharedReason =
  (typeof ShareNotSharedReason)[keyof typeof ShareNotSharedReason];

/**
 *
 * @export
 * @interface ShareRecipientsResponseDto
 */
export interface ShareRecipientsResponseDto {
  /**
   * The resource the count belongs to, echoed from the request.
   * @type {string}
   * @memberof ShareRecipientsResponseDto
   */
  itemId: string;
  /**
   * How many users currently hold shared access to the resource. Counts accepted invitations only — an issued but unopened share link is not counted, so `0` means "nobody holds access", not "never shared".
   * @type {number}
   * @memberof ShareRecipientsResponseDto
   */
  recipientsCount: number;
}
/**
 *
 * @export
 * @interface SkillCatalogListResponseDto
 */
export interface SkillCatalogListResponseDto {
  /**
   *
   * @type {Array<SkillMetadataItemDto>}
   * @memberof SkillCatalogListResponseDto
   */
  skills: Array<SkillMetadataItemDto>;
  /**
   *
   * @type {Array<SkillMetadataItemDto>}
   * @memberof SkillCatalogListResponseDto
   */
  sharedWithMe: Array<SkillMetadataItemDto>;
  /**
   *
   * @type {Array<SkillMetadataItemDto>}
   * @memberof SkillCatalogListResponseDto
   */
  publicSkills: Array<SkillMetadataItemDto>;
}
/**
 *
 * @export
 * @interface SkillFileDeleteResponseDto
 */
export interface SkillFileDeleteResponseDto {
  /**
   * New ETag of the skill after file deletion, when DIAL Core returns one
   * @type {string}
   * @memberof SkillFileDeleteResponseDto
   */
  etag?: string;
}
/**
 *
 * @export
 * @interface SkillFileListResponseDto
 */
export interface SkillFileListResponseDto {
  /**
   * DIAL Core bucket name
   * @type {string}
   * @memberof SkillFileListResponseDto
   */
  bucket: string;
  /**
   * The listed grouping-folder path
   * @type {string}
   * @memberof SkillFileListResponseDto
   */
  path: string;
  /**
   *
   * @type {Array<SkillMetadataItemDto>}
   * @memberof SkillFileListResponseDto
   */
  items: Array<SkillMetadataItemDto>;
  /**
   * Pagination continuation token
   * @type {string}
   * @memberof SkillFileListResponseDto
   */
  nextToken?: string;
}
/**
 *
 * @export
 * @interface SkillFileUploadResponseDto
 */
export interface SkillFileUploadResponseDto {
  /**
   * New ETag of the uploaded file, when DIAL Core returns one
   * @type {string}
   * @memberof SkillFileUploadResponseDto
   */
  etag?: string;
}
/**
 *
 * @export
 * @interface SkillGroupingFolderResponseDto
 */
export interface SkillGroupingFolderResponseDto {
  /**
   * ETag of the created grouping folder, when DIAL Core returns one
   * @type {string}
   * @memberof SkillGroupingFolderResponseDto
   */
  etag?: string;
}
/**
 *
 * @export
 * @interface SkillImportResponseDto
 */
export interface SkillImportResponseDto {
  /**
   * The created skill's name, derived from its manifest
   * @type {string}
   * @memberof SkillImportResponseDto
   */
  name: string;
  /**
   * The created skill's destination path within the bucket
   * @type {string}
   * @memberof SkillImportResponseDto
   */
  path: string;
  /**
   * The created skill's DIAL Core resource URL
   * @type {string}
   * @memberof SkillImportResponseDto
   */
  url: string;
  /**
   * New ETag of the created skill, when DIAL Core returns one
   * @type {string}
   * @memberof SkillImportResponseDto
   */
  etag?: string;
}
/**
 *
 * @export
 * @interface SkillListResponseDto
 */
export interface SkillListResponseDto {
  /**
   * DIAL Core bucket name
   * @type {string}
   * @memberof SkillListResponseDto
   */
  bucket: string;
  /**
   * The listed grouping-folder path
   * @type {string}
   * @memberof SkillListResponseDto
   */
  path: string;
  /**
   *
   * @type {Array<SkillMetadataItemDto>}
   * @memberof SkillListResponseDto
   */
  items: Array<SkillMetadataItemDto>;
  /**
   * Pagination continuation token
   * @type {string}
   * @memberof SkillListResponseDto
   */
  nextToken?: string;
}
/**
 *
 * @export
 * @interface SkillMetadataItemDto
 */
export interface SkillMetadataItemDto {
  /**
   * Resource name (last path segment)
   * @type {string}
   * @memberof SkillMetadataItemDto
   */
  name: string;
  /**
   * Relative path within the bucket
   * @type {string}
   * @memberof SkillMetadataItemDto
   */
  path: string;
  /**
   * Full DIAL Core resource URL (skills/{bucket}/{path})
   * @type {string}
   * @memberof SkillMetadataItemDto
   */
  url: string;
  /**
   * DIAL Core bucket name
   * @type {string}
   * @memberof SkillMetadataItemDto
   */
  bucket: string;
  /**
   *
   * @type {string}
   * @memberof SkillMetadataItemDto
   */
  nodeType: SkillMetadataItemDtoNodeTypeEnum;
  /**
   * Parent grouping-folder path
   * @type {string}
   * @memberof SkillMetadataItemDto
   */
  parentPath?: string;
  /**
   * READ/WRITE/SHARE permissions on this resource
   * @type {Array<string>}
   * @memberof SkillMetadataItemDto
   */
  permissions?: Array<string>;
  /**
   * Resource version ETag (item only)
   * @type {string}
   * @memberof SkillMetadataItemDto
   */
  etag?: string;
  /**
   * Author (item only)
   * @type {string}
   * @memberof SkillMetadataItemDto
   */
  author?: string;
  /**
   * Unix timestamp ms (item only)
   * @type {number}
   * @memberof SkillMetadataItemDto
   */
  createdAt?: number;
  /**
   * Unix timestamp ms (item only)
   * @type {number}
   * @memberof SkillMetadataItemDto
   */
  updatedAt?: number;
  /**
   * Manifest-derived description (item only, Core attributes.description)
   * @type {string}
   * @memberof SkillMetadataItemDto
   */
  description?: string;
  /**
   * Whether the skill belongs to the requestor
   * @type {boolean}
   * @memberof SkillMetadataItemDto
   */
  isMy?: boolean;
  /**
   * Whether the requestor may update the skill. Organisation skills are always read-only.
   * @type {boolean}
   * @memberof SkillMetadataItemDto
   */
  canEdit?: boolean;
  /**
   * Whether another user shared the skill with the requestor
   * @type {boolean}
   * @memberof SkillMetadataItemDto
   */
  sharedWithMe?: boolean;
}

/**
 * @export
 */
export const SkillMetadataItemDtoNodeTypeEnum = {
  Folder: 'folder',
  Item: 'item',
} as const;
export type SkillMetadataItemDtoNodeTypeEnum =
  (typeof SkillMetadataItemDtoNodeTypeEnum)[keyof typeof SkillMetadataItemDtoNodeTypeEnum];

/**
 *
 * @export
 * @interface SkillOperationResultDto
 */
export interface SkillOperationResultDto {
  /**
   * Always true on success
   * @type {boolean}
   * @memberof SkillOperationResultDto
   */
  success?: boolean;
}
/**
 *
 * @export
 * @interface SkillUploadResponseDto
 */
export interface SkillUploadResponseDto {
  /**
   * New aggregate ETag of the uploaded skill, when DIAL Core returns one
   * @type {string}
   * @memberof SkillUploadResponseDto
   */
  etag?: string;
}
/**
 *
 * @export
 * @interface SkillsConfigDto
 */
export interface SkillsConfigDto {
  /**
   * Favorited skill resource URLs.
   * @type {Array<string>}
   * @memberof SkillsConfigDto
   */
  installed: Array<string>;
}

/**
 * DIAL Core's spendingLimits.mode as the operator declares it (DIAL Core does not report it). Sourced from SPENDING_LIMITS_MODE or managed config; off by default. off: Settings → Usage shows no budgets and presents the role cost limit as today. shadow: budgets are shown as not yet enforced, and the role cost limit still decides. enforce: Settings → Usage shows only the budgets, and the role cost limit is withheld from the usage banner and dial. The client falls back to off when the usage response carries no costObject.
 * @export
 */
export const SpendingLimitsMode = {
  Off: 'off',
  Shadow: 'shadow',
  Enforce: 'enforce',
} as const;
export type SpendingLimitsMode =
  (typeof SpendingLimitsMode)[keyof typeof SpendingLimitsMode];

/**
 *
 * @export
 * @interface StageAttachmentDto
 */
export interface StageAttachmentDto {
  /**
   * Zero-based position in the list
   * @type {number}
   * @memberof StageAttachmentDto
   */
  index?: number;
  /**
   * Display name of the attachment
   * @type {string}
   * @memberof StageAttachmentDto
   */
  title?: string;
  /**
   * Inline base-64 encoded content
   * @type {string}
   * @memberof StageAttachmentDto
   */
  data?: string;
}
/**
 *
 * @export
 * @interface StageDto
 */
export interface StageDto {
  /**
   * Zero-based position in the list
   * @type {number}
   * @memberof StageDto
   */
  index?: number;
  /**
   * Stage title. `null` on the chunk that opens the stage, before the name streams in
   * @type {string}
   * @memberof StageDto
   */
  name?: string;
  /**
   * Stage text content
   * @type {string}
   * @memberof StageDto
   */
  content?: string;
  /**
   * Terminal state of the stage. Absent or `null` while the stage is still running
   * @type {string}
   * @memberof StageDto
   */
  status?: StageDtoStatusEnum | null;
  /**
   * Short source/category label shown beside the stage name (e.g. `MCP`)
   * @type {string}
   * @memberof StageDto
   */
  tag?: string;
  /**
   * Files produced or referenced by this stage
   * @type {Array<StageAttachmentDto>}
   * @memberof StageDto
   */
  attachments?: Array<StageAttachmentDto>;
  /**
   * Index of the parent stage. In a streaming delta it is the parent's streaming `index` and is sent only on the chunk that opens the child; in a complete array without `index` values it is the parent's array position. Absent for a top-level stage
   * @type {number}
   * @memberof StageDto
   */
  parentStageIndex?: number;
}

/**
 * @export
 */
export const StageDtoStatusEnum = {
  Completed: 'completed',
  Failed: 'failed',
} as const;
export type StageDtoStatusEnum =
  (typeof StageDtoStatusEnum)[keyof typeof StageDtoStatusEnum];

/**
 *
 * @export
 * @interface StopCompletionDto
 */
export interface StopCompletionDto {
  /**
   * Generation ID that was returned by the active stream.
   * @type {string}
   * @memberof StopCompletionDto
   */
  generationId: string;
  /**
   * Plain conversation path (not percent-encoded) of the active generation.
   * @type {string}
   * @memberof StopCompletionDto
   */
  path: string;
  /**
   * Answer text the client has shown so far. Saved as the stopped answer of a background generation, whose text the backend never assembles; ignored for every other generation, whose answer the backend already holds.
   * @type {string}
   * @memberof StopCompletionDto
   */
  content?: string;
}
/**
 *
 * @export
 * @interface StreamConversationTitlesBodyDto
 */
export interface StreamConversationTitlesBodyDto {
  /**
   * Full DIAL Core conversation resource URLs, at most 500 and 262144 bytes as a serialized JSON array. Duplicate IDs produce one outcome; visible conversations should come first, because IDs are admitted in order.
   * @type {Array<string>}
   * @memberof StreamConversationTitlesBodyDto
   */
  ids: Array<string>;
}

/**
 * Server-owned rewriting purpose
 * @export
 */
export const TextRefinementPurpose = {
  SkillDescription: 'skill-description',
  SkillInstructions: 'skill-instructions',
  ScheduledTaskDescription: 'scheduled-task-description',
  ScheduledTaskInstructions: 'scheduled-task-instructions',
  ApplicationDescription: 'application-description',
  ApplicationName: 'application-name',
  ToolsetDescription: 'toolset-description',
  PromptDescription: 'prompt-description',
  PromptInstructions: 'prompt-instructions',
  ProjectDescription: 'project-description',
  ProjectInstructions: 'project-instructions',
} as const;
export type TextRefinementPurpose =
  (typeof TextRefinementPurpose)[keyof typeof TextRefinementPurpose];

/**
 * Media type the asset is served with.
 * @export
 */
export const ThemeAssetMediaType = {
  ImageSvgxml: 'image/svg+xml',
  ImagePng: 'image/png',
} as const;
export type ThemeAssetMediaType =
  (typeof ThemeAssetMediaType)[keyof typeof ThemeAssetMediaType];

/**
 *
 * @export
 * @interface ThemeCatalogAssetDto
 */
export interface ThemeCatalogAssetDto {
  /**
   * Media type the asset is served with.
   * @type {ThemeAssetMediaType}
   * @memberof ThemeCatalogAssetDto
   */
  mediaType: ThemeAssetMediaType;
  /**
   * Exact byte length of the asset.
   * @type {number}
   * @memberof ThemeCatalogAssetDto
   */
  bytes: number;
  /**
   * Lowercase hex SHA-256 of the asset bytes.
   * @type {string}
   * @memberof ThemeCatalogAssetDto
   */
  sha256: string;
}

/**
 *
 * @export
 * @interface ThemeCatalogBrandingDto
 */
export interface ThemeCatalogBrandingDto {
  /**
   * Asset ID of the header logo for this theme.
   * @type {string}
   * @memberof ThemeCatalogBrandingDto
   */
  logoAssetId?: string;
  /**
   * Asset ID of the favicon for this theme.
   * @type {string}
   * @memberof ThemeCatalogBrandingDto
   */
  faviconAssetId?: string;
  /**
   * Asset ID of the empty-chat welcome icon for this theme.
   * @type {string}
   * @memberof ThemeCatalogBrandingDto
   */
  welcomeIconAssetId?: string;
}
/**
 *
 * @export
 * @interface ThemeCatalogDto
 */
export interface ThemeCatalogDto {
  /**
   * Catalog schema version. Absent: a legacy catalog.
   * @type {number}
   * @memberof ThemeCatalogDto
   */
  schemaVersion?: number;
  /**
   * Catalog revision published by the themes host.
   * @type {string}
   * @memberof ThemeCatalogDto
   */
  revision?: string;
  /**
   * Theme a user who has never chosen gets. Always names a served theme.
   * @type {string}
   * @memberof ThemeCatalogDto
   */
  defaultThemeId?: string;
  /**
   * Themes the System option follows. Both name served themes and differ.
   * @type {ThemeCatalogSystemThemeIdsDto}
   * @memberof ThemeCatalogDto
   */
  systemThemeIds?: ThemeCatalogSystemThemeIdsDto;
  /**
   * Registered branding assets keyed by asset ID. Upstream paths are not exposed.
   * @type {{ [key: string]: ThemeCatalogAssetDto; }}
   * @memberof ThemeCatalogDto
   */
  assets?: { [key: string]: ThemeCatalogAssetDto };
  /**
   * Every valid configured theme, in configuration order.
   * @type {Array<ThemeCatalogThemeDto>}
   * @memberof ThemeCatalogDto
   */
  themes: Array<ThemeCatalogThemeDto>;
  /**
   * Global images shared by every theme.
   * @type {ThemeCatalogImagesDto}
   * @memberof ThemeCatalogDto
   */
  images: ThemeCatalogImagesDto;
}
/**
 *
 * @export
 * @interface ThemeCatalogImagesDto
 */
export interface ThemeCatalogImagesDto {
  /**
   * Logo file name for light themes. From `chat-logo-light`.
   * @type {string}
   * @memberof ThemeCatalogImagesDto
   */
  chatLogoLight?: string;
  /**
   * Logo file name for the dark theme. From `chat-logo-dark`.
   * @type {string}
   * @memberof ThemeCatalogImagesDto
   */
  chatLogoDark?: string;
  /**
   * Favicon file name. From `chat-favicon`.
   * @type {string}
   * @memberof ThemeCatalogImagesDto
   */
  chatFavicon?: string;
  /**
   * Icon file name shown above the greeting on the empty-chat screen. From `chat-welcome-icon`.
   * @type {string}
   * @memberof ThemeCatalogImagesDto
   */
  chatWelcomeIcon?: string;
  /**
   * Fallback add-on icon file name. From `default-addon`.
   * @type {string}
   * @memberof ThemeCatalogImagesDto
   */
  defaultAddon?: string;
  /**
   * Fallback model icon file name. From `default-model`.
   * @type {string}
   * @memberof ThemeCatalogImagesDto
   */
  defaultModel?: string;
  /**
   * Legacy favicon file name. From `favicon`.
   * @type {string}
   * @memberof ThemeCatalogImagesDto
   */
  favicon?: string;
}
/**
 *
 * @export
 * @interface ThemeCatalogPackRefDto
 */
export interface ThemeCatalogPackRefDto {
  /**
   * Pack ID, lowercase kebab-case.
   * @type {string}
   * @memberof ThemeCatalogPackRefDto
   */
  packId: string;
  /**
   * Pack version, strict semver.
   * @type {string}
   * @memberof ThemeCatalogPackRefDto
   */
  version: string;
}
/**
 *
 * @export
 * @interface ThemeCatalogSystemThemeIdsDto
 */
export interface ThemeCatalogSystemThemeIdsDto {
  /**
   * Theme ID used while the OS prefers a light scheme.
   * @type {string}
   * @memberof ThemeCatalogSystemThemeIdsDto
   */
  light: string;
  /**
   * Theme ID used while the OS prefers a dark scheme.
   * @type {string}
   * @memberof ThemeCatalogSystemThemeIdsDto
   */
  dark: string;
}
/**
 *
 * @export
 * @interface ThemeCatalogThemeDto
 */
export interface ThemeCatalogThemeDto {
  /**
   * Unique theme ID. Duplicates are dropped; the first wins.
   * @type {string}
   * @memberof ThemeCatalogThemeDto
   */
  id: string;
  /**
   * Human-readable theme name shown in the theme picker.
   * @type {string}
   * @memberof ThemeCatalogThemeDto
   */
  displayName: string;
  /**
   * CSS custom-property values keyed by token name (without the `--` prefix). Token names are not camel-cased.
   * @type {{ [key: string]: string; }}
   * @memberof ThemeCatalogThemeDto
   */
  colors: { [key: string]: string };
  /**
   * Theme logo file name, usable with GET /api/themes/icon. From the legacy `app-logo` key.
   * @type {string}
   * @memberof ThemeCatalogThemeDto
   */
  appLogo?: string;
  /**
   * Whether the theme paints light or dark surfaces. Absent: the client infers it.
   * @type {ThemeColorScheme}
   * @memberof ThemeCatalogThemeDto
   */
  colorScheme?: ThemeColorScheme;
  /**
   * Theme-specific branding. Only references to registered assets are kept.
   * @type {ThemeCatalogBrandingDto}
   * @memberof ThemeCatalogThemeDto
   */
  branding?: ThemeCatalogBrandingDto;
  /**
   * Preferred celebration pack per event ID. Shape-checked only; the client uses a binding only when the celebration index lists it.
   * @type {{ [key: string]: ThemeCatalogPackRefDto; }}
   * @memberof ThemeCatalogThemeDto
   */
  celebrationPacks?: { [key: string]: ThemeCatalogPackRefDto };
}

/**
 * Whether the theme paints light or dark surfaces. Absent: the client infers it.
 * @export
 */
export const ThemeColorScheme = {
  Light: 'light',
  Dark: 'dark',
} as const;
export type ThemeColorScheme =
  (typeof ThemeColorScheme)[keyof typeof ThemeColorScheme];

/**
 *
 * @export
 * @interface ThemeConfigResponseDto
 */
export interface ThemeConfigResponseDto {
  /**
   *
   * @type {Array<ThemeDto>}
   * @memberof ThemeConfigResponseDto
   */
  themes: Array<ThemeDto>;
  /**
   *
   * @type {ThemeImagesDto}
   * @memberof ThemeConfigResponseDto
   */
  images: ThemeImagesDto;
}
/**
 *
 * @export
 * @interface ThemeDto
 */
export interface ThemeDto {
  /**
   *
   * @type {string}
   * @memberof ThemeDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof ThemeDto
   */
  displayName: string;
  /**
   *
   * @type {{ [key: string]: string; }}
   * @memberof ThemeDto
   */
  colors: { [key: string]: string };
  /**
   *
   * @type {string}
   * @memberof ThemeDto
   */
  appLogo: string;
}
/**
 *
 * @export
 * @interface ThemeImagesDto
 */
export interface ThemeImagesDto {
  /**
   *
   * @type {string}
   * @memberof ThemeImagesDto
   */
  defaultAddon: string;
  /**
   *
   * @type {string}
   * @memberof ThemeImagesDto
   */
  defaultModel: string;
  /**
   *
   * @type {string}
   * @memberof ThemeImagesDto
   */
  favicon: string;
  /**
   *
   * @type {string}
   * @memberof ThemeImagesDto
   */
  chatLogoLight?: string;
  /**
   *
   * @type {string}
   * @memberof ThemeImagesDto
   */
  chatLogoDark?: string;
  /**
   *
   * @type {string}
   * @memberof ThemeImagesDto
   */
  chatFavicon?: string;
}
/**
 *
 * @export
 * @interface ToolsetAuthResultDto
 */
export interface ToolsetAuthResultDto {
  /**
   *
   * @type {boolean}
   * @memberof ToolsetAuthResultDto
   */
  success: boolean;
}
/**
 *
 * @export
 * @interface ToolsetAuthSettingsBodyDto
 */
export interface ToolsetAuthSettingsBodyDto {
  /**
   *
   * @type {string}
   * @memberof ToolsetAuthSettingsBodyDto
   */
  authenticationType: ToolsetAuthSettingsBodyDtoAuthenticationTypeEnum;
  /**
   *
   * @type {string}
   * @memberof ToolsetAuthSettingsBodyDto
   */
  apiKeyHeader?: string;
  /**
   *
   * @type {string}
   * @memberof ToolsetAuthSettingsBodyDto
   */
  clientId?: string;
  /**
   *
   * @type {string}
   * @memberof ToolsetAuthSettingsBodyDto
   */
  clientSecret?: string;
  /**
   *
   * @type {string}
   * @memberof ToolsetAuthSettingsBodyDto
   */
  authorizationEndpoint?: string;
  /**
   *
   * @type {string}
   * @memberof ToolsetAuthSettingsBodyDto
   */
  tokenEndpoint?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof ToolsetAuthSettingsBodyDto
   */
  scopesSupported?: Array<string>;
  /**
   *
   * @type {string}
   * @memberof ToolsetAuthSettingsBodyDto
   */
  redirectUri?: string;
  /**
   *
   * @type {string}
   * @memberof ToolsetAuthSettingsBodyDto
   */
  codeChallengeMethod?: string;
  /**
   *
   * @type {string}
   * @memberof ToolsetAuthSettingsBodyDto
   */
  codeChallenge?: string;
  /**
   * OAUTH with a static client: the RFC 8707 resource indicator DIAL Core sends on the token exchange. Omitted keeps the stored value, an empty string clears it. DIAL Core rejects it for a dynamically registered client.
   * @type {string}
   * @memberof ToolsetAuthSettingsBodyDto
   */
  resource?: string;
}

/**
 * @export
 */
export const ToolsetAuthSettingsBodyDtoAuthenticationTypeEnum = {
  None: 'NONE',
  ApiKey: 'API_KEY',
  Oauth: 'OAUTH',
} as const;
export type ToolsetAuthSettingsBodyDtoAuthenticationTypeEnum =
  (typeof ToolsetAuthSettingsBodyDtoAuthenticationTypeEnum)[keyof typeof ToolsetAuthSettingsBodyDtoAuthenticationTypeEnum];

/**
 *
 * @export
 * @interface ToolsetAuthSettingsDto
 */
export interface ToolsetAuthSettingsDto {
  /**
   * Type of authentication
   * @type {string}
   * @memberof ToolsetAuthSettingsDto
   */
  authenticationType?: ToolsetAuthSettingsDtoAuthenticationTypeEnum;
  /**
   * Whether DIAL Core dynamically registered the OAuth client instead of using user-provided client configuration
   * @type {boolean}
   * @memberof ToolsetAuthSettingsDto
   */
  dynamicallyRegistered?: boolean;
  /**
   * Whether the toolset has global (shared) credentials signed in
   * @type {string}
   * @memberof ToolsetAuthSettingsDto
   */
  globalAuthStatus?: ToolsetAuthSettingsDtoGlobalAuthStatusEnum;
  /**
   * Whether the toolset has app-level credentials signed in
   * @type {string}
   * @memberof ToolsetAuthSettingsDto
   */
  appLevelAuthStatus?: ToolsetAuthSettingsDtoAppLevelAuthStatusEnum;
  /**
   * Whether the current user has user-level credentials signed in
   * @type {string}
   * @memberof ToolsetAuthSettingsDto
   */
  userLevelAuthStatus?: ToolsetAuthSettingsDtoUserLevelAuthStatusEnum;
  /**
   * OAuth scopes supported by this toolset
   * @type {Array<string>}
   * @memberof ToolsetAuthSettingsDto
   */
  scopesSupported?: Array<string>;
  /**
   * (OAuth only) Authorization endpoint
   * @type {string}
   * @memberof ToolsetAuthSettingsDto
   */
  authorizationEndpoint?: string;
  /**
   * (OAuth only) Token endpoint
   * @type {string}
   * @memberof ToolsetAuthSettingsDto
   */
  tokenEndpoint?: string;
  /**
   * (API key only) Header name the API key is sent in
   * @type {string}
   * @memberof ToolsetAuthSettingsDto
   */
  apiKeyHeader?: string;
  /**
   * (OAuth only) Public OAuth client id — not a secret
   * @type {string}
   * @memberof ToolsetAuthSettingsDto
   */
  clientId?: string;
  /**
   * (OAuth only) Last characters of the stored OAuth client secret, as returned by DIAL Core. Never the secret itself.
   * @type {string}
   * @memberof ToolsetAuthSettingsDto
   */
  clientSecretHint?: string;
  /**
   * (OAuth only) OAuth redirect URI
   * @type {string}
   * @memberof ToolsetAuthSettingsDto
   */
  redirectUri?: string;
  /**
   * (OAuth only) Token endpoint authentication method
   * @type {string}
   * @memberof ToolsetAuthSettingsDto
   */
  tokenEndpointAuthMethod?: string;
  /**
   * (OAuth/PKCE only) PKCE code challenge — the challenge itself is not secret, only the verifier is
   * @type {string}
   * @memberof ToolsetAuthSettingsDto
   */
  codeChallenge?: string;
  /**
   * (OAuth/PKCE only) PKCE challenge method (e.g. S256)
   * @type {string}
   * @memberof ToolsetAuthSettingsDto
   */
  codeChallengeMethod?: string;
}

/**
 * @export
 */
export const ToolsetAuthSettingsDtoAuthenticationTypeEnum = {
  Oauth: 'OAUTH',
  ApiKey: 'API_KEY',
  None: 'NONE',
} as const;
export type ToolsetAuthSettingsDtoAuthenticationTypeEnum =
  (typeof ToolsetAuthSettingsDtoAuthenticationTypeEnum)[keyof typeof ToolsetAuthSettingsDtoAuthenticationTypeEnum];

/**
 * @export
 */
export const ToolsetAuthSettingsDtoGlobalAuthStatusEnum = {
  SignedIn: 'SIGNED_IN',
  SignedOut: 'SIGNED_OUT',
} as const;
export type ToolsetAuthSettingsDtoGlobalAuthStatusEnum =
  (typeof ToolsetAuthSettingsDtoGlobalAuthStatusEnum)[keyof typeof ToolsetAuthSettingsDtoGlobalAuthStatusEnum];

/**
 * @export
 */
export const ToolsetAuthSettingsDtoAppLevelAuthStatusEnum = {
  SignedIn: 'SIGNED_IN',
  SignedOut: 'SIGNED_OUT',
} as const;
export type ToolsetAuthSettingsDtoAppLevelAuthStatusEnum =
  (typeof ToolsetAuthSettingsDtoAppLevelAuthStatusEnum)[keyof typeof ToolsetAuthSettingsDtoAppLevelAuthStatusEnum];

/**
 * @export
 */
export const ToolsetAuthSettingsDtoUserLevelAuthStatusEnum = {
  SignedIn: 'SIGNED_IN',
  SignedOut: 'SIGNED_OUT',
} as const;
export type ToolsetAuthSettingsDtoUserLevelAuthStatusEnum =
  (typeof ToolsetAuthSettingsDtoUserLevelAuthStatusEnum)[keyof typeof ToolsetAuthSettingsDtoUserLevelAuthStatusEnum];

/**
 *
 * @export
 * @interface ToolsetBodyDto
 */
export interface ToolsetBodyDto {
  /**
   *
   * @type {string}
   * @memberof ToolsetBodyDto
   */
  name: string;
  /**
   *
   * @type {string}
   * @memberof ToolsetBodyDto
   */
  version?: string;
  /**
   *
   * @type {string}
   * @memberof ToolsetBodyDto
   */
  description?: string;
  /**
   * An absolute https?:// URL, or a DIAL file id (files/{bucket}/{path}) picked through the file manager.
   * @type {string}
   * @memberof ToolsetBodyDto
   */
  iconUrl?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof ToolsetBodyDto
   */
  topics?: Array<string>;
  /**
   *
   * @type {Array<LocaleTextEntryDto>}
   * @memberof ToolsetBodyDto
   */
  locales?: Array<LocaleTextEntryDto>;
  /**
   *
   * @type {string}
   * @memberof ToolsetBodyDto
   */
  primaryLocale?: string;
  /**
   *
   * @type {string}
   * @memberof ToolsetBodyDto
   */
  endpoint: string;
  /**
   *
   * @type {string}
   * @memberof ToolsetBodyDto
   */
  transport: ToolsetBodyDtoTransportEnum;
  /**
   *
   * @type {Array<string>}
   * @memberof ToolsetBodyDto
   */
  allowedTools?: Array<string>;
  /**
   *
   * @type {string}
   * @memberof ToolsetBodyDto
   */
  reference?: string;
  /**
   *
   * @type {ToolsetAuthSettingsBodyDto}
   * @memberof ToolsetBodyDto
   */
  authSettings: ToolsetAuthSettingsBodyDto;
}

/**
 * @export
 */
export const ToolsetBodyDtoTransportEnum = {
  Http: 'HTTP',
  Sse: 'SSE',
} as const;
export type ToolsetBodyDtoTransportEnum =
  (typeof ToolsetBodyDtoTransportEnum)[keyof typeof ToolsetBodyDtoTransportEnum];

/**
 *
 * @export
 * @interface ToolsetDetailsDto
 */
export interface ToolsetDetailsDto {
  /**
   * Transport supported by the MCP server (HTTP or SSE)
   * @type {string}
   * @memberof ToolsetDetailsDto
   */
  transport?: string;
  /**
   * Names of tools allowed for use from this toolset
   * @type {Array<string>}
   * @memberof ToolsetDetailsDto
   */
  allowedTools?: Array<string>;
  /**
   * Names of all tools supported by the underlying MCP server, regardless of whether they are allow-listed. From GET /v1/toolset/{id}/tools.
   * @type {Array<string>}
   * @memberof ToolsetDetailsDto
   */
  allToolNames?: Array<string>;
  /**
   *
   * @type {ToolsetAuthSettingsDto}
   * @memberof ToolsetDetailsDto
   */
  authSettings?: ToolsetAuthSettingsDto;
  /**
   * Owner of the deployment as reported by DIAL Core
   * @type {string}
   * @memberof ToolsetDetailsDto
   */
  owner?: string;
  /**
   *
   * @type {DeploymentFeaturesDetailsDto}
   * @memberof ToolsetDetailsDto
   */
  features?: DeploymentFeaturesDetailsDto;
  /**
   *
   * @type {ModelCatalogPropertiesDto}
   * @memberof ToolsetDetailsDto
   */
  catalogProperties?: ModelCatalogPropertiesDto;
  /**
   * Timestamp of creation time from DIAL Core (e.g. 1714768496000)
   * @type {number}
   * @memberof ToolsetDetailsDto
   */
  createdAt?: number;
}
/**
 *
 * @export
 * @interface ToolsetLoginBodyDto
 */
export interface ToolsetLoginBodyDto {
  /**
   *
   * @type {string}
   * @memberof ToolsetLoginBodyDto
   */
  url: string;
  /**
   *
   * @type {string}
   * @memberof ToolsetLoginBodyDto
   */
  credentialsLevel: ToolsetLoginBodyDtoCredentialsLevelEnum;
  /**
   *
   * @type {string}
   * @memberof ToolsetLoginBodyDto
   */
  authenticationType: ToolsetLoginBodyDtoAuthenticationTypeEnum;
  /**
   * API key value (API_KEY auth).
   * @type {string}
   * @memberof ToolsetLoginBodyDto
   */
  apiKey?: string;
  /**
   * OAuth authorization code (OAUTH auth).
   * @type {string}
   * @memberof ToolsetLoginBodyDto
   */
  code?: string;
  /**
   * OAuth redirect URI used for the code exchange.
   * @type {string}
   * @memberof ToolsetLoginBodyDto
   */
  redirectUri?: string;
  /**
   * Whether the user consents to an application using this credential while they are offline. Required for on-behalf-of use (e.g. scheduled runs).
   * @type {boolean}
   * @memberof ToolsetLoginBodyDto
   */
  offlineUsageConsent?: boolean;
}

/**
 * @export
 */
export const ToolsetLoginBodyDtoCredentialsLevelEnum = {
  Global: 'GLOBAL',
  User: 'USER',
  App: 'APP',
} as const;
export type ToolsetLoginBodyDtoCredentialsLevelEnum =
  (typeof ToolsetLoginBodyDtoCredentialsLevelEnum)[keyof typeof ToolsetLoginBodyDtoCredentialsLevelEnum];

/**
 * @export
 */
export const ToolsetLoginBodyDtoAuthenticationTypeEnum = {
  None: 'NONE',
  ApiKey: 'API_KEY',
  Oauth: 'OAUTH',
} as const;
export type ToolsetLoginBodyDtoAuthenticationTypeEnum =
  (typeof ToolsetLoginBodyDtoAuthenticationTypeEnum)[keyof typeof ToolsetLoginBodyDtoAuthenticationTypeEnum];

/**
 *
 * @export
 * @interface ToolsetLogoutBodyDto
 */
export interface ToolsetLogoutBodyDto {
  /**
   *
   * @type {string}
   * @memberof ToolsetLogoutBodyDto
   */
  url: string;
  /**
   *
   * @type {string}
   * @memberof ToolsetLogoutBodyDto
   */
  credentialsLevel: ToolsetLogoutBodyDtoCredentialsLevelEnum;
  /**
   * Authentication type used by the toolset. Optional — a caller that doesn't already have this loaded (e.g. logging out by id alone) can omit it; the server looks up the toolset's own stored authentication type instead.
   * @type {string}
   * @memberof ToolsetLogoutBodyDto
   */
  authenticationType?: ToolsetLogoutBodyDtoAuthenticationTypeEnum;
}

/**
 * @export
 */
export const ToolsetLogoutBodyDtoCredentialsLevelEnum = {
  Global: 'GLOBAL',
  User: 'USER',
  App: 'APP',
} as const;
export type ToolsetLogoutBodyDtoCredentialsLevelEnum =
  (typeof ToolsetLogoutBodyDtoCredentialsLevelEnum)[keyof typeof ToolsetLogoutBodyDtoCredentialsLevelEnum];

/**
 * @export
 */
export const ToolsetLogoutBodyDtoAuthenticationTypeEnum = {
  None: 'NONE',
  ApiKey: 'API_KEY',
  Oauth: 'OAUTH',
} as const;
export type ToolsetLogoutBodyDtoAuthenticationTypeEnum =
  (typeof ToolsetLogoutBodyDtoAuthenticationTypeEnum)[keyof typeof ToolsetLogoutBodyDtoAuthenticationTypeEnum];

/**
 *
 * @export
 * @interface ToolsetsConfigDto
 */
export interface ToolsetsConfigDto {
  /**
   * Installed toolset identifiers.
   * @type {Array<string>}
   * @memberof ToolsetsConfigDto
   */
  installed: Array<string>;
}
/**
 *
 * @export
 * @interface TranscribeAudio200Response
 */
export interface TranscribeAudio200Response {
  /**
   *
   * @type {string}
   * @memberof TranscribeAudio200Response
   */
  transcript?: string;
}
/**
 *
 * @export
 * @interface TranscribeAudioDto
 */
export interface TranscribeAudioDto {
  /**
   * DIAL storage URL of the uploaded audio file.
   * @type {string}
   * @memberof TranscribeAudioDto
   */
  audioUrl: string;
  /**
   * MIME type of the audio file (e.g. audio/webm;codecs=opus).
   * @type {string}
   * @memberof TranscribeAudioDto
   */
  mimeType: string;
}
/**
 *
 * @export
 * @interface UnpublishAccessDto
 */
export interface UnpublishAccessDto {
  /**
   * Whether the caller may request removal of this entity: true for an administrator, an approver of the folder of the copy or its publisher
   * @type {boolean}
   * @memberof UnpublishAccessDto
   */
  canUnpublish: boolean;
}
/**
 *
 * @export
 * @interface UnpublishCatalogEntityDto
 */
export interface UnpublishCatalogEntityDto {
  /**
   * Published folder to submit the removal request for, in the same plain form the publish endpoint accepts. Empty means the public root.
   * @type {string}
   * @memberof UnpublishCatalogEntityDto
   */
  folderPath: string;
  /**
   * Optional version label, echoed in the response and in DIAL Core's request name so the admin queue shows which version's publication is being reversed. When omitted, versioned resource ids recover it from their {name}__{version} suffix; unversioned Prompt and Skill resources use an empty version.
   * @type {string}
   * @memberof UnpublishCatalogEntityDto
   */
  version?: string;
}
/**
 *
 * @export
 * @interface UnpublishConversationDto
 */
export interface UnpublishConversationDto {
  /**
   * Published folder to submit the removal request for, in the same plain form the publish endpoint accepts. Empty means the public root.
   * @type {string}
   * @memberof UnpublishConversationDto
   */
  folderPath: string;
}
/**
 *
 * @export
 * @interface UnpublishConversationResultDto
 */
export interface UnpublishConversationResultDto {
  /**
   *
   * @type {string}
   * @memberof UnpublishConversationResultDto
   */
  path: string;
  /**
   *
   * @type {string}
   * @memberof UnpublishConversationResultDto
   */
  folderPath: string;
  /**
   *
   * @type {string}
   * @memberof UnpublishConversationResultDto
   */
  requestedAt: string;
  /**
   *
   * @type {string}
   * @memberof UnpublishConversationResultDto
   */
  requestedBy: string;
  /**
   * `removed` when the caller may approve and the removal was approved in the same call; `requested` when the request awaits an administrator.
   * @type {UnpublishOutcome}
   * @memberof UnpublishConversationResultDto
   */
  outcome: UnpublishOutcome;
}

/**
 * `removed` when the caller may approve and the removal was approved in the same call; `requested` when the request awaits an administrator.
 * @export
 */
export const UnpublishOutcome = {
  Requested: 'requested',
  Removed: 'removed',
} as const;
export type UnpublishOutcome =
  (typeof UnpublishOutcome)[keyof typeof UnpublishOutcome];

/**
 *
 * @export
 * @interface UnpublishResultDto
 */
export interface UnpublishResultDto {
  /**
   *
   * @type {string}
   * @memberof UnpublishResultDto
   */
  entityId: string;
  /**
   *
   * @type {string}
   * @memberof UnpublishResultDto
   */
  entityType: UnpublishResultDtoEntityTypeEnum;
  /**
   *
   * @type {string}
   * @memberof UnpublishResultDto
   */
  folderPath: string;
  /**
   * Empty for unversioned Prompt and Skill resources.
   * @type {string}
   * @memberof UnpublishResultDto
   */
  version: string;
  /**
   *
   * @type {string}
   * @memberof UnpublishResultDto
   */
  requestedAt: string;
  /**
   *
   * @type {string}
   * @memberof UnpublishResultDto
   */
  requestedBy: string;
  /**
   * `removed` when the caller may approve and the removal was approved in the same call; `requested` when the request awaits an administrator.
   * @type {UnpublishOutcome}
   * @memberof UnpublishResultDto
   */
  outcome: UnpublishOutcome;
}

/**
 * @export
 */
export const UnpublishResultDtoEntityTypeEnum = {
  Model: 'model',
  Toolset: 'toolset',
  Application: 'application',
  Prompt: 'prompt',
  Skill: 'skill',
  Project: 'project',
} as const;
export type UnpublishResultDtoEntityTypeEnum =
  (typeof UnpublishResultDtoEntityTypeEnum)[keyof typeof UnpublishResultDtoEntityTypeEnum];

/**
 *
 * @export
 * @interface UpdateApplicationBodyDto
 */
export interface UpdateApplicationBodyDto {
  /**
   *
   * @type {string}
   * @memberof UpdateApplicationBodyDto
   */
  name: string;
  /**
   *
   * @type {string}
   * @memberof UpdateApplicationBodyDto
   */
  description?: string;
  /**
   * An absolute https?:// URL, or a DIAL file id (files/{bucket}/{path}) picked through the file manager. An empty string removes the stored icon; omit the field (or send null) to keep it.
   * @type {string}
   * @memberof UpdateApplicationBodyDto
   */
  iconUrl?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof UpdateApplicationBodyDto
   */
  topics?: Array<string>;
  /**
   *
   * @type {string}
   * @memberof UpdateApplicationBodyDto
   */
  version?: string;
  /**
   *
   * @type {string}
   * @memberof UpdateApplicationBodyDto
   */
  endpoint?: string;
  /**
   *
   * @type {object}
   * @memberof UpdateApplicationBodyDto
   */
  features?: object;
  /**
   *
   * @type {Array<string>}
   * @memberof UpdateApplicationBodyDto
   */
  inputAttachmentTypes?: Array<string>;
  /**
   *
   * @type {number}
   * @memberof UpdateApplicationBodyDto
   */
  maxInputAttachments?: number;
  /**
   * When supplied, fully replaces the stored Settings-step configuration (application_properties). Omit, or send null, to leave it unchanged.
   * @type {object}
   * @memberof UpdateApplicationBodyDto
   */
  applicationProperties?: object;
  /**
   *
   * @type {Array<LocaleTextEntryDto>}
   * @memberof UpdateApplicationBodyDto
   */
  locales?: Array<LocaleTextEntryDto>;
  /**
   *
   * @type {string}
   * @memberof UpdateApplicationBodyDto
   */
  primaryLocale?: string;
}
/**
 *
 * @export
 * @interface UpdateBudgetsDto
 */
export interface UpdateBudgetsDto {
  /**
   * Chats budget: the budget Chat's own DIAL Core calls are charged to. A string sets it (a budget the caller holds), `null` clears it, an omitted field is left unchanged.
   * @type {string}
   * @memberof UpdateBudgetsDto
   */
  chat?: string | null;
  /**
   * Scheduled tasks default: the budget DIAL Scheduler charges a task that follows Default. A string sets it (a budget the caller holds), `null` clears it, an omitted field is left unchanged.
   * @type {string}
   * @memberof UpdateBudgetsDto
   */
  scheduler?: string | null;
}
/**
 *
 * @export
 * @interface UpdateBudgetsResponseDto
 */
export interface UpdateBudgetsResponseDto {
  /**
   * The stored Chats budget after the write, `null` when unset.
   * @type {string}
   * @memberof UpdateBudgetsResponseDto
   */
  chat: string | null;
  /**
   * The stored Scheduled tasks default after the write, `null` when unset.
   * @type {string}
   * @memberof UpdateBudgetsResponseDto
   */
  scheduler: string | null;
}
/**
 *
 * @export
 * @interface UpdateDefaultBudgetRequestDto
 */
export interface UpdateDefaultBudgetRequestDto {
  /**
   * The `<costObject>/<id>` of a budget the caller holds, to set it as the default; `null` clears the default. The property must be present: DIAL Core rejects a body without it.
   * @type {string}
   * @memberof UpdateDefaultBudgetRequestDto
   */
  budget: string | null;
}
/**
 *
 * @export
 * @interface UpdateInstalledDto
 */
export interface UpdateInstalledDto {
  /**
   * Identifier of the resource to install or uninstall.
   * @type {string}
   * @memberof UpdateInstalledDto
   */
  id: string;
  /**
   * Pass `true` to install the resource, `false` to uninstall.
   * @type {boolean}
   * @memberof UpdateInstalledDto
   */
  isInstalled: boolean;
}
/**
 *
 * @export
 * @interface UpdateInstalledPromptDto
 */
export interface UpdateInstalledPromptDto {
  /**
   * Full prompt resource path (`prompts/{bucket}/{path}`).
   * @type {string}
   * @memberof UpdateInstalledPromptDto
   */
  id: string;
  /**
   * Pass `true` to favorite the prompt, `false` to unfavorite it.
   * @type {boolean}
   * @memberof UpdateInstalledPromptDto
   */
  isInstalled: boolean;
}
/**
 *
 * @export
 * @interface UpdateInstalledSkillDto
 */
export interface UpdateInstalledSkillDto {
  /**
   * Full skill resource URL.
   * @type {string}
   * @memberof UpdateInstalledSkillDto
   */
  id: string;
  /**
   * Pass `true` to favorite the skill, `false` to unfavorite it.
   * @type {boolean}
   * @memberof UpdateInstalledSkillDto
   */
  isInstalled: boolean;
}
/**
 *
 * @export
 * @interface UpdatePinsDto
 */
export interface UpdatePinsDto {
  /**
   * Full DIAL Core resource URL of the conversation or project to pin or unpin (matches `id` in `ConversationListItemDto` or `ProjectDto`). A `projects/` id is stored under `projects.pinnedIds`.
   * @type {string}
   * @memberof UpdatePinsDto
   */
  path: string;
  /**
   * Pass `true` to pin the conversation or project, `false` to unpin.
   * @type {boolean}
   * @memberof UpdatePinsDto
   */
  isPinned: boolean;
}
/**
 *
 * @export
 * @interface UpdateProjectResponseDto
 */
export interface UpdateProjectResponseDto {
  /**
   * The project id after the save — a new id when it was renamed.
   * @type {string}
   * @memberof UpdateProjectResponseDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof UpdateProjectResponseDto
   */
  name: string;
  /**
   *
   * @type {string}
   * @memberof UpdateProjectResponseDto
   */
  bucket: string;
  /**
   *
   * @type {string}
   * @memberof UpdateProjectResponseDto
   */
  path: string;
  /**
   * Aggregate ETag of the saved version. Absent when the project was renamed and its new ETag could not be read back; the save itself committed, so reload the project for a fresh one.
   * @type {string}
   * @memberof UpdateProjectResponseDto
   */
  etag?: string;
  /**
   * Whether the project is in the caller's pins after the save.
   * @type {boolean}
   * @memberof UpdateProjectResponseDto
   */
  isPinned: boolean;
}
/**
 *
 * @export
 * @interface UpdatePromptDto
 */
export interface UpdatePromptDto {
  /**
   * New display name. At most 255 UTF-8 bytes, no leading or trailing whitespace, and none of : ; , = / \ { } % & " ? # or control characters; not . or ..
   * @type {string}
   * @memberof UpdatePromptDto
   */
  name?: string;
  /**
   * Updated description
   * @type {string}
   * @memberof UpdatePromptDto
   */
  description?: string;
  /**
   * Updated prompt text
   * @type {string}
   * @memberof UpdatePromptDto
   */
  content?: string;
}
/**
 *
 * @export
 * @interface UpdateScheduledTaskBodyDto
 */
export interface UpdateScheduledTaskBodyDto {
  /**
   *
   * @type {string}
   * @memberof UpdateScheduledTaskBodyDto
   */
  displayName: string;
  /**
   *
   * @type {ScheduleTriggerDto}
   * @memberof UpdateScheduledTaskBodyDto
   */
  trigger: ScheduleTriggerDto;
  /**
   * IANA time zone the trigger is evaluated in. Cron fields and offset-less datetimes are local wall time in this zone. Omission means UTC; an update that omits it resets the zone to UTC.
   * @type {string}
   * @memberof UpdateScheduledTaskBodyDto
   */
  timezone?: string;
  /**
   *
   * @type {string}
   * @memberof UpdateScheduledTaskBodyDto
   */
  model: string;
  /**
   * Instructions; may be empty when the effective task has a skill.
   * @type {string}
   * @memberof UpdateScheduledTaskBodyDto
   */
  prompt: string;
  /**
   * DIAL skill references with paths of at most 1024 decoded characters each. Omission preserves saved skills on update; an empty array removes them.
   * @type {Array<string>}
   * @memberof UpdateScheduledTaskBodyDto
   */
  skillUrls?: Array<string>;
  /**
   *
   * @type {string}
   * @memberof UpdateScheduledTaskBodyDto
   */
  description?: string;
  /**
   * Schedule properties of the task; `properties.dial.budget` is its budget. Without `properties.dial`, a new task follows the Scheduled tasks default and an updated task keeps its budget.
   * @type {ScheduledTaskPropertiesBodyDto}
   * @memberof UpdateScheduledTaskBodyDto
   */
  properties?: ScheduledTaskPropertiesBodyDto;
}
/**
 *
 * @export
 * @interface UpdateSelectedDeploymentDto
 */
export interface UpdateSelectedDeploymentDto {
  /**
   * Deployment ID to set as selected, or null to clear.
   * @type {string}
   * @memberof UpdateSelectedDeploymentDto
   */
  id?: string | null;
}
/**
 *
 * @export
 * @interface UpdatedApplicationDto
 */
export interface UpdatedApplicationDto {
  /**
   *
   * @type {string}
   * @memberof UpdatedApplicationDto
   */
  id: string;
  /**
   *
   * @type {CreatedApplicationDtoDisplayName}
   * @memberof UpdatedApplicationDto
   */
  displayName?: CreatedApplicationDtoDisplayName;
  /**
   *
   * @type {string}
   * @memberof UpdatedApplicationDto
   */
  object?: string;
}
/**
 *
 * @export
 * @interface UpdatedScheduledTaskDto
 */
export interface UpdatedScheduledTaskDto {
  /**
   *
   * @type {string}
   * @memberof UpdatedScheduledTaskDto
   */
  id: string;
  /**
   *
   * @type {string}
   * @memberof UpdatedScheduledTaskDto
   */
  displayName: string;
  /**
   *
   * @type {ScheduleTriggerDto}
   * @memberof UpdatedScheduledTaskDto
   */
  trigger: ScheduleTriggerDto;
  /**
   * IANA time zone the trigger is evaluated in. Always present on responses (UTC for tasks saved without one); declared optional so existing clients and fixtures stay valid.
   * @type {string}
   * @memberof UpdatedScheduledTaskDto
   */
  timezone?: string;
  /**
   *
   * @type {string}
   * @memberof UpdatedScheduledTaskDto
   */
  nextRunTime?: string;
  /**
   *
   * @type {string}
   * @memberof UpdatedScheduledTaskDto
   */
  createdAt?: string;
  /**
   *
   * @type {string}
   * @memberof UpdatedScheduledTaskDto
   */
  updatedAt?: string;
  /**
   *
   * @type {string}
   * @memberof UpdatedScheduledTaskDto
   */
  triggerType?: UpdatedScheduledTaskDtoTriggerTypeEnum;
  /**
   *
   * @type {boolean}
   * @memberof UpdatedScheduledTaskDto
   */
  isActive?: boolean;
  /**
   * True when the schedule can no longer produce a future run: either a one-time (date-trigger) schedule whose newest run terminated with Success or Error, or a recurring schedule whose cron activity window has closed with no upcoming run. Undefined when the run-history check failed; computed by ScheduledTasksService, not by fromUpstreamSchedule (which cannot see runs).
   * @type {boolean}
   * @memberof UpdatedScheduledTaskDto
   */
  isCompleted?: boolean;
  /**
   *
   * @type {boolean}
   * @memberof UpdatedScheduledTaskDto
   */
  isDeleted?: boolean;
  /**
   *
   * @type {string}
   * @memberof UpdatedScheduledTaskDto
   */
  serviceId?: string;
  /**
   *
   * @type {string}
   * @memberof UpdatedScheduledTaskDto
   */
  createdBy?: string;
  /**
   *
   * @type {string}
   * @memberof UpdatedScheduledTaskDto
   */
  description?: string;
  /**
   *
   * @type {string}
   * @memberof UpdatedScheduledTaskDto
   */
  model?: string;
  /**
   *
   * @type {string}
   * @memberof UpdatedScheduledTaskDto
   */
  prompt?: string;
  /**
   *
   * @type {Array<string>}
   * @memberof UpdatedScheduledTaskDto
   */
  skillUrls?: Array<string>;
  /**
   * The task's schedule properties: `dial.budget` is the task's explicit budget, or `null` when it follows the Scheduled tasks default. Absent on list items, which carry no stored properties.
   * @type {ScheduledTaskPropertiesDto}
   * @memberof UpdatedScheduledTaskDto
   */
  properties?: ScheduledTaskPropertiesDto;
  /**
   * Set to true only on an update response when the task was paused before the update and the BFF could not pause it again, so it is active.
   * @type {boolean}
   * @memberof UpdatedScheduledTaskDto
   */
  repauseFailed?: boolean;
}

/**
 * @export
 */
export const UpdatedScheduledTaskDtoTriggerTypeEnum = {
  Cron: 'cron',
  Date: 'date',
} as const;
export type UpdatedScheduledTaskDtoTriggerTypeEnum =
  (typeof UpdatedScheduledTaskDtoTriggerTypeEnum)[keyof typeof UpdatedScheduledTaskDtoTriggerTypeEnum];

/**
 *
 * @export
 * @interface UploadArchiveEntryResultDto
 */
export interface UploadArchiveEntryResultDto {
  /**
   * Destination path of the extracted entry (relative to bucket)
   * @type {string}
   * @memberof UploadArchiveEntryResultDto
   */
  path: string;
  /**
   * true when the entry was extracted and uploaded successfully
   * @type {boolean}
   * @memberof UploadArchiveEntryResultDto
   */
  success: boolean;
  /**
   * Human-readable error reason when success is false
   * @type {string}
   * @memberof UploadArchiveEntryResultDto
   */
  error?: string;
}
/**
 *
 * @export
 * @interface UploadArchiveResponseDto
 */
export interface UploadArchiveResponseDto {
  /**
   *
   * @type {Array<UploadArchiveEntryResultDto>}
   * @memberof UploadArchiveResponseDto
   */
  results: Array<UploadArchiveEntryResultDto>;
}

/**
 * How the budget's paid model calls are grouped, from the server setting ANALYTICS_BUDGET_BREAKDOWN. `model`: `byModel` names the model that served each call. `root`: `byModel` names the deployment or route the user called (`root_deployment`), and `unattributed` holds the calls whose rows have no root. `root_nested`: as `root`, and every named root lists the models that served it in `servedBy`. Always sent by this server for a budget; optional so that a client also reads a server without it.
 * @export
 */
export const UsageHistoryBudgetBreakdown = {
  Model: 'model',
  Root: 'root',
  RootNested: 'root_nested',
} as const;
export type UsageHistoryBudgetBreakdown =
  (typeof UsageHistoryBudgetBreakdown)[keyof typeof UsageHistoryBudgetBreakdown];

/**
 *
 * @export
 * @interface UsageHistoryBudgetDto
 */
export interface UsageHistoryBudgetDto {
  /**
   * Instance id of the budget the history is narrowed to. Sent exactly when the request named `budget`, without `costObject` and `policy`.
   * @type {string}
   * @memberof UsageHistoryBudgetDto
   */
  budget?: string;
  /**
   * Cost object of the budget the history is narrowed to. Always sent when the request named `costObject` and `policy`, never when it named `budget`.
   * @type {string}
   * @memberof UsageHistoryBudgetDto
   */
  costObject?: string;
  /**
   * Policy of the budget the history is narrowed to. Sent exactly when `costObject` is.
   * @type {string}
   * @memberof UsageHistoryBudgetDto
   */
  policy?: string;
  /**
   * How the budget's paid model calls are grouped, from the server setting ANALYTICS_BUDGET_BREAKDOWN. `model`: `byModel` names the model that served each call. `root`: `byModel` names the deployment or route the user called (`root_deployment`), and `unattributed` holds the calls whose rows have no root. `root_nested`: as `root`, and every named root lists the models that served it in `servedBy`. Always sent by this server for a budget; optional so that a client also reads a server without it.
   * @type {UsageHistoryBudgetBreakdown}
   * @memberof UsageHistoryBudgetDto
   */
  breakdown?: UsageHistoryBudgetBreakdown;
}

/**
 *
 * @export
 * @interface UsageHistoryClientEntryDto
 */
export interface UsageHistoryClientEntryDto {
  /**
   * Client type from DIAL Analytics' `usage_client_identity` enrichment (for example `chat`, `claudecode`, `claudedesktop`, `codex`, `opencode`, `dialcli`, `other`), or `unknown` when the enrichment has no value for the request.
   * @type {string}
   * @memberof UsageHistoryClientEntryDto
   */
  client: string;
  /**
   * Spend in USD, rounded to 6 decimal places (half away from zero). For the whole history, summed from the root span's chain-inclusive price: a call to an application includes the models it called; when the history is read from the DIAL Analytics hourly rollup, from the own price of every call of the chain. Narrowed to a budget, summed from the own price of the model calls that budget paid for.
   * @type {number}
   * @memberof UsageHistoryClientEntryDto
   */
  spend: number;
  /**
   * Number from this client. Failed requests count. For the whole history, every user request that reached a deployment counts once (root spans only), one that spending limits refused and an MCP or feature call included; narrowed to a budget, every model call the budget paid for, so a refused call does not count. A request without a price (a failed one, or a call to a model without pricing) adds no spend.
   * @type {number}
   * @memberof UsageHistoryClientEntryDto
   */
  requests: number;
}
/**
 *
 * @export
 * @interface UsageHistoryDailyEntryDto
 */
export interface UsageHistoryDailyEntryDto {
  /**
   * UTC calendar date, `YYYY-MM-DD`.
   * @type {string}
   * @memberof UsageHistoryDailyEntryDto
   */
  date: string;
  /**
   * Spend in USD, rounded to 6 decimal places (half away from zero). For the whole history, summed from the root span's chain-inclusive price: a call to an application includes the models it called; when the history is read from the DIAL Analytics hourly rollup, from the own price of every call of the chain. Narrowed to a budget, summed from the own price of the model calls that budget paid for.
   * @type {number}
   * @memberof UsageHistoryDailyEntryDto
   */
  spend: number;
  /**
   * Number on that date. Failed requests count. For the whole history, every user request that reached a deployment counts once (root spans only), one that spending limits refused and an MCP or feature call included; narrowed to a budget, every model call the budget paid for, so a refused call does not count. A request without a price (a failed one, or a call to a model without pricing) adds no spend.
   * @type {number}
   * @memberof UsageHistoryDailyEntryDto
   */
  requests: number;
  /**
   * That date's spend per entry, keyed by the `deployment` names of the top-level `byModel` (including `other` and `unattributed`). Keys with no spend and no requests on that date are omitted, so a date without usage has an empty object.
   * @type {{ [key: string]: number; }}
   * @memberof UsageHistoryDailyEntryDto
   */
  byModel: { [key: string]: number };
  /**
   * That date's spend per client type, present exactly when the top-level `byClient` is. Keyed by the `client` names of the top-level `byClient` when it lists at most 10; otherwise by its first 10 names other than `other` (fewer when a client without spend would take the place of a paid `other`), plus `other` for the rest of the spend of that date, the enrichment's own `other` label included. Keys with no spend and no requests on that date are omitted, so a date without usage has an empty object.
   * @type {{ [key: string]: number; }}
   * @memberof UsageHistoryDailyEntryDto
   */
  byClient?: { [key: string]: number };
}
/**
 *
 * @export
 * @interface UsageHistoryModelEntryDto
 */
export interface UsageHistoryModelEntryDto {
  /**
   * For the whole history: the root deployment the user called. Narrowed to a budget with `breakdown` `model`: the model the budget paid for. With `breakdown` `root` or `root_nested`: the deployment or route the user called (DIAL Core's `root_deployment`). Reserved names: `other` holds the remainder beyond the top 10 by spend; `unattributed` (a budget with a root breakdown, or the whole history read from the hourly rollup; always last) holds the calls whose rows carry no root, for example rows written before DIAL Core recorded it. In a root breakdown, and in the whole history read from the hourly rollup, a real root named `other` or `unattributed` is never listed by name: it is counted in `other`, so both names always mean the remainder and the calls without a root.
   * @type {string}
   * @memberof UsageHistoryModelEntryDto
   */
  deployment: string;
  /**
   * Spend in USD, rounded to 6 decimal places (half away from zero). For the whole history, summed from the root span's chain-inclusive price: a call to an application includes the models it called; when the history is read from the DIAL Analytics hourly rollup, from the own price of every call of the chain. Narrowed to a budget, summed from the own price of the model calls that budget paid for.
   * @type {number}
   * @memberof UsageHistoryModelEntryDto
   */
  spend: number;
  /**
   * Number for this entry. Failed requests count. For the whole history, every user request that reached a deployment counts once (root spans only), one that spending limits refused and an MCP or feature call included; narrowed to a budget, every model call the budget paid for, so a refused call does not count. A request without a price (a failed one, or a call to a model without pricing) adds no spend. With a root breakdown, the paid model calls under this root, wherever they sit in its call chain.
   * @type {number}
   * @memberof UsageHistoryModelEntryDto
   */
  requests: number;
  /**
   * Present only when narrowed to a budget with `breakdown` `root_nested`, on every named root (never on `other` or `unattributed`). The models that served the paid calls of this root in the window, by spend descending, then requests descending, then name. Their exact spend and requests sum to this entry's, except for paid calls that become visible between the two DIAL Analytics reads, which can make them sum slightly above it or, on the hourly rollup, below it. Each spend is rounded on its own, so the rounded values may differ from this entry's by up to 0.0000005 each. When the served-by read returns its limit of 1000 (root, model) pairs, the lowest-spend pairs may be cut, and a final `other` entry holds what the listed models leave of this entry.
   * @type {Array<UsageHistoryServedByEntryDto>}
   * @memberof UsageHistoryModelEntryDto
   */
  servedBy?: Array<UsageHistoryServedByEntryDto>;
}

/**
 *
 * @export
 */
export const UsageHistoryPeriod = {
  Today: 'today',
  Week: 'week',
  Month: 'month',
} as const;
export type UsageHistoryPeriod =
  (typeof UsageHistoryPeriod)[keyof typeof UsageHistoryPeriod];

/**
 *
 * @export
 * @interface UsageHistoryServedByEntryDto
 */
export interface UsageHistoryServedByEntryDto {
  /**
   * Model that served the root's paid calls, or `other` for the difference when the served-by read of the window returned its limit of 1000 (root, model) pairs.
   * @type {string}
   * @memberof UsageHistoryServedByEntryDto
   */
  deployment: string;
  /**
   * Spend in USD, rounded to 6 decimal places (half away from zero). For the whole history, summed from the root span's chain-inclusive price: a call to an application includes the models it called; when the history is read from the DIAL Analytics hourly rollup, from the own price of every call of the chain. Narrowed to a budget, summed from the own price of the model calls that budget paid for.
   * @type {number}
   * @memberof UsageHistoryServedByEntryDto
   */
  spend: number;
  /**
   * Number of model calls the budget paid for, of this model under the root.
   * @type {number}
   * @memberof UsageHistoryServedByEntryDto
   */
  requests: number;
}
/**
 *
 * @export
 * @interface UsageHistoryTokensDto
 */
export interface UsageHistoryTokensDto {
  /**
   * Prompt (input) tokens. Summed over the caller's priced model calls of the window (rows with a `deployment_price`) at every depth of the call chain, whatever their DIAL Analytics `event_kind`, so Anthropic Messages and OpenAI Responses calls count: unlike `totals`, it includes the model calls an application made. Embedding calls add 0. An application's own row, failed and refused calls, and calls to a model without pricing carry no price and add nothing. Narrowed to a budget, only that budget's priced paid calls. DIAL Core accounts them the OpenAI way: this number includes `cached` and `cacheCreation`, so `cached / prompt` is the cache hit rate. Rows whose provider reported no cache counters add only to this number, so that rate is a lower bound.
   * @type {number}
   * @memberof UsageHistoryTokensDto
   */
  prompt: number;
  /**
   * Prompt tokens the provider served from its cache (cache reads), a part of `prompt`. A row whose provider reported no cache counters adds 0.
   * @type {number}
   * @memberof UsageHistoryTokensDto
   */
  cached: number;
  /**
   * Prompt tokens the provider wrote to its cache (cache writes), a part of `prompt`. A row whose provider reported no cache counters adds 0, and rows written by DIAL Core older than 0.47 never report it.
   * @type {number}
   * @memberof UsageHistoryTokensDto
   */
  cacheCreation: number;
}
/**
 *
 * @export
 * @interface UsageHistoryTotalsDto
 */
export interface UsageHistoryTotalsDto {
  /**
   * Spend in USD, rounded to 6 decimal places (half away from zero). For the whole history, summed from the root span's chain-inclusive price: a call to an application includes the models it called; when the history is read from the DIAL Analytics hourly rollup, from the own price of every call of the chain. Narrowed to a budget, summed from the own price of the model calls that budget paid for.
   * @type {number}
   * @memberof UsageHistoryTotalsDto
   */
  spend: number;
  /**
   * Number in the window. Failed requests count. For the whole history, every user request that reached a deployment counts once (root spans only), one that spending limits refused and an MCP or feature call included; narrowed to a budget, every model call the budget paid for, so a refused call does not count. A request without a price (a failed one, or a call to a model without pricing) adds no spend.
   * @type {number}
   * @memberof UsageHistoryTotalsDto
   */
  requests: number;
}

/**
 * Present only when `available` is `false`. `not_configured`: ANALYTICS_URL is unset. `forbidden`: DIAL Analytics refused the caller's token, the caller cannot read the usage log, or DIAL Analytics cannot run the own-rows filter (no query caller values, or `user_hash` hidden from the caller). `unavailable`: timeout, network error, server error, or, for a budget in a root breakdown, a caller schema of the usage log without `root_deployment` (needs DIAL Analytics 0.24). `budget_unsupported`: a budget was requested, but the caller's DIAL Analytics schema of the usage log does not list its columns. The `budget` parameter also needs `budget_assignment`, so `costObject` with `policy` can still be available when it is not.
 * @export
 */
export const UsageHistoryUnavailableReason = {
  NotConfigured: 'not_configured',
  Unavailable: 'unavailable',
  Forbidden: 'forbidden',
  BudgetUnsupported: 'budget_unsupported',
} as const;
export type UsageHistoryUnavailableReason =
  (typeof UsageHistoryUnavailableReason)[keyof typeof UsageHistoryUnavailableReason];

/**
 *
 * @export
 * @interface UsageHistoryWindowDto
 */
export interface UsageHistoryWindowDto {
  /**
   * The requested period; present exactly when the request named `period`.
   * @type {UsageHistoryPeriod}
   * @memberof UsageHistoryWindowDto
   */
  name?: UsageHistoryPeriod;
  /**
   * `range`; present exactly when the request named `from` and `to`, instead of `name`.
   * @type {UsageHistoryWindowKind}
   * @memberof UsageHistoryWindowDto
   */
  kind?: UsageHistoryWindowKind;
  /**
   * Inclusive window start: 00:00:00.000Z of the current UTC day, ISO week Monday, or month 1st, or of the requested `from`.
   * @type {string}
   * @memberof UsageHistoryWindowDto
   */
  from: string;
  /**
   * Exclusive window end: the request time, or, for a range that ended before the current UTC date, the 00:00:00.000Z after its last date (the `to` parameter, which is inclusive).
   * @type {string}
   * @memberof UsageHistoryWindowDto
   */
  to: string;
}

/**
 * `range`; present exactly when the request named `from` and `to`, instead of `name`.
 * @export
 */
export const UsageHistoryWindowKind = {
  Range: 'range',
} as const;
export type UsageHistoryWindowKind =
  (typeof UsageHistoryWindowKind)[keyof typeof UsageHistoryWindowKind];

/**
 *
 * @export
 * @interface UsageSessionEntryDto
 */
export interface UsageSessionEntryDto {
  /**
   * The client's own session id, as the `usage_client_identity` enrichment normalises it: the DIAL conversation id for chat traffic, else the Claude Code, Codex or OpenCode session header. Id spaces differ per client: read it with `source` and `client`.
   * @type {string}
   * @memberof UsageSessionEntryDto
   */
  id: string;
  /**
   * Which field the id was taken from, as DIAL Analytics labels it (for example `chat_id`, `x-claude-code-session-id`, `thread-id`, `x-session-id`): the largest value over the session's rows, as the DIAL Analytics sessions rollup takes it.
   * @type {string}
   * @memberof UsageSessionEntryDto
   */
  source: string;
  /**
   * Client type from the `usage_client_identity` enrichment (for example `chat`, `claudecode`, `claudedesktop`, `codex`, `opencode`, `dialcli`): the largest value over the session's rows, so a session whose hops are labelled `chat` and a harness reads as the harness; `unknown` when the enrichment has no value. Read from the `user_sessions_daily` rollup, it is the largest client that started a chain (`root_client_type`): a nested call with a conversation id reads `chat`, or `scheduler` for a scheduled task.
   * @type {string}
   * @memberof UsageSessionEntryDto
   */
  client: string;
  /**
   * `request_time` of the session's earliest counted row in the window, ISO-8601 UTC with milliseconds. A session that started before the window (with `date`, before that date) starts here at its first request in the window. Read from the rollup, it is the earliest call other than an MCP call of the rollup rows the session counts, such as the own call of an application that shares a row with its model call, so it can be a little earlier.
   * @type {string}
   * @memberof UsageSessionEntryDto
   */
  firstRequestAt: string;
  /**
   * `request_time` of the session's latest counted row in the window (with `date`, on that date), ISO-8601 UTC with milliseconds. The elapsed time is `lastRequestAt − firstRequestAt`. DIAL Analytics stores a call minutes after it is made, and the enrichment adds about a minute, so newer calls may exist; the rollup adds up to 5 minutes more. Read from the rollup, it is the latest call other than an MCP call of the rollup rows the session counts, so it can be a little later.
   * @type {string}
   * @memberof UsageSessionEntryDto
   */
  lastRequestAt: string;
  /**
   * Number of distinct turns (`trace_id`) with a counted row.
   * @type {number}
   * @memberof UsageSessionEntryDto
   */
  turns: number;
  /**
   * Number of counted rows: model calls, including those an application or router made, embedding calls, and failed and refused calls, which add no spend. The usage history counts a user request to an application once; here each model call it made counts.
   * @type {number}
   * @memberof UsageSessionEntryDto
   */
  requests: number;
  /**
   * Spend in USD, the sum of `deployment_price` over the counted rows, rounded on its own to 6 decimal places (half away from zero). Without a budget it can differ from the usage history, which sums root spans' chain-inclusive `total_price`.
   * @type {number}
   * @memberof UsageSessionEntryDto
   */
  spend: number;
  /**
   * Prompt (input) tokens of the session's priced rows other than embedding calls, including the Anthropic Messages and OpenAI Responses calls of coding agents. DIAL Core accounts them the OpenAI way: this number includes `cachedPromptTokens`, so `cachedPromptTokens / promptTokens` is the cache hit rate, a lower bound when a provider reports no cache counters. Applications are not counted on top of their models. Present on every session only when the caller's DIAL Analytics schema of the source lists the token columns: `prompt_tokens`, `cached_prompt_tokens` and `event_kind` on the usage log, `prompt_tokens` and `cached_prompt_tokens` on the `user_sessions_daily` rollup; absent otherwise, not zero-filled.
   * @type {number}
   * @memberof UsageSessionEntryDto
   */
  promptTokens?: number;
  /**
   * Prompt tokens the provider served from its cache (cache reads), a part of `promptTokens`, over the same rows. A row whose provider reported no cache counters adds 0. Present exactly when `promptTokens` is.
   * @type {number}
   * @memberof UsageSessionEntryDto
   */
  cachedPromptTokens?: number;
  /**
   * Number of the caller's own MCP tool calls through DIAL in the window (with `date`, on that date) that carried this session's id: DIAL Analytics rows with `event_kind` `mcp` and `mcp_method` `tools/call` (on the `user_sessions_daily` rollup, the sum of its `mcp_tool_calls`), whatever their price. MCP protocol requests (`initialize`, `tools/list`, notifications) are not counted, and neither is a call whose request DIAL Analytics could not read the method from. MCP calls carry no budget, so this is never narrowed to one: a session can show tool calls that no budget paid for. Present on every session only when the caller's DIAL Analytics schema of the source lists its columns (`event_kind` and `mcp_method` on the usage log, `mcp_tool_calls` on the rollup) and the count was read; absent otherwise, not zero-filled.
   * @type {number}
   * @memberof UsageSessionEntryDto
   */
  mcpCalls?: number;
}
/**
 *
 * @export
 * @interface UsageSessionsBudgetDto
 */
export interface UsageSessionsBudgetDto {
  /**
   * Instance id of the budget the sessions are narrowed to. Sent exactly when the request named `budget`, without `costObject` and `policy`.
   * @type {string}
   * @memberof UsageSessionsBudgetDto
   */
  budget?: string;
  /**
   * Cost object of the budget the sessions are narrowed to. Always sent when the request named `costObject` and `policy`, never when it named `budget`.
   * @type {string}
   * @memberof UsageSessionsBudgetDto
   */
  costObject?: string;
  /**
   * Policy of the budget the sessions are narrowed to. Sent exactly when `costObject` is.
   * @type {string}
   * @memberof UsageSessionsBudgetDto
   */
  policy?: string;
}
/**
 *
 * @export
 * @interface UsageSessionsDailyEntryDto
 */
export interface UsageSessionsDailyEntryDto {
  /**
   * UTC calendar date, `YYYY-MM-DD`.
   * @type {string}
   * @memberof UsageSessionsDailyEntryDto
   */
  date: string;
  /**
   * Number of distinct sessions with a counted row on that date. A session active on two dates counts on both, so the entries can sum to more than `totals.sessions`.
   * @type {number}
   * @memberof UsageSessionsDailyEntryDto
   */
  sessions: number;
  /**
   * Time in sessions on that date, in milliseconds: for each session counted on that date, the time from its first to its last counted request on that date (pauses included), summed over those sessions. It covers every session of the window, not only the listed ones; a session active across midnight adds its span on each date, never the gap across midnight. Read from the rollup, the span covers every call other than MCP calls of the rollup rows the session counts, so it can be a little longer.
   * @type {number}
   * @memberof UsageSessionsDailyEntryDto
   */
  durationMs: number;
}

/**
 *
 * @export
 */
export const UsageSessionsSort = {
  LatestDesc: 'latest_desc',
  LatestAsc: 'latest_asc',
  SpendDesc: 'spend_desc',
  SpendAsc: 'spend_asc',
  RequestsDesc: 'requests_desc',
  RequestsAsc: 'requests_asc',
} as const;
export type UsageSessionsSort =
  (typeof UsageSessionsSort)[keyof typeof UsageSessionsSort];

/**
 *
 * @export
 * @interface UsageSessionsTotalsDto
 */
export interface UsageSessionsTotalsDto {
  /**
   * Number of distinct sessions of the window, every session and not only the listed page.
   * @type {number}
   * @memberof UsageSessionsTotalsDto
   */
  sessions: number;
  /**
   * Number of distinct turns (`trace_id`) with a counted row. Over every session of the window.
   * @type {number}
   * @memberof UsageSessionsTotalsDto
   */
  turns: number;
  /**
   * Number of counted rows: model calls, including those an application or router made, embedding calls, and failed and refused calls, which add no spend. The usage history counts a user request to an application once; here each model call it made counts. Over every session of the window.
   * @type {number}
   * @memberof UsageSessionsTotalsDto
   */
  requests: number;
  /**
   * Spend in USD, the sum of `deployment_price` over the counted rows, rounded on its own to 6 decimal places (half away from zero). Without a budget it can differ from the usage history, which sums root spans' chain-inclusive `total_price`. Over every session of the window.
   * @type {number}
   * @memberof UsageSessionsTotalsDto
   */
  spend: number;
}

/**
 * Present only when `available` is `false`. `not_configured`: ANALYTICS_URL is unset. `forbidden`: DIAL Analytics refused the caller's token, the caller cannot read the usage log or the `user_sessions_daily` rollup it has, or DIAL Analytics cannot run the own-rows filter. `unavailable`: timeout, network error, server error or an unexpected response. `sessions_unsupported`: the caller's DIAL Analytics schema of the usage log does not list the session columns (the recommended catalog's `usage_client_identity` enrichment and `trace_id`). `budget_unsupported`: a budget was requested, but that schema does not list its columns. The `budget` parameter also needs `budget_assignment`, so `costObject` with `policy` can still be available when it is not.
 * @export
 */
export const UsageSessionsUnavailableReason = {
  NotConfigured: 'not_configured',
  Unavailable: 'unavailable',
  Forbidden: 'forbidden',
  BudgetUnsupported: 'budget_unsupported',
  SessionsUnsupported: 'sessions_unsupported',
} as const;
export type UsageSessionsUnavailableReason =
  (typeof UsageSessionsUnavailableReason)[keyof typeof UsageSessionsUnavailableReason];

/**
 *
 * @export
 * @interface UsageSessionsWindowDto
 */
export interface UsageSessionsWindowDto {
  /**
   * The requested period; present exactly when the request named `period`.
   * @type {UsageHistoryPeriod}
   * @memberof UsageSessionsWindowDto
   */
  name?: UsageHistoryPeriod;
  /**
   * The requested UTC calendar date, `YYYY-MM-DD`; present exactly when the request named `date`.
   * @type {string}
   * @memberof UsageSessionsWindowDto
   */
  date?: string;
  /**
   * Inclusive window start: 00:00:00.000Z of the current UTC day, ISO week Monday or month 1st, or of the requested date.
   * @type {string}
   * @memberof UsageSessionsWindowDto
   */
  from: string;
  /**
   * Exclusive window end: the request time, or the next 00:00:00.000Z for a date before the current one.
   * @type {string}
   * @memberof UsageSessionsWindowDto
   */
  to: string;
}

/**
 *
 * @export
 * @interface UsageSessionsWithoutSessionDto
 */
export interface UsageSessionsWithoutSessionDto {
  /**
   * Number of counted model calls of the window, in the same scope, that have no session id: from clients that send no conversation or session id, model calls an application made below a coding-agent session (DIAL Core does not pass the harness header on), and calls ingested in the last minute or so, which the enrichment has not reached yet.
   * @type {number}
   * @memberof UsageSessionsWithoutSessionDto
   */
  requests: number;
  /**
   * Spend in USD of those calls, the sum of `deployment_price`, rounded to 6 decimal places.
   * @type {number}
   * @memberof UsageSessionsWithoutSessionDto
   */
  spend: number;
}
/**
 *
 * @export
 * @interface UsageTotalsWindowDto
 */
export interface UsageTotalsWindowDto {
  /**
   * Inclusive window start, ISO-8601 UTC with milliseconds.
   * @type {string}
   * @memberof UsageTotalsWindowDto
   */
  from: string;
  /**
   * Exclusive window end, ISO-8601 UTC with milliseconds. `current`: the request time. `previous`: its start plus the time elapsed in `current`, or the start of `current` when the previous period is shorter. Read from the hourly rollup, the window counts its last UTC hour whole, so `previous` can include up to an hour of usage after its `to`.
   * @type {string}
   * @memberof UsageTotalsWindowDto
   */
  to: string;
  /**
   * Spend in USD that budgets paid in the window, summed from each paid model call's own price and rounded once to 6 decimal places (half away from zero). Every model call a budget paid for counts (`budget_outcome` `paid`, whatever the cost object and policy). A paid call that failed, or a call to a model without pricing, has no price: it counts as a request and adds no spend. Calls that spending limits refused, calls charged to no budget, and rows written before DIAL Core logged the charged budget are not counted.
   * @type {number}
   * @memberof UsageTotalsWindowDto
   */
  spend: number;
  /**
   * Number of model calls budgets paid for in the window. Every model call a budget paid for counts (`budget_outcome` `paid`, whatever the cost object and policy). A paid call that failed, or a call to a model without pricing, has no price: it counts as a request and adds no spend. Calls that spending limits refused, calls charged to no budget, and rows written before DIAL Core logged the charged budget are not counted.
   * @type {number}
   * @memberof UsageTotalsWindowDto
   */
  requests: number;
}
/**
 *
 * @export
 * @interface UserBudgetCapDto
 */
export interface UserBudgetCapDto {
  /**
   * The cap id.
   * @type {string}
   * @memberof UserBudgetCapDto
   */
  cap: string;
  /**
   * Human-readable cap name; absent when none is set.
   * @type {string}
   * @memberof UserBudgetCapDto
   */
  displayName?: string;
  /**
   * True when the cap hangs on the budget of this entry rather than on the cost object.
   * @type {boolean}
   * @memberof UserBudgetCapDto
   */
  attached: boolean;
  /**
   * Deployments or groups the cap applies to.
   * @type {Array<string>}
   * @memberof UserBudgetCapDto
   */
  packages?: Array<string>;
  /**
   * Dimensions the cap is split by.
   * @type {Array<string>}
   * @memberof UserBudgetCapDto
   */
  per?: Array<string>;
  /**
   * Spend windows. Mutually exclusive with `slices`.
   * @type {UserBudgetWindowsDto}
   * @memberof UserBudgetCapDto
   */
  windows?: UserBudgetWindowsDto;
  /**
   * Per-slice spend windows. Mutually exclusive with `windows`.
   * @type {Array<UserBudgetSliceDto>}
   * @memberof UserBudgetCapDto
   */
  slices?: Array<UserBudgetSliceDto>;
}
/**
 *
 * @export
 * @interface UserBudgetDto
 */
export interface UserBudgetDto {
  /**
   * The exact `X-DIAL-BUDGET` value for this budget, `<costObject>/<id>`.
   * @type {string}
   * @memberof UserBudgetDto
   */
  budget: string;
  /**
   * The cost object the budget belongs to.
   * @type {string}
   * @memberof UserBudgetDto
   */
  costObject: string;
  /**
   * Human-readable budget name; absent when none is set.
   * @type {string}
   * @memberof UserBudgetDto
   */
  displayName?: string;
  /**
   * True when this budget is the caller's default budget.
   * @type {boolean}
   * @memberof UserBudgetDto
   */
  default: boolean;
  /**
   * Deployments or groups the budget applies to.
   * @type {Array<string>}
   * @memberof UserBudgetDto
   */
  packages?: Array<string>;
  /**
   * Dimensions the budget is split by.
   * @type {Array<string>}
   * @memberof UserBudgetDto
   */
  per?: Array<string>;
  /**
   * Spend windows. Mutually exclusive with `slices`.
   * @type {UserBudgetWindowsDto}
   * @memberof UserBudgetDto
   */
  windows?: UserBudgetWindowsDto;
  /**
   * Per-slice spend windows. Mutually exclusive with `windows`.
   * @type {Array<UserBudgetSliceDto>}
   * @memberof UserBudgetDto
   */
  slices?: Array<UserBudgetSliceDto>;
  /**
   * Caps that further limit this budget.
   * @type {Array<UserBudgetCapDto>}
   * @memberof UserBudgetDto
   */
  caps?: Array<UserBudgetCapDto>;
}
/**
 *
 * @export
 * @interface UserBudgetSliceDto
 */
export interface UserBudgetSliceDto {
  /**
   * The value of the dimension the budget is split by.
   * @type {string}
   * @memberof UserBudgetSliceDto
   */
  slice: string;
  /**
   *
   * @type {UserBudgetWindowsDto}
   * @memberof UserBudgetSliceDto
   */
  windows: UserBudgetWindowsDto;
}
/**
 *
 * @export
 * @interface UserBudgetWindowStatsDto
 */
export interface UserBudgetWindowStatsDto {
  /**
   *
   * @type {number}
   * @memberof UserBudgetWindowStatsDto
   */
  total: number;
  /**
   *
   * @type {number}
   * @memberof UserBudgetWindowStatsDto
   */
  used: number;
  /**
   * Optional ISO-8601 instant, forwarded as DIAL Core sends it, at which this window ends and a fresh one begins. The offset is that of the rate-limit schedule time zone configured in DIAL Core: `Z` when the schedule is UTC (the default), otherwise the zone offset, for example `2026-12-04T00:00:00+01:00`. The window boundary follows that zone and its reset time, so it is not necessarily UTC midnight. DIAL Core may omit the field. The BFF never parses, reformats, converts, drops or synthesizes it.
   * @type {string}
   * @memberof UserBudgetWindowStatsDto
   */
  resetsAt?: string;
}
/**
 *
 * @export
 * @interface UserBudgetWindowsDto
 */
export interface UserBudgetWindowsDto {
  /**
   * Spend in the current day of DIAL Core's rate-limit schedule time zone (not necessarily UTC). A `total` at or above 2^53 (9007199254740992) is DIAL Core's "unlimited" sentinel (`Long.MAX_VALUE`, which JSON parsing turns into 9223372036854776000); treat it as unlimited and never compare it for equality with 9223372036854775807.
   * @type {UserBudgetWindowStatsDto}
   * @memberof UserBudgetWindowsDto
   */
  day: UserBudgetWindowStatsDto;
  /**
   * Spend in the current month of DIAL Core's rate-limit schedule time zone (not necessarily UTC). A `total` at or above 2^53 (9007199254740992) is DIAL Core's "unlimited" sentinel (`Long.MAX_VALUE`, which JSON parsing turns into 9223372036854776000); treat it as unlimited and never compare it for equality with 9223372036854775807.
   * @type {UserBudgetWindowStatsDto}
   * @memberof UserBudgetWindowsDto
   */
  month: UserBudgetWindowStatsDto;
}
/**
 *
 * @export
 * @interface UserBudgetsResponseDto
 */
export interface UserBudgetsResponseDto {
  /**
   * When true and a call names no budget and no default applies, DIAL Core picks the payer itself, walking the budgets by priority; when false it refuses such a call.
   * @type {boolean}
   * @memberof UserBudgetsResponseDto
   */
  autoBudgetSelection: boolean;
  /**
   * When true, DIAL Core refuses a call to a model that does not carry the `X-DIAL-BUDGET` header, with `400`. A default budget does not satisfy it.
   * @type {boolean}
   * @memberof UserBudgetsResponseDto
   */
  budgetMandatory: boolean;
  /**
   * The cost object the caller's model calls are charged to, with the same meaning as the top-level `costObject` of `GET /api/v1/user/limits`. Sent by DIAL Core from epam/ai-dial-core#2523 and omitted when spending limits are off. The BFF forwards it verbatim.
   * @type {string}
   * @memberof UserBudgetsResponseDto
   */
  costObject?: string;
  /**
   * The `budget` of the caller's default; DIAL Core sends `null` when none of the returned budgets is the default.
   * @type {string}
   * @memberof UserBudgetsResponseDto
   */
  defaultBudget?: string | null;
  /**
   * Every budget instance the caller holds, in the order DIAL Core returns them (cost object, then priority, then id). Empty when spending limits are off.
   * @type {Array<UserBudgetDto>}
   * @memberof UserBudgetsResponseDto
   */
  budgets: Array<UserBudgetDto>;
}
/**
 *
 * @export
 * @interface UserConfigDto
 */
export interface UserConfigDto {
  /**
   * User configuration schema version.
   * @type {number}
   * @memberof UserConfigDto
   */
  version: number;
  /**
   *
   * @type {ConversationsConfigDto}
   * @memberof UserConfigDto
   */
  conversations: ConversationsConfigDto;
  /**
   *
   * @type {ProjectsConfigDto}
   * @memberof UserConfigDto
   */
  projects: ProjectsConfigDto;
  /**
   *
   * @type {ToolsetsConfigDto}
   * @memberof UserConfigDto
   */
  toolsets: ToolsetsConfigDto;
  /**
   *
   * @type {DeploymentsConfigDto}
   * @memberof UserConfigDto
   */
  deployments: DeploymentsConfigDto;
  /**
   *
   * @type {PromptsConfigDto}
   * @memberof UserConfigDto
   */
  prompts: PromptsConfigDto;
  /**
   *
   * @type {SkillsConfigDto}
   * @memberof UserConfigDto
   */
  skills: SkillsConfigDto;
  /**
   * Present only after a Chats budget was stored.
   * @type {ChatConfigDto}
   * @memberof UserConfigDto
   */
  chat?: ChatConfigDto;
  /**
   * Present only after a Scheduled tasks default was stored.
   * @type {SchedulerConfigDto}
   * @memberof UserConfigDto
   */
  scheduler?: SchedulerConfigDto;
}
/**
 *
 * @export
 * @interface UserLimitStatsResponseDto
 */
export interface UserLimitStatsResponseDto {
  /**
   * Per-deployment rate-limit and calendar-period usage stats, keyed by deployment name. Contains only the deployment kinds selected by the request `deploymentTypes` (models and/or applications); when the request omits it, the server-configured default kinds are reported (models and applications unless USER_USAGE_DEPLOYMENT_TYPES narrows them). Toolsets and routes never appear here. On GET /v1/user/limits every deployment of those kinds visible to the caller is present, including ones never used (reported against zero usage). On GET /v1/user/usage only deployments the caller used within the currently reported calendar periods are present; absence means zero usage, not "unknown".
   * @type {{ [key: string]: DeploymentLimitsResponseDto; }}
   * @memberof UserLimitStatsResponseDto
   */
  deployments?: { [key: string]: DeploymentLimitsResponseDto };
  /**
   * The caller's global cost budget for the current UTC minute and spend against it. Unlike the identically-named field nested inside a `deployments` entry (that is per-deployment attributed spend whose `total` is the unlimited sentinel in every payload observed to date; consumers detect the sentinel rather than assume it), this is the caller's actual money budget. A `total` at or above 9007199254740992 (2^53) represents the upstream "unlimited" sentinel (`Long.MAX_VALUE`, which exceeds `Number.MAX_SAFE_INTEGER`) and must be treated as unlimited rather than rendered as a used/total ratio.
   * @type {LimitStatsDto}
   * @memberof UserLimitStatsResponseDto
   */
  minuteCostStats?: LimitStatsDto;
  /**
   * The caller's global cost budget for the current UTC day and spend against it. See minuteCostStats for the unlimited-sentinel and global-vs-per-deployment scope notes.
   * @type {LimitStatsDto}
   * @memberof UserLimitStatsResponseDto
   */
  dayCostStats?: LimitStatsDto;
  /**
   * The caller's global cost budget for the current UTC week and spend against it. See minuteCostStats for the unlimited-sentinel and global-vs-per-deployment scope notes.
   * @type {LimitStatsDto}
   * @memberof UserLimitStatsResponseDto
   */
  weekCostStats?: LimitStatsDto;
  /**
   * The caller's global cost budget for the current UTC month and spend against it. See minuteCostStats for the unlimited-sentinel and global-vs-per-deployment scope notes.
   * @type {LimitStatsDto}
   * @memberof UserLimitStatsResponseDto
   */
  monthCostStats?: LimitStatsDto;
  /**
   * The caller's spend against each spending budget that applies to them, in DIAL Core's order. A cost object can hold several budgets, so entries may share a `costObject`. Only the entries whose `costObject` equals the top-level `costObject` are charged for the caller's model calls. The budgets are reported separately from, and are not merged into, the top-level `minuteCostStats`/`dayCostStats`/`weekCostStats`/`monthCostStats`. An empty array means DIAL Core reported no applicable budget (spending limits are off, no budget matches the caller, or the caller is an API key); an absent field means DIAL Core does not report budgets at all (an older DIAL Core). A window `total` at or above 9007199254740992 (2^53) represents the upstream "unlimited" sentinel (`Long.MAX_VALUE`, which exceeds `Number.MAX_SAFE_INTEGER`) and must be treated as unlimited rather than rendered as a used/total ratio. The BFF forwards the array verbatim.
   * @type {Array<BudgetStatsDto>}
   * @memberof UserLimitStatsResponseDto
   */
  budgets?: Array<BudgetStatsDto>;
  /**
   * The cost object whose budgets the caller's model calls are charged to: only the `budgets` entries with this `costObject` can be charged (epam/ai-dial-core#2284). Absent when DIAL Core has spending limits off, the caller is an API key, or DIAL Core is older. The BFF forwards it verbatim.
   * @type {string}
   * @memberof UserLimitStatsResponseDto
   */
  costObject?: string;
}
/**
 *
 * @export
 * @interface UserProfileDto
 */
export interface UserProfileDto {
  /**
   *
   * @type {string}
   * @memberof UserProfileDto
   */
  sub: string;
  /**
   *
   * @type {string}
   * @memberof UserProfileDto
   */
  providerId: string;
  /**
   * Allowlisted claims keyed by claim name. A dot-notation rolesClaim (e.g. "realm_access.roles") is stored under one flat key equal to that literal string, never as a nested object.
   * @type {{ [key: string]: unknown }}
   * @memberof UserProfileDto
   */
  claims: { [key: string]: unknown };
  /**
   *
   * @type {string}
   * @memberof UserProfileDto
   */
  bucket: string;
  /**
   * Whether the user's roles claim intersects the provider's configured adminRoles
   * @type {boolean}
   * @memberof UserProfileDto
   */
  isAdmin: boolean;
  /**
   * URL of the user's profile picture: the IdP's absolute http(s) `picture` claim, or the same-origin `GET /auth/me/picture` path when the IdP supplied the image inline. The inline path carries a per-user `u` query so a browser-cached picture is never reused for another user. Omitted when there is no picture.
   * @type {string}
   * @memberof UserProfileDto
   */
  pictureUrl?: string;
}
/**
 *
 * @export
 * @interface UserUsageHistoryResponseDto
 */
export interface UserUsageHistoryResponseDto {
  /**
   * Whether DIAL Analytics answered. `true`: `period`, `currency`, `totals`, `daily` and `byModel` are present (and `byClient` and every `daily[].byClient` when the client-identity enrichment is available, `latestRequestAt` when the window has a counted row and the history is read from the usage log, `tokens` when the token totals were read). `false`: only `reason` is present.
   * @type {boolean}
   * @memberof UserUsageHistoryResponseDto
   */
  available: boolean;
  /**
   * Present only when `available` is `false`. `not_configured`: ANALYTICS_URL is unset. `forbidden`: DIAL Analytics refused the caller's token, the caller cannot read the usage log, or DIAL Analytics cannot run the own-rows filter (no query caller values, or `user_hash` hidden from the caller). `unavailable`: timeout, network error, server error, or, for a budget in a root breakdown, a caller schema of the usage log without `root_deployment` (needs DIAL Analytics 0.24). `budget_unsupported`: a budget was requested, but the caller's DIAL Analytics schema of the usage log does not list its columns. The `budget` parameter also needs `budget_assignment`, so `costObject` with `policy` can still be available when it is not.
   * @type {UsageHistoryUnavailableReason}
   * @memberof UserUsageHistoryResponseDto
   */
  reason?: UsageHistoryUnavailableReason;
  /**
   * Present only when `available` is `true` and the request named a budget: every figure is then that budget's, from the model calls it paid for, grouped as `breakdown` says. Rows written before DIAL Core logged the charged budget carry none and are not counted.
   * @type {UsageHistoryBudgetDto}
   * @memberof UserUsageHistoryResponseDto
   */
  budget?: UsageHistoryBudgetDto;
  /**
   * Present only when `available` is `true`. The half-open window `[from, to)`.
   * @type {UsageHistoryWindowDto}
   * @memberof UserUsageHistoryResponseDto
   */
  period?: UsageHistoryWindowDto;
  /**
   * Present only when `available` is `true` and the window has a counted row: the `request_time` of the latest row that `totals` counts, in the same scope (for the whole history the latest user request, narrowed to a budget the latest model call it paid for), failed or not, ISO-8601 UTC with milliseconds. It is the time of the latest counted request, not an ingest watermark: DIAL Analytics stores a call minutes after it is made (usually 1 to 11, rarely up to a day), so calls newer than this may exist and appear on a later request. Absent when no row is counted, and when the history is read from the hourly rollup, which keeps no request times.
   * @type {string}
   * @memberof UserUsageHistoryResponseDto
   */
  latestRequestAt?: string;
  /**
   * Present only when `available` is `true`. Always `USD`: DIAL Analytics prices carry no currency.
   * @type {string}
   * @memberof UserUsageHistoryResponseDto
   */
  currency?: string;
  /**
   * Present only when `available` is `true`. Spend and requests of the whole window.
   * @type {UsageHistoryTotalsDto}
   * @memberof UserUsageHistoryResponseDto
   */
  totals?: UsageHistoryTotalsDto;
  /**
   * Present only when `available` is `true` and the token totals were read: the caller's DIAL Analytics schema of the usage log lists `prompt_tokens`, `cached_prompt_tokens`, `cache_creation_tokens`, `event_kind` and `deployment_price`, and their query succeeded. Otherwise absent, not zero-filled; the other fields do not depend on it. Application rows, failed and refused calls, and calls to a model without pricing add nothing, so an application's own usage report is not counted on top of its models.
   * @type {UsageHistoryTokensDto}
   * @memberof UserUsageHistoryResponseDto
   */
  tokens?: UsageHistoryTokensDto;
  /**
   * Present only when `available` is `true`. One entry per UTC date of the window, ascending, zero-filled.
   * @type {Array<UsageHistoryDailyEntryDto>}
   * @memberof UserUsageHistoryResponseDto
   */
  daily?: Array<UsageHistoryDailyEntryDto>;
  /**
   * Present only when `available` is `true`. Root deployments by spend descending, at most 10, followed by one `other` entry with the remainder when more than 10 have usage, then, when the history is read from the hourly rollup, `unattributed` for calls without a root. When the request named a budget, the entries are the models whose calls that budget paid for, including models called by an application or other deployment (`breakdown` `model`), or the deployments or routes the user called (`root`, `root_nested`), then `other`, then `unattributed` for paid calls without a root.
   * @type {Array<UsageHistoryModelEntryDto>}
   * @memberof UserUsageHistoryResponseDto
   */
  byModel?: Array<UsageHistoryModelEntryDto>;
  /**
   * Present only when `available` is `true` and DIAL Analytics exposes the client-identity enrichment to the caller; absent (not empty) otherwise. Sorted by spend descending. When the request named a budget, each paid model call is classified from its own request headers, so a model call made by an application may count toward that application's client rather than the client the user called the application from.
   * @type {Array<UsageHistoryClientEntryDto>}
   * @memberof UserUsageHistoryResponseDto
   */
  byClient?: Array<UsageHistoryClientEntryDto>;
}

/**
 *
 * @export
 * @interface UserUsageSessionsResponseDto
 */
export interface UserUsageSessionsResponseDto {
  /**
   * Whether DIAL Analytics answered. `true`: `period`, `currency`, `sessions` and `truncated` are present; `totals`, `withoutSession` and `daily` on a first page (a request without `cursor`); `nextCursor` when `truncated` is `true`; and `budget` when the request named one. `false`: only `reason` is present.
   * @type {boolean}
   * @memberof UserUsageSessionsResponseDto
   */
  available: boolean;
  /**
   * Present only when `available` is `false`. `not_configured`: ANALYTICS_URL is unset. `forbidden`: DIAL Analytics refused the caller's token, the caller cannot read the usage log or the `user_sessions_daily` rollup it has, or DIAL Analytics cannot run the own-rows filter. `unavailable`: timeout, network error, server error or an unexpected response. `sessions_unsupported`: the caller's DIAL Analytics schema of the usage log does not list the session columns (the recommended catalog's `usage_client_identity` enrichment and `trace_id`). `budget_unsupported`: a budget was requested, but that schema does not list its columns. The `budget` parameter also needs `budget_assignment`, so `costObject` with `policy` can still be available when it is not.
   * @type {UsageSessionsUnavailableReason}
   * @memberof UserUsageSessionsResponseDto
   */
  reason?: UsageSessionsUnavailableReason;
  /**
   * Present only when `available` is `true`. The half-open window `[from, to)`, with `name` for a `period` request or `date` for a `date` request. Every figure counts only the rows of this window.
   * @type {UsageSessionsWindowDto}
   * @memberof UserUsageSessionsResponseDto
   */
  period?: UsageSessionsWindowDto;
  /**
   * Present only when `available` is `true` and the request named a budget: every figure is then that budget's, from the model calls it paid for.
   * @type {UsageSessionsBudgetDto}
   * @memberof UserUsageSessionsResponseDto
   */
  budget?: UsageSessionsBudgetDto;
  /**
   * Present only when `available` is `true`. Always `USD`: DIAL Analytics prices carry no currency.
   * @type {string}
   * @memberof UserUsageSessionsResponseDto
   */
  currency?: string;
  /**
   * Present only when `available` is `true` on a first page (a request without `cursor`). Every session of the window. Counted rows are the caller's model calls of the window at every depth of the call chain, with a session id from the `usage_client_identity` enrichment of DIAL Analytics: calls with a `deployment_price` or a budget outcome, and chat-completions, Messages, Responses or embedding calls that failed outside an application, the rule of the `user_sessions_daily` rollup. Narrowed to a budget, the calls that budget paid for, failed ones included. Application, router, MCP, route and token-count rows are not model calls and are not counted. Every figure comes from the `user_sessions_daily` rollup when the caller's DIAL Analytics schema of it lists the request's columns, and from the usage log otherwise. The rollup does not count a priced call without a budget outcome whose `event_kind` is neither `llm_call` nor `embedding` (Messages and Responses calls ingested before DIAL Analytics 0.24.0) as a request or a turn. When the caller's schema of the usage log does not list `event_kind`, `success`, `deployment` or `budget_outcome`, the usage log counts no failed call without a price, nor, without `budget_outcome`, a refused one.
   * @type {UsageSessionsTotalsDto}
   * @memberof UserUsageSessionsResponseDto
   */
  totals?: UsageSessionsTotalsDto;
  /**
   * Present only when `available` is `true` on a first page (a request without `cursor`). The counted model calls of the window that no session lists, so a client can say what the list leaves out.
   * @type {UsageSessionsWithoutSessionDto}
   * @memberof UserUsageSessionsResponseDto
   */
  withoutSession?: UsageSessionsWithoutSessionDto;
  /**
   * Present only when `available` is `true` on a first page (a request without `cursor`). One entry per UTC date of the window, ascending, zero-filled (exactly one with `date`); the busiest day is the entry with the most sessions.
   * @type {Array<UsageSessionsDailyEntryDto>}
   * @memberof UserUsageSessionsResponseDto
   */
  daily?: Array<UsageSessionsDailyEntryDto>;
  /**
   * Present only when `available` is `true`. At most `limit` sessions (100 by default) of the whole window in the order of `sort`: by default the latest `lastRequestAt` first, then by `id`. Every figure of a session counts only its rows of the window: with `date`, that date's, so the sessions add up to the date's `totals`. There is no search, title filter or offset: read `truncated` to know whether the page is partial.
   * @type {Array<UsageSessionEntryDto>}
   * @memberof UserUsageSessionsResponseDto
   */
  sessions?: Array<UsageSessionEntryDto>;
  /**
   * Present only when `available` is `true`. Whether the window has more sessions after `sessions` in the order of `sort`; the first page's `totals` and `daily` cover them all.
   * @type {boolean}
   * @memberof UserUsageSessionsResponseDto
   */
  truncated?: boolean;
  /**
   * Present when `truncated` is `true`, unless the cursor would be longer than 8192 characters: the last listed session id takes about 6000 bytes of its UTF-8 (fewer where JSON escapes a character). Send it back as `cursor`, with the same `period` or `date`, budget and `sort`, to read the page after this one. Opaque: it keeps the first page's window end, so every later page reads the same window. A walk lists every session of a window that no longer changes. While calls still arrive on the sessions rollup, a session whose key changes moves: in a descending sort it moves in front of the cursor and is skipped for the rest of the walk, in an ascending sort it can be listed twice. Key sessions by `id`, and read the first page again when the walk must be complete. A week or month that rolls over ends the walk (`400`).
   * @type {string}
   * @memberof UserUsageSessionsResponseDto
   */
  nextCursor?: string;
}

/**
 *
 * @export
 * @interface UserUsageTotalsResponseDto
 */
export interface UserUsageTotalsResponseDto {
  /**
   * Whether DIAL Analytics answered. `true`: `period`, `currency`, `current` and `previous` are present. `false`: only `reason` is present.
   * @type {boolean}
   * @memberof UserUsageTotalsResponseDto
   */
  available: boolean;
  /**
   * Present only when `available` is `false`. `not_configured`: ANALYTICS_URL is unset. `forbidden`: DIAL Analytics refused the caller's token, the caller cannot read the usage log, or DIAL Analytics cannot run the own-rows filter. `unavailable`: timeout, network error, server error or an unexpected response, for either window. `budget_unsupported`: the caller's DIAL Analytics schema of the usage log lacks `budget_outcome` or `deployment_price`.
   * @type {UsageHistoryUnavailableReason}
   * @memberof UserUsageTotalsResponseDto
   */
  reason?: UsageHistoryUnavailableReason;
  /**
   * Present only when `available` is `true`. The requested period.
   * @type {UsageHistoryPeriod}
   * @memberof UserUsageTotalsResponseDto
   */
  period?: UsageHistoryPeriod;
  /**
   * Present only when `available` is `true`. Always `USD`: DIAL Analytics prices carry no currency.
   * @type {string}
   * @memberof UserUsageTotalsResponseDto
   */
  currency?: string;
  /**
   * Present only when `available` is `true`. The current UTC day, ISO week (Monday start) or month, from its start to the request time.
   * @type {UsageTotalsWindowDto}
   * @memberof UserUsageTotalsResponseDto
   */
  current?: UsageTotalsWindowDto;
  /**
   * Present only when `available` is `true`, always together with `current`. The previous day, ISO week or month over the same elapsed time, cut at its own end.
   * @type {UsageTotalsWindowDto}
   * @memberof UserUsageTotalsResponseDto
   */
  previous?: UsageTotalsWindowDto;
}

/**
 *
 * @export
 */
export const VersionPublicationStatus = {
  NotPublished: 'not-published',
  InReview: 'in-review',
  Published: 'published',
  Unknown: 'unknown',
} as const;
export type VersionPublicationStatus =
  (typeof VersionPublicationStatus)[keyof typeof VersionPublicationStatus];

/**
 *
 * @export
 * @interface VersionStatusEntryDto
 */
export interface VersionStatusEntryDto {
  /**
   * DIAL Core resource id of the version, as the listings return it.
   * @type {string}
   * @memberof VersionStatusEntryDto
   */
  id: string;
  /**
   * Display version of the version; empty when the resource has none.
   * @type {string}
   * @memberof VersionStatusEntryDto
   */
  version: string;
  /**
   *
   * @type {VersionPublicationStatus}
   * @memberof VersionStatusEntryDto
   */
  status: VersionPublicationStatus;
  /**
   * Folders a published version is published to, without the `public/` prefix; empty otherwise.
   * @type {Array<string>}
   * @memberof VersionStatusEntryDto
   */
  publishedFolders: Array<string>;
  /**
   * Display name of the publisher of a published version.
   * @type {string}
   * @memberof VersionStatusEntryDto
   */
  publishedBy?: string;
}

/**
 *
 * @export
 * @interface WatchConversationBodyDto
 */
export interface WatchConversationBodyDto {
  /**
   * Plain conversation sub-path (not percent-encoded, bucket-stripped), e.g. "gpt-4o__My Chat".
   * @type {string}
   * @memberof WatchConversationBodyDto
   */
  path: string;
}
/**
 *
 * @export
 * @interface WatchProjectsBodyDto
 */
export interface WatchProjectsBodyDto {
  /**
   * Unique ids of the listed projects, `projects/{bucket}/{path}` each.
   * @type {Array<string>}
   * @memberof WatchProjectsBodyDto
   */
  ids: Array<string>;
}
