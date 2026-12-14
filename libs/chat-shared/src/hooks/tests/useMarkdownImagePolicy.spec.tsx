import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { MarkdownImagePolicyProvider } from '../../components/MarkdownImagePolicy/MarkdownImagePolicyProvider';
import { useMarkdownImagePolicy } from '../useMarkdownImagePolicy';

describe('useMarkdownImagePolicy', () => {
  it('blocks every external image and uses the English label without a provider', () => {
    const { result } = renderHook(() => useMarkdownImagePolicy());

    expect(
      result.current.isExternalImageAllowed(new URL('https://a.example/x')),
    ).toBe(false);
    expect(result.current.labels?.blockedImage).toBe('External image blocked');
  });

  it('returns the provided policy with default labels filled in', () => {
    const isExternalImageAllowed = () => true;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MarkdownImagePolicyProvider policy={{ isExternalImageAllowed }}>
        {children}
      </MarkdownImagePolicyProvider>
    );

    const { result } = renderHook(() => useMarkdownImagePolicy(), { wrapper });

    expect(result.current.isExternalImageAllowed).toBe(isExternalImageAllowed);
    expect(result.current.labels?.blockedImage).toBe('External image blocked');
  });
});
