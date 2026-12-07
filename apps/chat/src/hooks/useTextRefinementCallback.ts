import type { TextRefinementPurpose } from '@epam/ai-dial-chat-api-client';
import { useCallback } from 'react';
import { useAppConfig } from '../context/AppConfigContext';
import { refineText } from '../server-api/text-refinement.api';
import { UserConfigStatus } from '../types/user-config-status';

/**
 * Whether the host's AI text capability is available: the client config is
 * ready and `aiTextRefinementAvailable` is true. Refinement and metadata
 * generation share this one rule, because both need the same utility model.
 */
export const useIsTextRefinementAvailable = (): boolean => {
  const { config, status } = useAppConfig();
  return (
    status === UserConfigStatus.Ready &&
    config.aiTextRefinementAvailable === true
  );
};

/**
 * Whether icon generation is available: the client config is ready and
 * `iconGenerationAvailable` is true. It follows the icon model alone, so it is
 * independent of the text refinement rule above.
 */
export const useIsIconGenerationAvailable = (): boolean => {
  const { config, status } = useAppConfig();
  return (
    status === UserConfigStatus.Ready && config.iconGenerationAvailable === true
  );
};

/** Supplies a stable field adapter only after the host's refinement capability is available. */
export const useTextRefinementCallback = (purpose: TextRefinementPurpose) => {
  const isAvailable = useIsTextRefinementAvailable();
  const callback = useCallback(
    (value: string, signal: AbortSignal) => refineText(purpose, value, signal),
    [purpose],
  );
  return isAvailable ? callback : undefined;
};
