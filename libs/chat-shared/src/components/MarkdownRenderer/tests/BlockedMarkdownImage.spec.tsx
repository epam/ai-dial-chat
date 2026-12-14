import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MarkdownImagePolicyProvider } from '../../MarkdownImagePolicy/MarkdownImagePolicyProvider';
import { BlockedMarkdownImage } from '../BlockedMarkdownImage/BlockedMarkdownImage';

const getPlaceholder = (text: string) =>
  // eslint-disable-next-line testing-library/no-node-access
  screen.getByText(text).parentElement as HTMLElement;

describe('BlockedMarkdownImage', () => {
  it('shows the label and the alt text', () => {
    render(<BlockedMarkdownImage alt="Revenue" />);

    expect(screen.getByText('External image blocked: Revenue')).toBeTruthy();
  });

  it('shows the label alone for blank alt text', () => {
    render(<BlockedMarkdownImage alt="   " />);

    expect(screen.getByText('External image blocked')).toBeTruthy();
  });

  it('is not interactive and carries no URL', () => {
    render(<BlockedMarkdownImage alt="x" />);
    const placeholder = getPlaceholder('External image blocked: x');

    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    // eslint-disable-next-line testing-library/no-node-access
    expect(placeholder.querySelector('[href], [src], [tabindex]')).toBeNull();
  });

  it('applies the default typography class and accepts an override', () => {
    const { rerender } = render(<BlockedMarkdownImage alt="x" />);
    expect(
      getPlaceholder('External image blocked: x').classList.contains(
        'dial-tiny-text',
      ),
    ).toBe(true);

    rerender(<BlockedMarkdownImage alt="x" textClassName="dial-small-text" />);
    const placeholder = getPlaceholder('External image blocked: x');
    expect(placeholder.classList.contains('dial-small-text')).toBe(true);
    expect(placeholder.classList.contains('dial-tiny-text')).toBe(false);
  });

  it('reads its label from the image policy', () => {
    render(
      <MarkdownImagePolicyProvider
        policy={{
          isExternalImageAllowed: () => false,
          labels: { blockedImage: 'صورة محظورة' },
        }}
      >
        <BlockedMarkdownImage alt="x" />
      </MarkdownImagePolicyProvider>,
    );

    expect(screen.getByText('صورة محظورة: x')).toBeTruthy();
  });

  it('keeps the icon before the text under rtl, using no physical spacing', () => {
    render(
      <div dir="rtl">
        <BlockedMarkdownImage alt="x" />
      </div>,
    );
    const placeholder = getPlaceholder('External image blocked: x');

    expect(placeholder.firstElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(placeholder.className).not.toMatch(/\b(ml|mr|pl|pr)-/);
  });
});
