import { type Conversation, MessageRole } from '@epam/ai-dial-chat-shared';
import type { GenerationPersistenceTerminalMarker } from '../create-chat-stream-api';
import {
  type BufferedGeneration,
  restoreBufferedMessage,
} from './buffered-generation';
import type { ConversationStreamTransport } from './conversation-stream.types';

/** Status of a terminal save that DIAL Core rejected for its credentials. */
export const UNAUTHORIZED_STATUS = 401;

/** One recovery save of an answer the backend could not store for its credentials. */
export interface UnsavedAnswerRecovery {
  /** Full (bucket-qualified) conversation id, as `getConversation` takes it. */
  conversationId: string;
  /** Bucket-stripped conversation path, as `saveConversation` takes it. */
  conversationPath: string;
  /** Id of the generation whose live marker the save settles. */
  generationId: string;
  /** The received answer and its message index. */
  buffered: BufferedGeneration;
  /** Terminal markers of an answer that did not complete, applied before saving. */
  terminalMarker?: GenerationPersistenceTerminalMarker;
  /** Reads the stored conversation. */
  getConversation: (conversationId: string) => Promise<Conversation>;
  /** Saves the recovered conversation. */
  saveConversation: NonNullable<
    ConversationStreamTransport['saveConversation']
  >;
  /** Whether a stored copy is this turn's unsaved placeholder. */
  isAwaitingResume: (conversation: Conversation) => boolean;
  /** Whether the caller still owns the generation; checked after every await. */
  isCurrent: () => boolean;
}

/** How a recovery save ended. */
export enum UnsavedAnswerRecoveryStatus {
  /** The answer is stored: saved by the recovery, or already in storage when it read. */
  Saved = 'saved',
  /** The read or save failed, or the stored copy is neither this turn's placeholder nor its answer. */
  Failed = 'failed',
  /** The caller no longer owns the generation; nothing may change on screen. */
  Superseded = 'superseded',
}

/** The outcome of {@link saveUnsavedAnswer}. */
export type UnsavedAnswerRecoveryResult =
  | { status: UnsavedAnswerRecoveryStatus.Saved; conversation: Conversation }
  | { status: UnsavedAnswerRecoveryStatus.Failed }
  | { status: UnsavedAnswerRecoveryStatus.Superseded };

/*
 * Matched on content on purpose. A finished message without the live marker
 * would also cover a stored copy that differs from the buffer, but it cannot
 * tell this answer from another one saved at the same index (a regenerate in
 * another tab), and accepting that would hide a lost answer. A stored copy that
 * differs from the buffer therefore keeps the warning, the safe side of a
 * mismatch.
 */
/** Whether the stored conversation already ends in the received answer, as the backend stores it. */
const holdsAnswer = (
  stored: Conversation,
  buffered: BufferedGeneration,
): boolean => {
  const last = stored.messages[buffered.messageIndex];
  return (
    last?.role === MessageRole.Assistant &&
    last.content === buffered.message.content
  );
};

/** Saves the received answer once over the stored conversation, settling its generation's live marker. */
export const saveUnsavedAnswer = async (
  recovery: UnsavedAnswerRecovery,
): Promise<UnsavedAnswerRecoveryResult> => {
  const { buffered, isCurrent } = recovery;
  const ended = (): UnsavedAnswerRecoveryResult =>
    isCurrent()
      ? { status: UnsavedAnswerRecoveryStatus.Failed }
      : { status: UnsavedAnswerRecoveryStatus.Superseded };
  try {
    const stored = await recovery.getConversation(recovery.conversationId);
    if (!isCurrent()) return { status: UnsavedAnswerRecoveryStatus.Superseded };
    /*
     * Same unsaved-placeholder check as `reloadConversation`: any other
     * stored copy is not this turn's start state, so saving over it would
     * rewrite history.
     */
    if (buffered.messageIndex !== stored.messages.length - 1) {
      return { status: UnsavedAnswerRecoveryStatus.Failed };
    }
    if (!recovery.isAwaitingResume(stored)) {
      /*
       * The backend's deferred terminal write can land before this read, so
       * storage may already hold this very answer: nothing is left to save.
       */
      return holdsAnswer(stored, buffered)
        ? { status: UnsavedAnswerRecoveryStatus.Saved, conversation: stored }
        : { status: UnsavedAnswerRecoveryStatus.Failed };
    }
    /* A stopped or failed answer keeps the outcome the rejected write carried. */
    const answer = recovery.terminalMarker
      ? {
          ...buffered,
          message: { ...buffered.message, ...recovery.terminalMarker },
        }
      : buffered;
    /* The id lets the backend store this answer over the generation's live marker. */
    const saved = await recovery.saveConversation(
      recovery.conversationPath,
      restoreBufferedMessage(stored, answer),
      { settlesGenerationId: recovery.generationId },
    );
    if (!isCurrent()) return { status: UnsavedAnswerRecoveryStatus.Superseded };
    return { status: UnsavedAnswerRecoveryStatus.Saved, conversation: saved };
  } catch {
    return ended();
  }
};
