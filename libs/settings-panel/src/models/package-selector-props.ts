import type { PackageStatus } from '../types/package-status';

/** Background and foreground of the tinted square behind a package's icon, as CSS colour values. */
export interface PackageIconTint {
  /** Background of the square. */
  background: string;
  /** Colour of the icon. */
  foreground: string;
}

/** Month progress of a limited package: the bar and its accessible value. */
export interface PackageProgress {
  /** Bar fill, from 0 to 100. */
  fillPercent: number;
  /** Accessible value of the bar, for example `'$420 of $500 used, 84%'`. */
  valueText: string;
}

/** One package the user can pick; every figure is prepared and formatted by the host. */
export interface PackageCardItem {
  /** Stable id of the package; passed to `onChange` and compared with `value`. */
  id: string;
  /** Package name. */
  title: string;
  /** Second line under the name, normally the package's cost object. */
  subtitle: string;
  /** Tint of the icon square; omitted keeps the theme's neutral colours. */
  iconTint?: PackageIconTint;
  /** Prominent month spend, for example `'$420'`; omitted when the package has no spend line. */
  amountLabel?: string;
  /** Text after the amount, for example `'used of $500 this month'`. */
  amountCaption?: string;
  /** Used share shown beside the amount, for example `'84%'`; omitted for an unlimited package. */
  percentLabel?: string;
  /** The month bar; omitted for an unlimited package and one with no spend. */
  progress?: PackageProgress;
  /** Colour state of the bar and the percent. Defaults to `PackageStatus.WithinLimits`. */
  status?: PackageStatus;
  /** The projection line, for example `'On pace for about $504 by Dec 1'`; omitted when none applies. */
  onPaceLabel?: string;
  /** The reset line, for example `'Resets Dec 1'`; omitted when the package has no reset date. */
  resetLabel?: string;
  /** Whether the figures come from the worst of several per-model slices; adds `labels.perModel` to the reset line. Defaults to `false`. */
  isPerModel?: boolean;
  /** One prepared line per model for the info tooltip, for example `'gpt-4o: $61 of $300'`; no info button when empty. */
  sliceLines?: string[];
  /** Whether the package has no spend yet; shows `labels.noSpend` in place of the figures. Defaults to `false`. */
  hasNoSpend?: boolean;
}

/** Localized strings of the package selector. */
export interface PackageSelectorLabels {
  /** Accessible name of the radio group. Defaults to `'Packages'`. */
  listLabel?: string;
  /** Accessible name of the per-model info button. Defaults to `'Limits per model'`. */
  perModelInfo?: string;
  /** Suffix of the reset line of a per-model package. Defaults to `'Per model'`. */
  perModel?: string;
  /** Text shown for a package with no spend yet. Defaults to `'No spend yet'`. */
  noSpend?: string;
}

/** Color overrides for `PackageSelector`, applied as CSS custom properties. */
export interface PackageSelectorColors {
  /** Card background. Fallback: `--bg-layer-raised`. */
  cardBackground?: string;
  /** Border of an unpicked card. Fallback: `--stroke-tertiary`. */
  cardBorder?: string;
  /** Start colour of the picked card's gradient border. Fallback: `--stroke-gradient-1`. */
  selectedGradientStart?: string;
  /** End colour of the picked card's gradient border. Fallback: `--stroke-gradient-2`. */
  selectedGradientEnd?: string;
  /** Focus ring of the card that holds keyboard focus. Fallback: `--stroke-focus`. */
  focusRing?: string;
  /** Default background of the icon tile; a card's `iconTint` overrides it. Fallback: `--bg-layer-sunken`. */
  iconBackground?: string;
  /** Default colour of the icon in the tile; a card's `iconTint` overrides it. Fallback: `--text-primary`. */
  iconForeground?: string;
  /** Package name colour. Fallback: `--text-primary`. */
  titleColor?: string;
  /** Subtitle, caption and detail line colour. Fallback: `--text-primary`. */
  detailColor?: string;
  /** Month spend colour. Fallback: `--text-primary`. */
  amountColor?: string;
  /** Check mark of the picked card. Fallback: `--text-accent-primary`. */
  checkMarkColor?: string;
  /** Bar track. Fallback: `--bg-layer-sunken`. */
  progressTrack?: string;
  /** Bar fill of a package within its limits. Fallback: `--text-control-accent-hover`. */
  progressDefault?: string;
  /** Bar fill of a package running low. Fallback: `--text-warning-icon`. */
  progressWarning?: string;
  /** Bar fill of a package that reached its limit. Fallback: `--bg-control-error-active`. */
  progressError?: string;
  /** Percent text of a package running low. Fallback: `--text-warning`. */
  percentWarning?: string;
  /** Percent text of a package that reached its limit. Fallback: `--text-error`. */
  percentError?: string;
}

/** Typography class overrides for `PackageSelector`. */
export interface PackageSelectorTypography {
  /** CSS class for the package name. Defaults to `'dial-small-semi-text'`. */
  titleClassName?: string;
  /** CSS class for the subtitle and the detail lines. Defaults to `'dial-small-text'`. */
  detailClassName?: string;
  /** CSS class for the month spend. Defaults to `'dial-h3-text'`. */
  amountClassName?: string;
  /** CSS class for the text after the spend and the percent. Defaults to `'dial-small-text'`. */
  captionClassName?: string;
}

/** Style overrides accepted by `PackageSelector`. */
export interface PackageSelectorStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: PackageSelectorColors;
  /** Typography class overrides. */
  typography?: PackageSelectorTypography;
}

/** Props for `PackageSelector`. */
export interface PackageSelectorProps {
  /** Packages to render, in display order. Each is one radio. */
  items: PackageCardItem[];
  /** Id of the picked package, or `null` when none is picked; no card is checked then. */
  value: string | null;
  /** Called with the id of the card the user picks. It is not called for the card that is already picked, so the pick cannot be cleared. */
  onChange: (id: string) => void;
  /** Localized strings. */
  labels?: PackageSelectorLabels;
  /** Style overrides applied as CSS custom properties and typography class overrides. */
  styles?: PackageSelectorStyles;
  /** Extra classes merged onto the group root. */
  className?: string;
}
