import { copyToClipboard, CopyIconButton } from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  LiveRegion,
  LiveRegionElement,
} from '@epam/ai-dial-ui-kit';
import { IconLink } from '@tabler/icons-react';
import { FC, useCallback, useEffect, useRef, useState } from 'react';

const COPIED_RESET_MS = 2000;

/** Props for {@link HeaderCopyLinkButton}. */
export interface HeaderCopyLinkButtonProps {
  /** The direct link copied to the clipboard. */
  link: string;
  /** Tooltip and accessible name of the button. */
  copyLabel: string;
  /** Tooltip shown and status announced after the link has been copied. */
  copiedLabel: string;
  /** Status announced when the clipboard write fails. */
  copyFailedLabel: string;
}

/** Icon-only details-header action that copies an item's direct link to the clipboard. */
export const HeaderCopyLinkButton: FC<HeaderCopyLinkButtonProps> = ({
  link,
  copyLabel,
  copiedLabel,
  copyFailedLabel,
}) => {
  const [isCopied, setIsCopied] = useState(false);
  const [status, setStatus] = useState('');
  const resetTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(resetTimerRef.current), []);

  useEffect(() => {
    clearTimeout(resetTimerRef.current);
    setIsCopied(false);
    setStatus('');
  }, [link]);

  const handleCopy = useCallback(() => {
    clearTimeout(resetTimerRef.current);
    const run = async () => {
      // `copyToClipboard` resolves `false` on failure and never rejects.
      const isSuccess = await copyToClipboard(link);
      setIsCopied(isSuccess);
      setStatus(isSuccess ? copiedLabel : copyFailedLabel);
      resetTimerRef.current = setTimeout(() => {
        setIsCopied(false);
        setStatus('');
      }, COPIED_RESET_MS);
    };
    void run();
  }, [link, copiedLabel, copyFailedLabel]);

  return (
    <>
      <CopyIconButton
        onClick={handleCopy}
        isCopied={isCopied}
        copyLabel={copyLabel}
        copiedLabel={copiedLabel}
        ariaLabel={copyLabel}
        iconSize={DIAL_ICON_SIZE.MD}
        iconCopy={
          <IconLink
            size={DIAL_ICON_SIZE.MD}
            stroke={DIAL_KIT_ICON_STROKE}
            aria-hidden
          />
        }
      />
      {/* Always mounted so the polite region exists before the first copy. */}
      <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
        {status}
      </LiveRegion>
    </>
  );
};
