import { createContext } from 'react';
import type {
  MarkdownImagePolicy,
  MarkdownImagePolicyLabels,
} from '../../models/markdown-image-policy';

/** Policy read by Markdown surfaces with no `MarkdownImagePolicyProvider` above them: every cross-origin image is blocked. */
export const DEFAULT_MARKDOWN_IMAGE_POLICY: MarkdownImagePolicy & {
  labels: Required<MarkdownImagePolicyLabels>;
} = {
  isExternalImageAllowed: () => false,
  labels: { blockedImage: 'External image blocked' },
};

/** Image policy of the nearest `MarkdownImagePolicyProvider`, read through `useMarkdownImagePolicy`. */
export const MarkdownImagePolicyContext = createContext<MarkdownImagePolicy>(
  DEFAULT_MARKDOWN_IMAGE_POLICY,
);
