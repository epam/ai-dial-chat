import {
  buildCssVars,
  CatalogEntityType,
  DeploymentIcon,
  EntityTypeLabel,
  mergeClasses,
} from '@epam/ai-dial-chat-shared';
import { EllipsisTooltip, Highlight } from '@epam/ai-dial-ui-kit';
import { FC, ReactNode } from 'react';
import { AppIdentityStyles } from '../../models/app-identity-styles';
import { DeploymentSize } from '../../types/deployment-icon-size';
import { ClampedName } from '../ClampedName/ClampedName';
import styles from './AppIdentity.module.scss';

/** Props for the shared AppIdentity block used in browse and favorite cards. */
export interface AppIdentityProps {
  /** Icon image URL. When absent, the DeploymentIcon renders a tinted fallback. */
  icon?: string | null;
  /** Entity type, rendered above the name via the shared EntityTypeLabel (plain uppercase text, no pill). Omit it to render no type label. */
  type?: CatalogEntityType;
  /** Display name, always the full row width. It wraps onto at most two lines, or stays on one with `isNameOneLine`; either way the full name shows in a tooltip once it is clipped. */
  name: string;
  /** Keeps the name on one line instead of wrapping it onto two, as the narrow Favorites card does. Default: `false`. */
  isNameOneLine?: boolean;
  /** Version string, on one line at the start of the meta row below the name, truncated with a tooltip when it does not fit. */
  version?: string;
  /** Relative time string shown on the meta row after the version. */
  lastUsed?: string;
  /** Size of the block, which controls the logo size. */
  size: DeploymentSize;
  /** Search query used to highlight matching text in the name. */
  query?: string;
  /** Additional classes applied to the root element. */
  className?: string;
  /** Grouped color and typography overrides. */
  styles?: AppIdentityStyles;
  /** Element rendered flush-end of the meta row. */
  lastUsedTrailing?: ReactNode;
  /** Additional CSS class applied to the icon wrapper div (e.g. for hover-scale animations). */
  iconClassName?: string;
  /** Element anchored to the icon's bottom-end corner, overlapping its edge (e.g. a status badge). */
  iconOverlay?: ReactNode;
}

/** Shared identity block: logo + optional type + name, with version, last-used time and a trailing element on the meta row below the name. */
export const AppIdentity: FC<AppIdentityProps> = ({
  icon,
  type,
  name,
  isNameOneLine = false,
  version,
  lastUsed,
  size,
  query,
  className,
  styles: appIdentityStyles,
  lastUsedTrailing,
  iconClassName,
  iconOverlay,
}) => {
  const colors = appIdentityStyles?.colors;
  const typography = appIdentityStyles?.typography ?? {};

  const isLg = size === DeploymentSize.LG;
  const logoClass = isLg
    ? 'size-[52px] rounded-[14px]'
    : 'size-[44px] rounded-lg';
  const logoSize = isLg ? 54 : 44;
  const isMetaRowVisible =
    !!version || lastUsed != null || lastUsedTrailing != null;
  const nameClassName = mergeClasses(
    typography?.nameClassName ?? 'dial-body-semi-text',
    styles.name,
  );
  const versionClassName = mergeClasses(
    typography?.versionClassName ?? 'dial-tiny-text',
    styles.version,
  );
  const cssVars = buildCssVars({
    '--ai-name-text': colors?.nameColor,
    '--ai-last-used-text': colors?.lastUsedColor,
    '--ai-version-text': colors?.versionColor,
  });

  return (
    <div
      className={mergeClasses('flex min-w-0 items-start gap-3', className)}
      style={cssVars}
    >
      <div
        className={mergeClasses('relative shrink-0', logoClass, iconClassName)}
      >
        <div className="size-full overflow-hidden rounded-[inherit]">
          <DeploymentIcon
            src={icon ?? undefined}
            size={logoSize}
            initialsName={name}
            styles={{
              badgeClassName: mergeClasses(
                isLg ? 'rounded-[14px]' : 'rounded-[12px]',
              ),
            }}
          />
        </div>
        {iconOverlay}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {type != null && (
          <EntityTypeLabel type={type} className={typography?.typeClassName} />
        )}

        <div className="flex min-w-0 flex-col">
          {/* The name always takes the full row and the version sits on the
              meta row below it, so neither shares a line with the other. A
              long name wraps onto a second line before clipping, unless the
              caller keeps it on one (the Favorites card). Both show the full
              name in a tooltip once it is clipped. */}
          {isNameOneLine ? (
            <Highlight
              text={name}
              query={query ?? ''}
              maxLines={1}
              className={mergeClasses('min-w-0', nameClassName)}
            />
          ) : (
            <ClampedName name={name} query={query} className={nameClassName} />
          )}

          {isMetaRowVisible && (
            <div className="flex min-w-0 items-center gap-2">
              {version && (
                <EllipsisTooltip
                  text={version}
                  className={mergeClasses(
                    'min-w-0 tabular-nums',
                    versionClassName,
                  )}
                />
              )}
              {lastUsed != null && (
                <span
                  className={mergeClasses(
                    'shrink-0 tabular-nums',
                    typography?.lastUsedClassName ?? 'dial-tiny-text',
                    styles.lastUsed,
                  )}
                >
                  {lastUsed}
                </span>
              )}
              {lastUsedTrailing != null && (
                <div className="ms-auto flex shrink-0">{lastUsedTrailing}</div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
