import { SkillFilePreviewState } from '@epam/ai-dial-chat-hooks/skill-editor';
import { CodeBlockTheme } from '@epam/ai-dial-chat-shared';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { configurePdfWorker } from '../../../utils/pdf';
import { SkillFilePreview } from '../SkillFilePreview';

vi.mock('../../../context/AppConfigContext', () => ({
  useAppConfig: () => ({ config: { allowedConnectOrigins: [] } }),
}));

const { attachmentCanvasBody } = vi.hoisted(() => ({
  attachmentCanvasBody: vi.fn((_props: Record<string, unknown>) => null),
}));

vi.mock('@epam/ai-dial-attachment-canvas', () => ({
  AttachmentCanvasBody: (props: Record<string, unknown>) =>
    attachmentCanvasBody(props),
  useAttachmentCanvas: () => ({
    isLoading: false,
    content: null,
    fileName: 'guide.pdf',
    attachmentId: 'skill/guide.pdf',
  }),
}));

const { themeState } = vi.hoisted(() => ({
  themeState: { currentTheme: 'light', colorScheme: 'light' },
}));

vi.mock('../../../context/ThemeContext', () => ({
  useTheme: () => themeState,
}));

describe('SkillFilePreview', () => {
  it('forwards the app-owned PDF worker initializer to the canvas body', () => {
    render(<SkillFilePreview state={SkillFilePreviewState.Ready} />);

    expect(attachmentCanvasBody).toHaveBeenCalled();
    expect(attachmentCanvasBody).toHaveBeenCalledWith(
      expect.objectContaining({ configurePdfWorker }),
    );
  });

  it.each([
    ['a light custom theme', 'acme-day', 'light', CodeBlockTheme.Light],
    ['a dark custom theme', 'acme-night', 'dark', CodeBlockTheme.Dark],
  ])(
    'renders code blocks in the scheme of %s',
    (_case, currentTheme, colorScheme, expected) => {
      Object.assign(themeState, { currentTheme, colorScheme });

      render(<SkillFilePreview state={SkillFilePreviewState.Ready} />);

      expect(attachmentCanvasBody).toHaveBeenLastCalledWith(
        expect.objectContaining({ codeBlockTheme: expected }),
      );
    },
  );
});
