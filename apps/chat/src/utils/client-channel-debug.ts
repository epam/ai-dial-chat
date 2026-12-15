export const CLIENT_CHANNEL_DEBUG_MARKER = '[ResourceConsent debug-v1]';

export const logClientChannelDebug = (
  message: string,
  details: Record<string, unknown> = {},
): void => {
  console.info(CLIENT_CHANNEL_DEBUG_MARKER, message, details);
};

export const describeClientChannelDebugError = (
  error: unknown,
): Record<string, unknown> => {
  const response =
    error != null && typeof error === 'object' && 'response' in error
      ? error.response
      : undefined;
  return {
    errorName: error instanceof Error ? error.name : typeof error,
    status: response instanceof Response ? response.status : undefined,
  };
};

logClientChannelDebug('debug build loaded', {
  marker: 'ask-resource-consent-during-call/debug-v1',
  mode: import.meta.env.MODE,
});
