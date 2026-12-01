import { mergeClasses } from '@epam/ai-dial-chat-shared';
import { SkeletonListRows } from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';
import { SKELETON_ROW_COUNT } from '../../utils/conversation-row';

interface ConversationListSkeletonProps {
  /** Pass the `placeholderClassName` of `useSkeletonTiming` so the rows hold the space during its delay. */
  className?: string;
}

/**
 * Placeholder rows (avatar circle plus title bar) for the conversation list
 * while it loads. The list's own always-mounted live region announces the
 * loading state, so the shimmer carries no `label` of its own.
 */
export const ConversationListSkeleton: FC<ConversationListSkeletonProps> = ({
  className,
}) => (
  <SkeletonListRows
    rowCount={SKELETON_ROW_COUNT}
    className={mergeClasses('px-2 py-3', className)}
  />
);
