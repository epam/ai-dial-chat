import type { PopupProps } from '@epam/ai-dial-ui-kit';
import type { ReactNode } from 'react';
import type { SettingsPanelItem } from './settings-panel-props';

/** Localized strings for `SettingsDialog`. */
export interface SettingsDialogLabels {
  /** Accessible name of the header close control. Defaults to the kit `Popup` default, `'Close dialog'`. */
  closeAriaLabel?: string;
}

/** Color overrides for `SettingsDialog`, applied as CSS custom properties inside the dialog. */
export interface SettingsDialogColors {
  /** Section rail background. Fallback: `--bg-layer-base`. */
  railBackground?: string;
}

/** Props for `SettingsDialog`. */
export interface SettingsDialogProps {
  /** Dialog title, shown in the header and used as the accessible name of the dialog and of the rail. */
  title: string;
  /** Sections listed in the rail, in display order. */
  items: SettingsPanelItem[];
  /** Id of the section shown beside the rail. */
  activeId: string;
  /** Called with the id of the section the user selects. */
  onSelect: (id: string) => void;
  /** Footer buttons, owned by the host (e.g. Cancel and Save, or Close). */
  mainButtons?: PopupProps['mainButtons'];
  /** Called when the user dismisses the dialog with Escape, the close control or an outside click. */
  onClose: () => void;
  /** Whether dismissal is blocked: the close control is hidden, and Escape and outside clicks do nothing. Defaults to `false`. */
  isDismissBlocked?: boolean;
  /** Localized strings. */
  labels?: SettingsDialogLabels;
  /** Color overrides. */
  colors?: SettingsDialogColors;
  /** Extra class on the dialog container, e.g. to change its size. */
  className?: string;
  /** Content of the active section. */
  children: ReactNode;
}

/** Color overrides for `SettingsFieldGroup`. */
export interface SettingsFieldGroupColors {
  /** Heading text color. Fallback: `--text-primary`. */
  titleColor?: string;
}

/** Props for `SettingsFieldGroup`. */
export interface SettingsFieldGroupProps {
  /** Heading shown above the fields. */
  title: string;
  /** The fields, stacked in a 400px column. */
  children: ReactNode;
  /** CSS class for the heading. Defaults to `'dial-small-semi-text'`. */
  titleClassName?: string;
  /** Color overrides. */
  colors?: SettingsFieldGroupColors;
}
