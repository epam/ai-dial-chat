import { useMemo, type FC, type ReactNode } from 'react';
import type { MarkdownImagePolicy } from '../../models/markdown-image-policy';
import {
  DEFAULT_MARKDOWN_IMAGE_POLICY,
  MarkdownImagePolicyContext,
} from './markdown-image-policy-context';

/** Props for {@link MarkdownImagePolicyProvider}. */
export interface MarkdownImagePolicyProviderProps {
  /** Which images Markdown below may fetch, and the placeholder strings. Memoize it in the host. */
  policy: MarkdownImagePolicy;
  /** Subtree whose Markdown surfaces use the policy. */
  children: ReactNode;
}

/** Supplies the image policy to every `MarkdownRenderer` below it. */
export const MarkdownImagePolicyProvider: FC<
  MarkdownImagePolicyProviderProps
> = ({ policy, children }) => {
  const value = useMemo<MarkdownImagePolicy>(
    () => ({
      isImageAllowed: policy.isImageAllowed,
      labels: { ...DEFAULT_MARKDOWN_IMAGE_POLICY.labels, ...policy.labels },
    }),
    [policy],
  );

  return (
    <MarkdownImagePolicyContext.Provider value={value}>
      {children}
    </MarkdownImagePolicyContext.Provider>
  );
};
