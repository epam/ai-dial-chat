import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  ConversationUnpublishI18nKeys,
  PublishI18nKeys,
} from '../../../constants/translation-keys';
import { useUnpublishConfirmationLabels } from '../useUnpublishConfirmationLabels';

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

/* Distinct keys, so the assertions can tell which set was used. */
const directKeys = {
  confirmMessage: ConversationUnpublishI18nKeys.ConfirmTitle,
  selectFolderMessage: ConversationUnpublishI18nKeys.FolderGroupAriaLabel,
};

const renderLabels = (options: {
  isDirect?: boolean;
  withDirectKeys?: boolean;
}) =>
  renderHook(
    (props) =>
      useUnpublishConfirmationLabels({
        ...requestKeys,
        directKeys: props.withDirectKeys ? directKeys : undefined,
        isDirect: props.isDirect,
      }),
    { initialProps: options },
  );

describe('useUnpublishConfirmationLabels', () => {
  it('keeps the request copy and status when the unpublish is not direct', () => {
    const { result } = renderLabels({ isDirect: false, withDirectKeys: true });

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

  it('keeps the request copy when direct but no direct keys are given', () => {
    const { result } = renderLabels({ isDirect: true });

    expect(result.current.loadingStatusLabel).toBe(
      ConversationUnpublishI18nKeys.RequestingStatus,
    );
  });

  it('uses the shared unpublishing status when direct with direct keys', () => {
    const { result } = renderLabels({ isDirect: true, withDirectKeys: true });

    expect(result.current.loadingStatusLabel).toBe(
      PublishI18nKeys.UnpublishingStatus,
    );
    expect(result.current.confirmMessage?.('n', 'f')).toBe(
      directKeys.confirmMessage,
    );
    expect(result.current.selectFolderMessage?.('n')).toBe(
      directKeys.selectFolderMessage,
    );
  });

  it('returns the same labels object while the copy choice does not change', () => {
    const { result, rerender } = renderLabels({
      isDirect: true,
      withDirectKeys: true,
    });
    const first = result.current;

    rerender({ isDirect: true, withDirectKeys: true });

    expect(result.current).toBe(first);
  });
});
