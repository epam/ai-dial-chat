import type { OnboardingHintDto } from './dto/onboarding-hint.dto';
import { toNullableText } from './text.util';
import { OnboardingHintPage } from './types/onboarding-hint-page';
import { OnboardingHintTarget } from './types/onboarding-hint-target';

/*
 * The id ends up as a localStorage value and in log lines, so it is held to a
 * short allowlist rather than accepted as free text.
 */
const HINT_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

const BUILT_IN_TARGETS: readonly string[] = Object.values(OnboardingHintTarget);

const BUILT_IN_TARGET_SET: ReadonlySet<string> = new Set(BUILT_IN_TARGETS);

const NO_EXTRA_TARGETS: ReadonlySet<string> = new Set();

const KNOWN_PAGES = new Set<string>(Object.values(OnboardingHintPage));

const isOnboardingHintPage = (value: unknown): value is OnboardingHintPage =>
  typeof value === 'string' && KNOWN_PAGES.has(value);

/*
 * An unset `pages` means the default page, which the client applies; a bad
 * one is warned about and treated the same way, never as "every page".
 */
const normalizePages = (
  id: string,
  value: unknown,
  warn: (message: string) => void,
): OnboardingHintPage[] => {
  if (value == null) {
    return [];
  }
  if (!Array.isArray(value)) {
    warn(
      `Ignoring the pages of onboarding hint "${id}": they are not an array`,
    );
    return [];
  }
  const pages = new Set<OnboardingHintPage>();
  for (const page of value) {
    if (isOnboardingHintPage(page)) {
      pages.add(page);
    } else {
      warn(
        `Ignoring a page of onboarding hint "${id}": a page must be one of ${[...KNOWN_PAGES].join(', ')}`,
      );
    }
  }
  return [...pages];
};

/**
 * Normalizes the operator-authored onboarding hints. Like
 * `normalizeAnnouncements`, bad entries are dropped with a warning and never
 * throw: a typo in a Helm values file must not take down
 * `/api/v1/client-config`.
 *
 * A target is accepted when it is a built-in `OnboardingHintTarget` value or
 * one of `extraTargets` — the deployment's `ONBOARDING_HINT_EXTRA_TARGETS`,
 * which a custom chat application resolves itself.
 */
export const normalizeOnboardingHints = (
  value: unknown,
  warn: (message: string) => void,
  extraTargets: ReadonlySet<string> = NO_EXTRA_TARGETS,
): OnboardingHintDto[] => {
  const isAcceptedTarget = (target: unknown): target is string =>
    typeof target === 'string' &&
    (BUILT_IN_TARGET_SET.has(target) || extraTargets.has(target));
  const acceptedTargets = [
    ...new Set([...BUILT_IN_TARGETS, ...extraTargets]),
  ].join(', ');

  if (!Array.isArray(value)) {
    if (value != null) {
      warn('ONBOARDING_HINTS did not resolve to an array; ignoring it');
    }
    return [];
  }

  const hints: OnboardingHintDto[] = [];
  const seenIds = new Set<string>();

  for (const entry of value) {
    if (entry == null || typeof entry !== 'object') {
      warn('Ignoring onboarding hint entry that is not an object');
      continue;
    }

    const { id, target, title, description, pages } = entry as Record<
      string,
      unknown
    >;

    if (typeof id !== 'string' || !HINT_ID_PATTERN.test(id)) {
      warn(
        'Ignoring onboarding hint with a missing id or one outside [A-Za-z0-9._-]{1,64}',
      );
      continue;
    }
    if (seenIds.has(id)) {
      warn(`Ignoring onboarding hint "${id}": the id is already used`);
      continue;
    }
    if (!isAcceptedTarget(target)) {
      warn(
        `Ignoring onboarding hint "${id}": target must be one of ${acceptedTargets}`,
      );
      continue;
    }

    const parsedTitle = toNullableText(title);
    if (!parsedTitle) {
      warn(`Ignoring onboarding hint "${id}": the title is blank or missing`);
      continue;
    }

    seenIds.add(id);
    hints.push({
      id,
      target,
      title: parsedTitle,
      description: toNullableText(description),
      pages: normalizePages(id, pages, warn),
    });
  }

  return hints;
};
