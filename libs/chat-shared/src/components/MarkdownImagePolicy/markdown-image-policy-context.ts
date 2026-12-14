import { createContext } from 'react';
import type {
  MarkdownImagePolicy,
  MarkdownImagePolicyLabels,
} from '../../models/markdown-image-policy';

/** Policy read by Markdown surfaces with no `MarkdownImagePolicyProvider` above them: same-origin images render, cross-origin ones are blocked. */
export const DEFAULT_MARKDOWN_IMAGE_POLICY: MarkdownImagePolicy & {
  labels: Required<MarkdownImagePolicyLabels>;
} = {
  isImageAllowed: (_url, { isSameOrigin }) => isSameOrigin,
  labels: { blockedImage: 'External image blocked' },
};

/** Image policy of the nearest `MarkdownImagePolicyProvider`, read through `useMarkdownImagePolicy`. */
export const MarkdownImagePolicyContext = createContext<MarkdownImagePolicy>(
  DEFAULT_MARKDOWN_IMAGE_POLICY,
);
