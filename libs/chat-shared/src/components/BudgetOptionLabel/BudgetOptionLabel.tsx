import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  EllipsisTooltip,
} from '@epam/ai-dial-ui-kit';
import { IconPackage } from '@tabler/icons-react';
import { memo, type CSSProperties, type FC } from 'react';
import type { AvatarColorEntry } from '../../utils/avatar-color';
import { buildCssVars } from '../../utils/build-css-vars';
import { mergeClasses } from '../../utils/merge-class';
import styles from './BudgetOptionLabel.module.scss';

/** Which package icon leads a {@link BudgetOptionLabel}. */
export enum BudgetOptionIcon {
  /** A neutral outline package icon, for the Default option. */
  Neutral = 'neutral',
  /** A package icon on a tinted tile, for a budget the user holds. */
  Tinted = 'tinted',
  /** No icon, for a budget the user no longer holds, shown as its raw id. */
  None = 'none',
}

/** Color overrides for the `BudgetOptionLabel` component, applied as CSS custom properties. */
export interface BudgetOptionLabelColors {
  /** Title text color. Defaults to `--text-primary`. */
  title?: string;
  /** Cost object text color. Defaults to `--text-secondary`. */
  costObject?: string;
  /** Color of the neutral outline icon. Defaults to `--text-primary`. */
  neutralIcon?: string;
}

/** Props for `BudgetOptionLabel`. */
export interface BudgetOptionLabelProps {
  /** Title of the budget, or its raw id when the user no longer holds it. */
  title: string;
  /** Cost object shown after the title in secondary text; omit it for a raw id. */
  costObject?: string;
  /** Which icon leads the label. Defaults to {@link BudgetOptionIcon.None}. */
  icon?: BudgetOptionIcon;
  /** Tile colors of the tinted icon; read only for {@link BudgetOptionIcon.Tinted}. */
  iconTint?: AvatarColorEntry;
  /** Text shown before the title in primary text, such as `'Default ('`. Defaults to none. */
  prefix?: string;
  /** Text shown after the cost object in primary text, such as `')'`. Defaults to none. */
  suffix?: string;
  /** Color overrides applied as CSS custom properties. */
  colors?: BudgetOptionLabelColors;
  /** Typography class of the title and the affixes. Defaults to inheriting the surrounding text. */
  titleClassName?: string;
  /** Typography class of the cost object. Defaults to inheriting the surrounding text. */
  costObjectClassName?: string;
  /** Extra classes on the root element. */
  className?: string;
}

/** A budget as one line of a selector or a detail row: an optional package icon, the title and the cost object in secondary text. A line wider than its container is cut with an ellipsis and shows the full text in a tooltip. */
export const BudgetOptionLabel: FC<BudgetOptionLabelProps> = memo(
  ({
    title,
    costObject,
    icon = BudgetOptionIcon.None,
    iconTint,
    prefix,
    suffix,
    colors,
    titleClassName,
    costObjectClassName,
    className,
  }) => {
    const cssVars: CSSProperties = buildCssVars({
      '--bol-title': colors?.title,
      '--bol-cost-object': colors?.costObject,
      '--bol-neutral-icon': colors?.neutralIcon,
      '--bol-icon-bg': iconTint?.background,
      '--bol-icon-fg': iconTint?.foreground,
    });

    const fullText = `${prefix ?? ''}${title}${costObject ? ` ${costObject}` : ''}${suffix ?? ''}`;

    return (
      <span
        className={mergeClasses(
          'inline-flex max-w-full min-w-0 items-center gap-2 align-top',
          className,
        )}
        style={cssVars}
      >
        {icon === BudgetOptionIcon.Neutral && (
          <IconPackage
            size={DIAL_ICON_SIZE.SM}
            stroke={DIAL_KIT_ICON_STROKE}
            aria-hidden
            className={mergeClasses('shrink-0', styles.neutralIcon)}
          />
        )}
        {icon === BudgetOptionIcon.Tinted && (
          <span
            aria-hidden
            className={mergeClasses(
              'flex size-6 shrink-0 items-center justify-center rounded-md',
              styles.tintedIcon,
            )}
          >
            <IconPackage
              size={DIAL_ICON_SIZE.SM}
              stroke={DIAL_KIT_ICON_STROKE}
              aria-hidden
            />
          </span>
        )}
        <EllipsisTooltip
          customTooltipContent={fullText}
          text={
            <>
              {prefix && (
                <span className={mergeClasses(titleClassName, styles.title)}>
                  {prefix}
                </span>
              )}
              <span className={mergeClasses(titleClassName, styles.title)}>
                {title}
              </span>
              {costObject && (
                <>
                  {' '}
                  <span
                    className={mergeClasses(
                      costObjectClassName,
                      styles.costObject,
                    )}
                  >
                    {costObject}
                  </span>
                </>
              )}
              {suffix && (
                <span className={mergeClasses(titleClassName, styles.title)}>
                  {suffix}
                </span>
              )}
            </>
          }
        />
      </span>
    );
  },
);
