import { ShareDependencyErrorCode } from '@epam/ai-dial-chat-api-client';
import { PublishDependenciesAppearance } from '@epam/ai-dial-publish-panel';
import { ShareLinkAccess } from '@epam/ai-dial-share';
import i18next from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';
import { PublishI18nKeys } from '../../constants/translation-keys';
import en from '../../i18n/locales/en.json';
import {
  formatShareExpiryNote,
  getShareDependenciesLabels,
  getShareDependencyErrorText,
} from '../share';

/* A real i18next instance, so the `_one` / `_other` plural keys resolve as they do in the app. */
const i18n = i18next.createInstance();

describe('share', () => {
  beforeAll(async () => {
    await i18n.init({
      lng: 'en',
      resources: { en: { translation: en } },
      interpolation: { escapeValue: false },
    });
  });

  describe('formatShareExpiryNote', () => {
    it('describes a TTL shorter than a day in hours', () => {
      expect(
        formatShareExpiryNote({ expiresInDays: 1, expiresInHours: 1 }, i18n.t),
      ).toBe('This link is active for 1 hour.');
      expect(
        formatShareExpiryNote({ expiresInDays: 1, expiresInHours: 23 }, i18n.t),
      ).toBe('This link is active for 23 hours.');
    });

    it('describes a TTL of a day or longer in days', () => {
      expect(
        formatShareExpiryNote({ expiresInDays: 1, expiresInHours: 24 }, i18n.t),
      ).toBe('This link is active for 1 day.');
      expect(
        formatShareExpiryNote(
          { expiresInDays: 7, expiresInHours: 168 },
          i18n.t,
        ),
      ).toBe('This link is active for 7 days.');
    });

    it('falls back to days when the hours are not reported', () => {
      expect(formatShareExpiryNote({ expiresInDays: 3 }, i18n.t)).toBe(
        'This link is active for 3 days.',
      );
    });

    it('returns undefined when the expiry is unknown', () => {
      expect(formatShareExpiryNote({}, i18n.t)).toBeUndefined();
      expect(formatShareExpiryNote(undefined, i18n.t)).toBeUndefined();
    });
  });

  describe('getShareDependenciesLabels', () => {
    const labelsFor = (
      access: ShareLinkAccess[],
      hasUnexpandedApplications = false,
    ) =>
      getShareDependenciesLabels(
        i18n.t,
        PublishI18nKeys.DependenciesEntityApplication,
        access,
        hasUnexpandedApplications,
      );

    it('titles and lays out the two lists', () => {
      const { included, notShared } = labelsFor([ShareLinkAccess.View]);

      expect(included.title).toBe('Included in the link');
      expect(included.appearance).toBe(PublishDependenciesAppearance.Published);
      expect(notShared.title).toBe('Not shared');
      expect(notShared.appearance).toBe(PublishDependenciesAppearance.Warning);
    });

    it('describes view access in the included description', () => {
      expect(labelsFor([ShareLinkAccess.View]).included.description).toBe(
        'People who open the link also get access to these items, so this application works for them.',
      );
    });

    it('describes edit access in the included description as soon as it is selected', () => {
      expect(
        labelsFor([ShareLinkAccess.View, ShareLinkAccess.Edit]).included
          .description,
      ).toBe(
        'People with the link can also view and edit these items, so this application works for them.',
      );
    });

    it('adds the nested-dependencies sentence only when an included application was not expanded', () => {
      const plain = labelsFor([ShareLinkAccess.View]).included.description;
      const nested = labelsFor([ShareLinkAccess.View], true).included
        .description;

      expect(plain).not.toContain('own dependencies');
      expect(nested).toBe(
        `${plain} This application uses applications whose own dependencies are not included.`,
      );
    });

    it('describes the not shared list with the entity noun', () => {
      expect(labelsFor([ShareLinkAccess.View]).notShared.description).toBe(
        'These items belong to other people, so you cannot share them. This application may not work fully for people who open the link.',
      );
    });

    it('uses the conversation noun for a conversation', () => {
      const { included } = getShareDependenciesLabels(
        i18n.t,
        PublishI18nKeys.DependenciesEntityConversation,
        [ShareLinkAccess.View],
        false,
      );

      expect(included.description).toContain('this conversation works');
    });

    it('announces counts with the share wording and pluralizes them', () => {
      const { included, notShared } = labelsFor([ShareLinkAccess.View]);

      expect(included.getAnnouncement?.(1)).toBe(
        '1 item is included in the link',
      );
      expect(included.getAnnouncement?.(3)).toBe(
        '3 items are included in the link',
      );
      expect(notShared.getAnnouncement?.(1)).toBe('1 item cannot be shared');
      expect(notShared.getAnnouncement?.(2)).toBe('2 items cannot be shared');
    });

    it('gives the included list the loading text and the row type labels of the publish panel', () => {
      const { included, notShared } = labelsFor([ShareLinkAccess.View]);

      expect(included.loadingLabel).toBe('Checking what is included…');
      expect(included.typeLabels?.toolset).toBe('Toolset');
      expect(notShared.typeLabels?.file).toBe('File');
    });
  });

  describe('getShareDependencyErrorText', () => {
    const textFor = (
      code: ShareDependencyErrorCode,
      resourceUrl?: string,
      entityKey:
        | PublishI18nKeys.DependenciesEntityApplication
        | PublishI18nKeys.DependenciesEntityConversation = PublishI18nKeys.DependenciesEntityApplication,
    ) => getShareDependencyErrorText(i18n.t, entityKey, { code, resourceUrl });

    it('names the missing application, decoded and without its version', () => {
      expect(
        textFor(
          ShareDependencyErrorCode.ShareDependencyNotFound,
          'applications/bucket-1/My%20Helper__1.0.0',
        ),
      ).toBe(
        "Can't create the link: My Helper, which this application uses, no longer exists. Remove it from the application and try again.",
      );
    });

    it('names the refused application with the conversation noun', () => {
      expect(
        textFor(
          ShareDependencyErrorCode.ShareDependencyRejected,
          'applications/bucket-1/Helper__1.0.0',
          PublishI18nKeys.DependenciesEntityConversation,
        ),
      ).toBe(
        "DIAL Core can't share Helper, which this conversation uses. Check its files and settings, or remove it from the conversation.",
      );
    });

    it('names an application that has no version, without cutting its name', () => {
      expect(
        textFor(
          ShareDependencyErrorCode.ShareDependencyNotFound,
          'applications/bucket-1/Team/My%20Helper',
        ),
      ).toContain('My Helper, which this application uses');
    });

    it('names an application in a folder, dropping the folder and the version', () => {
      expect(
        textFor(
          ShareDependencyErrorCode.ShareDependencyRejected,
          'applications/bucket-1/Team/Helper__1.0.0',
        ),
      ).toContain("can't share Helper, which");
    });

    it.each([
      [
        ShareDependencyErrorCode.ShareDependencyNotFound,
        "Can't create the link: an item this application uses no longer exists. Remove it from the application and try again.",
      ],
      [
        ShareDependencyErrorCode.ShareDependencyRejected,
        "DIAL Core can't share an item this application uses. Check its files and settings, or remove it from the application.",
      ],
    ])(
      'falls back to the unnamed text for %s without a resource url',
      (code, expected) => {
        expect(textFor(code)).toBe(expected);
      },
    );

    it.each([
      ['with the application url', 'applications/bucket-1/Helper__1.0.0'],
      ['without a resource url', undefined],
    ])(
      'words a public or foreign file of the shared application without naming one, %s',
      (_name, resourceUrl) => {
        expect(
          textFor(
            ShareDependencyErrorCode.ShareApplicationFileRejected,
            resourceUrl,
          ),
        ).toBe(
          "Can't create the link: a file this application uses is public or belongs to someone else, so it can't be shared. Replace it with your own file and try again.",
        );
      },
    );

    it('uses the conversation noun for the file refusal', () => {
      expect(
        textFor(
          ShareDependencyErrorCode.ShareApplicationFileRejected,
          undefined,
          PublishI18nKeys.DependenciesEntityConversation,
        ),
      ).toContain('a file this conversation uses');
    });

    it('returns undefined when the failure is not about a dependency', () => {
      expect(
        getShareDependencyErrorText(
          i18n.t,
          PublishI18nKeys.DependenciesEntityApplication,
          undefined,
        ),
      ).toBeUndefined();
    });
  });
});
