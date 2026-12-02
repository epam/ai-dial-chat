import { CSSProperties, FC, ReactNode } from 'react';
import type { EntityHeaderItem } from '../../models/entity';
import { mergeClasses } from '../../utils/merge-class';
import { DeploymentIcon } from '../DeploymentIcon/DeploymentIcon';
import { EntityTypeLabel } from '../EntityTypeLabel/EntityTypeLabel';
import { FeaturedChip } from '../FeaturedChip/FeaturedChip';
import { ItemHeader } from '../ItemHeader/ItemHeader';

/** Props for EntityHeader. */
export interface EntityHeaderProps {
  /** The entity to display. */
  item: EntityHeaderItem;
  /** Typography CSS class for the item name. Falls back to `ItemHeader`'s own default when omitted. */
  nameClassName?: string;
  /** CSS class for the entity type label. Default: 'dial-caption-lead-semi-text'. */
  typeClassName?: string;
  /** Visible type text, e.g. a translated type name. Default: the raw `item.type` value. */
  typeLabel?: string;
  /** CSS class applied to the icon badge, e.g. to set border-radius. Default: 'rounded-[14px]'. */
  iconBadgeClassName?: string;
  /** Typography CSS class for the version text. Falls back to `ItemHeader`'s own default when omitted. */
  versionClassName?: string;
  /** Whether to show `item.version` next to the title. Default: true. */
  showVersion?: boolean;
  /** Label for the featured tag shown when item.isFeatured is true. Default: 'Featured'. */
  featuredLabel?: string;
  /** Whether to render the featured tag. Default: true. */
  hasFeaturedTag?: boolean;
  /** Size of the deployment icon. Default: 48. */
  iconSize?: number;
  /** Search query string; when provided, matching text in the title is highlighted. */
  query?: string;
  /** Content pinned to the bottom of the text column via `mt-auto`, aligning its baseline with the avatar bottom. When provided, the column stretches to fill the icon height exactly. */
  footer?: ReactNode;
  /** CSS class for the featured chip. */
  featuredChipClassName?: string;
  /** Style override for the featured chip, merged over its default per-entity-type colors, e.g. `{ backgroundColor, color, border }`. */
  featuredChipStyle?: CSSProperties;
  /** Arbitrary badge rendered before the featured chip, in the same top-end corner. Omitted (the default) renders nothing in that slot. */
  statusBadge?: ReactNode;
}

/** Reusable entity identity block: deployment icon, type label, name, version, and optional featured chip. */
export const EntityHeader: FC<EntityHeaderProps> = ({
  item,
  nameClassName,
  versionClassName,
  showVersion = true,
  typeClassName = 'dial-caption-lead-semi-text',
  typeLabel,
  iconBadgeClassName = 'rounded-[14px]',
  featuredChipClassName,
  featuredChipStyle,
  featuredLabel = 'Featured',
  hasFeaturedTag = true,
  iconSize = 48,
  query,
  footer,
  statusBadge,
}) => {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <DeploymentIcon
        src={item.iconUrl}
        size={iconSize}
        initialsName={item.name}
        styles={{ badgeClassName: iconBadgeClassName }}
      />

      <div
        className={mergeClasses(
          'flex min-w-0 flex-1 flex-col gap-1',
          footer != null && 'self-stretch',
        )}
      >
        <div className="relative flex flex-row items-center justify-between">
          <EntityTypeLabel
            type={item.type}
            className={typeClassName}
            label={typeLabel}
          />
          {(statusBadge != null || (hasFeaturedTag && item.isFeatured)) && (
            <div className="absolute inset-e-0 top-[-6px] flex items-center gap-2">
              {statusBadge}
              {hasFeaturedTag && item.isFeatured && (
                <FeaturedChip
                  type={item.type}
                  label={featuredLabel}
                  className={featuredChipClassName}
                  style={featuredChipStyle}
                />
              )}
            </div>
          )}
        </div>
        <ItemHeader
          title={item.name}
          postfix={showVersion ? item.version : undefined}
          postfixClassName={versionClassName}
          titleClassName={nameClassName}
          query={query}
        />
        {footer != null && <div className="mt-auto pt-1">{footer}</div>}
      </div>
    </div>
  );
};
