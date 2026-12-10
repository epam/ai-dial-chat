import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import {
  PublishDependency,
  PublishDependencyType,
} from '@epam/ai-dial-publish-panel';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogItem } from '../../../models/catalog-item';
import {
  CredentialStatus,
  ToolsetAuthenticationType,
} from '../../../types/toolset-auth';
import { DetailsPanel } from '../DetailsPanel';
import {
  credentialsToggle,
  folderItems,
  item,
  makeItem,
  openPublish,
  renderPanel,
  selectSharedFolder,
  toolsetWithCredentials,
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

describe('DetailsPanel — republishing an existing version', () => {
  it('tells the publish panel and footer that an existing version cannot be replaced', async () => {
    renderPanel({ item: makeItem({ type: CatalogEntityType.Toolset }) });
    await openPublish();

    expect(screen.getByText('panelAllowReplace:false')).toBeTruthy();
    expect(screen.getByText('footerAllowReplace:false')).toBeTruthy();
  });
});

describe('DetailsPanel — a taken published path', () => {
  const selectFolder = async () => {
    await openPublish();
    await selectSharedFolder();
  };

  it('asks the host about the selected folder and shows the answer on the publish panel', async () => {
    const onCheckTargetExists = vi.fn().mockResolvedValue(true);
    const target = makeItem({ type: CatalogEntityType.Toolset });
    renderPanel({ item: target, onCheckTargetExists });

    await selectFolder();

    expect(await screen.findByText('targetTaken:true')).toBeTruthy();
    expect(onCheckTargetExists).toHaveBeenCalledWith(target, ['Shared']);
  });

  it('shows no taken target when the host does not check', async () => {
    renderPanel({ item: makeItem({ type: CatalogEntityType.Toolset }) });

    await selectFolder();

    expect(screen.getByText('targetTaken:false')).toBeTruthy();
    expect(screen.getByText('targetChecking:false')).toBeTruthy();
  });

  it('marks the target taken instead of failing when the publish is rejected as a taken path', async () => {
    class TakenError extends Error {}
    const onPublishError = vi.fn();
    renderPanel({
      item: makeItem({ type: CatalogEntityType.Toolset }),
      onPublish: vi.fn().mockRejectedValue(new TakenError()),
      isTargetTakenError: (error) => error instanceof TakenError,
      onPublishError,
    });
    await selectFolder();

    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(await screen.findByText('targetTaken:true')).toBeTruthy();
    expect(onPublishError).toHaveBeenCalledTimes(1);
  });
});

describe('DetailsPanel — direct publish', () => {
  const dependency = (name: string): PublishDependency => ({
    id: `toolsets/b/${name}`,
    name,
    type: PublishDependencyType.Toolset,
    location: '',
  });
  const selectFolder = async () => {
    await openPublish();
    await selectSharedFolder();
  };

  it('writes directly, with no request, when the host allows it for the folder', async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    const onPublishDirectly = vi.fn().mockResolvedValue(undefined);
    const onPublishSuccess = vi.fn();
    const canPublishDirectlyTo = vi.fn().mockReturnValue(true);
    renderPanel({
      onPublish,
      onPublishDirectly,
      onPublishSuccess,
      canPublishDirectlyTo,
    });

    await selectFolder();
    expect(screen.getByText('direct:true')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onPublishDirectly).toHaveBeenCalledWith(item, ['Shared']);
    expect(onPublish).not.toHaveBeenCalled();
    expect(onPublishSuccess).toHaveBeenCalledWith(item, ['Shared'], true);
    expect(canPublishDirectlyTo).toHaveBeenCalledWith(item, ['Shared'], []);
  });

  it('passes the direct-write note only for an item that would offer the credentials opt-in', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.OAuth,
        globalStatus: CredentialStatus.SignedIn,
      }),
      publishLabels: { directWriteNote: 'No credentials are shared.' },
    });

    await openPublish();

    expect(
      screen.getByText('directNote:No credentials are shared.'),
    ).toBeTruthy();
  });

  it('withholds the direct-write note from an item with no credentials to share', async () => {
    renderPanel({
      publishLabels: { directWriteNote: 'No credentials are shared.' },
    });

    await openPublish();

    expect(screen.getByText('directNote:none')).toBeTruthy();
  });

  it('files a request when the host refuses the folder', async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    const onPublishDirectly = vi.fn();
    renderPanel({
      onPublish,
      onPublishDirectly,
      canPublishDirectlyTo: () => false,
    });

    await selectFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(screen.queryByText('direct:true')).toBeNull();
    expect(onPublish).toHaveBeenCalledOnce();
    expect(onPublishDirectly).not.toHaveBeenCalled();
  });

  it('changes nothing when the direct props are omitted', async () => {
    renderPanel();

    await selectFolder();

    expect(screen.getByText('direct:false')).toBeTruthy();
  });

  it('waits for the dependency list before offering the direct path and hands it to the host', async () => {
    let resolveList: (list: PublishDependency[]) => void = () => undefined;
    const getPublishDependencies = vi.fn(
      () =>
        new Promise<PublishDependency[]>((resolve) => {
          resolveList = resolve;
        }),
    );
    const canPublishDirectlyTo = vi.fn().mockReturnValue(true);
    renderPanel({
      getPublishDependencies,
      canPublishDirectlyTo,
      onPublishDirectly: vi.fn(),
    });

    await selectFolder();
    expect(screen.getByText('direct:false')).toBeTruthy();
    expect(canPublishDirectlyTo).not.toHaveBeenCalled();

    await act(async () => resolveList([dependency('Tools')]));

    expect(await screen.findByText('direct:true')).toBeTruthy();
    expect(canPublishDirectlyTo).toHaveBeenCalledWith(
      item,
      ['Shared'],
      [dependency('Tools')],
    );
  });

  it('settles on the direct path when the dependency lookup fails', async () => {
    renderPanel({
      getPublishDependencies: vi.fn().mockRejectedValue(new Error('offline')),
      canPublishDirectlyTo: () => true,
      onPublishDirectly: vi.fn(),
    });

    await selectFolder();

    expect(await screen.findByText('direct:true')).toBeTruthy();
  });

  it('shows the host note when a request is filed instead, and not for a direct folder', async () => {
    const getPublishDirectUnavailableNote = vi
      .fn()
      .mockReturnValue('Toolsets are missing; a request is sent.');
    renderPanel({
      canPublishDirectlyTo: () => false,
      onPublishDirectly: vi.fn(),
      getPublishDirectUnavailableNote,
    });

    await selectFolder();

    expect(
      await screen.findByText('note:Toolsets are missing; a request is sent.'),
    ).toBeTruthy();
  });

  it('shows no note while the folder is a direct destination', async () => {
    renderPanel({
      canPublishDirectlyTo: () => true,
      onPublishDirectly: vi.fn(),
      getPublishDirectUnavailableNote: () => 'never shown',
    });

    await selectFolder();

    expect(screen.queryByText(/^note:/)).toBeNull();
  });
});

describe('DetailsPanel — private dependencies', () => {
  const dependency = (name: string): PublishDependency => ({
    id: `prompts/b/${name}`,
    name,
    type: PublishDependencyType.Prompt,
    location: '',
  });

  it('passes the resolved dependencies to the publish panel when Publish opens', async () => {
    const getPublishDependencies = vi
      .fn()
      .mockResolvedValue([dependency('Greeting')]);
    renderPanel({ getPublishDependencies });

    await openPublish();

    expect(await screen.findByText('dependencies:Greeting')).toBeTruthy();
    expect(getPublishDependencies).toHaveBeenCalledWith(item);
  });

  it('asks the host for a blocked reason with the settled dependencies and hands it to the panel', async () => {
    const getPublishBlockedReason = vi.fn().mockReturnValue({
      title: 'Personal skills',
      message: 'Publish them first.',
    });
    renderPanel({
      getPublishDependencies: vi.fn().mockResolvedValue([dependency('Skill')]),
      getPublishBlockedReason,
    });

    await openPublish();

    expect(
      await screen.findByText('blocked:Personal skills|Publish them first.'),
    ).toBeTruthy();
    expect(getPublishBlockedReason).toHaveBeenCalledWith(item, [
      dependency('Skill'),
    ]);
    expect(getPublishBlockedReason).not.toHaveBeenCalledWith(item, undefined);
  });

  it('hands the panel no blocked reason when the host returns none', async () => {
    renderPanel({
      getPublishDependencies: vi.fn().mockResolvedValue([dependency('Skill')]),
      getPublishBlockedReason: () => undefined,
    });

    await openPublish();

    expect(await screen.findByText('dependencies:Skill')).toBeTruthy();
    expect(screen.queryByText(/^blocked:/)).toBeNull();
  });

  describe('while the dependency lookup is pending', () => {
    const deferredLookup = () => {
      let resolve: (list: PublishDependency[]) => void = () => {
        /* replaced synchronously by the promise executor below */
      };
      const getPublishDependencies = vi.fn(
        () =>
          new Promise<PublishDependency[]>((done) => {
            resolve = done;
          }),
      );
      return {
        getPublishDependencies,
        resolve: (list: PublishDependency[]) => resolve(list),
      };
    };

    it('keeps Publish disabled for a selected folder until the host has judged the dependencies', async () => {
      const { getPublishDependencies, resolve } = deferredLookup();
      renderPanel({
        getPublishDependencies,
        getPublishBlockedReason: () => undefined,
      });

      await openPublish();
      await selectSharedFolder();

      expect(screen.getByText('submitDisabled:true')).toBeTruthy();
      expect(screen.getByText('targetChecking:true')).toBeTruthy();

      await act(async () => resolve([dependency('Greeting')]));

      expect(screen.getByText('submitDisabled:false')).toBeTruthy();
      expect(screen.getByText('targetChecking:false')).toBeTruthy();
    });

    it('does not submit while the check is pending', async () => {
      const { getPublishDependencies } = deferredLookup();
      const onPublish = vi.fn().mockResolvedValue(undefined);
      renderPanel({
        getPublishDependencies,
        getPublishBlockedReason: () => undefined,
        onPublish,
      });

      await openPublish();
      await selectSharedFolder();
      await userEvent.click(screen.getByText('Submit'));

      expect(onPublish).not.toHaveBeenCalled();
    });

    it('keeps Publish disabled once the host blocks the settled list', async () => {
      const { getPublishDependencies, resolve } = deferredLookup();
      renderPanel({
        getPublishDependencies,
        getPublishBlockedReason: () => ({
          title: 'Blocked',
          message: 'Fix it.',
        }),
      });

      await openPublish();
      await selectSharedFolder();
      await act(async () => resolve([dependency('Skill')]));

      expect(screen.getByText('submitDisabled:true')).toBeTruthy();
      expect(screen.getByText('blocked:Blocked|Fix it.')).toBeTruthy();
    });

    it('does not wait for a lookup when the host has no check to make', async () => {
      const { getPublishDependencies } = deferredLookup();
      renderPanel({ getPublishDependencies });

      await openPublish();
      await selectSharedFolder();

      expect(screen.getByText('submitDisabled:false')).toBeTruthy();
      expect(screen.getByText('targetChecking:false')).toBeTruthy();
    });
  });

  it('does not look dependencies up before Publish opens', () => {
    const getPublishDependencies = vi.fn().mockResolvedValue([]);
    renderPanel({ getPublishDependencies });

    expect(getPublishDependencies).not.toHaveBeenCalled();
  });

  it('shows an empty list and no error when the lookup rejects', async () => {
    const getPublishDependencies = vi
      .fn()
      .mockRejectedValue(new Error('offline'));
    renderPanel({ getPublishDependencies });

    await openPublish();

    await waitFor(() => expect(getPublishDependencies).toHaveBeenCalledOnce());
    expect(screen.getByText('dependencies:')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('hands the panel no list when the host supplies no lookup', async () => {
    renderPanel();

    await openPublish();

    expect(screen.getByText('dependencies:none')).toBeTruthy();
  });

  it("never shows one item's list for another item", async () => {
    let resolveFirst: (list: PublishDependency[]) => void = () => {
      /* replaced synchronously by the promise executor below */
    };
    const getPublishDependencies = vi.fn(
      (requested: CatalogItem): Promise<PublishDependency[]> =>
        requested.id === item.id
          ? new Promise<PublishDependency[]>((resolve) => {
              resolveFirst = resolve;
            })
          : Promise.resolve([dependency('Other')]),
    );
    const { rerender } = renderPanel({ getPublishDependencies });
    await openPublish();

    rerender(
      <DetailsPanel
        item={makeItem({ id: '2', name: 'Second' })}
        isOpen
        onClose={vi.fn()}
        publishFolderItems={folderItems}
        onPublish={vi.fn().mockResolvedValue(undefined)}
        getPublishDependencies={getPublishDependencies}
      />,
    );
    await openPublish();
    expect(await screen.findByText('dependencies:Other')).toBeTruthy();
    await act(async () => resolveFirst([dependency('Stale')]));

    expect(screen.getByText('dependencies:Other')).toBeTruthy();
    expect(screen.queryByText('dependencies:Stale')).toBeNull();
  });
});

describe('DetailsPanel — publish credentials opt-in', () => {
  it('offers the option for an OAuth toolset whose publisher is signed in globally', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.OAuth,
        globalStatus: CredentialStatus.SignedIn,
      }),
    });
    await openPublish();

    expect(credentialsToggle()).toBeTruthy();
  });

  /* A shared team API key is the common internal case. */
  it('offers the option for an API-key toolset signed in at the global level', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.ApiKey,
        globalStatus: CredentialStatus.SignedIn,
      }),
    });
    await openPublish();

    expect(credentialsToggle()).toBeTruthy();
  });

  /* Core copies only the global credential, so a personal one has nothing to pass on. */
  it('offers no option for a toolset signed in at the user level only', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.ApiKey,
        userStatus: CredentialStatus.SignedIn,
        globalStatus: CredentialStatus.SignedOut,
      }),
    });
    await openPublish();

    expect(credentialsToggle()).toBeNull();
  });

  it('offers no option for a toolset that needs no login', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.None,
        globalStatus: CredentialStatus.SignedIn,
      }),
    });
    await openPublish();

    expect(credentialsToggle()).toBeNull();
  });

  /* Access the publisher does not hold cannot be passed on. */
  it('offers no option for a toolset the publisher is signed out of', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.OAuth,
        userStatus: CredentialStatus.SignedOut,
        globalStatus: CredentialStatus.SignedOut,
      }),
    });
    await openPublish();

    expect(credentialsToggle()).toBeNull();
  });

  it('offers no option for a toolset with no credentials at all', async () => {
    renderPanel({ item: makeItem({ type: CatalogEntityType.Toolset }) });
    await openPublish();

    expect(credentialsToggle()).toBeNull();
  });

  it('offers no option for a non-toolset entity', async () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Agent,
        credentials: {
          authenticationType: ToolsetAuthenticationType.OAuth,
          globalStatus: CredentialStatus.SignedIn,
        },
      }),
    });
    await openPublish();

    expect(credentialsToggle()).toBeNull();
  });

  /* No role gate: the person holding a shared team account is rarely an admin. */
  it('offers the option to a non-administrator', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.ApiKey,
        globalStatus: CredentialStatus.SignedIn,
        isManageableByAdmin: false,
      }),
    });
    await openPublish();

    expect(credentialsToggle()).toBeTruthy();
  });

  it('sends the selected value to onPublish', async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    const eligibleItem = toolsetWithCredentials({
      authenticationType: ToolsetAuthenticationType.OAuth,
      globalStatus: CredentialStatus.SignedIn,
    });
    renderPanel({ item: eligibleItem, onPublish });
    await openPublish();

    await selectSharedFolder();
    await userEvent.click(credentialsToggle() as HTMLElement);
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onPublish).toHaveBeenCalledWith(
      eligibleItem,
      ['Shared'],
      '',
      true,
      undefined,
    );
  });

  /* [#5074](https://github.com/epam/ai-dial-chat/issues/5074): the option survived a publish and the next open started ticked. */
  it('clears the option when the panel is reopened after a publish', async () => {
    const eligibleItem = toolsetWithCredentials({
      authenticationType: ToolsetAuthenticationType.OAuth,
      globalStatus: CredentialStatus.SignedIn,
    });
    renderPanel({
      item: eligibleItem,
      onPublish: vi.fn().mockResolvedValue(undefined),
    });
    await openPublish();

    await selectSharedFolder();
    await userEvent.click(credentialsToggle() as HTMLElement);
    expect(
      screen.getByRole('button', { name: 'Toggle credentials:true' }),
    ).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await openPublish();

    expect(
      screen.getByRole('button', { name: 'Toggle credentials:false' }),
    ).toBeTruthy();
  });

  it('clears the option when the panel is reopened after cancelling', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.OAuth,
        globalStatus: CredentialStatus.SignedIn,
      }),
    });
    await openPublish();

    await userEvent.click(credentialsToggle() as HTMLElement);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await openPublish();

    expect(
      screen.getByRole('button', { name: 'Toggle credentials:false' }),
    ).toBeTruthy();
  });
});
