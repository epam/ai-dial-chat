import { render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import en from '../../../i18n/locales/en.json';
import ProjectDeleteConfirmation from '../ProjectDeleteConfirmation';

/* The real English copy, so a missing `count` shows the raw key and a wrong plural shows the wrong sentence. */
const i18n = i18next.createInstance();

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: i18n.t.bind(i18n) }),
  Trans: ({ i18nKey }: { i18nKey: string }) => i18nKey,
}));

vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  DeleteConfirmationDrawer: ({
    open,
    consequences,
  }: {
    open: boolean;
    consequences: string[];
  }) =>
    open ? (
      <ul>
        {consequences.map((consequence) => (
          <li key={consequence}>{consequence}</li>
        ))}
      </ul>
    ) : null,
}));

const SHARED_CONFIGURATIONS = 'All shared configurations will be lost';
const USERS_LOSE_ACCESS = 'Users who rely on it will lose access';

const consequencesFor = (conversationCount: number) => {
  render(
    <ProjectDeleteConfirmation
      isOpen
      projectName="q4"
      conversationCount={conversationCount}
      isDeleting={false}
      onConfirm={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  return screen.getAllByRole('listitem').map((item) => item.textContent);
};

describe('ProjectDeleteConfirmation', () => {
  beforeAll(async () => {
    await i18n.init({
      lng: 'en',
      resources: { en: { translation: en } },
      interpolation: { escapeValue: false },
    });
  });

  it('leaves the chats line out of a project without chats', () => {
    expect(consequencesFor(0)).toEqual([
      SHARED_CONFIGURATIONS,
      USERS_LOSE_ACCESS,
    ]);
  });

  it('names the single chat of a project first', () => {
    expect(consequencesFor(1)).toEqual([
      'The 1 chat in this project will be deleted',
      SHARED_CONFIGURATIONS,
      USERS_LOSE_ACCESS,
    ]);
  });

  it('counts every chat of a project first', () => {
    expect(consequencesFor(2)).toEqual([
      'All 2 chats in this project will be deleted',
      SHARED_CONFIGURATIONS,
      USERS_LOSE_ACCESS,
    ]);
  });
});
