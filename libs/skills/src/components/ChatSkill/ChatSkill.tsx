import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  InteractiveTooltip,
  InteractiveTooltipTrigger,
  TooltipPlacement,
} from '@epam/ai-dial-ui-kit';
import { useLayoutEffect, useState, type FC } from 'react';
import { SKILLS_CLASS } from '../../constants/public-class-names';
import { SKILL_INFO_TOOLTIP_CONTENT_CLASS_NAME } from '../../constants/skill-info-tooltip';
import type { ChatSkillProps } from '../../models/chat-skill-props';
import { ChatSkillDetailsTrigger } from '../../types/chat-skill-details-trigger';
import { SkillInfoTooltipContent } from '../SkillInfoTooltipContent/SkillInfoTooltipContent';
import styles from './ChatSkill.module.scss';

/**
 * A used skill rendered as a `/name` chip — plain, selectable text styled to
 * read as a button, with a description tooltip and a "View details" action,
 * or the error state while unsupported.
 */
export const ChatSkill: FC<ChatSkillProps> = ({
  name,
  path,
  description,
  isUnsupported = false,
  unresolvedReason,
  labelClassName = 'dial-body-paragraph-text',
  colors,
  detailsTrigger = ChatSkillDetailsTrigger.Hover,
  onViewDetails,
  labels = {},
}) => {
  const {
    viewDetailsLabel = 'View details',
    unsupportedTooltipLabel = 'Selected model does not support skills. Remove the skill or select different model to proceed.',
    deletedTooltipLabel = 'This skill has been deleted. Its details are no longer available.',
    notSharedTooltipLabel = "You don't have access to this skill, so its details aren't shown. Ask the chat owner to share it with you.",
  } = labels;

  /*
   * Hover mode opens the kit's tooltip on hover or focus; click mode opens it
   * on a click, tap or Enter/Space and keeps it open until dismissed — the only
   * way to reach it on a touch screen. A "View details" click remounts the
   * card in its closed state.
   */
  const [tooltipGeneration, setTooltipGeneration] = useState(0);
  const cssVars = buildCssVars({
    '--sk-chip-label': colors?.label,
    '--sk-chip-hover-bg': colors?.hoverBackground,
    '--sk-chip-unsupported-label': colors?.unsupportedLabel,
    '--sk-chip-unsupported-bg': colors?.unsupportedBackground,
  });
  const isClickTriggered = detailsTrigger === ChatSkillDetailsTrigger.Click;

  const handleViewDetails = () => {
    setTooltipGeneration((generation) => generation + 1);
    onViewDetails(path);
  };

  /*
   * `/` is rendered out-of-flow so it can be styled independently; the
   * measured width becomes the label's start padding, keeping the chip's
   * total width equal to the invisible `/{name}` text it overlays. See
   * `openspec/changes/archive/2026-09-25-multi-skill-message-mentions/design.md` Decision 3a (multi-skill-message-mentions).
   */
  /*
   * Held in state, not a ref: "View details" remounts the chip, and the
   * measurement must follow the new `/` node. A ref left the observer on the
   * detached node, whose 0px resize collapsed the padding so the name slid
   * under the slash ([#9422](https://github.com/epam/ai-dial-chat/issues/9422)).
   */
  const [slash, setSlash] = useState<HTMLSpanElement | null>(null);
  const [slashWidth, setSlashWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (!slash) return;
    const measure = () => {
      // A node leaving the DOM reports 0px — keep the last real width.
      if (!slash.isConnected) return;
      setSlashWidth(slash.getBoundingClientRect().width);
    };
    measure();

    /*
     * A label that inherits its font (the composer's) changes size with no
     * `labelClassName` change, e.g. when the input switches breakpoint.
     */
    if (typeof ResizeObserver === 'undefined') return;
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(slash);
    return () => resizeObserver.disconnect();
  }, [slash, labelClassName]);

  /*
   * Branch order matches `openspec/changes/archive/2026-09-29-add-unresolved-skill-indicator/design.md` Decision 1: an unresolved url takes
   * precedence over the unsupported-model state, which takes precedence
   * over the normal description + "View details" content.
   */
  const renderTooltipContent = () => {
    if (unresolvedReason != null) {
      return (
        <SkillInfoTooltipContent
          unresolvedReason={unresolvedReason}
          deletedMessage={deletedTooltipLabel}
          notSharedMessage={notSharedTooltipLabel}
          colors={colors?.tooltip}
        />
      );
    }

    if (isUnsupported) {
      return (
        <SkillInfoTooltipContent unsupportedMessage={unsupportedTooltipLabel} />
      );
    }

    return (
      <SkillInfoTooltipContent
        description={description}
        viewDetailsLabel={viewDetailsLabel}
        onViewDetails={handleViewDetails}
      />
    );
  };

  return (
    <InteractiveTooltip
      key={tooltipGeneration}
      asChild
      placement={TooltipPlacement.Top}
      trigger={
        isClickTriggered
          ? InteractiveTooltipTrigger.Click
          : InteractiveTooltipTrigger.Hover
      }
      contentClassName={SKILL_INFO_TOOLTIP_CONTENT_CLASS_NAME}
      content={renderTooltipContent()}
    >
      {/*
       * Plain, selectable text span, not a `<button>` — sized to net-zero
       * extra width so the composer mirror can overlay it on the real
       * textarea text. See `openspec/changes/archive/2026-09-25-multi-skill-message-mentions/design.md` Decision 3a (multi-skill-message-mentions)
       * for the full rationale. `inline`, not `inline-block`: the textarea
       * may break the raw `/{name}` after any hyphen, and an atomic chip
       * cannot, so the mirror would wrap onto an extra line the textarea
       * never grows to show ([#9243](https://github.com/epam/ai-dial-chat/issues/9243)).
       */}
      <span
        tabIndex={0}
        className={mergeClasses(
          'relative -ms-1 -me-1 inline cursor-pointer rounded-full ps-1 pe-1 select-text',
          styles.chip,
          isUnsupported && styles.unsupported,
          labelClassName,
          SKILLS_CLASS.chip,
        )}
        style={cssVars}
        aria-label={`/${name}`}
      >
        <span
          ref={setSlash}
          aria-hidden
          // No `top-0`: the static position keeps the slash on the name's baseline.
          className="inset-inline-start-0 pointer-events-none absolute select-none"
        >
          /
        </span>
        <span
          aria-hidden
          className="select-none"
          style={{
            paddingInlineStart: slashWidth != null ? slashWidth : undefined,
          }}
        >
          {name}
        </span>
      </span>
    </InteractiveTooltip>
  );
};
