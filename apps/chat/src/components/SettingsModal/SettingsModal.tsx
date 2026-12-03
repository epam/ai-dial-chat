import { SendOnEnter } from '@epam/ai-dial-conversation-input';
import {
  SettingsDialog,
  SettingsFieldGroup,
} from '@epam/ai-dial-settings-panel';
import { ButtonVariant } from '@epam/ai-dial-ui-kit';
import { memo, useCallback, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  SettingsI18nKeys,
} from '../../constants/translation-keys';
import { useCelebrationPreference } from '../../hooks/celebration/useCelebrationPreference';
import { useDefaultAgentPreference } from '../../hooks/default-agent/useDefaultAgentPreference';
import { useKeyboardShortcutPreference } from '../../hooks/keyboard-shortcut/useKeyboardShortcutPreference';
import { useLanguage } from '../../hooks/language/useLanguage';
import { useThemeOptions } from '../../hooks/theme/useThemeOptions';
import { useSettingsTabConfig } from '../../hooks/useSettingsTabConfig';
import { SettingsTabs } from '../../types/settings-tabs';
import PreferencesFields from '../Settings/PreferencesFields/PreferencesFields';

interface Props {
  onClose: () => void;
}

/**
 * The Settings dialog opened from the sidebar's user menu. Its sections are the
 * configured Settings tabs. Preferences edits are held as a draft and written to
 * the stored preferences only on Save; Cancel, the close button and Escape
 * discard them. The other sections act on their own and the dialog only offers
 * Close. It is mounted only while open, so every opening starts from the stored
 * values.
 */
const SettingsModal: FC<Props> = ({ onClose }) => {
  const { t } = useTranslation();
  const { preference: storedKeyboard, setPreference: setKeyboard } =
    useKeyboardShortcutPreference();
  const { language: storedLanguage, changeLanguage } = useLanguage();
  const { selectedTheme: storedTheme, setTheme } = useThemeOptions();
  const { storedPreference: storedAgent, setPreference: setAgent } =
    useDefaultAgentPreference();
  const {
    isEnabled: storedIsCelebrationEnabled,
    setIsEnabled: setIsCelebrationEnabled,
  } = useCelebrationPreference();

  const { items, tabComponents } = useSettingsTabConfig();
  const [activeId, setActiveId] = useState<string>(SettingsTabs.Preferences);
  const [theme, setThemeDraft] = useState(storedTheme);
  const [language, setLanguageDraft] = useState(storedLanguage);
  const [keyboard, setKeyboardDraft] = useState<SendOnEnter>(storedKeyboard);
  const [agent, setAgentDraft] = useState<string | undefined>(
    storedAgent ?? undefined,
  );
  const [isCelebrationEnabled, setIsCelebrationEnabledDraft] = useState(
    storedIsCelebrationEnabled,
  );

  const handleSave = useCallback(() => {
    if (theme !== storedTheme) setTheme(theme);
    if (language !== storedLanguage) changeLanguage(language);
    if (keyboard !== storedKeyboard) setKeyboard(keyboard);
    if (agent != null && agent !== (storedAgent ?? undefined)) setAgent(agent);
    if (isCelebrationEnabled !== storedIsCelebrationEnabled) {
      setIsCelebrationEnabled(isCelebrationEnabled);
    }
    onClose();
  }, [
    theme,
    storedTheme,
    setTheme,
    language,
    storedLanguage,
    changeLanguage,
    keyboard,
    storedKeyboard,
    setKeyboard,
    agent,
    storedAgent,
    setAgent,
    isCelebrationEnabled,
    storedIsCelebrationEnabled,
    setIsCelebrationEnabled,
    onClose,
  ]);

  const isPreferences = activeId === SettingsTabs.Preferences;
  const ActiveTab = tabComponents[activeId as SettingsTabs];
  const mainButtons = isPreferences
    ? [
        { label: t(ButtonsI18nKeys.Cancel), onClick: onClose },
        {
          label: t(ButtonsI18nKeys.Save),
          variant: ButtonVariant.Primary,
          onClick: handleSave,
        },
      ]
    : [
        {
          label: t(ButtonsI18nKeys.Close),
          variant: ButtonVariant.Primary,
          onClick: onClose,
        },
      ];

  return (
    <SettingsDialog
      title={t(BasicI18nKeys.Settings)}
      items={items}
      activeId={activeId}
      onSelect={setActiveId}
      mainButtons={mainButtons}
      onClose={onClose}
    >
      {isPreferences ? (
        <SettingsFieldGroup title={t(SettingsI18nKeys.General)}>
          <PreferencesFields
            theme={theme}
            onThemeChange={setThemeDraft}
            language={language}
            onLanguageChange={setLanguageDraft}
            keyboard={keyboard}
            onKeyboardChange={setKeyboardDraft}
            isCelebrationEnabled={isCelebrationEnabled}
            onCelebrationEnabledChange={setIsCelebrationEnabledDraft}
            defaultAgent={agent}
            onDefaultAgentChange={setAgentDraft}
          />
        </SettingsFieldGroup>
      ) : (
        ActiveTab && <ActiveTab />
      )}
    </SettingsDialog>
  );
};

export default memo(SettingsModal);
