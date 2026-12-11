import {
  BadGatewayException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  readVerifiedUpstream,
  VerifiedReadError,
  VerifiedReadFailure,
} from '../common/utils/verified-upstream-read';
import type { EnvironmentVariables } from '../config/environment.config';
import {
  CELEBRATION_PATH_SEGMENT_PATTERN,
  CELEBRATIONS_UPSTREAM_DIRECTORY,
} from './constants/celebrations.constants';
import {
  CelebrationMediaType,
  type CelebrationResourceKind,
} from './types/celebration';

const DEFAULT_TIMEOUT_MS = 5000;
const MEDIA_TYPES = new Set<string>(Object.values(CelebrationMediaType));

/** What a published resource declares about itself; checked before the bytes are used. */
export interface CelebrationUpstreamExpectation {
  /** Exact byte length. */
  bytes: number;
  /** Lowercase hex SHA-256 of the exact bytes. */
  sha256: string;
  /** Declared media type, checked against the allowlist. */
  mediaType?: string;
}

/** One upstream read under `<THEMES_CONFIG_URL>/celebrations/`. */
export interface CelebrationUpstreamRequest {
  /** Resource kind, for rejection logs. */
  kind: CelebrationResourceKind;
  /** Resource ID, for rejection logs. */
  id: string;
  /** Server-side path relative to the celebrations directory. Never client input. */
  path: string;
  /** Byte cap; the read stops once it is exceeded. */
  maxBytes: number;
  /** Declared size, hash and media type, when the resource has them. */
  expected?: CelebrationUpstreamExpectation;
}

/**
 * The only reader of celebration resources on the themes host. It keeps every
 * request under the celebrations directory, refuses redirects, bounds time and
 * bytes, and verifies the declared size, hash and media type before anything
 * parses, caches or serves the bytes.
 *
 * Raw `fetch` is used because the themes host is a static non-DIAL upstream.
 */
@Injectable()
export class CelebrationsUpstreamReader {
  private readonly logger = new Logger(CelebrationsUpstreamReader.name);
  private readonly base: URL | undefined;
  private readonly timeoutMs: number;

  constructor(configService: ConfigService<EnvironmentVariables>) {
    const themesUrl = configService.get('THEMES_CONFIG_URL', { infer: true });
    this.base = themesUrl
      ? new URL(
          CELEBRATIONS_UPSTREAM_DIRECTORY,
          themesUrl.endsWith('/') ? themesUrl : `${themesUrl}/`,
        )
      : undefined;
    this.timeoutMs =
      configService.get('THEMES_SERVICE_TIMEOUT_MS', { infer: true }) ??
      DEFAULT_TIMEOUT_MS;
  }

  /**
   * Returns the verified bytes of one resource.
   *
   * @throws {NotFoundException} The path leaves the celebrations directory, or the upstream answers 404
   * @throws {BadGatewayException} Another upstream status, a redirect, an exceeded cap, or a size, hash or media-type mismatch
   * @throws {ServiceUnavailableException} `THEMES_CONFIG_URL` is unset, or the upstream timed out or is unreachable
   */
  async read(request: CelebrationUpstreamRequest): Promise<Buffer> {
    if (!this.base) {
      throw new ServiceUnavailableException('Themes service is not configured');
    }
    const url = this.resolve(this.base, request);
    if (
      request.expected?.mediaType !== undefined &&
      !MEDIA_TYPES.has(request.expected.mediaType)
    ) {
      this.reject(request, `media type ${request.expected.mediaType}`);
      throw new BadGatewayException('Celebration resource is invalid');
    }

    try {
      return await readVerifiedUpstream({
        url,
        maxBytes: request.maxBytes,
        timeoutMs: this.timeoutMs,
        expected: request.expected,
      });
    } catch (error) {
      if (error instanceof VerifiedReadError) {
        throw this.toHttpException(error, request);
      }
      throw error;
    }
  }

  private toHttpException(
    error: VerifiedReadError,
    request: CelebrationUpstreamRequest,
  ): HttpException {
    switch (error.failure) {
      case VerifiedReadFailure.Status:
        this.reject(request, `upstream status ${error.details.status}`);
        return error.details.status === 404
          ? new NotFoundException('Celebration resource not found')
          : new BadGatewayException('Celebration resource is unavailable');
      case VerifiedReadFailure.Oversize:
        this.reject(request, `body exceeds ${request.maxBytes} bytes`);
        return new BadGatewayException('Celebration resource is too large');
      case VerifiedReadFailure.Size:
        this.reject(
          request,
          `size ${error.details.bytes} differs from the declared ${request.expected?.bytes}`,
        );
        return new BadGatewayException('Celebration resource is invalid');
      case VerifiedReadFailure.Hash:
        this.reject(request, 'hash differs from the declared sha256');
        return new BadGatewayException('Celebration resource is invalid');
      case VerifiedReadFailure.Timeout:
        this.reject(request, `timed out after ${this.timeoutMs}ms`);
        return new ServiceUnavailableException(
          'Theme service request timed out',
        );
      case VerifiedReadFailure.Unreachable:
        this.reject(request, 'upstream unreachable');
        return new ServiceUnavailableException(
          'Theme service is currently unavailable',
        );
    }
  }

  private resolve(base: URL, request: CelebrationUpstreamRequest): URL {
    const isRelative = request.path
      .split('/')
      .every((segment) => CELEBRATION_PATH_SEGMENT_PATTERN.test(segment));
    const url = isRelative ? new URL(request.path, base) : undefined;
    if (
      !url ||
      url.origin !== base.origin ||
      !url.pathname.startsWith(base.pathname)
    ) {
      this.reject(request, 'path leaves the celebrations directory');
      throw new NotFoundException('Celebration resource not found');
    }
    return url;
  }

  private reject(request: CelebrationUpstreamRequest, reason: string): void {
    this.logger.warn(
      `Rejected celebration ${request.kind} ${request.id}: ${reason}`,
    );
  }
}
