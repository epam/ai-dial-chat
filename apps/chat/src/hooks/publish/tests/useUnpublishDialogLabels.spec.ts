import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ConversationUnpublishI18nKeys,
  PublishI18nKeys,
} from '../../../constants/translation-keys';
import { useUnpublishDialogLabels } from '../useUnpublishDialogLabels';
import { useUnpublishDirectCheck } from '../useUnpublishDirectCheck';

vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});
vi.mock('../useUnpublishDirectCheck', () => ({
  useUnpublishDirectCheck: vi.fn(),
}));

const keys = {
  title: ConversationUnpublishI18nKeys.ConfirmTitle,
  confirmMessage: ConversationUnpublishI18nKeys.ConfirmMessage,
  selectFolderMessage: ConversationUnpublishI18nKeys.SelectFolderMessage,
  folderGroupAriaLabel: ConversationUnpublishI18nKeys.FolderGroupAriaLabel,
  requestingStatus: ConversationUnpublishI18nKeys.RequestingStatus,
} as const;

describe('useUnpublishDialogLabels', () => {
  const isDirectFor = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useUnpublishDirectCheck).mockReturnValue(isDirectFor);
  });

  it('keeps the surface copy when the caller may not approve every folder', () => {
    isDirectFor.mockReturnValue(false);

    const { result } = renderHook(() =>
      useUnpublishDialogLabels(keys, { isOpen: true, folders: ['Data'] }),
    );

    expect(result.current.confirmMessage?.('n', 'f')).toBe(
      ConversationUnpublishI18nKeys.ConfirmMessage,
    );
    expect(result.current.loadingStatusLabel).toBe(
      ConversationUnpublishI18nKeys.RequestingStatus,
    );
  });

  it('switches to the shared direct copy and status when the caller may approve', () => {
    isDirectFor.mockReturnValue(true);

    const { result } = renderHook(() =>
      useUnpublishDialogLabels(keys, { isOpen: true, folders: ['Data'] }),
    );

    expect(result.current.confirmMessage?.('n', 'f')).toBe(
      PublishI18nKeys.UnpublishConfirmMessageDirect,
    );
    expect(result.current.selectFolderMessage?.('n')).toBe(
      PublishI18nKeys.UnpublishSelectFolderMessageDirect,
    );
    expect(result.current.loadingStatusLabel).toBe(
      PublishI18nKeys.UnpublishingStatus,
    );
  });

  it('activates the check, with a re-read, only while the dialog is open, and asks it about the dialog folders', () => {
    isDirectFor.mockReturnValue(false);

    renderHook(() =>
      useUnpublishDialogLabels(keys, {
        isOpen: false,
        folders: ['Data', 'Ops'],
      }),
    );

    expect(useUnpublishDirectCheck).toHaveBeenCalledWith({
      isActive: false,
      shouldRefreshOnOpen: true,
    });
    expect(isDirectFor).toHaveBeenCalledWith(['Data', 'Ops']);
  });
});
