/**
 * The `data` of a DIAL SDK call made with `parseAs: 'text'`: the response
 * text, which the SDK still types as the endpoint's JSON body — an SDK gap.
 * This is the one place that cast lives (`chat-api-code-conventions`); the
 * value is passed through unchanged, `undefined` included.
 */
export const readTextResponseData = (data: unknown): string | undefined =>
  data as string | undefined;
