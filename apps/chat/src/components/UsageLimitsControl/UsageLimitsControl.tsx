import {
  CatalogLimitStatus,
  LimitRowLayout,
  LimitsTab,
} from '@epam/ai-dial-catalog';
import {
  findWorstCappedRow,
  mapDeploymentLimitsToInput,
} from '@epam/ai-dial-chat-hooks/catalog';
import {
  formatUsageResetTime,
  getGaugeNeedleAngle,
  type UsageLimitsApi,
  useDeploymentUsageLimits,
  useRefreshUsageAfterGeneration,
  withholdAccountCostInEnforce,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  Button,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  Dropdown,
  DropdownOverlayRole,
  ElementSize,
  ErrorText,
  LiveRegionPoliteness,
} from '@epam/ai-dial-ui-kit';
import { IconChevronRight } from '@tabler/icons-react';
import {
  type CSSProperties,
  type FC,
  memo,
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ConversationInputI18nKeys } from '../../constants/translation-keys';
import { useAppConfig } from '../../context/AppConfigContext';
import { useDeployments } from '../../context/DeploymentsContext';
import { useLanguage } from '../../hooks/language/useLanguage';
import { useUiFeature } from '../../hooks/useUiFeature';
import { getDeploymentUsage } from '../../server-api/deployment-limits';
import { getUserUsage } from '../../server-api/user-limits';
import { ROUTES } from '../../types/routes';
import { resolveLocalizedText } from '../../utils/locale';
import styles from './UsageLimitsControl.module.scss';

/* The deployment's own token stats and the account's cost budget, each from
   the endpoint that scopes it; `/limits` would count an agent's spend twice. */
const USAGE_LIMITS_API: UsageLimitsApi = {
  getDeploymentUsage,
  getAccountUsage: getUserUsage,
};

interface Props {
  /** ID of the currently selected deployment. */
  deploymentId: string | undefined;
  /** Whether the selected deployment is currently generating a response. */
  isGenerationInProgress?: boolean;
}

const UsageLimitsControl: FC<Props> = ({
  deploymentId,
  isGenerationInProgress = false,
}) => {
  /* Widened to the plain key/params signature `formatUsageResetTime` and the
     labels callbacks take, matching `UsageTab`'s own cast. */
  const { t } = useTranslation() as {
    t: (key: string, params?: Record<string, unknown>) => string;
  };
  const { language: activeLocale } = useLanguage();
  const { items: deployments } = useDeployments();
  const isUsagePageHidden = useUiFeature(OverlayFeature.HideUsagePage);
  const {
    config: { spendingLimitsMode },
  } = useAppConfig();
  const { sources, isLoading, hasError, refresh } = useDeploymentUsageLimits(
    deploymentId,
    USAGE_LIMITS_API,
  );
  const [isOpen, setIsOpen] = useState(false);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  const labels = useMemo(
    () => ({
      tokenGroup: t(ConversationInputI18nKeys.TokenGroup),
      costGroup: t(ConversationInputI18nKeys.CostGroup),
      periodDay: t(ConversationInputI18nKeys.PeriodDay),
      periodWeek: t(ConversationInputI18nKeys.PeriodWeek),
      periodMonth: t(ConversationInputI18nKeys.PeriodMonth),
      formatValueLabel: (used: string, total: string) =>
        t(ConversationInputI18nKeys.Value, { used, total }),
      formatProgressAriaLabel: (params: {
        label: string;
        used: string;
        total: string;
      }) => t(ConversationInputI18nKeys.ProgressAriaLabel, params),
    }),
    [t],
  );

  /*
   * Kept `useCallback`-stable: it feeds the `useMemo` below, so an unstable
   * identity would remap on every render.
   */
  const formatResetTime = useCallback(
    (resetsAt: string | undefined) =>
      formatUsageResetTime(resetsAt, activeLocale, t),
    [activeLocale, t],
  );

  /* In enforce, model calls skip the role cost limit, so the dial lists no account cost group. */
  const limits = useMemo(
    () =>
      mapDeploymentLimitsToInput(
        {
          ...sources,
          account: withholdAccountCostInEnforce(
            sources.account,
            spendingLimitsMode,
          ),
        },
        labels,
        formatResetTime,
      ),
    [sources, spendingLimitsMode, labels, formatResetTime],
  );

  const worstRow = useMemo(() => findWorstCappedRow(limits), [limits]);

  /* The popover is titled with the deployment it reports on. Falls back to the
     generic string when the selection is not in the list yet. */
  const deploymentName = useMemo(() => {
    const deployment = deployments.find((item) => item.id === deploymentId);
    if (deployment == null) {
      return undefined;
    }

    return (
      resolveLocalizedText(deployment.displayName, activeLocale) ||
      deployment.id
    );
  }, [deployments, deploymentId, activeLocale]);

  useRefreshUsageAfterGeneration({
    isGenerationInProgress,
    isLoading,
    refresh,
  });

  if (!deploymentId || limits == null) {
    return null;
  }

  const isLimitReached = limits.status === CatalogLimitStatus.LimitReached;
  const isRunningLow = limits.status === CatalogLimitStatus.RunningLow;
  const usedPercent = worstRow?.usedPercent ?? 0;
  const triggerValue = `${usedPercent}%`;
  const gaugeStyle = {
    '--usage-angle': getGaugeNeedleAngle(usedPercent),
  } as CSSProperties;

  /*
   * Sets both the percentage text and, through `currentColor`, the ring's
   * filled arc — so the text token is the one that has to be legible.
   * `text-warning-icon` is the icon-weight yellow and would be unreadable as
   * text.
   */
  const getStatusTextClass = () => {
    if (isLimitReached) return 'text-error';
    if (isRunningLow) return 'text-warning';
    return 'text-secondary';
  };

  /* Dial face, tinted with the matching light background token so the status
     reads without relying on the needle's colour alone. */
  const getStatusFaceClass = () => {
    if (isLimitReached) return 'bg-error';
    if (isRunningLow) return 'bg-warning';
    return 'bg-info';
  };

  /* The kit's Dropdown owns placement, collision, outside-press, Escape and
     focus return; opening is the one moment the figures are re-fetched. */
  const handleOpenChange = (isNextOpen: boolean) => {
    setIsOpen(isNextOpen);
    if (isNextOpen) {
      refresh();
    }
  };

  /* The Dropdown renders the overlay as the dialog and names it by the title;
     this panel only takes the opening focus, so it is focusable but not
     tabbable. */
  const renderOverlay = () => (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="flex flex-col gap-3 p-4 focus:outline-hidden"
    >
      <p id={titleId} className="dial-small-semi-text text-primary">
        {deploymentName ?? t(ConversationInputI18nKeys.PopoverTitle)}
      </p>

      <ErrorText
        announce={LiveRegionPoliteness.Polite}
        text={hasError ? t(ConversationInputI18nKeys.Error) : ''}
      />

      <LimitsTab
        limits={limits}
        layout={LimitRowLayout.Stacked}
        /* The popover lists only what needs attention, so this is the one
           way to the whole picture from the conversation. */
        footerClassName="dial-caption-text pt-3"
        footerNote={
          isUsagePageHidden ? undefined : (
            <Link
              to={ROUTES.Usage}
              onClick={() => setIsOpen(false)}
              /* The negative inline-start margin cancels the pill's own
                 padding so the label still lines up with the rows above. */
              className="dial-tiny-semi-text -ms-2 inline-flex h-6 items-center gap-1 rounded-full px-2 text-accent hover:bg-control-accent-alpha-hover focus-visible:outline focus-visible:-outline-offset-1 focus-visible:outline-focus"
            >
              {t(ConversationInputI18nKeys.FullUsageLink)}
              <IconChevronRight
                size={DIAL_ICON_SIZE.SM}
                stroke={DIAL_KIT_ICON_STROKE}
                aria-hidden
                className="rtl:scale-x-[-1]"
              />
            </Link>
          )
        }
      />
    </div>
  );

  return (
    <Dropdown
      open={isOpen}
      onOpenChange={handleOpenChange}
      /* Floating UI mirrors the `-end` alignment under RTL, so the panel
         stays anchored to the trigger's logical end edge; `shift` keeps it
         inside a narrow viewport. */
      placement="top-end"
      matchReferenceWidth={false}
      overlayRole={DropdownOverlayRole.Dialog}
      overlayAriaLabelledBy={titleId}
      initialFocus={dialogRef}
      listClassName="w-90 rounded-lg p-0 shadow-lg"
      renderOverlay={renderOverlay}
    >
      <Button
        size={ElementSize.Small}
        className={mergeClasses(
          'group min-h-8 min-w-8 px-1.5 transition-colors',
          'hover:border-primary hover:bg-layer-sunken focus-visible:bg-layer-sunken',
          'mobile:min-h-11 mobile:min-w-11',
          isOpen && 'border-primary bg-layer-sunken',
          getStatusTextClass(),
        )}
        textClassName="flex items-center gap-1"
        aria-label={t(ConversationInputI18nKeys.TriggerAriaLabel, {
          label: worstRow?.label ?? labels.tokenGroup,
          value: triggerValue,
        })}
        label={
          <>
            <span
              className={mergeClasses(
                'dial-tiny-text overflow-hidden whitespace-nowrap transition-all',
                isOpen
                  ? 'max-w-20 opacity-100'
                  : 'max-w-0 opacity-0 group-hover:max-w-20 group-hover:opacity-100 group-focus-visible:max-w-20 group-focus-visible:opacity-100',
              )}
            >
              {triggerValue}
            </span>
            <span
              aria-hidden
              className={mergeClasses(
                'relative inline-block size-3.5 shrink-0 rounded-full',
                getStatusFaceClass(),
                styles.gauge,
              )}
              style={gaugeStyle}
            >
              <span className={styles.gaugeNeedle} />
            </span>
          </>
        }
      />
    </Dropdown>
  );
};

export default memo(UsageLimitsControl);
