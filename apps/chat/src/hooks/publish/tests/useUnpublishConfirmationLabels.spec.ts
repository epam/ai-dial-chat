import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  ConversationUnpublishI18nKeys,
  PublishI18nKeys,
} from '../../../constants/translation-keys';
import {
  UnpublishMessageCopy,
  useUnpublishConfirmationLabels,
} from '../useUnpublishConfirmationLabels';

vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});

const requestKeys = {
  title: ConversationUnpublishI18nKeys.ConfirmTitle,
  confirmMessage: ConversationUnpublishI18nKeys.ConfirmMessage,
  selectFolderMessage: ConversationUnpublishI18nKeys.SelectFolderMessage,
  folderGroupAriaLabel: ConversationUnpublishI18nKeys.FolderGroupAriaLabel,
  requestingStatus: ConversationUnpublishI18nKeys.RequestingStatus,
} as const;

const renderLabels = (options: {
  messageCopy?: UnpublishMessageCopy;
  isChosenDirect?: boolean;
}) =>
  renderHook(
    (props) =>
      useUnpublishConfirmationLabels({
        ...requestKeys,
        messageCopy: props.messageCopy,
        isChosenDirect: props.isChosenDirect,
      }),
    { initialProps: options },
  );

describe('useUnpublishConfirmationLabels', () => {
  it('keeps the request copy and status when the unpublish is not direct', () => {
    const { result } = renderLabels({
      messageCopy: UnpublishMessageCopy.Request,
      isChosenDirect: false,
    });

    expect(result.current.loadingStatusLabel).toBe(
      ConversationUnpublishI18nKeys.RequestingStatus,
    );
    expect(result.current.confirmMessage?.('n', 'f')).toBe(
      ConversationUnpublishI18nKeys.ConfirmMessage,
    );
    expect(result.current.selectFolderMessage?.('n')).toBe(
      ConversationUnpublishI18nKeys.SelectFolderMessage,
    );
  });

  it('uses the shared unpublishing status when direct', () => {
    const { result } = renderLabels({
      messageCopy: UnpublishMessageCopy.Direct,
      isChosenDirect: true,
    });

    expect(result.current.loadingStatusLabel).toBe(
      PublishI18nKeys.UnpublishingStatus,
    );
    expect(result.current.confirmMessage?.('n', 'f')).toBe(
      PublishI18nKeys.UnpublishConfirmMessageDirect,
    );
    expect(result.current.selectFolderMessage?.('n')).toBe(
      PublishI18nKeys.UnpublishSelectFolderMessageDirect,
    );
  });

  it('uses the mixed select-folder message and keeps the request single-folder message for mixed copy', () => {
    const { result } = renderLabels({
      messageCopy: UnpublishMessageCopy.Mixed,
    });

    expect(result.current.selectFolderMessage?.('n')).toBe(
      PublishI18nKeys.UnpublishSelectFolderMessageMixed,
    );
    expect(result.current.confirmMessage?.('n', 'f')).toBe(
      ConversationUnpublishI18nKeys.ConfirmMessage,
    );
    expect(result.current.loadingStatusLabel).toBe(
      ConversationUnpublishI18nKeys.RequestingStatus,
    );
  });

  it('follows the chosen folder for the status independently of the message', () => {
    const { result } = renderLabels({
      messageCopy: UnpublishMessageCopy.Mixed,
      isChosenDirect: true,
    });

    expect(result.current.loadingStatusLabel).toBe(
      PublishI18nKeys.UnpublishingStatus,
    );
  });

  it('returns the same labels object while the copy choice does not change', () => {
    const options = {
      messageCopy: UnpublishMessageCopy.Direct,
      isChosenDirect: true,
    };
    const { result, rerender } = renderLabels(options);
    const first = result.current;

    rerender({ ...options });

    expect(result.current).toBe(first);
  });
});
