import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import { useId, type FC } from 'react';
import { PACKAGE_SELECTOR_CLASS } from '../../constants/public-class-names';
import type {
  PackageSelectorLabels,
  PackageSelectorProps,
  PackageSelectorTypography,
} from '../../models/package-selector-props';
import { PackageCard } from './PackageCard';

const DEFAULT_LABELS: Required<PackageSelectorLabels> = {
  listLabel: 'Packages',
  perModelInfo: 'Limits per model',
  perModel: 'Per model',
  noSpend: 'No spend yet',
};

const DEFAULT_TYPOGRAPHY: Required<PackageSelectorTypography> = {
  titleClassName: 'dial-small-semi-text',
  detailClassName: 'dial-small-text',
  amountClassName: 'dial-h3-text',
  captionClassName: 'dial-small-text',
};

/** Single-select group of package cards: the user picks which DIAL Core budget pays for their calls. */
export const PackageSelector: FC<PackageSelectorProps> = ({
  items,
  value,
  onChange,
  labels: labelsProp,
  styles: stylesProp,
  className,
}) => {
  const groupName = useId();
  const labels = { ...DEFAULT_LABELS, ...labelsProp };
  const typography = { ...DEFAULT_TYPOGRAPHY, ...stylesProp?.typography };
  const colors = stylesProp?.colors;

  const cssVars = buildCssVars({
    '--sp-package-bg': colors?.cardBackground,
    '--sp-package-border': colors?.cardBorder,
    '--sp-package-gradient-start': colors?.selectedGradientStart,
    '--sp-package-gradient-end': colors?.selectedGradientEnd,
    '--sp-package-focus': colors?.focusRing,
    '--sp-package-icon-bg': colors?.iconBackground,
    '--sp-package-icon-fg': colors?.iconForeground,
    '--sp-package-title': colors?.titleColor,
    '--sp-package-detail': colors?.detailColor,
    '--sp-package-amount': colors?.amountColor,
    '--sp-package-check': colors?.checkMarkColor,
    '--sp-package-track': colors?.progressTrack,
    '--sp-package-progress-default': colors?.progressDefault,
    '--sp-package-progress-warning': colors?.progressWarning,
    '--sp-package-progress-error': colors?.progressError,
    '--sp-package-percent-warning': colors?.percentWarning,
    '--sp-package-percent-error': colors?.percentError,
  });

  return (
    <div
      role="radiogroup"
      aria-label={labels.listLabel}
      className={mergeClasses(
        'flex flex-col gap-3',
        className,
        PACKAGE_SELECTOR_CLASS.list,
      )}
      style={cssVars}
    >
      {items.map((item) => (
        <PackageCard
          key={item.id}
          item={item}
          groupName={groupName}
          isSelected={item.id === value}
          onSelect={onChange}
          labels={labels}
          typography={typography}
        />
      ))}
    </div>
  );
};
