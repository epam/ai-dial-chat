import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import { Popup, PopupSize } from '@epam/ai-dial-ui-kit';
import { useCallback, useMemo, type FC } from 'react';
import type { SettingsDialogProps } from '../../models/settings-dialog-props';
import { SettingsPanel } from '../SettingsPanel/SettingsPanel';
import styles from './SettingsDialog.module.scss';

/** Settings dialog layout: a section rail beside the active section, with host-owned buttons and content. */
export const SettingsDialog: FC<SettingsDialogProps> = ({
  title,
  items,
  activeId,
  onSelect,
  mainButtons,
  onClose,
  isDismissBlocked = false,
  labels,
  colors,
  className,
  children,
}) => {
  /*
   * Escape calls `onClose` as well, so blocking happens here and not only by
   * hiding the close control.
   */
  const handleClose = useCallback(() => {
    if (isDismissBlocked) return;
    onClose();
  }, [isDismissBlocked, onClose]);

  /* The popup renders in a portal, so the vars go on an element inside it. */
  const cssVars = useMemo(
    () => buildCssVars({ '--sd-rail-bg': colors?.railBackground }),
    [colors?.railBackground],
  );

  return (
    <Popup
      open
      header={title}
      size={PopupSize.Lg}
      className={mergeClasses(
        'h-[840px]! max-h-full! w-[1200px]! max-w-full!',
        className,
      )}
      bodyClassName="flex min-h-0 min-w-0 flex-1"
      hideClose={isDismissBlocked}
      closeOnOutsideClick={!isDismissBlocked}
      closeAriaLabel={labels?.closeAriaLabel}
      mainButtons={mainButtons}
      onClose={handleClose}
    >
      <div
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 px-4 py-2 desktop:flex-row desktop:gap-6 desktop:px-6 desktop:py-0"
        style={cssVars}
      >
        {/*
          A phone keeps the width for the section when there is only one. On a
          desktop the rail runs flush under the header divider, and the dialog
          title already names it, so it renders no heading of its own.
        */}
        <SettingsPanel
          className={mergeClasses(
            'shrink-0 rounded-2xl desktop:w-[240px] desktop:rounded-none desktop:pt-3',
            styles.rail,
            items.length < 2 && 'hidden desktop:flex',
          )}
          ariaLabel={title}
          items={items}
          activeId={activeId}
          onSelect={onSelect}
        />
        {/*
          The scroll box reaches into the gutters around it (the gap to the rail
          and the dialog's own side padding) and pads its content back by the
          same amount, so the content stays in place while card shadows have
          room to fade out instead of being cut at the scroll box edge.
        */}
        <div className="-mx-4 flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pt-3 pb-6 desktop:-mx-6 desktop:px-6 desktop:pt-6 desktop:pb-10">
          {children}
        </div>
      </div>
    </Popup>
  );
};
