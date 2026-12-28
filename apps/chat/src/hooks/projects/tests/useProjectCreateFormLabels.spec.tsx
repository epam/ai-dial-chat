import { useIsMobile } from '@epam/ai-dial-chat-shared';
import { render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProjectsI18nKeys } from '../../../constants/translation-keys';
import { useProjectCreateFormLabels } from '../useProjectCreateFormLabels';

vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  useIsMobile: vi.fn(),
}));

describe('useProjectCreateFormLabels', () => {
  it.each([
    {
      viewport: 'mobile',
      isMobile: true,
      withFileManager: ProjectsI18nKeys.CreateContextDropZoneMobile,
      deviceOnly: ProjectsI18nKeys.CreateContextDropZoneMobileDeviceOnly,
    },
    {
      viewport: 'desktop',
      isMobile: false,
      withFileManager: ProjectsI18nKeys.CreateContextDropZone,
      deviceOnly: ProjectsI18nKeys.CreateContextDropZoneDeviceOnly,
    },
  ])(
    'uses the $viewport upload copy for the available pickers',
    ({ isMobile, withFileManager, deviceOnly }) => {
      vi.mocked(useIsMobile).mockReturnValue(isMobile);
      const { result } = renderHook(() =>
        useProjectCreateFormLabels({
          allowedExtensions: ['pdf'],
          maxFileBytes: 5_242_880,
        }),
      );
      const fromDevice = <span />;
      const fileManager = <button type="button" />;
      const { rerender } = render(
        <>{result.current.dropZoneLabel({ fromDevice, fileManager })}</>,
      );

      expect(screen.getByText(withFileManager)).toBeTruthy();

      rerender(<>{result.current.dropZoneLabel({ fromDevice })}</>);

      expect(screen.getByText(deviceOnly)).toBeTruthy();
    },
  );
});
