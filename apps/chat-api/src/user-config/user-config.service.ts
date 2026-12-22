import { Injectable, Logger } from '@nestjs/common';
import { handleDialSdkError } from '../common/dial/dial-error.mapper';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import {
  describeErrorForLog,
  describeUpstreamFailureForLog,
  redactStackForLog,
} from '../common/utils/log-safe';
import { safeDecodeURIComponent } from '../common/utils/uri';
import { DialClientService } from '../dial/dial-client.service';
import { toUploadBody } from '../dial/upload-body';
import {
  CURRENT_CONFIG_VERSION,
  UserConfig,
  createDefaultUserConfig,
  migrateConfig,
} from './dto/user-config.dto';

const CONFIG_PATH = '.client_data/.user-config.json';
const LEGACY_CONFIG_PATH = '.user-config.json';
const LEGACY_TOOLSETS_PATH = 'clientdata/installed_toolsets.json';
const LEGACY_DEPLOYMENTS_PATH = 'clientdata/installed_deployments.json';

/*
 * Only a missing file means "start from the default config". Any other non-ok
 * status (5xx, 429, 403) is a failed read: falling back to the default there
 * and writing it back would overwrite the user's real config.
 */
const MISSING_FILE_STATUS = 404;
/** Pins of ids with this prefix live in `projects.pinnedIds`. */
const PROJECT_ID_PREFIX = 'projects/';

@Injectable()
export class UserConfigService {
  private readonly logger = new Logger(UserConfigService.name);

  constructor(private readonly dialClient: DialClientService) {}

  /**
   * Reads the user's config, migrating legacy files on the way.
   *
   * @throws HttpException when DIAL Core fails the read (anything but a 404),
   * so callers never mutate and write back a default in place of the real file.
   */
  async readConfig(token: string, bucket: string): Promise<UserConfig> {
    let config = await this.readConfigFromPath(CONFIG_PATH, token, bucket);

    if (config == null) {
      const legacyConfig = await this.readConfigFromPath(
        LEGACY_CONFIG_PATH,
        token,
        bucket,
      );
      if (legacyConfig != null) {
        config = legacyConfig;
        if (await this.persistMigratedConfig(config, token, bucket)) {
          await this.deleteFileBestEffort(LEGACY_CONFIG_PATH, token, bucket);
        }
      } else {
        config = createDefaultUserConfig();
      }
    }

    const { config: merged, changed } =
      await this.consolidateLegacyInstallationFiles(config, token, bucket);

    if (changed) {
      await this.persistMigratedConfig(merged, token, bucket);
    }

    return merged;
  }

  /** Returns the parsed config, or `null` when the file is missing or unreadable as JSON. */
  private async readConfigFromPath(
    path: string,
    token: string,
    bucket: string,
  ): Promise<UserConfig | null> {
    const context = 'user-config.readConfig';
    let response: Response;
    try {
      ({ response } = (await this.dialClient.client.downloadFile(bucket, path, {
        headers: getBearerAuthHeaders(token),
        parseAs: 'stream',
      })) as { response: Response });
    } catch (err) {
      return handleDialSdkError(err, context, this.logger);
    }

    if (response.status === MISSING_FILE_STATUS) return null;
    if (!response.ok) {
      return handleDialSdkError({}, context, this.logger, response);
    }

    try {
      const text = await response.text();
      return migrateConfig(JSON.parse(text) as unknown, bucket);
    } catch {
      this.logger.warn(`Malformed user config at ${path}, using default`);
      return null;
    }
  }

  /*
   * A migration write is best-effort: the config read already succeeded, so a
   * failed write must not fail the read. The next read retries the migration.
   */
  private async persistMigratedConfig(
    config: UserConfig,
    token: string,
    bucket: string,
  ): Promise<boolean> {
    try {
      await this.writeConfig(config, token, bucket);
      return true;
    } catch (err) {
      this.logger.warn(
        `Failed to persist migrated user config: ${describeErrorForLog(err)}`,
      );
      return false;
    }
  }

  private async deleteFileBestEffort(
    path: string,
    token: string,
    bucket: string,
  ): Promise<void> {
    try {
      const { error, response } = (await this.dialClient.client.deleteFile(
        bucket,
        path,
        {
          headers: getBearerAuthHeaders(token),
        },
      )) as { error?: unknown; response: Response };
      if (error != null && response.status !== 404) {
        this.logger.warn(
          `Failed to delete legacy config file at ${path}: HTTP ${response.status}`,
        );
      }
    } catch (err) {
      this.logger.warn(
        `Failed to delete legacy config file at ${path}: ${describeErrorForLog(err)}`,
      );
    }
  }

  private mergeInstalledIds(base: string[], legacy: string[]): string[] {
    const set = new Set(base);
    const additions = legacy.filter((id) => !set.has(id));
    return additions.length > 0 ? [...base, ...additions] : base;
  }

  private async consolidateLegacyInstallationFiles(
    config: UserConfig,
    token: string,
    bucket: string,
  ): Promise<{ config: UserConfig; changed: boolean }> {
    if (config.legacyMigrationDone) {
      return { config, changed: false };
    }

    let changed = false;
    let isIncomplete = false;
    let current = config;

    for (const [path, section] of [
      [LEGACY_TOOLSETS_PATH, 'toolsets'],
      [LEGACY_DEPLOYMENTS_PATH, 'deployments'],
    ] as const) {
      try {
        const { response } = (await this.dialClient.client.downloadFile(
          bucket,
          path,
          {
            headers: getBearerAuthHeaders(token),
            parseAs: 'stream',
          },
        )) as { response: Response };

        if (!response.ok) {
          if (response.status !== MISSING_FILE_STATUS) {
            isIncomplete = true;
          }
          continue;
        }

        const text = await response.text();
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          this.logger.warn(
            `Malformed legacy installation file at ${path}, skipping`,
          );
          continue;
        }

        if (!Array.isArray(parsed)) {
          this.logger.warn(
            `Legacy installation file at ${path} is not an array, skipping`,
          );
          continue;
        }

        const legacyIds = (parsed as unknown[])
          .map((entry) => {
            if (typeof entry === 'string') return entry;
            if (entry != null && typeof entry === 'object' && 'id' in entry) {
              const { id } = entry;
              if (typeof id === 'string') return id;
            }
            return null;
          })
          .filter((id): id is string => id != null);

        const merged = this.mergeInstalledIds(
          current[section].installed,
          legacyIds,
        );

        if (merged !== current[section].installed) {
          current = {
            ...current,
            [section]: { ...current[section], installed: merged },
          };
          changed = true;
        }

        await this.deleteFileBestEffort(path, token, bucket);
      } catch {
        // A failed read leaves the legacy file in place for the next attempt.
        isIncomplete = true;
      }
    }

    if (isIncomplete) {
      return { config: current, changed };
    }

    /*
     * Mark migration as done so subsequent readConfig calls skip this block entirely,
     * regardless of whether any legacy files were found or whether delete succeeded.
     */
    current = { ...current, legacyMigrationDone: true };
    changed = true;

    return { config: current, changed };
  }

  async writeConfig(
    config: UserConfig,
    token: string,
    bucket: string,
  ): Promise<void> {
    try {
      const { error, response } = (await this.dialClient.client.uploadFile(
        bucket,
        CONFIG_PATH,
        {
          headers: getBearerAuthHeaders(token),
          /*
           * FormData ensures fetch emits Content-Type: multipart/form-data;boundary=…
           * A plain Buffer causes openapi-fetch to send a boundary-less header, which DIAL Core rejects.
           */
          body: toUploadBody(
            (() => {
              const fd = new FormData();
              fd.append(
                'file',
                new Blob([JSON.stringify(config)]),
                CONFIG_PATH,
              );
              return fd;
            })(),
          ),
        },
      )) as { error?: unknown; response: Response };

      if (error != null) {
        this.logger.error(
          `Failed to write user config — DIAL Core ${response.status}: ${describeUpstreamFailureForLog(error)}`,
        );
        return handleDialSdkError(
          error,
          'user-config.writeConfig',
          this.logger,
          response,
        );
      }
    } catch (err) {
      this.logger.error(
        `Failed to write user config: ${describeErrorForLog(err)}`,
        redactStackForLog(err),
      );
      throw err;
    }
  }

  async getInstalledIds(
    token: string,
    bucket: string,
  ): Promise<{ toolsets: string[]; deployments: string[] }> {
    const config = await this.readConfig(token, bucket);
    return {
      toolsets: config.toolsets.installed,
      deployments: config.deployments.installed,
    };
  }

  async getPinnedIds(token: string, bucket: string): Promise<string[]> {
    const config = await this.readConfig(token, bucket);
    return config.conversations.pinnedIds;
  }

  /**
   * Pins or unpins one resource. A `projects/` id goes to `projects.pinnedIds`,
   * any other id to `conversations.pinnedIds`. Idempotent.
   */
  async updatePin(
    resourceId: string,
    isPinned: boolean,
    token: string,
    bucket: string,
  ): Promise<void> {
    const config = await this.readConfig(token, bucket);
    const ids = resourceId.startsWith(PROJECT_ID_PREFIX)
      ? config.projects.pinnedIds
      : config.conversations.pinnedIds;

    /*
     * A pinned id may be stored in a different encoding than the one sent
     * now (DIAL Core keeps `:`, `&` and friends raw; `encodeURIComponent`
     * escapes them), so ids are matched after decoding each once.
     */
    const target = safeDecodeURIComponent(resourceId);
    const matches = (id: string) => safeDecodeURIComponent(id) === target;
    if (isPinned) {
      if (!ids.some(matches)) ids.push(resourceId);
    } else {
      for (let index = ids.length - 1; index >= 0; index -= 1) {
        if (matches(ids[index])) ids.splice(index, 1);
      }
    }

    await this.writeConfig(
      { ...config, version: CURRENT_CONFIG_VERSION },
      token,
      bucket,
    );
  }

  /** The caller's pinned project ids. */
  async getPinnedProjectIds(token: string, bucket: string): Promise<string[]> {
    const config = await this.readConfig(token, bucket);
    return config.projects.pinnedIds;
  }

  /** Replaces a pinned project id in place after a rename; no write when `oldId` is not pinned. */
  async replaceProjectPin(
    oldId: string,
    newId: string,
    token: string,
    bucket: string,
  ): Promise<void> {
    const config = await this.readConfig(token, bucket);
    const ids = config.projects.pinnedIds;
    const index = ids.indexOf(oldId);
    if (index === -1) return;

    ids[index] = newId;
    config.projects.pinnedIds = ids.filter(
      (id, position) => ids.indexOf(id) === position,
    );
    await this.writeConfig(
      { ...config, version: CURRENT_CONFIG_VERSION },
      token,
      bucket,
    );
  }

  /** Removes a pinned project id after a delete; no write when it is not pinned. */
  async removeProjectPin(
    id: string,
    token: string,
    bucket: string,
  ): Promise<void> {
    const config = await this.readConfig(token, bucket);
    const ids = config.projects.pinnedIds;
    if (!ids.includes(id)) return;

    config.projects.pinnedIds = ids.filter((pinned) => pinned !== id);
    await this.writeConfig(
      { ...config, version: CURRENT_CONFIG_VERSION },
      token,
      bucket,
    );
  }

  private async updateInstalledEntry(
    section: 'toolsets' | 'deployments' | 'prompts' | 'skills',
    id: string,
    isInstalled: boolean,
    token: string,
    bucket: string,
  ): Promise<void> {
    const config = await this.readConfig(token, bucket);
    const ids = config[section].installed;

    if (isInstalled) {
      if (!ids.includes(id)) ids.push(id);
    } else {
      const index = ids.indexOf(id);
      if (index !== -1) ids.splice(index, 1);
    }

    await this.writeConfig(
      { ...config, version: CURRENT_CONFIG_VERSION },
      token,
      bucket,
    );
  }

  async updateInstalledToolset(
    id: string,
    isInstalled: boolean,
    token: string,
    bucket: string,
  ): Promise<void> {
    return this.updateInstalledEntry(
      'toolsets',
      id,
      isInstalled,
      token,
      bucket,
    );
  }

  async updateInstalledDeployment(
    id: string,
    isInstalled: boolean,
    token: string,
    bucket: string,
  ): Promise<void> {
    return this.updateInstalledEntry(
      'deployments',
      id,
      isInstalled,
      token,
      bucket,
    );
  }

  async updateInstalledPrompt(
    id: string,
    isInstalled: boolean,
    token: string,
    bucket: string,
  ): Promise<void> {
    return this.updateInstalledEntry('prompts', id, isInstalled, token, bucket);
  }

  async updateInstalledSkill(
    id: string,
    isInstalled: boolean,
    token: string,
    bucket: string,
  ): Promise<void> {
    return this.updateInstalledEntry('skills', id, isInstalled, token, bucket);
  }

  async updateSelectedDeployment(
    id: string | null,
    token: string,
    bucket: string,
  ): Promise<void> {
    const config = await this.readConfig(token, bucket);
    await this.writeConfig(
      {
        ...config,
        version: CURRENT_CONFIG_VERSION,
        deployments: { ...config.deployments, selectedId: id },
      },
      token,
      bucket,
    );
  }

  /**
   * Reads the config, changes only `chat.budget` and/or `scheduler.budget` and
   * writes the whole file back. A string sets `budget` on the stored object
   * (creating it when the file lacks it), `null` removes the `budget` key, an
   * omitted field is left alone; every other sub-key and top-level key is kept.
   * @param changes - new Chats and/or Scheduled tasks budget
   * @param token - session access token
   * @param bucket - the user's bucket
   * @returns both stored budgets after the write, `null` for an unset one
   */
  async updateBudgets(
    changes: { chat?: string | null; scheduler?: string | null },
    token: string,
    bucket: string,
  ): Promise<{ chat: string | null; scheduler: string | null }> {
    const config = await this.readConfig(token, bucket);
    const next: UserConfig = { ...config, version: CURRENT_CONFIG_VERSION };
    for (const key of ['chat', 'scheduler'] as const) {
      const budget = changes[key];
      if (budget === undefined) continue;
      if (budget === null) {
        if (next[key] === undefined) continue;
        const { budget: _removed, ...rest } = next[key];
        next[key] = rest;
      } else {
        next[key] = { ...next[key], budget };
      }
    }
    await this.writeConfig(next, token, bucket);
    return {
      chat: next.chat?.budget ?? null,
      scheduler: next.scheduler?.budget ?? null,
    };
  }
}
