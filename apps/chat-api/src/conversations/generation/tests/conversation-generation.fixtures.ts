import type { ConfigService } from '@nestjs/config';
import { MetricReader } from '@opentelemetry/sdk-metrics';
import { vi } from 'vitest';
import type { EnvironmentVariables } from '../../../config/environment.config';
import {
  ConversationMessageDto,
  ConversationMessageRole,
} from '../../dto/conversation-message.dto';
import { ConversationGenerationService } from '../conversation-generation.service';
import { FOREGROUND_SHUTDOWN_FLUSH_MS } from '../foreground-generation';

/*
 * Opaque principal keys, as `resolvePrincipalKey` produces them — the service
 * never parses them, so their shape matters only to show what it is handed.
 */
export const OWNER_KEY = 'c:session-1';
export const OTHER_OWNER_KEY = 'h:keycloak:subject-2';
export const PATH = 'gpt-4o__Test Chat';
export const GENERATION_ID = 'gen-1';

export class TestMetricReader extends MetricReader {
  protected async onForceFlush(): Promise<void> {
    /* Metrics are collected directly in assertions. */
  }

  protected async onShutdown(): Promise<void> {
    /* This reader owns no resources. */
  }
}

export const makeMessage = (content: string): ConversationMessageDto => ({
  role: ConversationMessageRole.Assistant,
  content,
  timestamp: '2026-01-01T00:00:00.000Z',
});

export const makeConfigService = (
  overrides: Partial<EnvironmentVariables> = {},
): ConfigService<EnvironmentVariables> =>
  ({
    get: vi.fn((key: keyof EnvironmentVariables) => overrides[key]),
  }) as unknown as ConfigService<EnvironmentVariables>;

/*
 * Shutdown waits up to FOREGROUND_SHUTDOWN_FLUSH_MS for foreground workers to settle
 * their own entries; these entries have no worker, so the bound is run on a fake clock.
 */
export const destroyNow = async (
  generations: ConversationGenerationService,
): Promise<void> => {
  const wasFake = vi.isFakeTimers();
  if (!wasFake) vi.useFakeTimers();
  try {
    const destroyed = generations.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(FOREGROUND_SHUTDOWN_FLUSH_MS);
    await destroyed;
  } finally {
    if (!wasFake) vi.useRealTimers();
  }
};
