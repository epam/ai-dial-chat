import {
  MarkdownImagePolicyProvider,
  type MarkdownImagePolicy,
} from '@epam/ai-dial-chat-shared';
import { renderHook } from '@testing-library/react';
import type { FC, ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { useAttachmentDisplayResolvers } from '../useAttachmentDisplayResolvers';

const makeWrapper = (
  policy: MarkdownImagePolicy,
): FC<{ children: ReactNode }> => {
  const Wrapper: FC<{ children: ReactNode }> = ({ children }) => (
    <MarkdownImagePolicyProvider policy={policy}>
      {children}
    </MarkdownImagePolicyProvider>
  );
  return Wrapper;
};

const dto = {
  type: 'image/png',
  title: 'a.png',
  url: 'https://cdn.example/a.png',
};

describe('useAttachmentDisplayResolvers', () => {
  it('allows an image the active policy accepts', () => {
    const policy = { isImageAllowed: () => true };
    const { result } = renderHook(() => useAttachmentDisplayResolvers(), {
      wrapper: makeWrapper(policy),
    });

    expect(result.current.resolvePreviewUrl(dto)).toBe(dto.url);
  });

  it('refuses every external image without a provider', () => {
    const { result } = renderHook(() => useAttachmentDisplayResolvers());

    expect(result.current.resolvePreviewUrl(dto)).toBeNull();
  });

  it('keeps the resolvers stable for the same policy and replaces them when it changes', () => {
    const first = { isImageAllowed: () => true };
    const second = { isImageAllowed: () => false };
    const { result, rerender } = renderHook(
      ({ policy }) => {
        void policy;
        return useAttachmentDisplayResolvers();
      },
      {
        initialProps: { policy: first },
        wrapper: ({ children }: { children: ReactNode }) => (
          <MarkdownImagePolicyProvider policy={first}>
            {children}
          </MarkdownImagePolicyProvider>
        ),
      },
    );
    const initial = result.current;
    rerender({ policy: first });
    expect(result.current).toBe(initial);

    const view = renderHook(() => useAttachmentDisplayResolvers(), {
      wrapper: makeWrapper(second),
    });
    expect(view.result.current.resolvePreviewUrl(dto)).toBeNull();
  });
});
