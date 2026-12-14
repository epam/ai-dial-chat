import { useContext } from 'react';
import { MarkdownImagePolicyContext } from '../components/MarkdownImagePolicy/markdown-image-policy-context';
import type { MarkdownImagePolicy } from '../models/markdown-image-policy';

/**
 * Returns the image policy of the nearest `MarkdownImagePolicyProvider`.
 * Unlike most provider hooks it does not throw outside one: a missing
 * provider is the secure default, which blocks every cross-origin image.
 */
export const useMarkdownImagePolicy = (): MarkdownImagePolicy =>
  useContext(MarkdownImagePolicyContext);
