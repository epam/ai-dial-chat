import { BASE_ICON_SIZE, DIAL_KIT_ICON_STROKE } from '@epam/ai-dial-ui-kit';
import { IconUser } from '@tabler/icons-react';
import { memo, type FC, type ReactNode } from 'react';
import { useSheetNavigation } from '../../hooks/useSheetNavigation';
import type { NavigationPanelItem } from '../../models/navigation-item';
import type {
  NavigationMenuAction,
  NavigationMenuGroup,
} from '../../models/navigation-menu';
import type { NavigationUserProfile } from '../../models/user-profile';
import { ProfilePage } from './ProfilePage';
import { SheetRow } from './SheetRow';

/** Props for `NavigationMenuPage`. */
export interface NavigationMenuPageProps {
  /** Destinations rendered as rows, in display order. */
  items: NavigationPanelItem[];
  /** Called with the picked destination after the sheet closes. */
  onSelectItem: (item: NavigationPanelItem) => void;
  /** Label of the row opening the profile page, also that page's title. */
  profileLabel: string;
  /** Label of the log-out row on the profile page. */
  logOutLabel: string;
  /** Called when the user taps "Log out" on the profile page. */
  onLogout: () => void;
  /** Label of the settings row on the profile page; required when `onSettings` is provided. */
  settingsLabel?: string;
  /** Called when the user taps the profile page's settings row; omit to hide the row. */
  onSettings?: () => void;
  /** Signed-in user details; omit to hide the profile row entirely. */
  profile?: NavigationUserProfile;
  /** Settings groups listed on the profile page; empty groups are skipped. */
  groups?: NavigationMenuGroup[];
  /** One-shot rows listed above the settings and log-out rows on the profile page. */
  actions?: NavigationMenuAction[];
  /** Rendered below the row list — typically a footer message. */
  footer?: ReactNode;
  /** CSS class controlling the row labels' type scale. Defaults to `'dial-small-text'`. */
  textClassName?: string;
  /** Typography class of the avatar's initials fallback. Defaults to `'dial-tiny-text'`. */
  avatarInitialsClassName?: string;
}

/** Root page of the navigation bottom sheet: destinations plus a profile entry. */
export const NavigationMenuPage: FC<NavigationMenuPageProps> = memo(
  ({
    items,
    onSelectItem,
    profileLabel,
    logOutLabel,
    onLogout,
    settingsLabel,
    onSettings,
    profile,
    groups,
    actions,
    footer,
    textClassName,
    avatarInitialsClassName,
  }) => {
    const { push, close } = useSheetNavigation();

    const handleSelectItem = (item: NavigationPanelItem) => {
      close();
      onSelectItem(item);
    };

    const handleOpenProfile = () => {
      if (!profile) return;
      push({
        title: profileLabel,
        content: (
          <ProfilePage
            profile={profile}
            groups={groups}
            actions={actions}
            logOutLabel={logOutLabel}
            onLogout={onLogout}
            settingsLabel={settingsLabel}
            onSettings={onSettings}
            textClassName={textClassName}
            avatarInitialsClassName={avatarInitialsClassName}
          />
        ),
      });
    };

    return (
      <>
        <ul className="flex flex-col pb-4">
          {items.map((item) => {
            /* Mirrors the rail: the current row shows its filled glyph. */
            const Icon = (item.isActive && item.activeIcon) || item.icon;

            return (
              <SheetRow
                key={item.id}
                label={item.label}
                textClassName={textClassName}
                isCurrent={item.isActive}
                isHighlighted={item.isActive}
                icon={
                  <Icon size={BASE_ICON_SIZE} stroke={DIAL_KIT_ICON_STROKE} />
                }
                onClick={() => handleSelectItem(item)}
              />
            );
          })}
          {profile && (
            <SheetRow
              label={profileLabel}
              textClassName={textClassName}
              icon={
                <IconUser
                  size={BASE_ICON_SIZE}
                  stroke={DIAL_KIT_ICON_STROKE}
                  aria-hidden
                />
              }
              onClick={handleOpenProfile}
            />
          )}
        </ul>
        {footer}
      </>
    );
  },
);
