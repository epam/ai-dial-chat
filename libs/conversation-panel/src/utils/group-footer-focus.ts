import type { VirtualRow } from '../models/virtual-row';
import { VirtualRowKind } from '../types/virtual-row';

interface FooterFocusState {
  /** Stable key of the regular or project footer. */
  groupKey: string;
  /** Whether the footer currently closes a limited list. */
  isLimited: boolean;
}

/** Returns the focus key and limit state of a regular or project group footer. */
export const getFooterFocusState = (
  row: VirtualRow,
): FooterFocusState | null => {
  if (row.kind === VirtualRowKind.GroupFooter)
    return { groupKey: row.groupKey, isLimited: row.isLimited };
  if (row.kind === VirtualRowKind.ProjectSeeAll && row.footer)
    return {
      groupKey: `project:${row.projectId}`,
      isLimited: row.footer.isLimited,
    };
  return null;
};

/** Attribute that names the group a footer row closes, so focus can find the row again after the rows are rebuilt. */
export const GROUP_FOOTER_ATTRIBUTE = 'data-group-footer';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** How many animation frames to wait for a footer that scrolling is still bringing into the rendered window. */
const MAX_FOCUS_FRAMES = 5;

/** Returns the group of the footer row the element sits in, or `null` when it is outside every footer. */
export const getGroupFooterKey = (target: EventTarget | null): string | null =>
  target instanceof Element
    ? (target
        .closest(`[${GROUP_FOOTER_ATTRIBUTE}]`)
        ?.getAttribute(GROUP_FOOTER_ATTRIBUTE) ?? null)
    : null;

/**
 * Focuses the first control of a group's footer row inside `root`. The row may
 * not be rendered yet while the virtual list scrolls to it, so it retries for a
 * few animation frames before giving up.
 */
export const focusGroupFooter = (
  root: HTMLElement | null,
  groupKey: string,
  framesLeft = MAX_FOCUS_FRAMES,
): void => {
  const footer = Array.from(
    root?.querySelectorAll(`[${GROUP_FOOTER_ATTRIBUTE}]`) ?? [],
  ).find(
    (element) => element.getAttribute(GROUP_FOOTER_ATTRIBUTE) === groupKey,
  );
  const control = footer?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
  if (control) {
    /* The list scrolled to the row itself; the browser must not scroll again. */
    control.focus({ preventScroll: true });
    return;
  }
  if (framesLeft > 0) {
    requestAnimationFrame(() =>
      focusGroupFooter(root, groupKey, framesLeft - 1),
    );
  }
};
