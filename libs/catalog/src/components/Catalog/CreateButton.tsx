import { mergeClasses, useIsPhone } from '@epam/ai-dial-chat-shared';
import {
  Button,
  ButtonAppearance,
  ButtonDropdown,
  ButtonVariant,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  DropdownItem,
  PrimaryButton,
} from '@epam/ai-dial-ui-kit';
import { IconChevronDown, IconPlus } from '@tabler/icons-react';
import { FC, MouseEvent, ReactNode, useState } from 'react';
import {
  CREATE_MENU_LIST_CLASS_NAME,
  CREATE_MENU_VISIBLE_ROWS,
} from '../../constants/create-menu';
import type { CatalogCreateSearch } from '../../models/catalog-props';
import type { CreateMenuColors } from '../../models/catalog-styles';
import { CreateMenuSheet } from './CreateMenuSheet';

/** Props for the catalog Create button. */
export interface CreateButtonProps {
  /** Button label. */
  label: string;
  /**
   * When provided, the button opens a dropdown with these options instead of
   * calling `onClick` directly.
   */
  options?: DropdownItem[];
  /** Called when the button is clicked and no `options` are present. */
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  /** When provided, the dropdown shows a search field above `options`; the host filters `options` by its value. */
  search?: CatalogCreateSearch;
  /** Placeholder and accessible name of the search field. Defaults to `'Search'`. */
  searchPlaceholder?: string;
  /** Accessible name of the search field's clear button. Defaults to `'Clear search'`. */
  searchClearLabel?: string;
  /** Text shown when a search leaves no options. Defaults to `'No results found'`. */
  noResultsLabel?: string;
  /** Accessible name of the mobile menu sheet's back button. Defaults to `'Back'`. */
  backLabel?: string;
  /** Accessible name of the mobile menu sheet's close button. Defaults to `'Close'`. */
  closeLabel?: string;
  /** Colour variant of the button. Defaults to `ButtonVariant.Primary`. */
  variant?: ButtonVariant;
  /** Colors of the mobile menu sheet's divider and section-header rows. */
  colors?: CreateMenuColors;
  /** Typography class of a section header in the mobile menu sheet. Defaults to `'dial-caption-text'`. */
  sectionHeaderClassName?: string;
  /** Icon before the label of the header button. A plain button defaults to a `+` icon, a dropdown button to none; `null` removes the plain button's icon. The floating button always shows its own `+`. */
  icon?: ReactNode;
  /** Renders a round icon-only `+` button, named by `label`, whose menu follows the phone-menu breakpoint; the caller positions it. Defaults to `false`. */
  isFloating?: boolean;
}

/** Renders a plain primary button, a split-chevron dropdown, a searchable dropdown, or — on mobile — a menu sheet; optionally as a round floating button. */
export const CreateButton: FC<CreateButtonProps> = ({
  label,
  options,
  onClick,
  search,
  searchPlaceholder = 'Search',
  searchClearLabel = 'Clear search',
  noResultsLabel = 'No results found',
  backLabel = 'Back',
  closeLabel = 'Close',
  variant = ButtonVariant.Primary,
  colors,
  sectionHeaderClassName,
  icon,
  isFloating = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const isPhone = useIsPhone();

  const plusIcon = (
    <IconPlus
      size={DIAL_ICON_SIZE.SM}
      stroke={DIAL_KIT_ICON_STROKE}
      aria-hidden
    />
  );
  /*
   * The plain button has always shown a `+`; dropdown variants show an icon
   * only when the host passes one.
   */
  const plainIcon = icon === undefined ? plusIcon : icon;
  const dropdownIcon = icon;

  const chevron = (
    <IconChevronDown
      size={DIAL_ICON_SIZE.SM}
      stroke={DIAL_KIT_ICON_STROKE}
      aria-hidden
      className={mergeClasses('transition-transform', isOpen && 'rotate-180')}
    />
  );

  /*
   * The kit's FabButton is a neutral surface; the floating Create keeps the
   * header button's colour variant, so it is that Button shaped as a circle.
   */
  const floatingShapeProps = {
    iconBefore: (
      <IconPlus
        size={DIAL_ICON_SIZE.LG}
        stroke={DIAL_KIT_ICON_STROKE}
        aria-hidden
      />
    ),
    'aria-label': label,
    className: 'size-12 rounded-full px-0',
  };

  /*
   * Side flyouts do not fit phone screens. Floating triggers retain their
   * shape on tablets but use the same anchored menu as other triggers.
   */
  if (isPhone && (search || options?.length)) {
    const handleSheetClose = () => {
      setIsOpen(false);
      search?.onChange('');
    };

    return (
      <>
        <Button
          {...(isFloating
            ? floatingShapeProps
            : { label, iconBefore: dropdownIcon, iconAfter: chevron })}
          variant={variant}
          appearance={ButtonAppearance.Solid}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(true)}
        />
        <CreateMenuSheet
          open={isOpen}
          onClose={handleSheetClose}
          title={label}
          options={options ?? []}
          search={search}
          searchPlaceholder={searchPlaceholder}
          searchClearLabel={searchClearLabel}
          noResultsLabel={noResultsLabel}
          backLabel={backLabel}
          closeLabel={closeLabel}
          colors={colors}
          sectionHeaderClassName={sectionHeaderClassName}
        />
      </>
    );
  }

  if (isFloating && !search && !options?.length) {
    return (
      <Button
        {...floatingShapeProps}
        variant={variant}
        appearance={ButtonAppearance.Solid}
        onClick={onClick}
      />
    );
  }

  if (search || (isFloating && options?.length)) {
    return (
      <ButtonDropdown
        {...(isFloating
          ? { ...floatingShapeProps, iconAfter: null }
          : { label, iconBefore: dropdownIcon })}
        variant={variant}
        appearance={ButtonAppearance.Solid}
        items={options ?? []}
        open={isOpen}
        onOpenChange={setIsOpen}
        dropdownProps={{
          searchable: !!search,
          searchValue: search?.value,
          onSearchChange: search?.onChange,
          searchPlaceholder,
          searchClearLabel,
          noResultsLabel,
          maxVisibleItems: CREATE_MENU_VISIBLE_ROWS,
          placement: 'bottom-end',
          matchReferenceWidth: false,
          listClassName: CREATE_MENU_LIST_CLASS_NAME,
        }}
      />
    );
  }

  if (!options?.length) {
    return variant === ButtonVariant.Primary ? (
      <PrimaryButton label={label} iconBefore={plainIcon} onClick={onClick} />
    ) : (
      <Button
        label={label}
        variant={variant}
        appearance={ButtonAppearance.Solid}
        iconBefore={plainIcon}
        onClick={onClick}
      />
    );
  }

  return (
    <ButtonDropdown
      appearance={ButtonAppearance.Solid}
      label={label}
      iconBefore={dropdownIcon}
      variant={variant}
      items={options}
      open={isOpen}
      onOpenChange={setIsOpen}
    />
  );
};
