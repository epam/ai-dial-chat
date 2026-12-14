import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  Spinner,
  GhostButton,
  NeutralButton,
  PrimaryButton,
} from '@epam/ai-dial-ui-kit';
import { FC } from 'react';
import { PublishPanelView } from '../../types/publish-panel';
import styles from './PublishFooter.module.scss';

/** Text overrides for all user-visible strings in {@link PublishFooter}. */
export interface PublishFooterLabels {
  /** Cancel button label. Default: `'Cancel'`. */
  cancelLabel?: string;
  /** Submit button label when publishing a new version. Default: `'Publish'`. */
  publishDefaultLabel?: string;
  /** Submit button label when replacing an existing version; `{version}` is replaced. */
  updateLabel?: string;
  /** Submit button label while the request is in flight. Default: `'Publishing…'`. */
  publishingInProgressLabel?: string;
  /** Confirm button label in the folder view. Default: `'Select'`. */
  selectFolderLabel?: string;
}

/** Props for {@link PublishFooter}. */
export interface PublishFooterProps {
  /** The version being published, substituted into the submit label. `undefined` for unversioned resources (e.g. a conversation) — the submit label then always reads `publishDefaultLabel`. */
  version?: string;
  /** Whether this publication already exists at the selected destination folder. */
  hasExistingPublicationInFolder: boolean;
  /** Whether resubmitting over an existing publication replaces it; when `false` the submit label never offers an update. Default: `true`. */
  allowReplace?: boolean;
  /** Whether the submit button should be disabled. */
  isSubmitDisabled: boolean;
  /** Whether the submit button should show its loading/spinner state. */
  isSubmitLoading: boolean;
  /** Called when the user cancels the publish flow. */
  onCancel: () => void;
  /** Called when the user confirms the publish/update action. */
  onSubmit: () => void;
  /** Which panel view the footer serves; the folder view shows Cancel and Select. Default: `PublishPanelView.Main`. */
  view?: PublishPanelView;
  /** Called when the user confirms the folder picked in the folder view. */
  onSelectFolder?: () => void;
  /** Whether Select is disabled in the folder view. Default: `false`. */
  isSelectFolderDisabled?: boolean;
  /** Text overrides for all user-visible strings. */
  labels?: PublishFooterLabels;
  /** Color overrides. */
  colors?: PublishFooterColors;
}

/** Color overrides for {@link PublishFooter}, applied as CSS custom properties with app theme fallbacks. */
export interface PublishFooterColors {
  /** Top border color. Fallback: `--stroke-tertiary`. */
  border?: string;
}

/** Action row for the Publish flow: pinned Cancel and Publish/Update buttons, or Cancel and Select in the folder view. */
export const PublishFooter: FC<PublishFooterProps> = ({
  version,
  hasExistingPublicationInFolder,
  allowReplace = true,
  isSubmitDisabled,
  isSubmitLoading,
  onCancel,
  onSubmit,
  view = PublishPanelView.Main,
  onSelectFolder,
  isSelectFolderDisabled = false,
  labels = {},
  colors,
}) => {
  const cssVars = buildCssVars({
    '--pf-border': colors?.border,
  });

  const {
    cancelLabel = 'Cancel',
    publishDefaultLabel = 'Publish',
    updateLabel = 'Update version {version}',
    publishingInProgressLabel = 'Publishing…',
    selectFolderLabel = 'Select',
  } = labels;
  const isFolderView = view === PublishPanelView.ChangeFolder;

  const submitLabel = (() => {
    if (isSubmitLoading) {
      return publishingInProgressLabel;
    }
    if (allowReplace && hasExistingPublicationInFolder && version != null) {
      return updateLabel.replace('{version}', version);
    }
    return publishDefaultLabel;
  })();

  return (
    <div
      style={cssVars}
      className={mergeClasses(
        'flex items-center justify-end gap-2 border-t px-4 py-4 rtl:flex-row-reverse rtl:justify-start desktop:px-3.5 phone:ltr:flex-row-reverse phone:rtl:flex-row',
        styles.footer,
      )}
    >
      {/* Below the desktop breakpoint Cancel and the submit action split the row
          in half, as the mobile design puts it, and on phones the submit action leads
          (the inline start edge) with Cancel after it. */}
      <GhostButton
        label={cancelLabel}
        className="mobile:flex-1"
        disabled={isSubmitLoading}
        onClick={onCancel}
      />
      {isFolderView ? (
        <NeutralButton
          label={selectFolderLabel}
          className="mobile:flex-1"
          disabled={isSelectFolderDisabled}
          onClick={onSelectFolder}
        />
      ) : (
        <PrimaryButton
          label={submitLabel}
          className="mobile:flex-1"
          disabled={isSubmitDisabled}
          iconBefore={
            /* The button's own label already reads `publishingInProgressLabel`; hide the spinner's English status name. */
            isSubmitLoading ? (
              <span aria-hidden>
                <Spinner size={DIAL_ICON_SIZE.SM} />
              </span>
            ) : undefined
          }
          onClick={onSubmit}
        />
      )}
    </div>
  );
};
