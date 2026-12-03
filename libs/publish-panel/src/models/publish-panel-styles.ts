import type { FolderDestinationTreeStyles } from '@epam/ai-dial-react-file-manager';
import type { CSSProperties } from 'react';
import type { PublishAccessRulesStyles } from './publish-access-rules-styles';
import type { PublishDependenciesStyles } from './publish-dependencies-list';

/** Color overrides for the publish panel body. */
export interface PublishPanelColors {
  /** Summary row border color. Defaults to `--stroke-tertiary`. */
  summaryBorder?: string;
  /** Summary row background color. Defaults to `--bg-layer-sunken`. */
  summaryBackground?: string;
  /** Default summary title text color. Defaults to `--text-primary`. */
  summaryTitleText?: string;
  /** Section heading text color. Defaults to `--text-primary`. */
  headingText?: string;
  /** Destination placeholder text color, shown while no folder is selected. Defaults to `--text-secondary`. */
  destinationText?: string;
  /** Text color of the direct-write note. Defaults to `--text-secondary`. */
  directNoteText?: string;
  /** Destination field background. Defaults to `--bg-layer-sunken`. */
  destinationBackground?: string;
  /** Destination field background on hover and keyboard focus. Defaults to `--bg-control-accent-alpha`. */
  destinationHoverBackground?: string;
  /** Destination field background when the user cannot publish to the folder. Defaults to `--bg-error`. */
  destinationInvalidBackground?: string;
  /** Destination field text color, used for the selected folder path. Defaults to `--text-primary`. */
  destinationFieldText?: string;
  /** Color of the folder icon beside the destination placeholder. Defaults to `--text-accent`. */
  destinationIcon?: string;
  /** Color of the trailing chevron in the destination field. Defaults to `--text-secondary`. */
  destinationChevron?: string;
  /** Focus outline color of the destination field. Defaults to `--stroke-focus`. */
  destinationFocusOutline?: string;
}

/** Style overrides for the publish panel body and its nested components. */
export interface PublishPanelStyles {
  /** Color overrides for the panel body. */
  colors?: PublishPanelColors;
  /** Style overrides forwarded to the destination folder tree. */
  folderTree?: FolderDestinationTreeStyles;
  /** Style overrides forwarded to the private-dependencies section. */
  dependencies?: PublishDependenciesStyles;
  /** Style overrides forwarded to the access-rules section. */
  accessRules?: PublishAccessRulesStyles;
  /** Additional CSS custom properties applied to the panel body root. */
  cssVars?: CSSProperties;
}
