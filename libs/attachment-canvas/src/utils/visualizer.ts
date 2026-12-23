import type {
  ApplicationVisualizer,
  ApplicationVisualizerRegistry,
  CustomVisualizer,
  DisplayAttachment,
  ParsedMimeType,
} from '@epam/ai-dial-chat-shared';
import { MimeProfile, parseMimeType } from '@epam/ai-dial-chat-shared';

const PROFILES_WITH_OWN_MEANING: readonly string[] = Object.values(MimeProfile);

/** The `profile` parameter of `type` when DIAL gives that profile a meaning of its own (`MimeProfile`), else `undefined`. */
const getMeaningfulProfile = (type: ParsedMimeType): string | undefined => {
  const { profile } = type.params;
  return profile != null && PROFILES_WITH_OWN_MEANING.includes(profile)
    ? profile
    : undefined;
};

/**
 * Whether a registry `declared` type covers an attachment's `actual` type:
 * the base types are equal (case-insensitive) and both carry the same
 * `MimeProfile` profile or neither does. Other parameters are ignored, so a
 * `text/html` entry does not claim a `text/html;profile=dial-inline` widget or
 * a `text/html;profile=mcp-app` app, while `charset=utf-8` changes nothing.
 */
const isDeclaredTypeMatch = (
  declared: ParsedMimeType,
  actual: ParsedMimeType,
): boolean =>
  declared.baseType === actual.baseType &&
  getMeaningfulProfile(declared) === getMeaningfulProfile(actual);

/**
 * Parses a comma-separated registry `contentType` list, dropping blank parts.
 * @param contentType - the entry's `contentType`, if any
 */
const parseDeclaredTypes = (
  contentType: string | undefined,
): ParsedMimeType[] =>
  (contentType ?? '')
    .split(',')
    .filter((part) => part.trim() !== '')
    .map(parseMimeType);

/**
 * Returns the first `CustomVisualizer` registry entry whose `contentType` list
 * (comma-separated) covers `mimeType`, or `undefined` if none match. Types are
 * compared by base type, case-insensitively, ignoring MIME parameters such as
 * `;charset=utf-8` on both sides, with one exception: a `profile` that gives a
 * type its own meaning (`dial-inline`, `mcp-app`) must be carried by both the
 * entry's part and the attachment, so a `text/html` entry never claims a
 * `text/html;profile=dial-inline` or `text/html;profile=mcp-app` attachment.
 * First-match-wins when multiple entries cover the same MIME type.
 */
export const findVisualizerForMime = (
  mimeType: string,
  visualizers: CustomVisualizer[],
): CustomVisualizer | undefined => {
  const actual = parseMimeType(mimeType);
  return visualizers.find((entry) =>
    parseDeclaredTypes(entry.contentType).some((declared) =>
      isDeclaredTypeMatch(declared, actual),
    ),
  );
};

/**
 * Returns the `ApplicationVisualizer` registered for `applicationId`, or
 * `undefined` when the id is absent, empty, or not a key of the registry.
 * Keys are compared by exact string equality — deployment ids are opaque and
 * are never trimmed or case-folded.
 */
export const findVisualizerForApplication = (
  applicationId: string | undefined,
  visualizers: ApplicationVisualizerRegistry,
): ApplicationVisualizer | undefined => {
  if (applicationId == null || applicationId === '') {
    return undefined;
  }
  return Object.prototype.hasOwnProperty.call(visualizers, applicationId)
    ? visualizers[applicationId]
    : undefined;
};

/**
 * Returns the canvas-selection key identifying a message's grouped visualizer,
 * so the host can tell whether that visualizer is the one currently open in
 * the canvas and replace its inline frame with a placeholder.
 */
export const groupedVisualizerCanvasKey = (messageIndex: number): string =>
  `${messageIndex}:grouped-visualizer`;

/** Attachments split by whether an `ApplicationVisualizer` entry claims them. */
export interface ApplicationVisualizerPartition {
  /** Attachments the entry claims, to be sent as one grouped payload. In the input's order. */
  claimed: DisplayAttachment[];
  /** Attachments the entry does not claim, to be rendered as ordinary tiles. In the input's order. */
  unclaimed: DisplayAttachment[];
}

/**
 * Splits `attachments` into the ones `visualizer` claims and the ones it does
 * not. An entry with a `contentType` claims the attachments whose own
 * `contentType` appears in its comma-separated list (compared
 * case-insensitively); an entry without one claims every attachment that
 * carries a URL. Types are compared as in `findVisualizerForMime`: by base
 * type, ignoring case and MIME parameters, except that a `profile` with its own
 * meaning (`dial-inline`, `mcp-app`) must match on both sides. Both sides keep
 * the input order.
 */
export const partitionAttachmentsForApplicationVisualizer = (
  attachments: DisplayAttachment[],
  visualizer: ApplicationVisualizer,
): ApplicationVisualizerPartition => {
  const declaredTypes = parseDeclaredTypes(visualizer.contentType);

  const claimed: DisplayAttachment[] = [];
  const unclaimed: DisplayAttachment[] = [];

  attachments.forEach((attachment) => {
    const hasUrl = attachment.url != null && attachment.url !== '';
    /*
     * No declared MIME list means "every attachment with a URL"; a declared
     * list still requires a URL, because the grouped payload addresses each
     * attachment by absolute URL and has no channel for inline data.
     */
    const isClaimed =
      hasUrl &&
      (declaredTypes.length === 0 ||
        declaredTypes.some((declared) =>
          isDeclaredTypeMatch(declared, parseMimeType(attachment.contentType)),
        ));

    if (isClaimed) {
      claimed.push(attachment);
      return;
    }
    unclaimed.push(attachment);
  });

  return { claimed, unclaimed };
};

/**
 * Returns the `message` string of a visualizer `SEND_MESSAGE` payload, or
 * `undefined` when the payload is not an object with an own non-blank string
 * `message`. The returned string is not trimmed.
 */
export const getVisualizerMessageContent = (
  payload: unknown,
): string | undefined => {
  if (
    payload == null ||
    typeof payload !== 'object' ||
    !Object.prototype.hasOwnProperty.call(payload, 'message')
  ) {
    return undefined;
  }
  const { message } = payload as { message: unknown };
  return typeof message === 'string' && message.trim() !== ''
    ? message
    : undefined;
};
