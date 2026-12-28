/** Namespace prefix for every `@DIAL_OVERLAY` postMessage type string. */
export const DIAL_OVERLAY_NAMESPACE = '@DIAL_OVERLAY';

/** Request message types the host can send to the embedded app. */
export enum OverlayRequestType {
  /** Fetch the active conversation's messages. */
  GetMessages = '@DIAL_OVERLAY/GET_MESSAGES',
  /** Send a new message in the active conversation. */
  SendMessage = '@DIAL_OVERLAY/SEND_MESSAGE',
  /** Set the current text content of the message input. */
  SetInputContent = '@DIAL_OVERLAY/SET_INPUT_CONTENT',
  /** Set the active conversation's system prompt. */
  SetSystemPrompt = '@DIAL_OVERLAY/SET_SYSTEM_PROMPT',
  /** Set the active conversation's temperature. */
  SetTemperature = '@DIAL_OVERLAY/SET_TEMPERATURE',
  /** Set host-provided options (theme, model, conversation, host domain). */
  SetOverlayOptions = '@DIAL_OVERLAY/SET_OVERLAY_OPTIONS',
  /** Fetch the current user's conversation list. */
  GetConversations = '@DIAL_OVERLAY/GET_CONVERSATIONS',
  /** Fetch the currently displayed (active) conversation(s). */
  GetSelectedConversations = '@DIAL_OVERLAY/GET_SELECTED_CONVERSATIONS',
  /** Navigate to and load a specific conversation by id. */
  SelectConversation = '@DIAL_OVERLAY/SELECT_CONVERSATION',
  /** Create a new conversation, persisting immediately if a first message is given. */
  CreateConversation = '@DIAL_OVERLAY/CREATE_CONVERSATION',
  /** Open the conversation composer without persisting anything. */
  CreateLocalConversation = '@DIAL_OVERLAY/CREATE_LOCAL_CONVERSATION',
  /** Delete a conversation by id. */
  DeleteConversation = '@DIAL_OVERLAY/DELETE_CONVERSATION',
  /** Rename a conversation by id. */
  RenameConversation = '@DIAL_OVERLAY/RENAME_CONVERSATION',
}

/** Event message types the embedded app sends to the host. */
export enum OverlayEventType {
  /** Sent once, immediately, before any host identity is known. */
  InitReady = '@DIAL_OVERLAY/INIT_READY',
  /** Sent once, after auth/model-load state resolves. */
  Ready = '@DIAL_OVERLAY/READY',
  /** Sent once, after the active conversation has been selected/loaded for the first time. */
  ReadyToInteract = '@DIAL_OVERLAY/READY_TO_INTERACT',
  /** Sent whenever the app finishes loading a conversation (initial load or navigation). */
  SelectedConversationLoaded = '@DIAL_OVERLAY/SELECTED_CONVERSATION_LOADED',
  /** Sent when a generation starts for the active conversation. */
  GptStartGenerating = '@DIAL_OVERLAY/GPT_START_GENERATING',
  /** Sent when a generation completes for the active conversation. */
  GptEndGenerating = '@DIAL_OVERLAY/GPT_END_GENERATING',
  /** Sent when a user (or host) stops an in-flight generation. */
  StopGenerating = '@DIAL_OVERLAY/STOP_GENERATING',
  /** Sent whenever the app's conversation list changes. */
  ConversationsUpdated = '@DIAL_OVERLAY/CONVERSATIONS_UPDATED',
}

/** Optional embed-time features a host can opt into via `ChatOverlayOptions.enabledFeatures`. */
export enum OverlayFeature {
  /** Enables the "Add app" menu's Code Apps entry. */
  CodeApps = 'code-apps',
  /**
   * Enables the catalog's Quick App creation entry, i.e. applications built
   * on an `applicationTypeSchemaId`. Schema-less applications are gated by
   * `CustomApps` instead.
   */
  SchemaApps = 'schema-apps',
  /**
   * Hides both of the catalog's app-creation entries, "Create Quick App" and
   * "Create Custom app", regardless of `SchemaApps` / `CustomApps`.
   */
  HideCustomAppCreation = 'hide-custom-app-creation',
  /** Disables the send action on the chat input without removing the button. */
  DisabledSend = 'disabled-send',
  /** Suppresses the chat input's auto-focus effect on load. */
  SkipFocusChatInputOnload = 'skip-focus-chat-input-onload',
  /**
   * Enables the "Chat settings" entry (temperature, system prompt, response
   * format) in the conversation input's "+" menu, on every screen that renders
   * that input. Disabling it removes the entry everywhere, regardless of
   * `EmptyChatSettings`.
   */
  ChatSettings = 'chat-settings',
  /**
   * Enables removing a deployment tool from the conversation input: each tool
   * chip gets a × that drops it from the row, and the "+" menu gets a "Tools"
   * entry that brings a dropped chip back. Disabling it makes every chip a
   * persistent on/off toggle that the user cannot add or remove.
   */
  RemovableTools = 'removable-tools',
  /** Enables the comment field in the negative-feedback (dislike) modal. */
  DislikeComment = 'dislike-comment',
  /** Enables attaching files to a message via the conversation input. */
  InputFiles = 'input-files',
  /** Enables like/dislike actions on assistant messages. */
  Likes = 'likes',
  /** Enables the live-chat-interaction sign-in UI affordance. */
  LiveChatInteraction = 'live-chat-interaction',
  /** Restricts (disables) changing the selected agent/model on the conversation top bar. */
  DisallowChangeAgent = 'disallow-change-agent',
  /** Hides the agent/model selector on the in-chat conversation input. */
  HideChangeAgent = 'hide-change-agent',
  /** Hides the new-conversation controls in the header/layout. */
  HideNewConversation = 'hide-new-conversation',
  /**
   * Enables the empty-chat (new conversation composer) settings UI. Narrows
   * `ChatSettings` to that screen only â both must be enabled for the entry to
   * appear there.
   */
  EmptyChatSettings = 'empty-chat-settings',
  /** Hides the model selector on the empty-chat composer screen. */
  HideEmptyChatChangeAgent = 'hide-empty-chat-change-agent',
  /** Enables the attachments-manager (`AttachmentCanvasProvider`) mount. */
  AttachmentsManager = 'attachments-manager',
  /** Enables the conversations-panel toggle button. */
  ConversationsPanelToggle = 'conversations-panel-toggle',
  /** Enables the conversations sidebar section. */
  ConversationsSection = 'conversations-section',
  /** Enables the app header. */
  Header = 'header',
  /**
   * Hides the navigation part of the mobile sidebar drawer: its items, the
   * user menu and the Usage link. The header toggle stays only while the
   * conversation list is still reachable through it.
   */
  HideNavigationMenu = 'hide-navigation-menu',
  /** Makes the conversations sidebar section open by default. */
  ShowConversationsSectionByDefault = 'showConversationsSectionByDefault',
  /** Hides the conversations panel's source filter tabs (All / My chats / Shared / Organization). */
  HideConversationsFilter = 'hide-conversations-filter',
  /** Enables the catalog (`/catalog`) route. */
  Catalog = 'catalog',
  /** Restricts the catalog to hide the current user's own/shared-with-me apps. */
  CatalogHideMyApps = 'catalog-hide-my-apps',
  /** Makes the catalog's table view the initial default (instead of grid). */
  CatalogTableView = 'catalog-table-view',
  /** Enables the file manager (`/files`) route and its navigation entry. */
  FileManager = 'file-manager',
  /** Hides the delete action on a user's own messages. */
  HideDeleteUserMessage = 'hide-delete-user-message',
  /** Hides the edit action on a user's own messages. */
  HideEditUserMessage = 'hide-edit-user-message',
  /** Hides the regenerate action on assistant messages. */
  HideRegenerateAssistantMessage = 'hide-regenerate-assistant-message',
  /** Enables the conversation-publishing entry point. */
  ConversationsPublishing = 'conversations-publishing',
  /** Enables the application-sharing entry point. */
  ApplicationsSharing = 'applications-sharing',
  /** Enables the conversation-sharing entry point. */
  ConversationsSharing = 'conversations-sharing',
  /** Enables the toolset-sharing entry point. */
  ToolsetsSharing = 'toolsets-sharing',
  /** Enables toolsets functionality. */
  Toolsets = 'toolsets',
  /** Enables prompts: the catalog's Prompts tab, its create option, and the prompt editor route. */
  Prompts = 'prompts',
  /** Enables skills: the catalog's Skills tab and the skill details panel. */
  Skills = 'skills',
  /**
   * Enables the catalog's custom-app creation entry, the editability of
   * schema-less applications, and the custom-app editor route. Applications
   * built on a schema are gated by `SchemaApps` instead.
   */
  CustomApps = 'custom-apps',
  /** Hides the user menu in the sidebar and in the mobile drawer. */
  HideUserMenu = 'hide-user-menu',
  /**
   * @deprecated The user menu always shows its name and email header, so this
   * key no longer changes anything. It is still accepted so existing hosts keep
   * working; use `HideUserMenu` to hide the whole menu.
   */
  HideUserMenuIdentity = 'hide-user-menu-identity',
  /**
   * Hides the user's preference controls — language, theme, keyboard
   * shortcuts and the default agent — in the user menu and the Settings
   * page. The Settings entry itself is gated by `HideSettingsPage`.
   */
  HideUserSettings = 'hide-user-settings',
  /** Hides the keyboard-shortcuts entry in the mobile drawer's user menu. */
  HideKeyboardShortcuts = 'hide-keyboard-shortcuts',
  /** Enables the `microphone` permission on the iframe's `allow` attribute for voice input. */
  VoiceInput = 'voice-input',
  /**
   * Renders every conversation starter, each on its own row, instead of
   * fitting as many as the measured width allows on one line and collapsing
   * the rest into a "…" dropdown. Intended for narrow embeds, where the row
   * has space for a single starter and hides the remainder behind the menu.
   */
  ShowAllStarters = 'show-all-starters',
  /**
   * Moves the conversation starters on the empty-chat screen from below the
   * input to between the greeting and the input.
   */
  StartersBelowGreeting = 'starters-below-greeting',
  /**
   * Hides the time-of-day greeting on the empty-chat screen, together with
   * the welcome-screen description rendered under it.
   */
  HideGreeting = 'hide-greeting',
  /**
   * Hides the application version label in the footer. The label is
   * diagnostic chrome an embedding host usually owns itself, and it is not
   * gated by the operator's `footer` capability flag.
   */
  HideFooterVersion = 'hide-footer-version',
  /**
   * Renders the selected agent's own `description` on the empty-chat screen,
   * above the greeting and the input, as markdown. Independent of the
   * operator-wide welcome-screen description, which renders under the
   * greeting for every agent alike.
   */
  ShowAgentDescription = 'show-agent-description',
  /**
   * Disables flipping through the conversation's previously sent messages
   * with the Up/Down arrow keys in the chat input. The arrow keys then only
   * move the caret, as in any other textarea.
   */
  DisableInputHistoryNavigation = 'disable-input-history-navigation',
  /**
   * Hides conversation export: the per-conversation "Export" entry and the
   * conversations panel's "Export all" entry. Import stays available.
   */
  HideConversationExport = 'hide-conversation-export',
  /**
   * Hides conversation import: the conversations panel's "Import" entry.
   * Export stays available.
   */
  HideConversationImport = 'hide-conversation-import',
  /**
   * Hides Settings: the Settings entry in the sidebar user menu, on desktop
   * and in the mobile drawer. A direct `/settings` URL redirects to `/`. The
   * Usage page is gated by `HideUsagePage` instead.
   */
  HideSettingsPage = 'hide-settings-page',
  /**
   * Hides the Usage page: the sidebar footer's Usage link and the usage-limits
   * popover's "Full usage" link. A direct `/usage` URL redirects to `/`.
   */
  HideUsagePage = 'hide-usage-page',
  /**
   * Renders the theme logo in the desktop top bar, centered between the
   * conversation controls and the sources toggle. The mobile header shows the
   * logo whenever `Header` is on; with `Header` off, this key still renders
   * the mobile header row carrying only the logo.
   */
  ShowHeaderLogo = 'show-header-logo',
  /**
   * Renders the theme's welcome icon (`images.chat-welcome-icon`) above the
   * greeting on the empty-chat screen. Nothing renders when the active theme
   * defines no such image.
   */
  ShowWelcomeIcon = 'show-welcome-icon',
  /**
   * Keeps the unsent text and skill mentions of each existing conversation's
   * input for the tab session, restoring them when the conversation is opened
   * again. Disabling it stops saving and restoring, and discards the drafts
   * already stored. The New Chat screen never keeps a draft.
   */
  ConversationDrafts = 'conversation-drafts',
  /**
   * Hides the sparkles icon the UI kit renders by default on every
   * conversation-starter pill, leaving a label-only button.
   */
  HideStarterIcon = 'hide-starter-icon',
  /**
   * Shows the theme's full `logo` in the mobile header instead of its
   * `favicon`. Without a `logo` in the theme the header keeps the `favicon`.
   * The desktop top bar and the navigation sidebar are unaffected.
   */
  ShowMobileHeaderFullLogo = 'show-mobile-header-full-logo',
  /**
   * Makes a click on an inline citation marker always open the citation card
   * (preview, download and source details), including for a marker that cites
   * a single file, which otherwise opens the preview directly.
   */
  AlwaysShowCitationCard = 'always-show-citation-card',
}

/**
 * Wire values a host may still be sending that were renamed, mapped to the
 * canonical `OverlayFeature` member. Accepted for backward compatibility on a
 * transitional basis: a deprecated value resolves to its replacement instead of
 * being dropped. Remove an entry once hosts have migrated, and record the
 * rename in the migration guide's "Renamed flags" table.
 */
export const DEPRECATED_OVERLAY_FEATURE_ALIASES: Readonly<
  Record<string, OverlayFeature>
> = {
  /* Renamed because it gates Quick Apps, not schema-less custom applications. */
  'custom-applications': OverlayFeature.SchemaApps,
};

const OVERLAY_FEATURE_WIRE_VALUES = new Set<string>(
  Object.values(OverlayFeature),
);

/**
 * Resolves a raw wire value to an `OverlayFeature`, accepting the deprecated
 * aliases in `DEPRECATED_OVERLAY_FEATURE_ALIASES`. Returns `undefined` for an
 * unrecognized value so the caller can drop it and warn.
 */
export const resolveOverlayFeature = (
  value: string,
): OverlayFeature | undefined =>
  OVERLAY_FEATURE_WIRE_VALUES.has(value)
    ? (value as OverlayFeature)
    : DEPRECATED_OVERLAY_FEATURE_ALIASES[value];

/** Controls how an overlay starts authentication for a configured provider. */
export enum OverlayAuthUiMode {
  /** Opens authentication in a separate browser window or tab. */
  External = 'external',
  /** Navigates the embedded overlay window through authentication. */
  SameWindow = 'sameWindow',
}

/** Machine-readable reasons why an overlay request could not be completed. */
export enum OverlayRequestErrorCode {
  /** The method requires an open conversation, but the composer is currently shown. */
  ActiveConversationUnavailable = 'ACTIVE_CONVERSATION_UNAVAILABLE',
  /** The method requires the conversation-list integration, but it is not available. */
  ConversationListUnavailable = 'CONVERSATION_LIST_UNAVAILABLE',
  /** The request payload does not match the method contract. */
  InvalidPayload = 'INVALID_PAYLOAD',
  /** The embedded chat failed while executing the requested operation. */
  RequestExecutionFailed = 'REQUEST_EXECUTION_FAILED',
}

/** Why one part of a request payload was refused. */
export enum OverlayPayloadIssueReason {
  /** A value that must be a plain object is something else. */
  NotAnObject = 'NOT_AN_OBJECT',
  /** A key the contract does not define. */
  UnknownField = 'UNKNOWN_FIELD',
  /** The serialized value exceeds its byte limit. */
  TooLarge = 'TOO_LARGE',
  /** A map has more entries than its limit allows. */
  TooManyEntries = 'TOO_MANY_ENTRIES',
  /** A token name outside the overridable colour families or their name grammar. */
  TokenNotAllowed = 'TOKEN_NOT_ALLOWED',
  /** A token value that is not an accepted colour value. */
  InvalidColor = 'INVALID_COLOR',
  /** A celebration pack reference that breaks the event id, pack id or version grammar. */
  InvalidPackRef = 'INVALID_PACK_REF',
}

/** One refused part of a request payload, located by path; never carries the refused value. */
export interface OverlayPayloadIssue {
  /** Dotted key path from the payload field, e.g. `appearance.tokens.bg-layer-base`; an unsafe key is written as its index, e.g. `appearance.tokens[2]`. */
  path: string;
  /** Why that part was refused. */
  reason: OverlayPayloadIssueReason;
}

/** Structured failure returned for an overlay request. */
export interface OverlayRequestError {
  /** Stable code suitable for programmatic handling. */
  code: OverlayRequestErrorCode;
  /** Human-readable explanation suitable for logs and diagnostics. */
  message: string;
  /** What failed, present only with `INVALID_PAYLOAD`. */
  issues?: OverlayPayloadIssue[];
}

/** Colour-token families an embedding host may override through `OverlayAppearance.tokens`. */
export enum OverlayAppearanceTokenFamily {
  /** Background tokens, e.g. `bg-layer-base`. */
  Bg = 'bg-',
  /** Text tokens, e.g. `text-primary`. */
  Text = 'text-',
  /** Stroke and border tokens, e.g. `stroke-accent`. */
  Stroke = 'stroke-',
}

/**
 * A registered celebration pack version. Its grammar matches the chat BFF's
 * theme catalog bindings (`THEME_PACK_ID_PATTERN`, `THEME_PACK_VERSION_PATTERN`).
 */
export interface OverlayAppearancePackRef {
  /** Pack id: lowercase kebab-case, at most 64 characters. */
  packId: string;
  /** Strict semver without pre-release or build metadata, e.g. `1.0.0`. */
  version: string;
}

/** Host appearance overrides for the embedded app: colour tokens and celebration pack references only. */
export interface OverlayAppearance {
  /** Colour-token name without the `--` prefix → colour value; names start with an `OverlayAppearanceTokenFamily`. */
  tokens?: Record<string, string>;
  /** Celebration event id → the pack version to prefer for that event. */
  celebrationPacks?: Record<string, OverlayAppearancePackRef>;
}

/** Appearance contract version this protocol defines. */
export const OVERLAY_APPEARANCE_CAPABILITY_VERSION = 1;

/** Optional protocol features the embedded app supports, as advertised in `SET_OVERLAY_OPTIONS/RESPONSE`. */
export interface OverlayCapabilities {
  /** Highest `appearance` contract version the app accepts; absent when it does not support `appearance`. */
  appearance?: number;
}

/** Settled outcome of an agent execution stage carried over the protocol. */
export enum OverlayStageStatus {
  /** The stage completed successfully. */
  Completed = 'completed',
  /** The stage encountered an error. */
  Failed = 'failed',
}

/**
 * One agent execution stage (a tool call, retrieval step, or reasoning step)
 * projected into the protocol. A host reads these to react to what an agent
 * did — e.g. refreshing its own view when a particular tool has run.
 */
export interface OverlayMessageStage {
  /** Zero-based ordering key, stable across updates to the same stage. */
  index: number;
  /** Human-readable stage label, e.g. `'Lookup available terms'`. */
  name: string;
  /** `null` while the stage is still running; a settled value once it finishes. */
  status: OverlayStageStatus | null;
  /** Text content accumulated for this stage, when the agent produced any. */
  content?: string;
  /** Short source/category label shown beside the name, e.g. `'MCP'`. */
  tag?: string;
}

/** Minimal message shape carried in overlay protocol payloads. */
export interface OverlayChatMessage {
  /** Message id. */
  id: string;
  /** Author role, e.g. `'user'`, `'assistant'`, or `'system'`. */
  role: string;
  /** Message text content. */
  content: string;
  /**
   * Agent execution stages attached to this message, omitted when it has
   * none. Stage attachments are not carried — the protocol projects labels,
   * status, and text only.
   */
  stages?: OverlayMessageStage[];
}

/** Host-agnostic conversation projection for the overlay protocol. */
export interface OverlayConversation {
  /** Conversation id. */
  id: string;
  /** Conversation title. */
  title: string;
  /** Epoch milliseconds of the conversation's last update. */
  updatedAt: number;
  /** Whether the conversation is pinned. */
  isPinned: boolean;
  /** Whether the current user has read-only access. */
  isReadonly: boolean;
  /** Whether the conversation was shared with the current user. */
  sharedWithMe: boolean;
  /** Whether the conversation was published with the current user. */
  publishedWithMe: boolean;
}

/** Error signal carried by conversation-list method responses. */
export interface OverlayConversationError {
  /** `NOT_FOUND` for an unknown/inaccessible id, `FORBIDDEN` for a read-only/shared-without-write-access conversation, `INVALID_ARGUMENT` for a rejected value (e.g. blank rename). */
  code: 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID_ARGUMENT';
  /** Human-readable description of the failure. */
  message: string;
}

/** Options passed to `ChatOverlay`'s constructor. */
export interface ChatOverlayOptions {
  /** Full URL of the chat app instance to embed (origin + optional path). */
  domain: string;
  /** Milliseconds to wait for a request's response before rejecting. Defaults to `10000`. */
  requestTimeout?: number;
  /**
   * Inline CSS properties applied to the loader element while it is visible.
   * A `display` entry is dropped once `loaderHideEvent` arrives — use
   * `loaderHideEvent` to control visibility, not `display`.
   */
  loaderStyles?: Record<string, string>;
  /** CSS class applied to the loader element. */
  loaderClass?: string;
  /** Custom HTML rendered inside the loader element, replacing the default spinner. */
  loaderInnerHTML?: string;
  /** Event whose receipt hides the loader. Defaults to `OverlayEventType.Ready`. */
  loaderHideEvent?: OverlayEventType;
  /** Embed-time features to enable, e.g. microphone access for voice input. */
  enabledFeatures?: OverlayFeature[];
  /** Theme name applied to the embedded app. */
  theme?: string;
  /**
   * Appearance overrides applied over the theme by an app that advertises the
   * `appearance` capability; `null` clears them. Ignored by older apps.
   */
  appearance?: OverlayAppearance | null;
  /** Called when the app rejects the handshake's `appearance`; the overlay then continues without it. */
  onAppearanceRejected?: (error: OverlayRequestError) => void;
  /** Deployment/model id to select in the embedded app. */
  modelId?: string;
  /** Conversation id the embedded app should load and display. */
  overlayConversationId?: string;
  /** Per-provider authentication UI behavior configured by the embedding host. */
  auth?: {
    providerUiModes?: Record<string, OverlayAuthUiMode>;
    /**
     * Provider id whose login the embedded app starts on its own, with no user
     * interaction, while the session is unauthenticated. Presence enables the
     * behavior — there is no separate boolean — and the same provider must be
     * mapped to `OverlayAuthUiMode.SameWindow` in `providerUiModes`, because
     * only that path navigates the iframe itself.
     */
    autoSignInProvider?: string;
  };
}

/** Payload of a `SET_OVERLAY_OPTIONS` request. */
export interface SetOverlayOptionsPayload {
  /** Origin of the host page, used by the app to target responses/events. */
  hostDomain: string;
  /** Theme name to apply, if provided. */
  theme?: string;
  /** Appearance overrides: absent keeps the current ones, `null` clears them, an object replaces them all. */
  appearance?: OverlayAppearance | null;
  /** Deployment/model id to select, if provided. */
  modelId?: string;
  /** Conversation id to navigate to and load, if provided. */
  overlayConversationId?: string;
  /**
   * UI-feature keys that replace (not merge with) the app's current effective
   * UI-feature set, if provided. Array only — no comma-separated-string form.
   */
  enabledFeatures?: string[];
  /** Opaque per-provider authentication UI modes supplied by the host. */
  authProviderUiModes?: Record<string, string>;
  /** Opaque wire form of `ChatOverlayOptions.auth.autoSignInProvider`. */
  authAutoSignInProvider?: string;
}

/** Payload of a `SEND_MESSAGE` request. */
export interface SendMessagePayload {
  /** Text content of the message to send. */
  content: string;
}

/** Payload of a `SET_INPUT_CONTENT` request. */
export interface SetInputContentPayload {
  /** Text content to set in the message input. */
  content: string;
}

/** Payload of a `SET_SYSTEM_PROMPT` request. */
export interface SetSystemPromptPayload {
  /** System prompt to persist on the active conversation. */
  systemPrompt: string;
}

/** Payload of a `SET_TEMPERATURE` request. */
export interface SetTemperaturePayload {
  /** Temperature value to persist on the active conversation. */
  temperature: number;
}

/** Payload of a `SELECT_CONVERSATION` request. */
export interface SelectConversationPayload {
  /** Id of the conversation to select. */
  id: string;
}

/** Payload of a `DELETE_CONVERSATION` request. */
export interface DeleteConversationPayload {
  /** Id of the conversation to delete. */
  id: string;
}

/** Payload of a `RENAME_CONVERSATION` request. */
export interface RenameConversationPayload {
  /** Id of the conversation to rename. */
  id: string;
  /** New title for the conversation. */
  newName: string;
}

/** Payload of a `CREATE_CONVERSATION` request. */
export interface CreateConversationPayload {
  /** Deployment/model id to create the conversation with, if given. */
  deploymentId?: string;
  /** Initial message to persist immediately. Omitted/blank opens the composer instead. */
  firstMessage?: string;
}

/** Response payload of a `GET_MESSAGES` request. */
export interface GetMessagesResponse {
  /** Messages in the active conversation. */
  messages: OverlayChatMessage[];
}

/** Response payload of a `SEND_MESSAGE` request. */
export interface SendMessageResponse {
  /** Messages in the active conversation after the send. */
  messages: OverlayChatMessage[];
}

/** Response payload of a `SET_SYSTEM_PROMPT` request. */
export interface SetSystemPromptResponse {
  /** System prompt value that was persisted. */
  systemPrompt: string;
}

/** Response payload of a `SET_TEMPERATURE` request. */
export interface SetTemperatureResponse {
  /** Temperature value that was persisted. */
  temperature: number;
}

/** Response payload of a `SET_OVERLAY_OPTIONS` request. */
export interface SetOverlayOptionsResponse {
  /** Whether the supplied options were applied (`false` only signals a fallback, never a thrown error). */
  applied: boolean;
  /** Optional features the app supports; absent from apps that predate capability advertisement. */
  capabilities?: OverlayCapabilities;
}

/** Response payload of a `GET_CONVERSATIONS` request. */
export interface GetConversationsResponse {
  /** The current user's conversation list. */
  conversations: OverlayConversation[];
}

/** Response payload of a `GET_SELECTED_CONVERSATIONS` request. */
export interface GetSelectedConversationsResponse {
  /** Currently displayed conversation(s); empty when no conversation is mounted. */
  conversations: OverlayConversation[];
}

/** Response payload of a `SELECT_CONVERSATION` request. */
export interface SelectConversationResponse {
  /** The now-selected conversation's projection, present on success. */
  conversation?: OverlayConversation;
  /** Present when the selection failed. */
  error?: OverlayConversationError;
}

/** Response payload of a `CREATE_CONVERSATION` request. */
export interface CreateConversationResponse {
  /** The created conversation's projection, or `null` when the composer path was taken. */
  conversation: OverlayConversation | null;
  /** Present when creation failed. */
  error?: OverlayConversationError;
}

/** Response payload of a `CREATE_LOCAL_CONVERSATION` request. */
export interface CreateLocalConversationResponse {
  /** Always `null` — the composer opens without persisting anything. */
  conversation: null;
}

/** Response payload of a `DELETE_CONVERSATION` request. */
export interface DeleteConversationResponse {
  /** Present when deletion failed. */
  error?: OverlayConversationError;
}

/** Response payload of a `RENAME_CONVERSATION` request. */
export interface RenameConversationResponse {
  /** The renamed conversation's projection, present on success. */
  conversation?: OverlayConversation;
  /** Present when the rename failed. */
  error?: OverlayConversationError;
}

/**
 * A request message sent from the host (library) to the embedded app.
 * `type` is always `'${OverlayRequestType}'`.
 */
export interface OverlayMessageRequest<TPayload = unknown> {
  /** Full wire type string, one of the `OverlayRequestType` values. */
  type: `${OverlayRequestType}`;
  /** Unique id used to match this request to its response. */
  requestId: string;
  /**
   * Epoch milliseconds after which the embedded app must stop waiting for
   * prerequisites (such as an active conversation bridge) and drop the request.
   */
  expiresAt?: number;
  /** Request-specific payload. */
  payload?: TPayload;
}

/**
 * A response message sent from the embedded app to the host (library),
 * answering a specific request by `requestId`.
 */
export interface OverlayMessageResponse<TPayload = unknown> {
  /** Full wire type string, always `'${OverlayRequestType}/RESPONSE'`. */
  type: `${OverlayRequestType}/RESPONSE`;
  /** `requestId` of the request this message answers. */
  requestId: string;
  /** Response-specific payload. */
  payload?: TPayload;
  /** Present when the embedded chat could not complete the request. */
  error?: OverlayRequestError;
}

/**
 * An event message sent from the embedded app to the host (library),
 * with no associated request (no `requestId` field).
 */
export interface OverlayMessageEvent<TPayload = unknown> {
  /** Full wire type string, one of the `OverlayEventType` values. */
  type: `${OverlayEventType}`;
  /** Event-specific payload. */
  payload?: TPayload;
}

/** Narrows an arbitrary value to a well-formed `OverlayMessageRequest`. */
export const isOverlayMessageRequest = (
  data: unknown,
): data is OverlayMessageRequest => {
  if (typeof data !== 'object' || data === null) {
    return false;
  }
  const candidate = data as Record<string, unknown>;
  return (
    typeof candidate.type === 'string' &&
    (Object.values(OverlayRequestType) as string[]).includes(candidate.type) &&
    typeof candidate.requestId === 'string' &&
    (!('expiresAt' in candidate) ||
      (typeof candidate.expiresAt === 'number' &&
        Number.isFinite(candidate.expiresAt)))
  );
};

/** Narrows an arbitrary value to a well-formed `OverlayMessageResponse`. */
export const isOverlayMessageResponse = (
  data: unknown,
): data is OverlayMessageResponse => {
  if (typeof data !== 'object' || data === null) {
    return false;
  }
  const candidate = data as Record<string, unknown>;
  if (
    typeof candidate.type !== 'string' ||
    typeof candidate.requestId !== 'string'
  ) {
    return false;
  }
  const hasKnownResponseType = (
    Object.values(OverlayRequestType) as string[]
  ).some((requestType) => candidate.type === `${requestType}/RESPONSE`);
  if (!hasKnownResponseType) {
    return false;
  }
  if (!('error' in candidate)) {
    return true;
  }
  const error = candidate.error;
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as Record<string, unknown>).code === 'string' &&
    (Object.values(OverlayRequestErrorCode) as string[]).includes(
      (error as Record<string, unknown>).code as string,
    ) &&
    typeof (error as Record<string, unknown>).message === 'string'
  );
};

/** Narrows an arbitrary value to a well-formed `OverlayMessageEvent`. */
export const isOverlayMessageEvent = (
  data: unknown,
): data is OverlayMessageEvent => {
  if (typeof data !== 'object' || data === null) {
    return false;
  }
  const candidate = data as Record<string, unknown>;
  return (
    typeof candidate.type === 'string' &&
    (Object.values(OverlayEventType) as string[]).includes(candidate.type) &&
    !('requestId' in candidate)
  );
};
