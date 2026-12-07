import { useCallback, useEffect, useState } from 'react';

interface PendingInputContent {
  revision: number;
  value: string;
  isPending: boolean;
}

interface PendingInputInsertion {
  revision: number;
  text: string;
}

interface Params {
  /** Whether `ConversationView` is rendered, i.e. the conversation loaded and no custom viewer replaces it. */
  isConversationViewShown: boolean;
}

interface PendingComposerInput {
  pendingInputContent: PendingInputContent;
  pendingInputInsertion: PendingInputInsertion;
  /** Replaces the whole composer draft (the overlay bridge's `setInputContent`). */
  handleSetPendingInputContent: (content: string) => void;
  /** Inserts a picked prompt at the composer's caret. */
  handleInsertText: (text: string) => void;
}

/**
 * Owns `ConversationPage`'s one-shot text hand-offs into the composer and
 * spends the overlay content once the view has shown it, because the page is
 * reused across conversations and a later view remount would otherwise seed
 * the stale text again.
 */
export const usePendingComposerInput = ({
  isConversationViewShown,
}: Params): PendingComposerInput => {
  /*
   * One-shot text hand-off into the composer's textarea. The two writers differ
   * in kind, so they own separate channels: the overlay bridge's setInputContent
   * replaces the whole draft, while a picked prompt is inserted at the caret and
   * must leave the user's own writing alone ([#8754](https://github.com/epam/ai-dial-chat/issues/8754)).
   */
  const [pendingInputContent, setPendingInputContent] =
    useState<PendingInputContent>({
      revision: 0,
      value: '',
      isPending: false,
    });
  const [pendingInputInsertion, setPendingInputInsertion] =
    useState<PendingInputInsertion>({
      revision: 0,
      text: '',
    });

  const handleSetPendingInputContent = useCallback((content: string) => {
    setPendingInputContent((prev) => ({
      revision: prev.revision + 1,
      value: content,
      isPending: true,
    }));
  }, []);

  /*
   * The overlay content is a one-shot hand-off, spent once ConversationView has
   * rendered with it. This page is not remounted between conversations, so
   * without this a later view remount (opening an uncached conversation shows
   * the loading skeleton) would seed the stale text again and save it as that
   * conversation's draft.
   */
  useEffect(() => {
    if (!isConversationViewShown || !pendingInputContent.isPending) return;
    setPendingInputContent((prev) => ({ ...prev, isPending: false }));
  }, [isConversationViewShown, pendingInputContent.isPending]);

  const handleInsertText = useCallback((text: string) => {
    setPendingInputInsertion((prev) => ({
      revision: prev.revision + 1,
      text,
    }));
  }, []);

  return {
    pendingInputContent,
    pendingInputInsertion,
    handleSetPendingInputContent,
    handleInsertText,
  };
};
