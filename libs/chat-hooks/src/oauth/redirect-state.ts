import {
  decodeJsonFromBase64,
  encodeJsonToBase64,
} from '@epam/ai-dial-chat-shared';
import type { ToolsetRedirectState } from './models';
import { TOOLSET_REDIRECT_STATE_KEY } from './types';

/*
 * The single owner of the stored redirect-state format. Not re-exported from
 * the package: both ends of the handoff — the flow that writes the state into
 * its window and the callback route that reads it back — live in this module.
 */

/**
 * Writes the redirect state into the given context's `sessionStorage`,
 * base64-wrapped through `encodeJsonToBase64`. The state carries only
 * flow-correlation ids and paths, never tokens or codes; the wrap's Unicode
 * safety keeps any user-named resource id storable (`btoa` alone throws on
 * characters above `U+00FF`, which would strand the already-open popup).
 */
export const writeToolsetRedirectState = (
  storage: Pick<Storage, 'setItem'>,
  redirectState: ToolsetRedirectState,
): void => {
  storage.setItem(
    TOOLSET_REDIRECT_STATE_KEY,
    encodeJsonToBase64(redirectState),
  );
};

/** Reads the redirect state from this context's `sessionStorage`, or `null` when absent or malformed. */
export const readToolsetRedirectState = (): ToolsetRedirectState | null => {
  const raw = sessionStorage.getItem(TOOLSET_REDIRECT_STATE_KEY);
  if (!raw) return null;
  /*
   * The wrap shipped mid-stream, so both formats can be in storage: a flow
   * started before the deploy stored raw JSON, one after stores the wrap.
   * Attempt each parser in turn rather than sniffing either format — a
   * value that fits neither (malformed) resolves null.
   */
  try {
    return decodeJsonFromBase64<ToolsetRedirectState>(raw);
  } catch {
    try {
      return JSON.parse(raw) as ToolsetRedirectState;
    } catch {
      return null;
    }
  }
};
