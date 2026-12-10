import { metrics } from '@opentelemetry/api';
import packageJson from '../../../package.json';

const meter = metrics.getMeter('dial-chat-api', packageJson.version);

/*
 * One counter per generation attempt, tagged with the generation API used,
 * the deployment type, and the terminal outcome — never with prompt/response
 * content or the deployment id itself (unbounded cardinality). A no-op when
 * OpenTelemetry metrics are disabled, matching the existing
 * `httpServerRequestDuration` pattern in telemetry/http-metrics.ts.
 */
export const generationRequestsTotal = meter.createCounter(
  'generation.requests',
  {
    description:
      'Number of generation requests routed through a generation API, by API, deployment type, and terminal outcome.',
  },
);

/*
 * Counts DeploymentsService.getDeploymentDetails capability-resolution
 * failures separately from generation outcomes, so a spike here (401/403/
 * 404/5xx) is distinguishable from an upstream generation failure.
 */
export const generationCapabilityResolutionTotal = meter.createCounter(
  'generation.capability_resolution',
  {
    description:
      "Outcome of resolving a deployment's generation-API capability before opening the upstream stream.",
  },
);

/*
 * Responses SSE event types outside the handled allowlist are counted by
 * `type` only — never logged or counted with their payload/content — so an
 * upstream protocol change is visible without risking prompt/response text
 * ending up in metrics labels.
 */
export const generationUnknownEventsTotal = meter.createCounter(
  'generation.responses.unknown_events',
  {
    description:
      'Count of unrecognized Responses API SSE event types encountered, by event type.',
  },
);

export const generationTimeToFirstDelta = meter.createHistogram(
  'generation.time_to_first_delta',
  {
    description:
      'Time from the upstream generation call starting to the first content delta being received.',
    unit: 's',
  },
);

export const generationStreamDuration = meter.createHistogram(
  'generation.stream_duration',
  {
    description:
      'Total duration of a generation stream, from the upstream call starting to its terminal outcome.',
    unit: 's',
  },
);

/** Reasons a background Responses generation reached a lifecycle outcome. */
export enum BackgroundGenerationOutcome {
  FinalizedOrigin = 'finalized_origin',
  FinalizedRecovery = 'finalized_recovery',
  Stopped = 'stopped',
  CancelUnsupported = 'cancel_unsupported',
  Expired = 'expired',
  InterruptedStart = 'interrupted_start',
  SaveFailed = 'save_failed',
  DetachedMaxDuration = 'detached_max_duration',
  DetachedShutdown = 'detached_shutdown',
  DeleteFailed = 'delete_failed',
  PlaceholderFallback = 'placeholder_fallback',
}

/*
 * One point per background-generation lifecycle outcome, tagged only with the
 * outcome reason — never with content, principal, or response/generation ids
 * (those go to debug logs only).
 */
export const backgroundGenerationOutcomesTotal = meter.createCounter(
  'generation.background.outcomes',
  {
    description:
      'Lifecycle outcomes of DIAL Core background Responses generations, by reason.',
  },
);

/** Outcomes of the stored lock a Chat Completions or stateless Responses generation holds. */
export enum ForegroundGenerationOutcome {
  StartConflict = 'start_conflict',
  ExpiredTakeover = 'expired_takeover',
  StartFailed = 'start_failed',
  TerminalSkipped = 'terminal_skipped',
  TerminalConflict = 'terminal_conflict',
  StopStored = 'stop_stored',
  LockLost = 'lock_lost',
  ReleasedBeforeStream = 'released_before_stream',
  ReleaseFailed = 'release_failed',
  TerminalCredentialsRetried = 'terminal_credentials_retried',
  TerminalDeferred = 'terminal_deferred',
  TerminalDeferredApplied = 'terminal_deferred_applied',
  TerminalDeferredSkipped = 'terminal_deferred_skipped',
  TerminalDeferredDropped = 'terminal_deferred_dropped',
  ClientSettled = 'client_settled',
}

/*
 * One point per foreground lock outcome, tagged only with the outcome — never
 * with content, principal, path or generation id.
 */
export const foregroundGenerationOutcomesTotal = meter.createCounter(
  'generation.foreground.outcomes',
  {
    description:
      'Outcomes of the stored lock held by Chat Completions and stateless Responses generations, by reason.',
  },
);
