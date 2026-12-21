import { mergeClasses } from '@epam/ai-dial-chat-shared';
import { SkeletonListRow, SkeletonShimmer } from '@epam/ai-dial-ui-kit';
import { FC } from 'react';
import { DETAILS_PADDING_INLINE_CLASS } from '../../constants/catalog-layout';

/* The real rows lead with the 32px (`size-8`) identity chip of `CredentialsIdentityIcon`, so the circle takes its size rather than the 24px list size. */
const ROW_ICON_SIZE = 32;

/** Props for ApplicationCredentialsSkeleton. */
interface ApplicationCredentialsSkeletonProps {
  /** Section heading, drawn as real text above the placeholder row. */
  title: string;
  /** Typography class of the heading, the same as the loaded section's. */
  titleClassName: string;
  /** Timing class from `useSkeletonTiming`. */
  className?: string;
  /** Whether the skeleton is fading out over the loaded section, which then owns the heading for assistive technology. Defaults to `false`. */
  isLeaving?: boolean;
}

/** Placeholder for the credentials section while its services load: the real heading above one service row. */
export const ApplicationCredentialsSkeleton: FC<
  ApplicationCredentialsSkeletonProps
> = ({ title, titleClassName, className, isLeaving = false }) => (
  /*
   * One row: most agents call one or two authenticated services, and an agent
   * with none renders no section at all once loaded, so a single row keeps
   * both the growth and that collapse small. Clipped, so that while it fades
   * out over a shorter error or empty message it stays inside that box.
   */
  <div
    aria-hidden={isLeaving || undefined}
    inert={isLeaving || undefined}
    className={mergeClasses(
      'flex min-w-0 flex-col gap-5 overflow-clip py-4',
      DETAILS_PADDING_INLINE_CLASS,
      className,
    )}
  >
    <h2 className={titleClassName}>{title}</h2>
    <SkeletonShimmer className="flex min-w-0 flex-col">
      <SkeletonListRow
        iconSize={ROW_ICON_SIZE}
        showSecondaryLine
        className="items-start p-3"
      />
    </SkeletonShimmer>
  </div>
);
