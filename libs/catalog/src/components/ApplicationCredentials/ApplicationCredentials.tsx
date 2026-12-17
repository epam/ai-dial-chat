import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  CaptionText,
  ErrorText,
  LiveRegion,
  NeutralButton,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import type { FC, ReactNode } from 'react';
import { DETAILS_PADDING_INLINE_CLASS } from '../../constants/catalog-layout';
import type { ApplicationCredentialsProps } from '../../models/application-credentials';
import { ApplicationCredentialRow } from './ApplicationCredentialRow/ApplicationCredentialRow';
import { ApplicationCredentialsSkeleton } from './ApplicationCredentialsSkeleton';

/** Application credentials forms using the same row and status components as toolsets. */
export const ApplicationCredentials: FC<ApplicationCredentialsProps> = ({
  services,
  isLoading = false,
  hasError = false,
  showEmptyState = false,
  onRetry,
  onLogin,
  onLogout,
  texts,
  typography,
}) => {
  const title = texts?.title ?? 'Credentials';
  const titleClassName = typography?.titleClassName ?? 'dial-h3-text';
  const loadErrorText = texts?.loadError ?? 'Unable to load credentials';
  const emptyText = texts?.empty ?? 'No credentials required';
  /* With nothing to show once loaded there is nothing to fade over, so the skeleton goes at once. */
  const hasLoadedContent = hasError || services.length > 0 || showEmptyState;
  /* Existing service forms stay mounted during status refreshes, preserving drafts and controls. */
  const loading = useSkeletonTiming(isLoading && !services.length, {
    crossfade: hasLoadedContent,
  });
  const isErrorShown = loading.showContent && hasError;
  const isEmptyStateShown =
    loading.showContent && !hasError && !services.length && showEmptyState;

  let statusText = '';
  if (loading.showSkeleton)
    statusText = texts?.loading ?? 'Loading credentials';
  else if (isErrorShown) statusText = loadErrorText;
  else if (isEmptyStateShown) statusText = emptyText;

  let content: ReactNode = null;
  if (isErrorShown) {
    content = (
      <div
        className={mergeClasses(
          'flex flex-col gap-2 py-3',
          DETAILS_PADDING_INLINE_CLASS,
          loading.contentClassName,
        )}
      >
        <ErrorText aria-hidden text={loadErrorText} />
        <NeutralButton
          className="min-h-11 self-start"
          label={texts?.retry ?? 'Retry'}
          onClick={onRetry}
        />
      </div>
    );
  } else if (isEmptyStateShown) {
    content = (
      <CaptionText
        aria-hidden
        className={mergeClasses(
          'block py-3',
          DETAILS_PADDING_INLINE_CLASS,
          loading.contentClassName,
        )}
        text={emptyText}
      />
    );
  } else if (loading.showContent && services.length) {
    content = (
      <section
        aria-label={title}
        className={mergeClasses(
          'flex min-w-0 flex-col gap-5 py-4',
          DETAILS_PADDING_INLINE_CLASS,
          loading.contentClassName,
        )}
      >
        <h2 className={titleClassName}>{title}</h2>
        <div className="flex min-w-0 flex-col">
          {services.map((service) => (
            <ApplicationCredentialRow
              key={service.id}
              service={service}
              texts={texts}
              onLogin={onLogin}
              onLogout={onLogout}
              typography={typography}
            />
          ))}
        </div>
      </section>
    );
  }

  return (
    <>
      {/* Mounted before the skeleton, so loading, failure and empty messages update the same region. */}
      <LiveRegion visuallyHidden>{statusText}</LiveRegion>
      {/* The slot holds the skeleton and the loaded content, so the leaving
          skeleton fades out over them. It is `relative` and unpadded; each
          carries its own padding. With nothing to show it is not rendered,
          so it adds no gap to the details column. */}
      {(loading.showPlaceholder || content != null) && (
        <div className="relative min-w-0">
          {loading.showPlaceholder && (
            <ApplicationCredentialsSkeleton
              title={title}
              titleClassName={titleClassName}
              className={loading.placeholderClassName}
              isLeaving={loading.showContent}
            />
          )}
          {content}
        </div>
      )}
    </>
  );
};
