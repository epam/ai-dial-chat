import type { BudgetStatus } from '../types/budget-status';

/** Background and foreground of the tinted square behind a budget's icon, as CSS colour values. */
export interface BudgetIconTint {
  /** Background of the square. */
  background: string;
  /** Colour of the icon. */
  foreground: string;
}

/** Month progress of a limited budget: the bar and its accessible value. */
export interface BudgetProgress {
  /** Bar fill, from 0 to 100. */
  fillPercent: number;
  /** Accessible value of the bar, for example `'$420 of $500 used, 84%'`. */
  valueText: string;
}

/** One budget the card list shows; every figure is prepared and formatted by the host. */
export interface BudgetCardItem {
  /** Stable id of the budget, used as the list key. */
  id: string;
  /** Budget name. */
  title: string;
  /** Second line under the name, normally the budget's cost object. */
  subtitle: string;
  /** Tint of the icon square; omitted keeps the theme's neutral colours. */
  iconTint?: BudgetIconTint;
  /** Prominent month spend, for example `'$420'`; omitted when the budget has no spend line. */
  amountLabel?: string;
  /** Text after the amount, for example `'used of $500 this month'`. */
  amountCaption?: string;
  /** Used share shown beside the amount, for example `'84%'`; omitted for an unlimited budget. */
  percentLabel?: string;
  /** The month bar; omitted for an unlimited budget and one with no spend. */
  progress?: BudgetProgress;
  /** Colour state of the bar and the percent. Defaults to `BudgetStatus.WithinLimits`. */
  status?: BudgetStatus;
  /** The projection line, for example `'On pace for about $504 by Dec 1'`; omitted when none applies. */
  onPaceLabel?: string;
  /** The reset line as the host words it, for example `'Resets Dec 1'` or `'Resets Dec 1 · Per model'`; omitted when the budget has no reset date. */
  resetLabel?: string;
  /** One prepared line per model for the info tooltip, for example `'gpt-4o: $61 of $300'`; no info button when empty. */
  sliceLines?: string[];
  /** Whether the budget has no spend yet; shows `labels.noSpend` in place of the figures. Defaults to `false`. */
  hasNoSpend?: boolean;
}

/** Localized strings of the budget card list. */
export interface BudgetCardListLabels {
  /** Visible heading above the cards. Defaults to `'Budgets'`. */
  title?: string;
  /** Accessible name of the card list. Defaults to `'Budgets'`. */
  listLabel?: string;
  /** Accessible name of the per-model info button. Defaults to `'Limits per model'`. */
  perModelInfo?: string;
  /** Text shown for a budget with no spend yet. Defaults to `'No spend yet'`. */
  noSpend?: string;
}

/** Color overrides for `BudgetCardList`, applied as CSS custom properties. */
export interface BudgetCardListColors {
  /** Card background. Fallback: `--bg-layer-raised`. */
  cardBackground?: string;
  /** Default background of the icon tile; a card's `iconTint` overrides it. Fallback: `--bg-layer-sunken`. */
  iconBackground?: string;
  /** Default colour of the icon in the tile; a card's `iconTint` overrides it. Fallback: `--text-primary`. */
  iconForeground?: string;
  /** Heading and budget name colour. Fallback: `--text-primary`. */
  titleColor?: string;
  /** Subtitle, caption, percent and detail line colour. Fallback: `--text-secondary`. */
  detailColor?: string;
  /** Month spend colour. Fallback: `--text-primary`. */
  amountColor?: string;
  /** Bar track. Fallback: `--bg-layer-sunken`. */
  progressTrack?: string;
  /** Bar fill of a budget within its limits. Fallback: `--text-control-accent-hover`. */
  progressDefault?: string;
  /** Bar fill of a budget running low. Fallback: `--text-warning-icon`. */
  progressWarning?: string;
  /** Bar fill of a budget that reached its limit. Fallback: `--bg-control-error-active`. */
  progressError?: string;
  /** Percent text of a budget running low. Fallback: `--text-warning`. */
  percentWarning?: string;
  /** Percent text of a budget that reached its limit. Fallback: `--text-error`. */
  percentError?: string;
}

/** Typography class overrides for `BudgetCardList`. */
export interface BudgetCardListTypography {
  /** CSS class for the heading above the cards. Defaults to `'dial-h3-text'`. */
  headingClassName?: string;
  /** CSS class for the budget name. Defaults to `'dial-body-semi-text'`. */
  titleClassName?: string;
  /** CSS class for the subtitle under the name. Defaults to `'dial-tiny-text'`. */
  subtitleClassName?: string;
  /** CSS class for the On pace, reset and no-spend lines. Defaults to `'dial-small-text'`. */
  detailClassName?: string;
  /** CSS class for the month spend. Defaults to `'dial-display3-text'`. */
  amountClassName?: string;
  /** CSS class for the text after the spend and the percent. Defaults to `'dial-small-text'`. */
  captionClassName?: string;
}

/** Style overrides accepted by `BudgetCardList`. */
export interface BudgetCardListStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: BudgetCardListColors;
  /** Typography class overrides. */
  typography?: BudgetCardListTypography;
}

/** Props for `BudgetCardList`. */
export interface BudgetCardListProps {
  /** Budgets to render, in display order. Each is one read-only card. */
  items: BudgetCardItem[];
  /** Localized strings. */
  labels?: BudgetCardListLabels;
  /** Style overrides applied as CSS custom properties and typography class overrides. */
  styles?: BudgetCardListStyles;
  /** Extra classes merged onto the section root. */
  className?: string;
}
