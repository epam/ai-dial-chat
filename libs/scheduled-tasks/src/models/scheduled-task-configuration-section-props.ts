import type { ReactNode } from 'react';
import type { ScheduledTaskInstructionsMarkdownLabels } from './scheduled-task-instructions';

/** Props for the {@link ScheduledTaskConfigurationSection} component. */
export interface ScheduledTaskConfigurationSectionProps {
  /** Localized label of the optional skill field. */
  skillLabel?: string;
  /** Resolved skill names or full saved references, in selection order; omit or pass [] to hide the field. */
  skillDisplayNames?: string[];
  /** Optional host renderer for a skill name and its availability, in selection order. */
  renderSkillName?: (name: string, index: number) => ReactNode;
  /** When `true`, the skill field keeps its label and shows a placeholder bar in place of `skillDisplayNames` while the host resolves the skill names. Defaults to `false`. */
  isSkillsLoading?: boolean;
  /** Announced while the skill placeholder bar is shown. Defaults to `'Loading skills'`. */
  loadingLabel?: string;
  /** Label for the instructions field. */
  instructionsLabel: string;
  /** Raw instructions markdown, passed to `renderInstructions` when supplied, or rendered via `MDMessageViewer` otherwise. Omit to hide the field entirely. */
  instructionsMarkdown?: string;
  /** Renders `instructionsMarkdown` as a ReactNode. When omitted, `instructionsMarkdown` is rendered via `MDMessageViewer` (the same markdown stack chat assistant messages use). */
  renderInstructions?: (markdown: string) => ReactNode;
  /** Code-block, table and formula labels for the built-in `MDMessageViewer`. Ignored when `renderInstructions` is supplied. */
  markdownLabels?: ScheduledTaskInstructionsMarkdownLabels;
  /** CSS class applied to the instructions field label. Defaults to `'dial-tiny-text'`. */
  fieldLabelClassName?: string;
}
