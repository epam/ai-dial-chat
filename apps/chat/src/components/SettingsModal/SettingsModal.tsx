import { reconcilePackageDraft } from '@epam/ai-dial-chat-hooks/usage-limits';
import { SendOnEnter } from '@epam/ai-dial-conversation-input';
import {
  SettingsDialog,
  SettingsFieldGroup,
} from '@epam/ai-dial-settings-panel';
import { ButtonVariant } from '@epam/ai-dial-ui-kit';
import { memo, useCallback, useEffect, useRef, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  SettingsI18nKeys,
} from '../../constants/translation-keys';
import { useNotification } from '../../context/NotificationContext';
import { useUserBudgetsContext } from '../../context/UserBudgetsContext';
import { useCelebrationPreference } from '../../hooks/celebration/useCelebrationPreference';
import { useDefaultAgentPreference } from '../../hooks/default-agent/useDefaultAgentPreference';
import { useKeyboardShortcutPreference } from '../../hooks/keyboard-shortcut/useKeyboardShortcutPreference';
import { useLanguage } from '../../hooks/language/useLanguage';
import { useThemeOptions } from '../../hooks/theme/useThemeOptions';
import { useSettingsTabConfig } from '../../hooks/useSettingsTabConfig';
import PackageTab from '../../pages/SettingsPage/PackageTab/PackageTab';
import { SettingsSurface, SettingsTabs } from '../../types/settings-tabs';
import PreferencesFields from '../Settings/PreferencesFields/PreferencesFields';

interface Props {
  onClose: () => void;
}

/**
 * The Settings dialog opened from the sidebar's user menu. Its sections are the
 * configured Settings tabs. Preferences edits and the package pick are held as
 * drafts, and Save on either tab applies both; Cancel, the close button and
 * Escape discard them. The other sections act on their own and the dialog only
 * offers Close. It is mounted only while open, so every opening starts from the stored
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

  const { budgets, selectedBudget, reload, saveDefaultBudget } =
    useUserBudgetsContext();
  const { showErrorNotification } = useNotification();

  const { items, tabComponents } = useSettingsTabConfig({
    surface: SettingsSurface.Dialog,
  });
  const [activeId, setActiveId] = useState<string>(
    items[0]?.id ?? SettingsTabs.Preferences,
  );
  const [packageDraft, setPackageDraft] = useState<string | null>(
    selectedBudget,
  );
  const previousSelectedBudgetRef = useRef(selectedBudget);
  const isSavingRef = useRef(false);
  const [theme, setThemeDraft] = useState(storedTheme);
  const [language, setLanguageDraft] = useState(storedLanguage);
  const [keyboard, setKeyboardDraft] = useState<SendOnEnter>(storedKeyboard);
  const [agent, setAgentDraft] = useState<string | undefined>(
    storedAgent ?? undefined,
  );
  const [isCelebrationEnabled, setIsCelebrationEnabledDraft] = useState(
    storedIsCelebrationEnabled,
  );

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    const previousPick = previousSelectedBudgetRef.current;
    previousSelectedBudgetRef.current = selectedBudget;

    setPackageDraft((draft) =>
      reconcilePackageDraft({
        draft,
        previousPick,
        pick: selectedBudget,
        budgets,
      }),
    );
  }, [budgets, selectedBudget]);

  useEffect(() => {
    const first = items[0];
    if (first && !items.some((item) => item.id === activeId)) {
      setActiveId(first.id);
    }
  }, [items, activeId]);

  const handleSave = useCallback(async () => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    /*
     * The package goes first because its save can fail: a failed PUT keeps the
     * dialog open with both drafts, and no preference is applied yet.
     */
    try {
      if (packageDraft != null && packageDraft !== selectedBudget) {
        await saveDefaultBudget(packageDraft);
      }
    } catch {
      showErrorNotification({ message: t(SettingsI18nKeys.PackagesSaveError) });
      return;
    } finally {
      isSavingRef.current = false;
    }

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
    packageDraft,
    selectedBudget,
    saveDefaultBudget,
    showErrorNotification,
    t,
    onClose,
  ]);

  const isPreferences = activeId === SettingsTabs.Preferences;
  const isPackage = activeId === SettingsTabs.Package;
  const ActiveTab = tabComponents[activeId as SettingsTabs];
  const hasDraft = isPreferences || isPackage;
  const mainButtons = hasDraft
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
      {isPackage && (
        <PackageTab value={packageDraft} onChange={setPackageDraft} />
      )}
      {isPreferences && (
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
      )}
      {!hasDraft && ActiveTab && <ActiveTab />}
    </SettingsDialog>
  );
};

export default memo(SettingsModal);
