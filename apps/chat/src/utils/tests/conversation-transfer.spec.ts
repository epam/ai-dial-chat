import { ConversationTransferErrorCode } from '@epam/ai-dial-chat-shared';
import type { TFunction } from 'i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ConversationExportI18nKeys,
  ConversationImportI18nKeys,
} from '../../constants/translation-keys';
import {
  formatTransferNameList,
  getExportFailureToastKey,
  TRANSFER_NAME_LIST_LIMIT,
} from '../conversation-transfer';

describe('formatTransferNameList', () => {
  /*
   * Stands in for i18next: renders the `nameListWithRest` template so the
   * assertions read as the string a user would actually see.
   */
  const translate = vi.fn(
    (_key: string, options?: { names?: string; count?: number }) =>
      `${options?.names} and ${options?.count} others`,
  );
  const t = translate as unknown as TFunction;

  const namesOfLength = (length: number): string[] =>
    Array.from({ length }, (_, index) => `Name ${index + 1}`);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns an empty string for no names', () => {
    expect(formatTransferNameList([], t)).toBe('');
    expect(translate).not.toHaveBeenCalled();
  });

  it('quotes and joins a list that fits within the limit', () => {
    expect(formatTransferNameList(['A', 'B', 'C'], t)).toBe('"A", "B", "C"');
    expect(translate).not.toHaveBeenCalled();
  });

  it('spells out every name when the list is exactly at the limit', () => {
    const names = namesOfLength(TRANSFER_NAME_LIST_LIMIT);

    expect(formatTransferNameList(names, t)).toBe(
      names.map((name) => `"${name}"`).join(', '),
    );
    expect(translate).not.toHaveBeenCalled();
  });

  it('summarizes the names beyond the limit as a count', () => {
    const names = namesOfLength(TRANSFER_NAME_LIST_LIMIT + 7);

    expect(formatTransferNameList(names, t)).toBe(
      '"Name 1", "Name 2", "Name 3", "Name 4", "Name 5" and 7 others',
    );
    expect(translate).toHaveBeenCalledWith(
      ConversationImportI18nKeys.NameListWithRest,
      {
        names: '"Name 1", "Name 2", "Name 3", "Name 4", "Name 5"',
        count: 7,
      },
    );
  });
});

describe('getExportFailureToastKey', () => {
  it('uses the generic message for a failure that names no conversation', () => {
    expect(
      getExportFailureToastKey(ConversationTransferErrorCode.NotFound, false),
    ).toBe(ConversationExportI18nKeys.FailedAll);
    expect(
      getExportFailureToastKey(ConversationTransferErrorCode.Unknown, false),
    ).toBe(ConversationExportI18nKeys.FailedAll);
  });

  it('names the conversation when the failure carries a title', () => {
    expect(
      getExportFailureToastKey(ConversationTransferErrorCode.Unknown, true),
    ).toBe(ConversationExportI18nKeys.FailedSingle);
  });

  it('says the file is too large for a titled oversized export', () => {
    expect(
      getExportFailureToastKey(
        ConversationTransferErrorCode.FileTooLarge,
        true,
      ),
    ).toBe(ConversationExportI18nKeys.FailedSingleTooLarge);
  });
});
