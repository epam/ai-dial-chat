import { MarkdownRenderer } from '@epam/ai-dial-chat-shared';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatI18nKeys } from '../../constants/translation-keys';
import { useAppConfig } from '../AppConfigContext';
import { MarkdownImagePolicyHost } from '../MarkdownImagePolicyHost';

vi.mock('../AppConfigContext', async () => import('./app-config-context-mock'));

const renderWithOrigins = (origins: string[], content: string) => {
  vi.mocked(useAppConfig).mockReturnValue({
    config: { markdownImageAllowedOrigins: origins },
  } as unknown as ReturnType<typeof useAppConfig>);
  return render(
    <MarkdownImagePolicyHost>
      <MarkdownRenderer content={content} />
    </MarkdownImagePolicyHost>,
  );
};

describe('MarkdownImagePolicyHost', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('blocks an external image with the translated label when no origins are configured', () => {
    renderWithOrigins([], '![chart](https://img.example.com/a.png)');

    expect(screen.queryByRole('img')).toBeNull();
    expect(
      screen.getByText(`${ChatI18nKeys.BlockedExternalImage}: chart`),
    ).toBeTruthy();
  });

  it('renders an image from an exactly listed origin', () => {
    renderWithOrigins(
      ['https://img.example.com'],
      '![chart](https://img.example.com/a.png)',
    );

    expect(screen.getByRole('img', { name: 'chart' }).getAttribute('src')).toBe(
      'https://img.example.com/a.png',
    );
  });

  it('matches a wildcard pattern for subdomains only', () => {
    renderWithOrigins(
      ['https://*.cdn.example.com'],
      '![sub](https://a.cdn.example.com/x.png) ![bare](https://cdn.example.com/x.png)',
    );

    expect(screen.getByRole('img', { name: 'sub' })).toBeTruthy();
    expect(
      screen.getByText(`${ChatI18nKeys.BlockedExternalImage}: bare`),
    ).toBeTruthy();
  });

  it('blocks a listed host reached over a different scheme', () => {
    renderWithOrigins(
      ['https://img.example.com'],
      '![plain](http://img.example.com/x.png)',
    );

    expect(screen.queryByRole('img')).toBeNull();
  });

  it('keeps blocking while the config field is missing', () => {
    vi.mocked(useAppConfig).mockReturnValue({
      config: {},
    } as unknown as ReturnType<typeof useAppConfig>);
    render(
      <MarkdownImagePolicyHost>
        <MarkdownRenderer content="![x](https://img.example.com/a.png)" />
      </MarkdownImagePolicyHost>,
    );

    expect(screen.queryByRole('img')).toBeNull();
  });
});
