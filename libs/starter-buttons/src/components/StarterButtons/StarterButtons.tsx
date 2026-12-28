import { BASE_MD_ICON_PROPS } from '@epam/ai-dial-chat-shared';
import type { DropdownItem } from '@epam/ai-dial-ui-kit';
import {
  ButtonAppearance,
  DIAL_KIT_ICON_STROKE,
  Dropdown,
  NeutralIconButton,
  StarterButton,
  mergeClasses,
} from '@epam/ai-dial-ui-kit';
import { IconDots, IconDotsVertical } from '@tabler/icons-react';
import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { STARTER_BUTTONS_CLASS } from '../../constants/public-class-names';
import type { StarterButtonsProps } from '../../models/starter-props';

const MAX_VISIBLE = 4;
const OVERFLOW_BUTTON_WIDTH = 56;
const GAP = 8;

/**
 * Row of starter-prompt buttons that collapses overflowing items into a
 * dropdown menu, sized to fit the available container width. With
 * `isCollapsible` set to `false` every starter is rendered instead, each on
 * its own row, and no overflow menu appears.
 */
export const StarterButtons: FC<StarterButtonsProps> = ({
  starters,
  onSelect,
  isMobile,
  isCollapsible = true,
  isIconHidden,
  labels,
  styles,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const pillRefs = useRef<(HTMLDivElement | null)[]>([]);
  const pillWidthCacheRef = useRef<number[]>([]);

  const [visibleCount, setVisibleCount] = useState(() =>
    Math.min(starters.length, MAX_VISIBLE),
  );

  const computeVisibleCount = useCallback(
    (totalStarters: number) => {
      const container = containerRef.current;
      if (!container || !isCollapsible) return;

      const containerWidth = container.getBoundingClientRect().width;
      if (containerWidth === 0) return;

      const cap = Math.min(totalStarters, MAX_VISIBLE);
      const allMounted = pillRefs.current
        .slice(0, cap)
        .every((el) => el != null);
      if (allMounted) {
        pillWidthCacheRef.current = pillRefs.current
          .slice(0, cap)
          .map((el) => el?.getBoundingClientRect().width ?? 0);
      }

      const widthOf = (i: number) => pillWidthCacheRef.current[i] ?? 120;

      let usedWidth = 0;
      let count = 0;

      for (let i = 0; i < cap; i++) {
        const pillWidth = widthOf(i);
        const remainingAfterThis = totalStarters - (i + 1);
        const needsOverflow = remainingAfterThis > 0;
        const projectedWidth =
          usedWidth +
          (i > 0 ? GAP : 0) +
          pillWidth +
          (needsOverflow ? GAP + OVERFLOW_BUTTON_WIDTH : 0);

        if (projectedWidth > containerWidth) break;

        usedWidth += (i > 0 ? GAP : 0) + pillWidth;
        count = i + 1;
      }

      setVisibleCount(Math.max(1, count));
    },
    [isCollapsible],
  );

  useEffect(() => {
    pillWidthCacheRef.current = [];
    setVisibleCount(Math.min(starters.length, MAX_VISIBLE));
  }, [starters.length]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !isCollapsible) return;

    const observer = new ResizeObserver(() => {
      computeVisibleCount(starters.length);
    });

    observer.observe(container);

    return () => observer.disconnect();
  }, [computeVisibleCount, isCollapsible, starters.length]);

  /*
   * Re-measure once the newly rendered pill set is mounted: the width cache is
   * only refreshed when every pill up to the cap has a live ref, which is not
   * the case on the render that collapsed them. Converges because a repeated
   * count does not re-render.
   */
  useEffect(() => {
    computeVisibleCount(starters.length);
  }, [computeVisibleCount, starters.length, visibleCount]);

  const iconProps = useMemo(() => {
    return {
      ...BASE_MD_ICON_PROPS,
      stroke: styles?.iconStrokeWidth ?? BASE_MD_ICON_PROPS.stroke,
      size: styles?.iconSize ?? BASE_MD_ICON_PROPS.size,
    };
  }, [styles?.iconStrokeWidth, styles?.iconSize]);

  if (starters.length === 0) return null;

  const visibleStarters = isCollapsible
    ? starters.slice(0, visibleCount)
    : starters;
  const overflowStarters = isCollapsible ? starters.slice(visibleCount) : [];

  const overflowItems: DropdownItem[] = overflowStarters.map(
    (starter, idx) => ({
      key: String(idx),
      label: starter.title,
      onClick: () => onSelect(starter),
    }),
  );

  return (
    <div
      ref={containerRef}
      className={mergeClasses('mb-4 w-full', STARTER_BUTTONS_CLASS.root)}
    >
      <div
        role="list"
        aria-label={labels.list}
        className={mergeClasses(
          isCollapsible
            ? 'flex flex-wrap justify-center gap-2'
            : 'flex flex-col items-center gap-2',
          STARTER_BUTTONS_CLASS.list,
        )}
      >
        {visibleStarters.map((starter, index) => (
          <div
            key={starter.const}
            role="listitem"
            ref={(el) => {
              pillRefs.current[index] = el;
            }}
          >
            <StarterButton
              label={starter.title}
              onClick={() => onSelect(starter)}
              iconBefore={isIconHidden ? null : undefined}
            />
          </div>
        ))}

        {overflowStarters.length > 0 && (
          <div role="listitem">
            <Dropdown
              items={overflowItems}
              placement="bottom-end"
              matchReferenceWidth={false}
            >
              <NeutralIconButton
                appearance={ButtonAppearance.Outlined}
                icon={
                  isMobile ? (
                    <IconDots {...iconProps} stroke={DIAL_KIT_ICON_STROKE} />
                  ) : (
                    <IconDotsVertical
                      {...iconProps}
                      stroke={DIAL_KIT_ICON_STROKE}
                    />
                  )
                }
                aria-label={labels.overflow}
              />
            </Dropdown>
          </div>
        )}
      </div>
    </div>
  );
};
