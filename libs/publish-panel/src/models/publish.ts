import type { CatalogEntityType } from '@epam/ai-dial-chat-shared';

/** A single folder in the "publish to folder" destination tree. */
export interface PublishFolderNode {
  /** Full path segments to this folder, outermost first. Also serves as the unique key. */
  path: string[];
  /** Display name of this folder (its last path segment). */
  name: string;
  /** Child folders, if any. */
  children?: PublishFolderNode[];
}

/**
 * A previously published version of a catalog entity, or a previous
 * publication of an unversioned resource (e.g. a conversation).
 */
export interface PublishHistoryEntry {
  /**
   * Semantic version string, e.g. "4.0.0". `undefined` for unversioned
   * resources (e.g. a conversation), where a folder having any entry at all
   * already means "already published here" — see `usePublishFlow`.
   */
  version?: string;
  /** Unix timestamp (ms) when this version was published. */
  publishedAt: number;
  /** Folder path segments this version was published to, outermost first. */
  folderPath: string[];
  /**
   * Whether this publication requested that the publisher's own credentials
   * for the resource be published alongside it. Reports what was requested,
   * never that the credential was applied. Absent reads the same as `false` —
   * a synthesised or unversioned entry may not know.
   */
  publishCredentials?: boolean;
}

/**
 * Minimal display data for the Publish flow's entity-summary row and for
 * version-derived behavior (the replace-warning callout, the publish-history
 * section's visibility), covering both versioned entities and unversioned
 * resources (e.g. a conversation). `PublishPanel` renders a title-only row
 * from this by default; a host needing a richer summary (icon, type badge)
 * passes `renderSummary` alongside this instead.
 */
export interface PublishResourceSummary {
  /** Display title/name shown in the summary row. */
  title: string;
  /** Version, when the resource is versioned. `undefined` for conversations. */
  version?: string;
  /** Entity category. When set, the summary row renders the entity header with icon and type label instead of the title-only row. */
  type?: CatalogEntityType;
  /** URL of the entity icon, used only by the entity-header row. */
  iconUrl?: string;
}

/** Why the host blocks publishing: a short title and the sentences that explain what to do about it. */
export interface PublishBlockedReason {
  /** Heading of the warning callout. */
  title: string;
  /** Body of the warning callout, under the title. */
  message: string;
}

/** Which callout (if any) the publish panel should show below the folder picker. */
export enum PublishCalloutKind {
  /** No callout — no folder selected, or a request is in flight. */
  None = 'none',
  /** Informational callout describing who gets access once published. */
  Info = 'info',
  /** Warning callout — publishing will replace an existing version in this folder. */
  ReplaceWarning = 'replaceWarning',
  /** Warning callout — another resource already holds the published path in this folder, so publishing would be rejected. */
  TargetTaken = 'targetTaken',
  /** Warning callout — the host says publishing is not possible yet, so submit stays disabled whatever the folder is. */
  Blocked = 'blocked',
  /** Error callout — the user lacks write access to the selected folder. */
  NoAccess = 'noAccess',
  /** Error callout — the most recent submit attempt failed. */
  SubmitError = 'submitError',
}

/** Inputs used to derive the publish panel's callout and submit-button state. */
export interface PublishDerivationInput {
  /** Whether the host blocks publishing until something else changes (for example a dependency that cannot be published with the item). Wins over the folder state. Default `false`. */
  isBlocked?: boolean;
  /** Whether a destination folder is currently selected. */
  hasSelectedFolder: boolean;
  /**
   * Whether the selected folder already has this publication — this exact
   * version, for a versioned catalog entity, or any prior publication at
   * all, for an unversioned resource (e.g. a conversation).
   */
  hasExistingPublicationInFolder: boolean;
  /** Whether the current user can publish to the selected folder. */
  hasWriteAccess: boolean;
  /** Whether a publish request is currently in flight. */
  isSubmitting: boolean;
  /** Whether the most recent submit attempt failed. */
  hasSubmitError: boolean;
  /** Whether the host found another resource at the published path in the selected folder. Default `false`. */
  isTargetTaken?: boolean;
  /** Whether the host's check of the published path is still running. Default `false`. */
  isTargetChecking?: boolean;
  /**
   * Whether the selected folder's access rules are still loading. Submit stays
   * disabled meanwhile, so a publish cannot send another folder's rules, or
   * `[]`, over the folder's own; the callout is unaffected. Default `false`.
   */
  isRulesLoading?: boolean;
  /**
   * Whether resubmitting when `hasExistingPublicationInFolder` is true is
   * allowed (the host's backend overwrites the existing publication) or
   * blocked entirely (it cannot — neither catalog entities nor conversations
   * can be republished over an existing DIAL Core publication). Default `true`.
   */
  allowReplace?: boolean;
}

/** Derived, render-ready state for the publish panel. */
export interface PublishDerivedState {
  /** Which callout (if any) to show below the folder picker. */
  calloutKind: PublishCalloutKind;
  /** Whether the submit button is disabled. */
  isSubmitDisabled: boolean;
  /** Whether the submit button should show its loading/spinner state. */
  isSubmitLoading: boolean;
}

/** Combining function applied across a rule's `targets`. */
export enum PublicationRuleFunction {
  Equal = 'EQUAL',
  Contain = 'CONTAIN',
  Regex = 'REGEX',
}

/**
 * One access-restriction rule: grants access when `source`'s claim value
 * matches any of `targets` (OR) under `function`. Rules within a publish
 * request are combined with AND.
 */
export interface PublicationRule {
  /** Claim/category name this rule matches against, e.g. `'role'`. */
  source: string;
  /** Combining function applied across `targets`. */
  function: PublicationRuleFunction;
  /** Values combined with OR; exactly one pattern when `function` is `Regex`. */
  targets: string[];
}
