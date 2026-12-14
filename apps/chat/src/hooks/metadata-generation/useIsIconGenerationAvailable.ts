import { useAppConfig } from '../../context/AppConfigContext';
import { UserConfigStatus } from '../../types/user-config-status';

/**
 * Whether icon generation is available: the client config is ready and
 * `iconGenerationAvailable` is true. It follows the icon model alone, so it is
 * independent of the text refinement rule.
 */
export const useIsIconGenerationAvailable = (): boolean => {
  const { config, status } = useAppConfig();
  return (
    status === UserConfigStatus.Ready && config.iconGenerationAvailable === true
  );
};
