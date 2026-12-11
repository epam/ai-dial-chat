import { useAppVersionCheck as useLibAppVersionCheck } from '@epam/ai-dial-chat-hooks/utils';
import { checkHealth } from '../../server-api/health.api';

/**
 * App-edge wrapper of the lib `useAppVersionCheck`, bound to this app's
 * health endpoint, so the app shell never imports `server-api`.
 */
export const useAppVersionCheck = () => useLibAppVersionCheck({ checkHealth });
