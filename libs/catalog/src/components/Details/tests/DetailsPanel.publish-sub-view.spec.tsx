import {
  PublicationRule,
  PublicationRuleFunction,
} from '@epam/ai-dial-publish-panel';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  item,
  openPublish,
  renderPanel,
  selectSharedFolder,
} from './details-panel-fixtures';

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockUiKit(importOriginal),
);
vi.mock('@tabler/icons-react', async () =>
  (await import('./details-panel-mocks')).mockTablerIcons(),
);
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockChatShared(importOriginal),
);
vi.mock('../../StarToggleButton/StarToggleButton', async () =>
  (await import('./details-panel-mocks')).mockStarToggleButton(),
);
vi.mock('../Header/Header', async () =>
  (await import('./details-panel-mocks')).mockHeader(),
);
vi.mock('../Credentials/CredentialsBanner/CredentialsBanner', async () =>
  (await import('./details-panel-mocks')).mockCredentialsBanner(),
);
vi.mock(
  '../Credentials/CredentialsManagementPanel/CredentialsManagementPanel',
  async () =>
    (await import('./details-panel-mocks')).mockCredentialsManagementPanel(),
);
vi.mock('../TabsContent/About', async () =>
  (await import('./details-panel-mocks')).mockAboutTab(),
);
vi.mock('../TabsContent/Pricing', async () =>
  (await import('./details-panel-mocks')).mockPricing(),
);
vi.mock('../TabsContent/Limits/Limits', async () =>
  (await import('./details-panel-mocks')).mockLimitsTab(),
);
vi.mock('../TabsContent/Tools/Tools', async () =>
  (await import('./details-panel-mocks')).mockTools(),
);
vi.mock('../ApiDetails', async () =>
  (await import('./details-panel-mocks')).mockApiDetails(),
);
vi.mock('@epam/ai-dial-publish-panel', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockPublishPanel(importOriginal),
);

describe('DetailsPanel', () => {
  it('replaces the details content with the publish panel when Publish is clicked', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(screen.getByText('Publish panel')).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('shows the back button and hides Star while publishing', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(screen.queryByText('Star')).toBeNull();
  });

  it('shows the Close button by default', () => {
    renderPanel();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
  });

  it('hides the Close button while publishing', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  });

  it('returns to the details content when the back button is clicked', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('tablist')).toBeTruthy();
    expect(screen.queryByText('Publish panel')).toBeNull();
  });

  it('returns to the details content when Cancel is clicked in the publish panel', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('tablist')).toBeTruthy();
  });

  it('forwards getPublishDisabledReason to the publish panel', async () => {
    renderPanel({
      getPublishDisabledReason: ({ path }) =>
        path[1] === 'Secret' ? 'No access' : undefined,
    });

    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(screen.getByText('disabledReason:No access')).toBeTruthy();
  });

  it('forwards canCreatePublishFolderIn to the publish panel as canCreateFolderIn', async () => {
    renderPanel({
      canCreatePublishFolderIn: ({ path }) => path[0] !== 'Shared',
    });

    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(screen.getByText('canCreateIn:false')).toBeTruthy();
  });

  it('disables no publish folder without getPublishDisabledReason', async () => {
    renderPanel();

    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(screen.getByText('disabledReason:none')).toBeTruthy();
  });

  it('creates publish folders through the shared publish flow', async () => {
    const onCreatePublishFolder = vi.fn().mockResolvedValue(undefined);
    renderPanel({ onCreatePublishFolder });

    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await userEvent.click(
      screen.getByRole('button', { name: 'Create folder' }),
    );

    expect(onCreatePublishFolder).toHaveBeenCalledWith(['Shared'], 'New');
  });

  it('calls onPublish and onPublishSuccess for the selected folder when the publish panel submits', async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    const onPublishSuccess = vi.fn();
    renderPanel({ onPublish, onPublishSuccess });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(onPublish).toHaveBeenCalledWith(
      item,
      ['Shared'],
      '',
      false,
      undefined,
    );
    expect(onPublishSuccess).toHaveBeenCalledWith(item, ['Shared'], false);
  });

  it('seeds the publish panel author from publishDefaultAuthor', async () => {
    renderPanel({ publishDefaultAuthor: 'Daniil Pavlov' });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(screen.getByText('author:Daniil Pavlov')).toBeTruthy();
  });

  it('hides the author field when hidePublishAuthor is set', async () => {
    renderPanel({
      publishDefaultAuthor: 'Daniil Pavlov',
      hidePublishAuthor: true,
    });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(screen.getByText('Publish panel')).toBeTruthy();
    expect(screen.queryByText(/^author:/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Set author' })).toBeNull();
  });

  describe('access rules', () => {
    const existingRule: PublicationRule = {
      source: 'title',
      function: PublicationRuleFunction.Equal,
      targets: ['Internal Tools'],
    };

    it('shows no rules section and sends no rules without onFetchExistingRules', async () => {
      const onPublish = vi.fn().mockResolvedValue(undefined);
      renderPanel({ onPublish });
      await openPublish();
      await selectSharedFolder();

      expect(screen.queryByText(/^rules:/)).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Add mock rule' }),
      ).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
      expect(onPublish).toHaveBeenCalledWith(
        item,
        ['Shared'],
        '',
        false,
        undefined,
      );
    });

    it('calls onFetchExistingRules on folder selection and pre-fills the editor', async () => {
      const onFetchExistingRules = vi.fn().mockResolvedValue([existingRule]);
      renderPanel({ onFetchExistingRules });
      await openPublish();
      await selectSharedFolder();

      expect(onFetchExistingRules).toHaveBeenCalledWith(['Shared']);
      await waitFor(() => {
        expect(screen.getByText('rules:title')).toBeTruthy();
      });
    });

    it('forwards rules added in the publish panel to onPublish', async () => {
      const onPublish = vi.fn().mockResolvedValue(undefined);
      renderPanel({
        onPublish,
        onFetchExistingRules: vi.fn().mockResolvedValue([]),
      });
      await openPublish();
      await selectSharedFolder();
      await waitFor(() => {
        expect(screen.getByText('rulesLoading:false')).toBeTruthy();
      });
      await userEvent.click(
        screen.getByRole('button', { name: 'Add mock rule' }),
      );
      await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

      expect(onPublish).toHaveBeenCalledWith(item, ['Shared'], '', false, [
        {
          source: 'role',
          function: PublicationRuleFunction.Contain,
          targets: ['engineering'],
        },
      ]);
    });

    it('forwards ruleSourceOptions down to the publish panel', async () => {
      renderPanel({
        ruleSourceOptions: ['roles', 'department'],
        onFetchExistingRules: vi.fn().mockResolvedValue([]),
      });
      await openPublish();

      expect(
        screen.getByText('ruleSourceOptions:roles,department'),
      ).toBeTruthy();
    });

    it('keeps Submit disabled until the selected folder rules arrive', async () => {
      let resolveRules: (rules: PublicationRule[]) => void = () => undefined;
      renderPanel({
        onFetchExistingRules: vi.fn().mockImplementation(
          () =>
            new Promise<PublicationRule[]>((resolve) => {
              resolveRules = resolve;
            }),
        ),
      });
      await openPublish();
      await selectSharedFolder();

      expect(screen.getByText('rulesLoading:true')).toBeTruthy();
      expect(screen.getByText('submitDisabled:true')).toBeTruthy();

      await act(async () => {
        resolveRules([existingRule]);
      });

      expect(screen.getByText('submitDisabled:false')).toBeTruthy();
    });

    it('a rules-lookup failure does not block folder selection or submission', async () => {
      const onPublish = vi.fn().mockResolvedValue(undefined);
      renderPanel({
        onPublish,
        onFetchExistingRules: vi.fn().mockRejectedValue(new Error('network')),
      });
      await openPublish();
      await selectSharedFolder();

      await waitFor(() => {
        expect(screen.getByText('rulesLoadError:true')).toBeTruthy();
      });
      await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

      expect(onPublish).toHaveBeenCalledWith(
        item,
        ['Shared'],
        '',
        false,
        undefined,
      );
    });
  });

  it('publishes with an empty author when the author section is hidden', async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    renderPanel({
      onPublish,
      hidePublishAuthor: true,
    });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onPublish).toHaveBeenCalledWith(
      item,
      ['Shared'],
      '',
      false,
      undefined,
    );
  });

  it('forwards an edited author to onPublish', async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    renderPanel({ onPublish, publishDefaultAuthor: 'Daniil Pavlov' });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Set author' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onPublish).toHaveBeenCalledWith(
      item,
      ['Shared'],
      'DIAL Team',
      false,
      undefined,
    );
  });

  it('forwards the untouched prefill to onPublish', async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    renderPanel({ onPublish, publishDefaultAuthor: 'Daniil Pavlov' });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onPublish).toHaveBeenCalledWith(
      item,
      ['Shared'],
      'Daniil Pavlov',
      false,
      undefined,
    );
  });

  it('returns to the details content after a successful publish submit', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(screen.getByRole('tablist')).toBeTruthy();
    expect(screen.queryByText('Publish panel')).toBeNull();
  });

  it('stays on the publish panel when the publish submit fails', async () => {
    const onPublish = vi.fn().mockRejectedValue(new Error('network error'));
    const onPublishSuccess = vi.fn();
    renderPanel({ onPublish, onPublishSuccess });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(screen.getByText('Publish panel')).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(onPublishSuccess).not.toHaveBeenCalled();
  });

  it('forwards the rejection reason to onPublishError when the publish submit fails', async () => {
    const rejection = new Error('Failed to fetch');
    const onPublish = vi.fn().mockRejectedValue(rejection);
    const onPublishError = vi.fn();
    renderPanel({ onPublish, onPublishError });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onPublishError).toHaveBeenCalledWith(item, ['Shared'], rejection);
  });

  it('disables the Back button while a publish request is in flight', async () => {
    let resolvePublish: () => void = () => undefined;
    const onPublish = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolvePublish = resolve;
        }),
    );
    renderPanel({ onPublish });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(
      screen.getByRole('button', { name: 'Back' }).hasAttribute('disabled'),
    ).toBe(true);
    await act(async () => {
      resolvePublish();
      await Promise.resolve();
    });
  });
});

describe('DetailsPanel — versions history', () => {
  const versionHistory = {
    rows: [
      { id: 'a', version: '1.0.0' },
      { id: 'b', version: 'beta-2' },
    ],
  };

  it('passes the host-resolved history to the publish panel unchanged', async () => {
    renderPanel({ publishVersionHistory: versionHistory });

    await openPublish();

    expect(screen.getByText('versionHistory:1.0.0,beta-2')).toBeTruthy();
  });

  it('hands the publish panel no history when the host supplies none', async () => {
    renderPanel();

    await openPublish();

    expect(screen.getByText('versionHistory:none')).toBeTruthy();
  });

  it('tells the host when the publish sub-view opens and closes', async () => {
    const onPublishOpenChange = vi.fn();
    renderPanel({ onPublishOpenChange });

    expect(onPublishOpenChange).toHaveBeenLastCalledWith(false, item);

    await openPublish();

    expect(onPublishOpenChange).toHaveBeenLastCalledWith(true, item);
  });

  it('reports the sub-view closed when the panel unmounts', async () => {
    const onPublishOpenChange = vi.fn();
    const { unmount } = renderPanel({ onPublishOpenChange });
    await openPublish();

    unmount();

    expect(onPublishOpenChange).toHaveBeenLastCalledWith(false, item);
  });
});
