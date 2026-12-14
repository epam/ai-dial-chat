import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { MarkdownImagePolicyProvider } from '../../components/MarkdownImagePolicy/MarkdownImagePolicyProvider';
import { useMarkdownImagePolicy } from '../useMarkdownImagePolicy';

describe('useMarkdownImagePolicy', () => {
  it('allows only same-origin images and uses the English label without a provider', () => {
    const { result } = renderHook(() => useMarkdownImagePolicy());
    const url = new URL('https://a.example/x');

    expect(result.current.isImageAllowed(url, { isSameOrigin: true })).toBe(
      true,
    );
    expect(result.current.isImageAllowed(url, { isSameOrigin: false })).toBe(
      false,
    );
    expect(result.current.labels?.blockedImage).toBe('External image blocked');
  });

  it('returns the provided policy with default labels filled in', () => {
    const isImageAllowed = () => true;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MarkdownImagePolicyProvider policy={{ isImageAllowed }}>
        {children}
      </MarkdownImagePolicyProvider>
    );

    const { result } = renderHook(() => useMarkdownImagePolicy(), { wrapper });

    expect(result.current.isImageAllowed).toBe(isImageAllowed);
    expect(result.current.labels?.blockedImage).toBe('External image blocked');
  });
});
