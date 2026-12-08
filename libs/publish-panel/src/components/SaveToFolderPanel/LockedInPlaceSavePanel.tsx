import {
  buildCssVars,
  EntityHeader,
  mergeClasses,
} from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  ErrorText,
  FolderName,
  GhostButton,
  LiveRegion,
  LiveRegionPoliteness,
  PrimaryButton,
  SideDrawer,
  Spinner,
} from '@epam/ai-dial-ui-kit';
import { FC, useEffect, useId, useRef } from 'react';
import type { StandaloneSaveToFolderPanelProps } from '../../models/save-to-folder-panel';
import styles from './LockedInPlaceSavePanel.module.scss';

/** Props of {@link LockedInPlaceSavePanel}: the subset of the standalone panel's props the locked mode reads. */
export type LockedInPlaceSavePanelProps = Pick<
  StandaloneSaveToFolderPanelProps,
  | 'isOpen'
  | 'onClose'
  | 'onSubmit'
  | 'isSubmitDisabled'
  | 'returnFocusRef'
  | 'labels'
  | 'titleClassName'
  | 'resource'
  | 'roots'
  | 'destination'
  | 'isSubmitting'
  | 'submitError'
  | 'panelLabels'
  | 'panelStyles'
  | 'headingClassName'
  | 'destinationClassName'
  | 'noteClassName'
>;

/** End-edge panel of the locked in-place mode: the entity summary, its own folder with no way to change it, a plain "applies at once" statement and the Cancel and Save footer. */
export const LockedInPlaceSavePanel: FC<LockedInPlaceSavePanelProps> = ({
  isOpen,
  onClose,
  onSubmit,
  isSubmitDisabled = false,
  returnFocusRef,
  labels = {},
  titleClassName = 'dial-body-semi-text',
  resource,
  roots,
  destination,
  isSubmitting = false,
  submitError,
  panelLabels = {},
  panelStyles = {},
  headingClassName = 'dial-body-semi-text',
  destinationClassName = 'dial-small-semi-text',
  noteClassName = 'dial-small-text',
}) => {
  const {
    title = 'Save',
    closeAriaLabel = 'Close',
    cancelLabel = 'Cancel',
    saveLabel = 'Save',
    savingLabel = 'Saving…',
  } = labels;
  const {
    saveToFolderHeading = 'Save to folder',
    destinationAriaLabel = 'Destination folder',
    appliesAtOnceLabel = 'The change applies at once to everyone who uses this.',
  } = panelLabels;
  const { colors } = panelStyles;
  const cssVars = buildCssVars({
    '--stf-heading-text': colors?.headingText,
    '--stf-note-text': colors?.noteText,
    '--stf-summary-border': colors?.summaryBorder,
    '--stf-summary-bg': colors?.summaryBackground,
    '--stf-footer-border': colors?.footerBorder,
  });
  const appliesAtOnceId = useId();
  const wasOpenRef = useRef(isOpen);

  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (wasOpen && !isOpen && returnFocusRef?.current?.isConnected) {
      returnFocusRef.current.focus({ preventScroll: true });
    }
  }, [isOpen, returnFocusRef]);

  const rootLabel =
    roots.find((candidate) => candidate.key === destination.rootKey)?.label ??
    destination.rootKey;
  const destinationName = [rootLabel, ...destination.path].join(' / ');

  return (
    <SideDrawer
      open={isOpen}
      onClose={isSubmitting ? () => undefined : onClose}
      closeOnOutsideClick={!isSubmitting}
      header={
        <span
          className={mergeClasses(
            'block truncate outline-none',
            titleClassName,
            styles.title,
          )}
        >
          {title}
        </span>
      }
      ariaLabel={title}
      closeAriaLabel={closeAriaLabel}
      closeDisabled={isSubmitting}
      style={cssVars}
      className="tablet:w-[540px]! tablet:max-w-[calc(100%-32px)]!"
      headerClassName="px-[22px]"
      bodyClassName="flex flex-col overflow-hidden"
      footer={
        <div
          style={cssVars}
          className={mergeClasses(
            'flex items-center justify-end gap-2 border-t p-4 rtl:flex-row-reverse rtl:justify-start desktop:px-3.5',
            styles.footer,
          )}
        >
          <GhostButton
            label={cancelLabel}
            className="mobile:flex-1"
            disabled={isSubmitting}
            onClick={onClose}
          />
          <PrimaryButton
            label={isSubmitting ? savingLabel : saveLabel}
            className="mobile:flex-1"
            disabled={isSubmitDisabled || isSubmitting}
            aria-describedby={appliesAtOnceId}
            iconBefore={
              isSubmitting ? (
                <span aria-hidden>
                  <Spinner size={DIAL_ICON_SIZE.SM} />
                </span>
              ) : undefined
            }
            onClick={onSubmit}
          />
        </div>
      }
    >
      <div className="min-h-0 flex-1 overflow-y-auto p-[22px]">
        <div className="flex flex-col gap-5">
          <div
            className={mergeClasses(
              'flex items-center justify-between gap-3 rounded-xl border p-3',
              styles.summaryRow,
            )}
          >
            <div className="w-full min-w-0">
              {resource.type != null ? (
                <EntityHeader
                  item={{
                    type: resource.type,
                    name: resource.title,
                    version: resource.version ?? '',
                    iconUrl: resource.iconUrl,
                  }}
                  iconSize={40}
                  hasFeaturedTag={false}
                  showVersion
                />
              ) : (
                <span
                  className={mergeClasses(
                    'truncate',
                    headingClassName,
                    styles.title,
                  )}
                >
                  {resource.title}
                </span>
              )}
            </div>
          </div>

          <section className="flex flex-col gap-2">
            <h2 className={mergeClasses(headingClassName, styles.title)}>
              {saveToFolderHeading}
            </h2>
            <div
              role="group"
              aria-label={destinationAriaLabel}
              className="min-w-0"
            >
              <FolderName
                name={destinationName}
                nameClassName={mergeClasses(
                  destinationClassName,
                  styles.destination,
                )}
              />
            </div>
          </section>

          <p
            id={appliesAtOnceId}
            className={mergeClasses(noteClassName, styles.destination)}
          >
            {appliesAtOnceLabel}
          </p>

          <LiveRegion politeness={LiveRegionPoliteness.Assertive}>
            {submitError && <ErrorText text={submitError} />}
          </LiveRegion>
        </div>
      </div>
    </SideDrawer>
  );
};
