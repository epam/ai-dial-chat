import type { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import type {
  FolderDestination,
  PublicationRule,
  PublishBlockedReason,
  PublishDependenciesLabels,
  PublishDependency,
  VersionHistorySectionProps,
  PublishFolderNode,
  PublishFooterLabels,
  PublishHistoryEntry,
  PublishPanelLabels,
} from '@epam/ai-dial-publish-panel';
import type { CSSProperties, ReactNode } from 'react';
import type {
  CredentialsLevel,
  ToolsetAuthenticationType,
} from '../types/toolset-auth';
import type { UnpublishOutcome } from '../types/unpublish-outcome';
import type { CatalogItem } from './catalog-item';
import type {
  CatalogAboutFooterRenderProps,
  CatalogDetailsIdentityRenderProps,
} from './details-slots';
import type {
  CatalogContentFilePreview,
  CatalogContentFileTreeRenderProps,
} from './item-details-data';

/** Code-block, table and formula labels forwarded to every `MarkdownRenderer` the catalog renders, derived from `ItemDetailsTexts`. */
export interface CatalogMarkdownLabels {
  /** Accessible label for a code block's copy button. */
  codeBlockCopyLabel?: string;
  /** Status announced after a code block has been copied. */
  codeBlockCopiedLabel?: string;
  /** Accessible label for a code block's download button. */
  codeBlockDownloadLabel?: string;
  /** Accessible label for a table's scrollable region. */
  tableScrollRegionAriaLabel?: string;
  /** Accessible label for a block formula's scrollable region. */
  mathScrollRegionAriaLabel?: string;
}

/** Text overrides for all user-visible strings in `DetailsPanel`. */
export interface ItemDetailsTexts {
  /** "Share" action button label. Default: `'Share'`. */
  shareLabel?: string;
  /** Label of the "Copy link" header button. Default: `'Copy link'`. */
  copyLinkLabel?: string;
  /** Status announced after the direct link has been copied. Default: `'Link copied'`. */
  linkCopiedLabel?: string;
  /** Status announced when copying the direct link fails. Default: `'Could not copy the link'`. */
  copyLinkFailedLabel?: string;
  /** "Connect" tab label (resource ID, endpoint, and code snippets). Default: `'Connect'`. */
  tabConnectLabel?: string;
  /** Accessible label for the icon-only "Manage" button (opens the Edit/Publish/Delete menu). Default: `'Manage'`. */
  manageActionLabel?: string;
  /** "About" tab label. Default: `'About'`. */
  tabAboutLabel?: string;
  /** Content tab label, shown for items carrying a text body. Default: `'Details'`. */
  tabContentLabel?: string;
  /** "Overview" tab label. Default: `'Overview'`. */
  tabOverviewLabel?: string;
  /** "Pricing" tab label. Default: `'Pricing'`. */
  tabPricingLabel?: string;
  /** "Limits" tab label. Default: `'Limits'`. */
  tabLimitsLabel?: string;
  /** Empty-state text for an About tab with no description or topics, and an Overview tab with no sections. Default: `'No data'`. */
  emptyTabLabel?: string;
  /** Accessible label for the details panel `role="dialog"`. Default: `'Item details'`. */
  ariaLabel?: string;
  /** Accessible label for the close button. Default: `'Close'`. */
  closeAriaLabel?: string;
  /** Accessible label for the star button when the item is not starred. Default: `'Add to favorites'`. */
  addToFavoritesAriaLabel?: string;
  /** Accessible label for the star button when the item is already starred. Default: `'Remove from favorites'`. */
  removeFromFavoritesAriaLabel?: string;
  /** "Yes" label for boolean-true spec values. Default: `'Yes'`. */
  overviewYesLabel?: string;
  /** "No" label for boolean-false spec values. Default: `'No'`. */
  overviewNoLabel?: string;
  /** "Tools" tab label. Default: `'Tools'`. */
  tabToolsLabel?: string;
  /** Accessible label for the Content tab's file picker. Default: `'Select file'`. */
  contentFileSelectorAriaLabel?: string;
  /** Returns the file-count text shown beside the picker. Default: ``(count) => `${count} files` ``. */
  contentFileCountLabel?: (count: number) => string;
  /** Status text announced while a picked file's content loads. Default: `'Loading file'`. */
  contentFileLoadingLabel?: string;
  /** Body text shown when a picked file cannot be read. Default: `'Failed to load this file.'`. */
  contentFileErrorLabel?: string;
  /** Body text shown when a picked file's preview type is `unsupported`. Default: `'Preview is not supported for this file'`. */
  contentFileUnsupportedLabel?: string;
  /** Placeholder and accessible name of the Tools tab's search field. Default: `'Search...'`. */
  toolsSearchPlaceholder?: string;
  /** Accessible name of the Tools search field's clear button. Default: `'Clear search'`. */
  toolsSearchClearLabel?: string;
  /** Returns the tool-count text above the Tools list. Default: ``(count) => `${count} tools` ``. */
  toolsCountLabel?: (count: number) => string;
  /** Text shown when the Tools search matches no tool. Default: `'No results found'`. */
  toolsNoResultsLabel?: string;
  /** Label on the "Featured" tag chip shown when the entity is featured. Default: `'Featured'`. */
  featuredLabel?: string;
  /**
   * Visible entity type in the header, per type (e.g. translated names). A
   * type that is absent keeps the raw `item.type` value (`'TOOLSET'`, …).
   */
  entityTypeLabels?: Partial<Record<CatalogEntityType, string>>;
  /** Label on the header badge shown when `item.details?.limits?.status` is `CatalogLimitStatus.RunningLow`. Default: `'Running low'`. */
  limitRunningLowLabel?: string;
  /** Label on the header badge shown when `item.details?.limits?.status` is `CatalogLimitStatus.LimitReached`. Default: `'Limit reached'`. */
  limitReachedLabel?: string;
  /** Primary action button label. Default: `'Use in chat'`. */
  primaryActionLabel?: string;
  /** "Publish" action button label. Default: `'Publish'`. */
  publishLabel?: string;
  /** Title shown in the panel header while the Publish view is open. Default: `'Publish'`. */
  publishTitle?: string;
  /** Title shown in the panel header while the Publish folder view is open. Default: `'Change folder'`. */
  publishChangeFolderTitle?: string;
  /** Accessible label for the back button that returns from the Publish view to details. Default: `'Back'`. */
  backToDetailsAriaLabel?: string;
  /** When `false`, the primary action button is hidden. Default: `true`. */
  hasPrimaryAction?: boolean;
  /** "Edit" action button label. Default: `'Edit'`. */
  editActionLabel?: string;
  /** "Download" action button label. Default: `'Download'`. */
  downloadActionLabel?: string;
  /** "Resource" section heading in the API tab. Default: `'Resource'`. */
  apiResourceSectionLabel?: string;
  /** "Code snippet" section heading in the API tab. Default: `'Code snippet'`. */
  apiSnippetSectionLabel?: string;
  /** "Model ID" row label in the API tab. Default: `'Model ID'`. */
  apiModelIdLabel?: string;
  /** Title shown in the single-endpoint code block's header in the Connect tab. Default: `'Endpoint'`. */
  apiEndpointLabel?: string;
  /** "Endpoint" section heading above the multi-endpoint selector in the Connect tab. Default: `'Endpoint'`. */
  apiEndpointSectionLabel?: string;
  /** "Request example" row label in the API tab. Default: `'Request example'`. */
  apiRequestExampleLabel?: string;
  /** "Response schema" row label in the API tab. Default: `'Response schema'`. */
  apiResponseSchemaLabel?: string;
  /** Accessible label for the copy-to-clipboard button on API snippets, and on code blocks in markdown descriptions and content. Default: `'Copy'` on API snippets, `'Copy code'` on markdown code blocks. */
  copyCodeAriaLabel?: string;
  /** Message announced through the code block's live region once a copy completes, on API snippets and markdown code blocks. Default: `'Copied!'`. */
  copiedCodeStatusLabel?: string;
  /** Accessible label for the download button on code blocks in markdown descriptions and content. Default: `'Download code'`. */
  downloadCodeAriaLabel?: string;
  /** Accessible label for a table's horizontally scrollable region in markdown descriptions and content. Default: `'Scrollable table'`. */
  tableScrollRegionAriaLabel?: string;
  /** Accessible label for a block formula's horizontally scrollable region in markdown descriptions and content. Default: `'Scrollable formula'`. */
  mathScrollRegionAriaLabel?: string;
  /** "Token pricing" section heading in the Pricing tab. Default: `'Token pricing'`. */
  pricingPricesSectionLabel?: string;
  /** Price section heading in the Pricing tab when prices are quoted per character. Default: `'Character pricing'`. */
  pricingCharacterPricesSectionLabel?: string;
  /** "Usage limits" section heading in the Pricing tab. Default: `'Usage limits'`. */
  pricingLimitsSectionLabel?: string;
  /** Loading text announced while a fetched details-body skeleton is visible. Default: `'Loading details'`. */
  detailsLoadingAriaLabel?: string;
  /** "Log in" action button label, shown when the item's credentials are not signed in. Default: `'Log in'`. */
  loginActionLabel?: string;
  /** "Log out" action button label, shown when the item's credentials are signed in. Default: `'Log out'`. */
  logoutActionLabel?: string;
  /**
   * Returns the "Manage credentials"/"Manage API keys" action button label
   * for an admin managing a public item, given its authentication type.
   * Default: `(type) => type === ToolsetAuthenticationType.ApiKey ? 'Manage API keys' : 'Manage credentials'`.
   */
  manageCredentialsActionLabel?: (
    authenticationType: ToolsetAuthenticationType,
  ) => string;
  /** Status label shown next to a signed-in row, and as the accessible name of its checkmark indicator. Default: `'Signed in'`. */
  credentialsSignedInLabel?: string;
  /** Status label shown next to a signed-out row. Default: `'Signed out'`. */
  credentialsSignedOutLabel?: string;
  /** Confirmation dialog message shown before logging out. Default: `'Are you sure you want to log out?'`. */
  logoutConfirmMessage?: string;
  /**
   * Returns the confirmation dialog message shown before deleting an API
   * key, given which level's key is being deleted. Default:
   * `(level) => level === CredentialsLevel.Global ? 'Are you sure you want to delete the organization API key?' : 'Are you sure you want to delete your personal API key?'`.
   */
  deleteApiKeyConfirmMessage?: (level: CredentialsLevel) => string;
  /** Label for the API key input field. Default: `'API key'`. */
  apiKeyFieldLabel?: string;
  /** Validation error shown under the API key input when "Add" is submitted with an empty value. Default: `'API key is required.'`. */
  apiKeyRequiredErrorMessage?: string;
  /**
   * Returns the hint shown under an API key input, given the configured key
   * header name. Rendered only when `credentials.apiKeyHeader` is set, and
   * linked to the input via `aria-describedby`. Default:
   * `(header) => \`Enter your API key value for "${header}" header\``.
   */
  apiKeyHeaderHint?: (header: string) => string;
  /** Accessible label for the logged-out warning icon on catalog card avatars, and the text shown in its hover tooltip. Default: `'Authorize to use this toolset.'`. */
  credentialsBadgeLoggedOutLabel?: string;
  /**
   * Top action button label when the item requires an API key and the
   * current user has not added their personal key yet. Default: `'API key'`.
   */
  apiKeyActionLabel?: string;
  /**
   * Top action button label when the item requires an API key and the
   * current user already has a personal key on file. Default: `'Change API key'`.
   */
  changeApiKeyActionLabel?: string;
  /** Title of the personal API-key popover opened from the top action button. Default: `'Personal API key'`. */
  personalApiKeyPanelTitle?: string;
  /** Confirmation line shown in the personal API-key popover once a key is on file. Default: `'Personal key has been added'`. */
  personalApiKeyAddedMessage?: string;
  /** Confirmation line shown in the admin credentials-management row once that level's API key is on file. Default: `'Key has been configured'`. */
  apiKeyConfiguredMessage?: string;
  /** "Add" action label for submitting a new API key. Default: `'Add'`. */
  addApiKeyActionLabel?: string;
  /** Status text announced to assistive tech while an API key is being added. Default: `'Adding'`. */
  addingApiKeyStatusLabel?: string;
  /**
   * Returns the caption shown under an on-file API key, given an
   * already-formatted relative time. Default: `(when) => \`Added ${when}\``.
   */
  apiKeyAddedLabel?: (when: string) => string;
  /**
   * Returns the banner title shown when the current user is not signed in
   * personally but organization-wide credentials keep the item usable,
   * given the item's authentication type. Default:
   * `(type) => type === ToolsetAuthenticationType.ApiKey ? 'You are currently using organization API key to access this toolset.' : 'You are currently using organization credentials to access this toolset.'`.
   */
  orgFallbackBannerTitle?: (
    authenticationType: ToolsetAuthenticationType,
  ) => string;
  /**
   * Returns the banner description paired with `orgFallbackBannerTitle`,
   * given the item's authentication type. Default:
   * `(type) => type === ToolsetAuthenticationType.ApiKey ? 'Configure your personal API key to have access to your data.' : 'Login using personal account to have access to your data.'`.
   */
  orgFallbackBannerDescription?: (
    authenticationType: ToolsetAuthenticationType,
  ) => string;
  /**
   * Returns the banner title shown to an admin when organization-wide
   * credentials are active, given the item's authentication type. Default:
   * `(type) => type === ToolsetAuthenticationType.ApiKey ? 'Signed in with organization API key.' : 'Signed in with organization credentials.'`.
   */
  orgCredentialsActiveBannerTitle?: (
    authenticationType: ToolsetAuthenticationType,
  ) => string;
  /**
   * Returns the banner title shown to an admin when their own personal
   * credentials are active (and take precedence over any organization-wide
   * credentials), given the item's authentication type. Default:
   * `(type) => type === ToolsetAuthenticationType.ApiKey ? 'Signed in with personal API key.' : 'Signed in with personal credentials.'`.
   */
  personalCredentialsActiveBannerTitle?: (
    authenticationType: ToolsetAuthenticationType,
  ) => string;
  /**
   * Returns the title of the admin credentials-management sub-screen, given
   * the item's authentication type. Default:
   * `(type) => type === ToolsetAuthenticationType.ApiKey ? 'Toolset API keys' : 'Toolset credentials'`.
   */
  credentialsManagementTitle?: (
    authenticationType: ToolsetAuthenticationType,
  ) => string;
  /**
   * Returns the description shown under the identity chip in the admin
   * credentials-management sub-screen, given the item's authentication
   * type. Default:
   * `(type) => 'Select which account to use with this toolset — personal or organization. If both are configured, personal credentials will be used by default' + (type === ToolsetAuthenticationType.ApiKey ? ' for toolset access.' : '.')`.
   */
  credentialsManagementDescription?: (
    authenticationType: ToolsetAuthenticationType,
  ) => string;
  /** Row label for the current user's own credentials in the admin management sub-screen. Default: `'Personal credentials'`. */
  personalCredentialsLabel?: string;
  /** Row description for the current user's own credentials in the admin management sub-screen. Default: `'These credentials apply only to your account.'`. */
  personalCredentialsDescription?: string;
  /** Row label for organization-wide credentials in the admin management sub-screen. Default: `'Organization credentials'`. */
  organizationCredentialsLabel?: string;
  /** Row description for organization-wide credentials in the admin management sub-screen. Default: `'Once added, these credentials will grant all users in your organization access to this toolset.'`. */
  organizationCredentialsDescription?: string;
  /** "Delete" action button label. Default: `'Delete'`. */
  deleteActionLabel?: string;
  /** Status text announced to assistive tech while a delete is in progress. Default: `'Deleting'`. */
  deletingStatusLabel?: string;
  /** Title of the delete confirmation step. Default: the `deleteActionLabel` value. */
  deleteConfirmTitle?: string;
  /**
   * Returns the delete confirmation's body copy, given the item's display
   * name. Default:
   * `(name) => \`Are you sure you want to delete ${name}? This action is permanent and cannot be undone.\`` (with the name emphasized).
   */
  deleteConfirmMessage?: (name: string) => ReactNode;
  /**
   * Consequences listed as bullets in the delete confirmation. Default:
   * `['All shared configurations will be lost', 'Users who rely on it will lose access', 'Cannot be undone']`.
   * Pass `[]` to render no list.
   */
  deleteConfirmConsequences?: string[];
  /** Recipient-side "Remove from My List" action and confirmation label. Default: `'Remove from My List'`. */
  unshareLabel?: string;
  /** Title of the confirmation step shown before removing a shared item. Default: `'Remove from My List'`. */
  unshareConfirmTitle?: string;
  /**
   * Returns the removal confirmation's body copy, given the item's display
   * name. Default:
   * `(name) => \`Remove ${name} from your list? You'll need a new invitation to access it again.\`` (with the name emphasized).
   */
  unshareConfirmMessage?: (name: string) => ReactNode;
  /**
   * Consequences listed as bullets in the removal confirmation. Default:
   * `['You will lose access to this item', 'Other people keep their access', 'You will need a new invitation to get it back']`.
   * Pass `[]` to render no list.
   */
  unshareConfirmConsequences?: string[];
  /** Status text announced to assistive tech while a removal is in progress. Default: `'Removing'`. */
  unsharingStatusLabel?: string;
  /** Owner-side "Revoke access" action and confirmation label. Default: `'Revoke access'`. */
  revokeShareLabel?: string;
  /**
   * Returns the "Revoke access" menu label when the number of users holding
   * access is known, so the owner can see the blast radius before opening the
   * confirmation. Falls back to `revokeShareLabel` when the count is unknown.
   * Default: `(count) => \`Revoke access (${count})\``.
   */
  revokeShareLabelWithCount?: (count: number) => string;
  /** Title of the confirmation step shown before revoking everyone's shared access. Default: `'Revoke access'`. */
  revokeShareConfirmTitle?: string;
  /**
   * Returns the revoke confirmation's body copy, given the item's display
   * name. Default:
   * `(name) => \`Revoke shared access to ${name}? Anyone you shared it with will lose access.\`` (with the name emphasized).
   */
  revokeShareConfirmMessage?: (name: string) => ReactNode;
  /**
   * Consequences listed as bullets in the revoke confirmation. Default:
   * `['Everyone you shared it with loses access', 'Existing share links stop working', 'You keep full access — nothing is deleted']`.
   * Pass `[]` to render no list.
   */
  revokeShareConfirmConsequences?: string[];
  /** Status text announced to assistive tech while a revoke is in progress. Default: `'Revoking access'`. */
  revokingShareStatusLabel?: string;
  /** Owner-side "Unpublish" action and confirmation label. Default: `'Unpublish'`. */
  unpublishLabel?: string;
  /** Title of the confirmation step shown before requesting removal of a published copy. Default: `'Unpublish'`. */
  unpublishConfirmTitle?: string;
  /**
   * Returns the unpublish confirmation's body copy when the item is published
   * to exactly one folder, given the item's display name and that folder's
   * path. Default:
   * `(name, folder) => \`Unpublish ${name} from "${folder}"? The request is submitted for admin approval.\`` (with the name emphasized).
   */
  unpublishConfirmMessage?: (name: string, folder: string) => ReactNode;
  /**
   * Returns the unpublish confirmation's body copy when the item is published
   * to more than one folder and the user must pick one, given the item's
   * display name. Default:
   * `(name) => \`Choose which folder to unpublish ${name} from. The request is submitted for admin approval.\`` (with the name emphasized).
   */
  unpublishSelectFolderMessage?: (name: string) => ReactNode;
  /**
   * Returns the unpublish confirmation's body copy for an item published to
   * exactly one folder when `isUnpublishDirect` answers `true` for it. Default:
   * `(name, folder) => \`Unpublish ${name} from "${folder}"? It is removed for everyone right away.\`` (with the name emphasized).
   */
  unpublishConfirmMessageDirect?: (name: string, folder: string) => ReactNode;
  /**
   * Returns the folder-picking copy for an item published to several folders
   * when `isUnpublishDirect` answers `true` for every one of them. Default:
   * `(name) => \`Choose which folder to unpublish ${name} from.\`` (with the name emphasized).
   */
  unpublishSelectFolderMessageDirect?: (name: string) => ReactNode;
  /**
   * Returns the folder-picking copy for an item published to several folders
   * when `isUnpublishDirect` answers `true` for some, but not all, of them.
   * Default: `(name) => \`Choose which folder to unpublish ${name} from. Removal from a folder you approve takes effect right away; other folders get an admin approval request.\`` (with the name emphasized).
   */
  unpublishSelectFolderMessageMixed?: (name: string) => ReactNode;
  /** Status text announced while an unpublish that `isUnpublishDirect` marks as direct is in flight. Default: `'Unpublishing…'`. */
  unpublishingDirectStatusLabel?: string;
  /** Accessible name of the published-folder radio group shown when the item is published to more than one folder. Default: `'Published folders'`. */
  unpublishFolderGroupAriaLabel?: string;
  /**
   * Consequences listed as bullets in the unpublish confirmation. Default:
   * `['Everyone loses access to the published copy', 'Your own copy is not deleted', 'You can publish it again later']`.
   * Pass `[]` to render no list.
   */
  unpublishConfirmConsequences?: string[];
  /** Status text announced to assistive tech while an unpublish request is in flight. Default: `'Requesting unpublish'`. */
  unpublishingStatusLabel?: string;
  /** Status text announced to assistive tech while a logout is in progress. Default: `'Logging out'`. */
  loggingOutStatusLabel?: string;
  /** Label of the Manage-menu "Repair" entry, and the title and confirm button of its confirmation. Default: `'Repair'`. */
  repairActionLabel?: string;
  /** Repair confirmation message for an item the current user owns. Default: `'Repair will re-register this toolset with the Authorization Server. Continue?'`. */
  repairConfirmMessage?: string;
  /** Repair confirmation message for an item other users also sign in to. Default: `'Repair will re-register this toolset with the Authorization Server. All users will need to sign in again once their current session expires. Continue?'`. */
  repairForAllUsersConfirmMessage?: string;
  /** Status text announced to assistive tech while a repair is in progress. Default: `'Repairing'`. */
  repairingStatusLabel?: string;
  /** Generic "Cancel" label, used by every confirmation step and the personal API key popover. Default: `'Cancel'`. */
  cancelLabel?: string;
  /** Status text announced to assistive tech while the primary Download action is in progress. Default: `'Downloading'`. */
  downloadingStatusLabel?: string;
}

/** Typography class overrides for `DetailsPanel` text elements. */
export interface ItemDetailsTypography {
  /** Typography class for the entity name. Default: `'dial-body-semi-text'`. */
  nameClassName?: string;
  /** Typography class for a sub-view header title (publish, share, credentials). Default: `'dial-body-semi-text'`. */
  subViewTitleClassName?: string;
  /** Typography class for the version string. Default: `'dial-tiny-text'`. */
  versionClassName?: string;
  /** Typography class for section headings inside the description content. Default: `'dial-small-semi-text'`. */
  contentHeadingClassName?: string;
  /** Typography class for the description body text. Default: `'dial-small-text'`. */
  contentClassName?: string;
  /** Typography class for the file-count text beside the Content tab's file picker. Default: `'dial-tiny-text'`. */
  contentFileCountClassName?: string;
  /** Typography class for Overview section headings. Default: `'dial-caption-text'`. */
  overviewSectionClassName?: string;
  /** Typography class for spec row labels (left column). Default: `'dial-small-semi-text'`. */
  overviewLabelClassName?: string;
  /** Typography class for string and "No" spec values. Default: `'dial-small-text'`. */
  overviewValueClassName?: string;
  /** Typography class for "Yes" spec values. Default: `'dial-small-text'`. */
  overviewValueTrueClassName?: string;
  /** Typography class applied to folder path separator labels. Default: `'dial-tiny-text'`. */
  folderLabelClassName?: string;
  /** Typography class applied to the leaf (last) folder path segment. Default: `'dial-tiny-semi-text'`. */
  folderLeafClassName?: string;
  /** Typography class for a confirmation step's body copy and consequence bullets. Default: `'dial-small-text'`. */
  confirmMessageClassName?: string;
  /** Typography class for the credentials-management sub-screen's description. Default: `'dial-body-paragraph-text'`. */
  credentialsDescriptionClassName?: string;
  /** Typography class for a credentials row's title. Default: `'dial-small-semi-text'`. */
  credentialsRowLabelClassName?: string;
  /** Typography class for a credentials row's description. Default: `'dial-small-text'`. */
  credentialsRowDescriptionClassName?: string;
  /** Typography class for the empty-API-key validation message. Default: `'dial-caption-text'`. */
  credentialsErrorClassName?: string;
  /** Typography class for the configured-API-key card's title. Default: `'dial-tiny-semi-text'`. */
  credentialsKeyCardTitleClassName?: string;
  /** Typography class for the configured-API-key card's description. Default: `'dial-tiny-text'`. */
  credentialsKeyCardDescriptionClassName?: string;
  /** Typography class for the API-key popover's title. Default: `'dial-small-semi-text'`. */
  credentialsOverlayTitleClassName?: string;
  /** Typography class for the API-key popover's header-name hint under the input. Default: `'dial-caption-text'`. */
  credentialsHintClassName?: string;
  /** Typography class for the header's "Limit reached"/"Running low" badge. Default: `'dial-caption-lead-semi-text'`. */
  limitStatusBadgeClassName?: string;
}

/**
 * Color overrides for `DetailsPanel` and everything it renders, applied as CSS
 * custom properties on the panel root so they cascade into the nested header,
 * credentials, summary, spec-grid and tools sections.
 */
export interface ItemDetailsColors {
  /** Backdrop overlay color behind the panel. Fallback: `--bg-backdrop`. */
  backdrop?: string;
  /** Panel surface background. Fallback: `--bg-layer-raised`. */
  background?: string;
  /** Panel's leading-edge border color (desktop only). Fallback: `--stroke-secondary`. */
  border?: string;
  /** Horizontal divider color between panel sections. Fallback: `--stroke-tertiary`. */
  divider?: string;
  /** Scrollbar thumb color of the scrollable content area. Fallback: `--stroke-secondary`. */
  scrollbar?: string;
  /** Entity name text color in the header. Fallback: `--text-primary`. */
  nameText?: string;
  /** Title text color of a sub-view (publish or a confirmation step). Fallback: `--text-primary`. */
  publishTitleText?: string;
  /** Border color of the "current version" tag. Fallback: `--stroke-tertiary`. */
  versionTagBorder?: string;
  /** Background color of the "current version" tag. Fallback: `--bg-control-accent-alpha`. */
  versionTagBackground?: string;
  /** Text color of the "current version" tag. Fallback: `--text-accent`. */
  versionTagText?: string;
  /** Body text color of the Content tab. Fallback: `--text-primary`. */
  contentText?: string;
  /** Text color of a `{{placeholder}}` token in the Content tab's body. Fallback: `--text-prompt-parameter`. */
  variableText?: string;
  /** File-count text color beside the Content tab's file picker. Fallback: `--text-secondary`. */
  contentFileCountText?: string;
  /** Heading color of the API section. Fallback: `--text-secondary`. */
  apiHeadingText?: string;
  /** Divider color between tool entries. Fallback: `--stroke-tertiary`. */
  toolsDivider?: string;
  /** Tool description text color. Fallback: `--text-secondary`. */
  toolsDescriptionText?: string;
  /** Tool count text color above the Tools list. Fallback: `--text-secondary`. */
  toolsCountText?: string;
  /** Spec-grid outer border color. Fallback: `--stroke-secondary`. */
  gridBorder?: string;
  /** Spec-grid header text color. Fallback: `--text-secondary`. */
  gridHeaderText?: string;
  /** Spec-grid header background. Fallback: `--bg-layer-sunken`. */
  gridHeaderBackground?: string;
  /** Spec-grid cell text color. Fallback: `--text-primary`. */
  gridCellText?: string;
  /** Spec-grid cell top-border color. Fallback: `--stroke-secondary`. */
  gridCellDivider?: string;
  /** Spec-grid even-row background. Fallback: `--bg-layer-base`. */
  gridRowEvenBackground?: string;
  /** `InfoCard` surface color in its `Info` variant. Fallback: `--bg-info`. */
  infoCardBackground?: string;
  /** `InfoCard` surface color in its `Danger` variant. Fallback: `--bg-error`. */
  infoCardDangerBackground?: string;
  /** Confirmation body-copy text color. Fallback: `--text-primary`. */
  confirmMessageText?: string;
  /** Confirmation consequence-bullet text color. Fallback: `--text-secondary`. */
  confirmConsequenceText?: string;
  /** Top border color of the confirmation action row. Fallback: `--stroke-tertiary`. */
  confirmFooterBorder?: string;
  /** Background of the credentials sub-screen's identity card and its rows' icon chips. Fallback: `--bg-layer-sunken`. */
  credentialsSurfaceBackground?: string;
  /** Color of the checkmark marking the credentials level currently in effect. Fallback: `--text-success`. */
  credentialsActiveIcon?: string;
  /** Background of the credentials banner's icon chip, which sits on the already-tinted status card rather than on the panel. Fallback: `--bg-layer-raised`. */
  credentialsBannerIconBackground?: string;
  /** Text color of the credentials sub-screen's description. Fallback: `--text-primary`. */
  credentialsDescriptionText?: string;
  /** Text color of a credentials row's description. Fallback: `--text-tertiary`. */
  credentialsRowDescriptionText?: string;
  /** Text color of the empty-API-key validation message. Fallback: `--text-error`. */
  credentialsErrorText?: string;
  /** Text color of the "Delete" action on a configured API key. Fallback: `--text-error`. */
  credentialsDeleteActionText?: string;
  /** Background of the header's "Limit reached" badge. Fallback: `--bg-error`. */
  limitReachedBackground?: string;
  /** Text color of the header's "Limit reached" badge. Fallback: `--text-error`. */
  limitReachedText?: string;
  /** Background of the header's "Running low" badge. Fallback: `--bg-warning`. */
  limitRunningLowBackground?: string;
  /** Text color of the header's "Running low" badge. Fallback: `--text-warning`. */
  limitRunningLowText?: string;
  /** Icon color of the non-destructive entries in the header's manage menu. Fallback: `--text-secondary`. */
  manageMenuIcon?: string;
  /** Background of a hovered or focused row in the Content tab's file tree. Fallback: `--bg-control-accent-alpha-hover`. */
  contentFileTreeRowHoverBackground?: string;
  /** Background of the displayed file's row in the Content tab's file tree. Fallback: `--bg-control-accent-alpha-active`. */
  contentFileTreeRowSelectedBackground?: string;
  /** Text color of the header-name hint under the personal API-key popover's input. Fallback: `--text-secondary`. */
  credentialsHintText?: string;
  /** Surface color of the credentials status card used by the banner, the configured-key card, and the personal API-key popover. Fallback: `--bg-layer-base`. */
  credentialsCardBackground?: string;
  /** Color of the credentials status card's leading icon. Fallback: `--text-secondary`. */
  credentialsCardIcon?: string;
  /** Title text color of the credentials status card. Fallback: `--text-primary`. */
  credentialsCardTitleText?: string;
  /** Description text color of the credentials status card. Fallback: `--text-secondary`. */
  credentialsCardDescriptionText?: string;
  /** Featured chip style override in the header, merged over its default per-entity-type colors, e.g. `{ backgroundColor, color, border }`. */
  featuredChipStyle?: CSSProperties;
}

/** Grouped style overrides for `DetailsPanel`. */
export interface ItemDetailsStyles {
  /** Typography class overrides for text elements. */
  typography?: ItemDetailsTypography;
  /** Color overrides applied as CSS custom properties on the panel root. */
  colors?: ItemDetailsColors;
}

/** Props for `DetailsPanel`. */
export interface DetailsPanelProps {
  /** Renders host-owned credential controls below the header. Omitted in read-only mode. */
  renderCredentials?: (item: CatalogItem) => ReactNode;
  /** The catalog item to display in the panel. */
  item: CatalogItem;
  /** Controls whether the panel is visible. */
  isOpen: boolean;
  /** Initial starred state for the item. Default: `false`. */
  isStarred?: boolean;
  /**
   * When `true`, the first fetch of the fetched tabs (Overview/Pricing/Limits/API/Tools,
   * and Content without cached instructions) is pending, and their body shows a skeleton.
   * Leave it `false` while re-fetching details the panel already shows, so they stay readable.
   */
  isDetailsLoading?: boolean;
  /** Called when the panel should close (close button or backdrop click). */
  onClose: () => void;
  /**
   * Renders the panel read-only: the favorite star and every action that
   * mutates the item or the caller's relationship to it — Share,
   * Publish/Unpublish, Edit, Delete, "Remove from My List", "Revoke access",
   * and the credentials Log in / Log out / manage button — are withheld. The
   * non-mutating actions (the primary "Use in chat" and Download) still
   * render. Default: false.
   */
  isReadonly?: boolean;
  /** Called when the star/favorite button is toggled. */
  onToggleFavorite?: (id: string, isStarred: boolean) => void;
  /**
   * Additional caller-supplied rule for whether the favorite star is shown in
   * the panel header. Returning `false` hides the star and makes the item
   * non-favoritable from the panel. Defaults to **visible** when omitted.
   */
  isFavoriteVisible?: (item: CatalogItem) => boolean;
  /**
   * Additional caller-supplied rule for whether the "Remove from My List"
   * action is shown, combined (AND) with the built-in
   * `sharedWithMe`/`isMyApp` rule. Defaults to `true` when absent.
   */
  isUnshareVisible?: (item: CatalogItem) => boolean;
  /** Called when the "Use in chat" button is clicked. */
  onUseInChat?: (item: CatalogItem) => void;
  /** Controls whether the primary action button is shown for the item. */
  isPrimaryActionVisible?: (item: CatalogItem) => boolean;
  /**
   * Resolves the item's stable direct link (for example, a URL that opens a new
   * chat with the agent selected). When it returns a link, the header shows a
   * "Copy link" button that copies it to the clipboard; omitted or
   * returning `undefined`, the action is hidden.
   */
  getDirectLink?: (item: CatalogItem) => string | undefined;
  /** Called when the "Share" button is clicked. */
  onShare?: (item: CatalogItem) => void;
  /** Controls whether the "Publish" action is shown for the item. */
  isPublishVisible?: (item: CatalogItem) => boolean;
  /**
   * Resolves whether whichever of "Publish"/"Unpublish" applies renders as its
   * own button in the details header rather than an entry in its "Manage"
   * menu. Defaults to `false` — the menu entry.
   */
  isPublishPrimary?: (item: CatalogItem) => boolean;
  /** Resolves previously published versions for an item, most recent first. */
  getPublishHistory?: (item: CatalogItem) => Promise<PublishHistoryEntry[]>;
  /**
   * Resolves the resources an item refers to that are not in the public bucket, listed read-only in the
   * publish panel. Called each time the publish sub-view opens; a rejection shows nothing. Omit it to leave the section out.
   */
  getPublishDependencies?: (item: CatalogItem) => Promise<PublishDependency[]>;
  /**
   * Versions history shown as the last section of the publish panel of the open item, already resolved by the host
   * (rows, loading and error state, retry, labels and styles). Omit it to leave the section out; publishing never offers a version input.
   */
  publishVersionHistory?: VersionHistorySectionProps;
  /** Called with `true` and the open item when the publish sub-view opens, and with `false` when it closes or the panel unmounts, so the host can load the history's statuses only while it is open. */
  onPublishOpenChange?: (isOpen: boolean, item: CatalogItem) => void;
  /**
   * Resolves the private-dependencies labels for the item being published, merged over
   * `publishLabels.dependenciesLabels`, so the warning can name what the item is. Omit it to use `publishLabels` as is.
   */
  resolvePublishDependenciesLabels?: (
    item: CatalogItem,
  ) => PublishDependenciesLabels;
  /**
   * Resolves the admin-approval callout text for the item being published, merged over `publishLabels`,
   * so the message can name what the item is. Omit it to use `publishLabels` as is.
   */
  resolvePublishApprovalLabels?: (
    item: CatalogItem,
  ) => Pick<PublishPanelLabels, 'adminApprovalTitle' | 'adminApprovalMessage'>;
  /** Root-level destination folder nodes offered by the publish flow. */
  publishFolderItems?: PublishFolderNode[];
  /**
   * Externally-controlled set of expanded publish-folder path keys
   * (`path.join('/')`). Pass this together with `onPublishExpandedPathsChange`
   * when the host lazily fetches a folder's children on expand.
   */
  publishExpandedPaths?: Set<string>;
  /** Called when the set of expanded publish folders changes; required to control `publishExpandedPaths`. */
  onPublishExpandedPathsChange?: (paths: Set<string>) => void;
  /** Publish-folder path keys currently being fetched by the host. */
  publishLoadingPaths?: Set<string>;
  /** Reason a folder is unavailable as a publish destination, or `undefined` when it is usable (`rootKey` is `''`); the panel's tree shows it on the disabled row. Without it no folder is disabled. */
  getPublishDisabledReason?: (
    destination: FolderDestination,
  ) => string | undefined;
  /** Whether a new folder may be created inside a publish destination (`rootKey` is `''`); forwarded to the panel's tree as `canCreateFolderIn`. Without it creation follows `getPublishDisabledReason` only. */
  canCreatePublishFolderIn?: (destination: FolderDestination) => boolean;
  /** Resolves whether the current user can publish to a given folder path. */
  hasPublishWriteAccess?: (folderPath: string[]) => boolean;
  /**
   * Initial value for the publish flow's display-author field, and the value
   * it returns to on reset. Resolved by the host from the signed-in user's
   * display name; the catalog library holds no notion of a session.
   */
  publishDefaultAuthor?: string;
  /**
   * Called with the destination folder path, trimmed display author, and the
   * credentials opt-in when the user confirms publish/update, and the access
   * rules as an appended fifth argument: `undefined` unless the host supplies
   * `onFetchExistingRules` (see there). A callback declaring only the first
   * three or four parameters stays assignable.
   */
  onPublish?: (
    item: CatalogItem,
    folderPath: string[],
    author: string,
    publishCredentials: boolean,
    rules?: PublicationRule[],
  ) => Promise<void>;
  /** Called after a successful publish, with whether it was a direct write (`onPublishDirectly`) rather than a filed request; use this to surface a success notification. */
  onPublishSuccess?: (
    item: CatalogItem,
    folderPath: string[],
    isDirectWrite: boolean,
  ) => void;
  /** Called with the rejection reason when a publish request fails; use this to surface an error notification. */
  onPublishError?: (
    item: CatalogItem,
    folderPath: string[],
    error: unknown,
  ) => void;
  /** Called when the user confirms a new folder name in the publish flow. */
  onCreatePublishFolder?: (parentPath: string[], name: string) => void;
  /** Text overrides forwarded to the publish flow. */
  publishLabels?: PublishPanelLabels & PublishFooterLabels;
  /**
   * Hides the display-author field in the publish panel. Set it when the host
   * collects the author elsewhere; the publish callback then receives
   * `publishDefaultAuthor` (or an empty string). Default: `false`.
   */
  hidePublishAuthor?: boolean;
  /** Options offered in the access-rules editor's source picker. Defaults to `[]` when absent. */
  ruleSourceOptions?: string[];
  /**
   * Resolves the access rules already configured for a destination folder.
   * Supplying it is what turns access rules on: the publish panel then shows
   * the "Allow access if all match" section, pre-filled from the selected
   * folder, and `onPublish` receives the rules. Omit it and no section is
   * shown, no lookup runs, and `onPublish` receives `undefined` as rules.
   */
  onFetchExistingRules?: (folderPath: string[]) => Promise<PublicationRule[]>;
  /**
   * Resolves whether another resource already holds the published path of
   * `item` in a destination folder, called when the selected folder changes
   * and when the item's version changes. A taken target shows a warning and
   * keeps Publish disabled; a rejection does not block. Omit to skip the check.
   */
  onCheckTargetExists?: (
    item: CatalogItem,
    folderPath: string[],
  ) => Promise<boolean>;
  /**
   * Tells whether the rejection of `onPublish` means the published path is
   * taken, so the panel shows the same warning instead of the generic submit
   * error. Must be synchronous.
   */
  isTargetTakenError?: (error: unknown) => boolean;
  /**
   * Whether the item is written straight into the folder instead of filing a
   * publication request. Called with the item, the destination folder and the
   * private dependencies the panel loaded, and only once that list has settled
   * (immediately when `getPublishDependencies` is omitted): the panel shows the
   * request layout while it loads and switches at most once, to direct, after it
   * settles. A failed read leaves the list empty, so direct is offered and the
   * server's namespace check is the backstop. Together with `onPublishDirectly` it selects the
   * direct path; omit either and a request is always filed. For a direct
   * folder the panel hides the access rules, author and credentials controls.
   */
  canPublishDirectlyTo?: (
    item: CatalogItem,
    folderPath: string[],
    dependencies: PublishDependency[],
  ) => boolean;
  /**
   * Writes the item into the folder directly; called instead of `onPublish`
   * while `canPublishDirectlyTo` holds, with the same `onPublishSuccess`,
   * `onPublishError` and `isTargetTakenError` handling. Omit it to keep the
   * request path.
   */
  onPublishDirectly?: (
    item: CatalogItem,
    folderPath: string[],
  ) => Promise<void>;
  /**
   * A finished sentence shown as an information callout for a folder where
   * `canPublishDirectlyTo` is `false` but the host knows why a request is sent
   * instead (for example a dependency type the user may not write). Called
   * with the loaded dependencies; return `undefined` for no note. Omit it for
   * no note.
   */
  getPublishDirectUnavailableNote?: (
    item: CatalogItem,
    folderPath: string[],
    dependencies: PublishDependency[],
  ) => string | undefined;
  /**
   * A title and a message shown as a warning in the publish panel when the item
   * cannot be published yet (for example it depends on a resource that has to
   * be published first). Publish stays disabled while it is returned. Called
   * with the loaded dependencies once the list has settled; return `undefined`
   * to allow publishing. Omit it for no check.
   */
  getPublishBlockedReason?: (
    item: CatalogItem,
    dependencies: PublishDependency[],
  ) => PublishBlockedReason | undefined;
  /**
   * Renders the Share popover content, anchored to whichever surface carries
   * Share — the header button, or the Manage trigger when `isSharePrimary`
   * has moved the entry into that menu. When provided, choosing Share opens
   * this popover instead of calling `onShare`.
   */
  shareOverlay?: (item: CatalogItem, onClose: () => void) => ReactNode;
  /**
   * Additional caller-supplied rule for whether the "Share" action is shown
   * for the item, combined (AND) with the built-in ownership/type rule.
   * Absent means the built-in rule alone decides.
   */
  isShareVisible?: (item: CatalogItem) => boolean;
  /**
   * Resolves whether "Share" renders as its own button in the details header
   * rather than an entry in its "Manage" menu. Defaults to `true` — the
   * button. Returning `false` moves it into the menu, beside "Delete".
   */
  isSharePrimary?: (item: CatalogItem) => boolean;
  /** Called when the "Edit" button is clicked. Shown only when the item's `isEditable` is `true`. */
  onEdit?: (item: CatalogItem) => void;
  /**
   * Called when the "Download" action is clicked, with no confirmation step.
   * When "Download" renders in the Manage menu (see `isDownloadPrimary`), the
   * panel does not await the result or show a pending state, so the host
   * owns any progress and failure feedback. When "Download" is the primary
   * action, the panel awaits this call and shows a pending/disabled state
   * for its duration; the host still owns failure feedback either way.
   */
  onDownload?: (item: CatalogItem) => Promise<void> | void;
  /**
   * Narrows which items offer the "Download" action. Defaults to `true`
   * (visible for every item) whenever `onDownload` is supplied.
   */
  isDownloadVisible?: (item: CatalogItem) => boolean;
  /**
   * Resolves whether an item's Download action renders as the primary action
   * (in the same slot as "Use in chat") instead of a Manage-menu entry.
   * Defaults to `item.type === CatalogEntityType.Skill`. An item whose
   * Download is primary never also shows it in the Manage menu.
   */
  isDownloadPrimary?: (item: CatalogItem) => boolean;
  /**
   * Resolves the text of a file picked in the Content tab, given its opaque
   * `id`. The panel shows a loading state while it is pending and renders the
   * resolved text as the body; resolving `undefined` or rejecting leaves the
   * body showing `texts.contentFileErrorLabel`. Superseded by
   * `onLoadContentFilePreview` for a given pick when both are supplied.
   */
  onLoadContentFile?: (fileId: string) => Promise<string | undefined>;
  /**
   * Resolves a picked file's typed preview, given its opaque `id`. Takes
   * precedence over `onLoadContentFile` when both are supplied. Resolving
   * `undefined` or rejecting leaves the body showing
   * `texts.contentFileErrorLabel`.
   */
  onLoadContentFilePreview?: (
    fileId: string,
  ) => Promise<CatalogContentFilePreview | undefined>;
  /**
   * Renders a picked file through a host-owned preview surface. Takes
   * precedence over both loading callbacks. The file id is opaque to the
   * panel; `fileName` is the basename resolved from the supplied tree.
   */
  renderContentFilePreview?: (fileId: string, fileName: string) => ReactNode;
  /**
   * Renders the Content tab's file selector tree in place of the built-in
   * one, e.g. a file-manager tree so the details panel matches an editor's.
   * The panel keeps owning expansion, selection and the overlay; omitted, the
   * built-in tree renders.
   */
  renderContentFileTree?: (
    props: CatalogContentFileTreeRenderProps,
  ) => ReactNode;
  /**
   * Draws the header's identity block (icon, caption, name, version, featured
   * chip, status badge and folder path) in place of the built-in one, e.g. so
   * a host can show its own caption row. The action row stays the panel's own;
   * omitted, the built-in block renders. Forwarded to `Header`.
   */
  renderDetailsIdentity?: (
    props: CatalogDetailsIdentityRenderProps,
  ) => ReactNode;
  /**
   * Draws the About tab's footer, under the description, in place of the
   * built-in topic tags. Return `null` to show nothing there. The tab counts
   * as empty when the item has no description and the slot returns nothing.
   * Omitted, the topic tags render.
   */
  renderAboutFooter?: (props: CatalogAboutFooterRenderProps) => ReactNode;
  /**
   * Called immediately when the "Delete" button is clicked, with no
   * confirmation step. Shown only when the item's `isMyApp` is `true` and
   * its `type` is `Application` or `Toolset`. May return a promise; the
   * button shows a disabled state while pending.
   */
  onDelete?: (item: CatalogItem) => Promise<void> | void;
  /**
   * Called when removal is confirmed via the confirmation popup, for an item
   * shared with the current user (`sharedWithMe: true`). May return a
   * promise; the popup shows a loading state and prevents duplicate
   * submission while pending.
   */
  onUnshare?: (item: CatalogItem) => Promise<void> | void;
  /**
   * Called when revocation is confirmed for an item the current user owns
   * (`isMyApp: true`), removing every recipient's shared access at once. May
   * return a promise; the confirmation shows a loading state and prevents
   * duplicate submission while pending. The item stays in the owner's
   * catalog, so the panel returns to its details content on success.
   */
  onRevokeShare?: (item: CatalogItem) => Promise<void> | void;
  /**
   * Resolves how many users currently hold shared access to an owned item.
   * Called when the owner opens the Manage menu, so "Revoke access" is gated
   * and labelled on a count that is never stale. `0` hides the action;
   * `undefined` (or a rejection) leaves it reachable without a count. Omit to
   * offer the action for every owned item.
   */
  onFetchRecipientsCount?: (item: CatalogItem) => Promise<number | undefined>;
  /**
   * Additional caller-supplied rule for whether "Revoke access" is shown,
   * combined (AND) with the built-in `isMyApp` rule and the recipient count.
   * Defaults to `true` when absent.
   */
  isRevokeShareVisible?: (item: CatalogItem) => boolean;
  /**
   * Called when unpublish is confirmed, with the published folder's path
   * segments — the same `string[]` shape `onPublish` receives. May return a
   * promise; the confirmation shows a loading state and prevents duplicate
   * submission while pending. Resolving with nothing or
   * `UnpublishOutcome.Requested` means the published copy survives until an
   * administrator approves the request, so the panel stays open, the item
   * stays visible, and cached publish history is left untouched.
   * `UnpublishOutcome.Removed` means the copy is gone, so the panel closes.
   */
  onUnpublish?: (
    item: CatalogItem,
    folderPath: string[],
  ) => Promise<UnpublishOutcome | void> | UnpublishOutcome | void;
  /**
   * Additional caller-supplied rule for whether "Unpublish" is shown,
   * combined (AND) with the presence of `onUnpublish` and at least one
   * resolved publish-history entry. Defaults to `true` when absent. An item
   * it returns `true` for has its publish history requested as soon as the
   * panel shows it, rather than when the Manage menu is reached for.
   */
  isUnpublishVisible?: (item: CatalogItem) => boolean;
  /**
   * Whether an unpublish of `item` from `folderPath` (path segments, as
   * `onUnpublish` receives them) is approved right away, so the confirmation
   * uses the direct copy instead of "submitted for admin approval". Defaults
   * to `false` when absent. Only chooses the copy; the host decides the outcome.
   */
  isUnpublishDirect?: (item: CatalogItem, folderPath: string[]) => boolean;
  /**
   * Called when the credentials login form is submitted. `level` identifies
   * which credentials slot the call applies to (`USER` for the current
   * user's own credentials; `GLOBAL` for organization-wide credentials,
   * only reachable by an admin managing a public item). `apiKey` is present
   * for API-key authentication and absent for OAuth (where this call should
   * initiate a redirect). Shown only when the item's `credentials` field is
   * present with an `authenticationType` other than `NONE`. May return a
   * promise; the panel awaits it before refreshing credential status via
   * `onFetchDetails`.
   */
  onLogin?: (
    item: CatalogItem,
    params: { level: CredentialsLevel; apiKey?: string },
  ) => Promise<void> | void;
  /**
   * Called when logout is confirmed in the credentials section, for the
   * given credentials `level`. May return a promise; the panel awaits it
   * before refreshing credential status via `onFetchDetails`.
   */
  onLogout?: (
    item: CatalogItem,
    params: { level: CredentialsLevel },
  ) => Promise<void> | void;
  /**
   * Called once the user confirms "Repair", which re-registers the item's
   * OAuth client so that its users sign in again. The Manage-menu entry
   * shows only for an OAuth item whose `credentials.isRepairable` is `true`,
   * and is hidden when this is absent. May return a promise; the panel
   * returns to its details content once it settles.
   */
  onRepair?: (item: CatalogItem) => Promise<void> | void;
  /** Text overrides for all user-visible strings. */
  texts?: ItemDetailsTexts;
  /** Grouped style overrides. */
  styles?: ItemDetailsStyles;
  /**
   * Footer note rendered below the Limits tab's rows, e.g. a link to a
   * full usage-limits page. Omitted (the default) hides the footer entirely.
   */
  limitsFooterNote?: ReactNode;
}
