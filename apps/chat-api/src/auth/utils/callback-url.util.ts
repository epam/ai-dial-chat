import { BadRequestException } from '@nestjs/common';
import { listAllowedOrigins, parseOrigin } from './public-base-url.util';

interface ResolveCallbackUrlOptions {
  authCallbackBaseUrl: string;
  additionalCallbackBaseUrls?: readonly string[];
  corsOrigin?: string;
}

export const resolveCallbackUrl = (
  rawCallbackUrl: string | undefined,
  options: ResolveCallbackUrlOptions,
): string => {
  const allowedOrigins = listAllowedOrigins(
    [
      options.authCallbackBaseUrl,
      ...(options.additionalCallbackBaseUrls ?? []),
    ],
    options.corsOrigin,
  );
  const applicationOrigin =
    allowedOrigins[0] ?? parseOrigin(options.authCallbackBaseUrl);

  if (!applicationOrigin) {
    throw new BadRequestException('Invalid callback URL configuration');
  }

  const trimmed = rawCallbackUrl?.trim();
  if (!trimmed) {
    return new URL('/', applicationOrigin).toString();
  }

  if (trimmed.startsWith('//')) {
    throw new BadRequestException('Invalid callbackUrl');
  }

  let callbackUrl: URL;
  try {
    callbackUrl = trimmed.startsWith('/')
      ? new URL(trimmed, applicationOrigin)
      : new URL(trimmed);
  } catch {
    throw new BadRequestException('Invalid callbackUrl');
  }

  if (!['http:', 'https:'].includes(callbackUrl.protocol)) {
    throw new BadRequestException('Invalid callbackUrl');
  }

  if (callbackUrl.username || callbackUrl.password) {
    throw new BadRequestException('Invalid callbackUrl');
  }

  if (!allowedOrigins.includes(callbackUrl.origin)) {
    throw new BadRequestException('Invalid callbackUrl');
  }

  return callbackUrl.toString();
};
