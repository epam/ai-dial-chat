import type {
  Annotation,
  HtmlTagSelector,
  Message,
  MessageAttachment,
  Stage,
  StreamChunk,
} from '@epam/ai-dial-chat-shared';
import { normalizeRawAnnotations } from '@epam/ai-dial-chat-shared';

/**
 * Narrowed via an explicit cast rather than control-flow narrowing, because
 * `AnnotationSelector`'s open catch-all variant
 * (`{ type: string; [key: string]: unknown }`) also satisfies
 * `type === 'html_tag'` and would otherwise widen `.id` to `unknown`.
 */
const htmlTagSelectorId = (annotation: Annotation): string | undefined => {
  const selector = annotation.target?.selector;
  return selector?.type === 'html_tag'
    ? (selector as HtmlTagSelector).id
    : undefined;
};

/**
 * Two annotations are the same when both carry the same `index`, or — for
 * `html_tag`-selector annotations, which never carry an `index` — when both
 * have the same `target.selector.id`. Two annotations that both lack an
 * `index` and are not matching `html_tag` ids are never considered the
 * same, so distinct `html_tag` citations don't collapse into one entry.
 */
const sameAnnotation = (a: Annotation, b: Annotation): boolean => {
  if (a.index != null && b.index != null) return a.index === b.index;
  const aId = htmlTagSelectorId(a);
  const bId = htmlTagSelectorId(b);
  return aId != null && aId === bId;
};

const mergeAnnotations = (
  existing: Annotation[],
  incoming: Annotation[],
): Annotation[] => {
  const result = [...existing];
  for (const annotation of incoming) {
    const idx = result.findIndex((a) => sameAnnotation(a, annotation));
    if (idx >= 0) {
      const prev = result[idx];
      result[idx] = {
        ...prev,
        ...annotation,
        body: {
          ...prev.body,
          ...annotation.body,
          title:
            (prev.body?.title ?? '') + (annotation.body?.title ?? '') ||
            undefined,
          quote:
            (prev.body?.quote ?? '') + (annotation.body?.quote ?? '') ||
            undefined,
        },
      };
    } else {
      result.push(annotation);
    }
  }
  return result;
};

const mergeStageAttachments = (
  existing: MessageAttachment[],
  incoming: MessageAttachment[],
): MessageAttachment[] => {
  const result = [...existing];
  for (const att of incoming) {
    const idx =
      att.index != null ? result.findIndex((a) => a.index === att.index) : -1;
    if (idx >= 0) {
      result[idx] = {
        ...result[idx],
        ...att,
        title: (result[idx].title ?? '') + (att.title ?? ''),
        data:
          att.data != null
            ? (result[idx].data ?? '') + att.data
            : result[idx].data,
      };
    } else {
      result.push(att);
    }
  }
  return result;
};

/**
 * Merges incoming stage deltas into an existing stage list, keyed by `index`.
 *
 * Partial `name` and `content` strings are concatenated across chunks;
 * attachments are merged by their own `index` (concatenating partial `title`
 * and `data`); every other field on the incoming delta overwrites the
 * accumulated one. A brand-new stage whose first chunk carries `name: null`
 * is normalized to `''`.
 *
 * Exported for hosts that keep a flattened `Stage[]` on the message instead
 * of `Message.custom_content.stages` and therefore cannot reuse
 * {@link applyChunkToMessages}. Prefer `useConversationStream` when the host
 * can delegate the whole stream loop.
 */
export const mergeStages = (existing: Stage[], incoming: Stage[]): Stage[] => {
  const result = [...existing];
  for (const stage of incoming) {
    const idx = result.findIndex((s) => s.index === stage.index);
    if (idx >= 0) {
      result[idx] = {
        ...result[idx],
        ...stage,
        name: (result[idx].name ?? '') + (stage.name ?? ''),
        content:
          (result[idx].content ?? '') + (stage.content ?? '') || undefined,
        attachments: stage.attachments?.length
          ? mergeStageAttachments(
              result[idx].attachments ?? [],
              stage.attachments,
            )
          : result[idx].attachments,
      };
    } else {
      /*
       * A brand-new stage's first chunk can carry `name: null` (DIAL Core's
       * "stage opened, name pending" signal, before the name text streams
       * in) — `Stage.name` is typed as non-nullable, so this must be
       * normalized here the same way the merge branch above already
       * coalesces `null` to `''`, or downstream renderers that assume a
       * string (e.g. `cleanStageName`) crash on the very first chunk.
       */
      result.push({ ...stage, name: stage.name ?? '' });
    }
  }
  return result;
};

/**
 * Applies a single SSE stream chunk to the message list.
 *
 *
 * Attachments are accumulated: each chunk's attachments are appended to the
 * existing array rather than replacing it.
 *
 * Annotations are merged by `index`: partial `body.title` and `body.quote`
 * strings are concatenated across chunks, matching the same delta-merge
 * semantics used for stages.
 *
 * `state` is overwritten (not merged) by each chunk that carries one,
 * matching the DIAL stateful-app contract.
 *
 * @returns Updated message array, or `null` when the chunk carries no
 *   actionable data (empty content, no form_schema, and no attachments).
 */
export const applyChunkToMessages = (
  messages: Message[],
  messageIndex: number,
  chunk: StreamChunk,
): Message[] | null => {
  const delta = chunk.choices[0]?.delta;
  const content = delta?.content ?? '';
  const formSchema = delta?.custom_content?.form_schema;
  const configurationSchema = delta?.custom_content?.configuration_schema;
  const attachments = delta?.custom_content?.attachments;
  const stages = delta?.custom_content?.stages;
  const annotations = delta?.custom_content?.annotations;
  const rawAnnotations = delta?.custom_fields?.annotations;
  const state = delta?.custom_content?.state;
  const hasContentUpdate =
    !!content ||
    !!formSchema ||
    !!configurationSchema ||
    !!attachments?.length ||
    !!stages?.length ||
    !!annotations?.length ||
    !!rawAnnotations?.length ||
    !!state;
  const responseId =
    delta?.responseId ?? (hasContentUpdate ? chunk.id : undefined);

  if (!hasContentUpdate && !responseId) return null;

  return messages.map((message, index) => {
    if (index !== messageIndex) return message;

    const allAttachments = [
      ...(message.custom_content?.attachments ?? []),
      ...(attachments ?? []),
    ];
    const normalizedRawAnnotations = rawAnnotations?.length
      ? normalizeRawAnnotations(rawAnnotations, allAttachments)
      : [];
    const incomingAnnotations = [
      ...(annotations ?? []),
      ...normalizedRawAnnotations,
    ];

    const hasCustomContentUpdate =
      formSchema ||
      configurationSchema ||
      attachments?.length ||
      stages?.length ||
      incomingAnnotations.length ||
      state;

    return {
      ...message,
      content: content ? message.content + content : message.content,
      ...(responseId && { responseId }),
      ...(hasCustomContentUpdate && {
        custom_content: {
          ...message.custom_content,
          ...(formSchema && { form_schema: formSchema }),
          ...(configurationSchema && {
            configuration_schema: configurationSchema,
          }),
          ...(attachments?.length && {
            attachments: allAttachments,
          }),
          ...(stages?.length && {
            stages: mergeStages(message.custom_content?.stages ?? [], stages),
          }),
          ...(incomingAnnotations.length && {
            annotations: mergeAnnotations(
              message.custom_content?.annotations ?? [],
              incomingAnnotations,
            ),
          }),
          ...(state && { state }),
        },
      }),
    };
  });
};
