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
import { DetailsTabSkeleton } from '../Details/DetailsTabSkeleton';
import { ApplicationCredentialRow } from './ApplicationCredentialRow/ApplicationCredentialRow';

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
  const loadErrorText = texts?.loadError ?? 'Unable to load credentials';
  const emptyText = texts?.empty ?? 'No credentials required';
  /* Existing service forms stay mounted during status refreshes, preserving drafts and controls. */
  const loading = useSkeletonTiming(isLoading && !services.length);
  const isLoadingShown = loading.showPlaceholder;
  const isErrorShown = !isLoadingShown && hasError;
  const isEmptyStateShown =
    !isLoadingShown && !hasError && !services.length && showEmptyState;

  let statusText = '';
  if (loading.showSkeleton) statusText = texts?.loading ?? 'Loading…';
  else if (isErrorShown) statusText = loadErrorText;
  else if (isEmptyStateShown) statusText = emptyText;

  let content: ReactNode = null;
  if (isLoadingShown) {
    content = <DetailsTabSkeleton className={loading.placeholderClassName} />;
  } else if (isErrorShown) {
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
  } else if (services.length) {
    content = (
      <section
        aria-label={texts?.title ?? 'Credentials'}
        className={mergeClasses(
          'flex min-w-0 flex-col gap-5 py-4',
          DETAILS_PADDING_INLINE_CLASS,
          loading.contentClassName,
        )}
      >
        <h2 className={typography?.titleClassName ?? 'dial-h3-text'}>
          {texts?.title ?? 'Credentials'}
        </h2>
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
      {content}
    </>
  );
};
