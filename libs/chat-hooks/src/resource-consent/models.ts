import type {
  ResourceAccess,
  ReportClientChannelDtoResultEnum,
} from '@epam/ai-dial-chat-api-client';
import type { PendingResourceConsentEvent } from '../shared/client-channel';
import type {
  ResourceConsentAnnouncementKind,
  ResourceConsentRowError,
} from './types';

/** Consent details supplied by the host's read callback. */
export interface ResourceConsentStatus {
  /** Whether administrators have consented to this application's resource access. */
  adminConsented: boolean;
  /** Declared resource access, including the optional star entry. */
  entries: { url: string; access: ResourceAccess[] }[];
}

/** One application's pending resource-consent questions and local state. */
export interface ResourceConsentInterruptRow {
  /** Asking application id, also the row's stable key. */
  id: string;
  /** Unresolved RPC correlation ids merged into this row. */
  eventIds: string[];
  /** Application requesting resource consent. */
  application: string;
  /** Star access, or read/write when no star entry was declared. */
  access: ResourceAccess[];
  /** Administrator consent from the loaded status. */
  isAdminConsented: boolean;
  /** Whether the consent status is loading. */
  isLoading: boolean;
  /** Recoverable error from the status read. */
  loadError?: ResourceConsentRowError;
  /** Whether a grant or report is running. */
  isProcessing: boolean;
  /** Whether only the decision report can be retried. */
  isReportRetry: boolean;
  /** Recoverable decision report error. */
  error?: ResourceConsentRowError;
}

/** Host-translatable resolution announcement. */
export interface ResourceConsentAnnouncement {
  /** Resolution to translate. */
  kind: ResourceConsentAnnouncementKind;
  /** Host-resolved application name, or its id when no resolver was supplied. */
  name: string;
}

/** Host-owned operations and data for the headless resource-consent hook. */
export interface UseResourceConsentInterruptOptions {
  /** Pending consent events in display order. */
  pendingEvents: PendingResourceConsentEvent[];
  /** Current channel; binds reports and isolates replacement channels. */
  channelId?: string | null;
  /** Loads consent details; honors cancellation. */
  getConsent: (
    applicationId: string,
    signal: AbortSignal,
  ) => Promise<ResourceConsentStatus>;
  /** Grants the selected resource access. */
  grantConsent: (
    applicationId: string,
    access: ResourceAccess[],
  ) => Promise<unknown>;
  /** Reports an event and releases it on success or terminal 4xx. */
  reportEvent: (
    eventId: string,
    result: ReportClientChannelDtoResultEnum,
    channelId?: string | null,
  ) => Promise<unknown>;
  /** Records an explicit refusal in the host's per-tab memory. */
  rememberConsentRefusal: (applicationId: string) => void;
  /** Resolves the name used in announcements without an additional request. */
  getApplicationName?: (applicationId: string) => string;
}

/** Memoized rows, latest announcement and stable consent actions. */
export interface UseResourceConsentInterruptResult {
  /** One row per asking application. */
  rows: ResourceConsentInterruptRow[];
  /** Latest completed resolution. */
  announcement?: ResourceConsentAnnouncement;
  /** Grants consent, then reports success. */
  allow: (rowId: string) => Promise<void>;
  /** Remembers a refusal, then reports denied. */
  refuse: (rowId: string) => Promise<void>;
  /** Reloads only the consent details. */
  retryLoad: (rowId: string) => void;
  /** Retries only outstanding reports, never the grant. */
  retryReport: (rowId: string) => Promise<void>;
  /** Denies idle rows without remembering refusals. */
  declineAll: () => Promise<void>;
}
