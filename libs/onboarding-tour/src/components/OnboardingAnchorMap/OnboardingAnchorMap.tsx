import { buildCssVars } from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  GhostButton,
  mergeClasses,
  NeutralButton,
} from '@epam/ai-dial-ui-kit';
import { FloatingPortal } from '@floating-ui/react';
import { IconChevronDown } from '@tabler/icons-react';
import { useCallback, useId, useState, type FC } from 'react';
import { ONBOARDING_ANCHOR_MAP_CLASS } from '../../constants/public-class-names';
import type { OnboardingAnchorMapProps } from '../../models/onboarding-tour';
import { AnchorOutline } from '../AnchorOutline/AnchorOutline';
import styles from './OnboardingAnchorMap.module.scss';

const defaultSummary = (found: number, total: number) =>
  `${found} of ${total} anchors on this page`;

/** Outlines every anchor on screen with its name and lists the anchors the page does not render. */
export const OnboardingAnchorMap: FC<OnboardingAnchorMapProps> = ({
  anchors,
  onClose,
  dir,
  labels,
  colors,
  tagClassName = 'dial-tiny-semi-text',
  summaryClassName = 'dial-small-semi-text',
  itemClassName = 'dial-tiny-text',
  className,
}) => {
  const [onScreenIds, setOnScreenIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const headingId = useId();
  const missingListId = useId();
  /* Collapsed by default so the panel covers as little of the page as possible. */
  const [isMissingExpanded, setIsMissingExpanded] = useState(false);
  const handleToggleMissing = useCallback(
    () => setIsMissingExpanded((value) => !value),
    [],
  );

  const handleAvailabilityChange = useCallback(
    (id: string, isOnScreen: boolean) =>
      setOnScreenIds((current) => {
        if (current.has(id) === isOnScreen) {
          return current;
        }
        const next = new Set(current);
        if (isOnScreen) {
          next.add(id);
        } else {
          next.delete(id);
        }
        return next;
      }),
    [],
  );

  const missing = anchors.filter(({ id }) => !onScreenIds.has(id));
  const found = anchors.length - missing.length;
  const summary = (labels?.summary ?? defaultSummary)(found, anchors.length);

  const cssVars = buildCssVars({
    '--oam-outline': colors?.outline,
    '--oam-tag-bg': colors?.tagBackground,
    '--oam-tag-text': colors?.tagText,
    '--oam-panel-bg': colors?.panelBackground,
    '--oam-panel-border': colors?.panelBorder,
    '--oam-panel-shadow': colors?.panelShadow,
    '--oam-panel-text': colors?.panelText,
    '--oam-panel-muted-text': colors?.panelMutedText,
  });

  return (
    <FloatingPortal>
      {/* Clicks pass through to the page, so the anchors stay usable. */}
      <div
        dir={dir}
        style={cssVars}
        className={mergeClasses(
          ONBOARDING_ANCHOR_MAP_CLASS.root,
          'pointer-events-none fixed inset-0 z-70',
          className,
        )}
      >
        {anchors.map((anchor) => (
          <AnchorOutline
            key={anchor.id}
            anchor={anchor}
            onAvailabilityChange={handleAvailabilityChange}
            tagClassName={tagClassName}
          />
        ))}
        <section
          aria-labelledby={headingId}
          className={mergeClasses(
            ONBOARDING_ANCHOR_MAP_CLASS.panel,
            styles.panel,
            'pointer-events-auto fixed inset-e-4 bottom-4 flex max-h-[50vh] w-72 max-w-[calc(100vw-32px)] flex-col gap-2 overflow-auto rounded-lg border p-3',
          )}
        >
          <h2
            id={headingId}
            className={mergeClasses(styles.summary, summaryClassName)}
          >
            {summary}
          </h2>
          {missing.length > 0 ? (
            <>
              <h3>
                <GhostButton
                  label={`${labels?.missingHeading ?? 'Not on this page'} (${missing.length})`}
                  aria-expanded={isMissingExpanded}
                  aria-controls={missingListId}
                  onClick={handleToggleMissing}
                  iconAfter={
                    <IconChevronDown
                      size={DIAL_ICON_SIZE.SM}
                      stroke={DIAL_KIT_ICON_STROKE}
                      className={mergeClasses(
                        'transition-transform',
                        isMissingExpanded && 'rotate-180',
                      )}
                      aria-hidden
                    />
                  }
                  textClassName={mergeClasses(styles.item, itemClassName)}
                />
              </h3>
              <ul
                id={missingListId}
                /*
                 * `hidden` keeps it out of the accessibility tree; the class
                 * wins over `flex` for the eye.
                 */
                hidden={!isMissingExpanded}
                className={mergeClasses(
                  isMissingExpanded ? 'flex' : 'hidden',
                  'flex-col gap-1',
                )}
              >
                {missing.map(({ id }) => (
                  <li
                    key={id}
                    className={mergeClasses(styles.item, itemClassName)}
                  >
                    <code>{id}</code>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className={mergeClasses(styles.item, itemClassName)}>
              {labels?.noneMissing ?? 'Every anchor is on this page'}
            </p>
          )}
          {/* A labelled button rather than an icon: it is the only way out of
           * the view, so it must be easy to find. */}
          <NeutralButton
            label={labels?.close ?? 'Close anchor view'}
            onClick={onClose}
            className="self-stretch"
          />
        </section>
      </div>
    </FloatingPortal>
  );
};
