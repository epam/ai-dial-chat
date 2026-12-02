import type { FolderDestinationTreeStyles } from '@epam/ai-dial-react-file-manager';
import type { CSSProperties } from 'react';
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
  /** Destination field background on hover. Defaults to `--bg-control-accent-alpha`. */
  destinationHoverBackground?: string;
  /** Destination field background when the user cannot publish to the folder. Defaults to `--bg-error`. */
  destinationInvalidBackground?: string;
}

/** Style overrides for the publish panel body and its nested components. */
export interface PublishPanelStyles {
  /** Color overrides for the panel body. */
  colors?: PublishPanelColors;
  /** Style overrides forwarded to the destination folder tree. */
  folderTree?: FolderDestinationTreeStyles;
  /** Style overrides forwarded to the private-dependencies section. */
  dependencies?: PublishDependenciesStyles;
  /** Additional CSS custom properties applied to the panel body root. */
  cssVars?: CSSProperties;
}
