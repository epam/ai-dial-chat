import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FolderDestinationRoot } from '../../../models/folder-destination';
import type { StandaloneSaveToFolderPanelProps } from '../../../models/save-to-folder-panel';
import { SaveVersionMode } from '../../../types/save-to-folder';
import { StandaloneSaveToFolderPanel } from '../StandaloneSaveToFolderPanel';

interface PanelStubProps {
  isOpen: boolean;
  labels: { title: string };
  item: { title: string; summary?: ReactNode };
  action: {
    label: string;
    busyLabel: string;
    isDisabled?: boolean;
    onClick: () => void;
  };
  isSubmitting?: boolean;
  submitError?: string;
  roots: unknown[];
  mainSections: ReactNode;
  getDisabledReason?: unknown;
  canCreateFolderIn?: unknown;
  onCreateFolder: (
    rootKey: string,
    parentPath: string[],
    name: string,
  ) => Promise<void>;
  onCreateFolderError?: (error: unknown) => void;
  onDestinationChange: (destination: unknown) => void;
  panelLabels?: Record<string, string | undefined>;
  renderFolderViewFooter?: (
    destination: { rootKey: string; path: string[] } | undefined,
  ) => ReactNode;
}

const panelProps = vi.fn();

/* The real panel and its tree live in the file-manager package; this lib owns only the mapping onto them. */
vi.mock('@epam/ai-dial-react-file-manager', () => ({
  FolderDestinationPanel: (props: PanelStubProps) => {
    panelProps(props);
    return (
      <div role="dialog" aria-label={props.labels.title}>
        <div role="group" aria-label="Summary">
          {props.item.summary ?? props.item.title}
        </div>
        {props.mainSections}
        {props.submitError && <p>{props.submitError}</p>}
        <button
          disabled={props.action.isDisabled}
          onClick={props.action.onClick}
        >
          {props.isSubmitting ? props.action.busyLabel : props.action.label}
        </button>
      </div>
    );
  },
}));

vi.mock('../../PublishAccessRules/PublishAccessRules', () => ({
  PublishAccessRules: (props: { folderName?: string }) => (
    <section aria-label="Access rules">{props.folderName}</section>
  ),
}));

const accessRules = {
  rules: [],
  onRulesChange: vi.fn(),
  sourceOptions: ['roles'],
};

const roots: FolderDestinationRoot[] = [
  { key: 'personal', label: 'Personal', items: [] },
  {
    key: 'organization',
    label: 'Organization',
    items: [],
    hasAccessRules: true,
  },
];

const renderPanel = (props: Partial<StandaloneSaveToFolderPanelProps> = {}) =>
  render(
    <StandaloneSaveToFolderPanel
      isOpen
      onClose={vi.fn()}
      onSubmit={vi.fn()}
      resource={{ title: 'Design Review Agent' }}
      roots={roots}
      destination={{ rootKey: 'personal', path: [] }}
      onDestinationChange={vi.fn()}
      onCreateFolder={vi.fn()}
      labels={{ title: 'Save QuickApp' }}
      {...props}
    />,
  );

const lastPanelProps = (): PanelStubProps => {
  const call = panelProps.mock.calls.at(-1);
  if (!call) throw new Error('The panel stub has not rendered');
  return call[0];
};

describe('StandaloneSaveToFolderPanel', () => {
  beforeEach(() => {
    panelProps.mockClear();
  });

  describe('access rules', () => {
    const renderFooter = (destination?: {
      rootKey: string;
      path: string[];
    }) => {
      const { renderFolderViewFooter: buildFooter } = lastPanelProps();
      if (!buildFooter) throw new Error('No folder view footer');
      return render(<>{buildFooter(destination)}</>);
    };

    it('shows access rules under the tree for a folder of a root that takes them', async () => {
      renderPanel({ accessRules });

      renderFooter({ rootKey: 'organization', path: ['EPAM'] });

      expect(
        (await screen.findByRole('region', { name: 'Access rules' }))
          .textContent,
      ).toBe('EPAM');
    });

    it('names the root when its top level is the pending destination', async () => {
      renderPanel({ accessRules });

      renderFooter({ rootKey: 'organization', path: [] });

      expect(
        (await screen.findByRole('region', { name: 'Access rules' }))
          .textContent,
      ).toBe('Organization');
    });

    it('shows no rules for a root that takes none', () => {
      renderPanel({ accessRules });

      renderFooter({ rootKey: 'personal', path: ['Drafts'] });

      expect(screen.queryByRole('region', { name: 'Access rules' })).toBeNull();
    });

    it('hides the access rules for a destination the host marks as taking none', () => {
      const isHiddenFor = vi.fn(
        (destination: { path: string[] }) => destination.path[0] === 'EPAM',
      );
      renderPanel({ accessRules: { ...accessRules, isHiddenFor } });

      renderFooter({ rootKey: 'organization', path: ['EPAM'] });

      expect(screen.queryByRole('region', { name: 'Access rules' })).toBeNull();
      expect(isHiddenFor).toHaveBeenCalledWith({
        rootKey: 'organization',
        path: ['EPAM'],
      });
    });

    it('gives the panel no folder view footer without access rules', () => {
      renderPanel();

      expect(lastPanelProps().renderFolderViewFooter).toBeUndefined();
    });
  });

  it('names the dialog by its title and shows the resource title when there is no entity type', () => {
    renderPanel();
    expect(screen.getByRole('dialog', { name: 'Save QuickApp' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Summary' }).textContent).toBe(
      'Design Review Agent',
    );
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });

  it('submits from the panel action and disables it when the host says so', async () => {
    const onSubmit = vi.fn();
    const { rerender } = renderPanel({ onSubmit });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledOnce();

    rerender(
      <StandaloneSaveToFolderPanel
        isOpen
        onClose={vi.fn()}
        onSubmit={onSubmit}
        isSubmitDisabled
        resource={{ title: 'Design Review Agent' }}
        roots={roots}
        destination={{ rootKey: 'personal', path: [] }}
        onDestinationChange={vi.fn()}
        onCreateFolder={vi.fn()}
      />,
    );
    expect(
      (screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('shows the saving label while submitting and forwards the submit error', () => {
    renderPanel({ isSubmitting: true, submitError: 'Could not save' });
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeTruthy();
    expect(screen.getByText('Could not save')).toBeTruthy();
  });

  it('forwards getDisabledReason to the panel', () => {
    const getDisabledReason = vi.fn();
    renderPanel({ getDisabledReason });
    expect(panelProps).toHaveBeenCalledWith(
      expect.objectContaining({ getDisabledReason }),
    );
  });

  it('forwards canCreateFolderIn to the panel', () => {
    const canCreateFolderIn = vi.fn(() => false);
    renderPanel({ canCreateFolderIn });
    expect(panelProps).toHaveBeenCalledWith(
      expect.objectContaining({ canCreateFolderIn }),
    );
  });

  it('renders the version choice, the destination note and the dependencies note in the main view', () => {
    renderPanel({
      destinationNote: 'Org note',
      dependenciesNote: 'Dependencies note',
      version: {
        versionMode: SaveVersionMode.Keep,
        onVersionModeChange: vi.fn(),
        currentVersion: '1.0.0',
        newVersion: '',
        onNewVersionChange: vi.fn(),
      },
    });
    expect(screen.getByText('Org note')).toBeTruthy();
    expect(screen.getByText('Dependencies note')).toBeTruthy();
    expect(screen.getByText('Keep version 1.0.0')).toBeTruthy();
  });

  it('sets the heading and note colors as CSS variables on the main view', () => {
    renderPanel({
      destinationNote: 'Org note',
      panelStyles: {
        colors: { headingText: 'rgb(1, 2, 3)', noteText: 'rgb(4, 5, 6)' },
      },
      version: {
        versionMode: SaveVersionMode.Keep,
        onVersionModeChange: vi.fn(),
        currentVersion: '1.0.0',
        newVersion: '',
        onNewVersionChange: vi.fn(),
      },
    });

    /* The CSS variables sit on an unlabeled wrapper, which has no role or text to query. */
    const mainView = screen
      .getByRole('heading', { name: 'Version' })
      // eslint-disable-next-line testing-library/no-node-access
      .closest<HTMLElement>('div');
    expect(mainView?.style.getPropertyValue('--stf-heading-text')).toBe(
      'rgb(1, 2, 3)',
    );
    expect(mainView?.style.getPropertyValue('--stf-note-text')).toBe(
      'rgb(4, 5, 6)',
    );
    expect(screen.getByText('Org note').className).toMatch(/note/);
  });

  it('forwards the folder-name notice and the other folder text to the panel', () => {
    renderPanel({
      panelLabels: {
        createFolderHiddenNameWarning: 'A leading dot hides the folder',
        retryLabel: 'Again',
      },
    });
    expect(lastPanelProps().panelLabels).toEqual(
      expect.objectContaining({
        createFolderHiddenNameWarning: 'A leading dot hides the folder',
        retryLabel: 'Again',
      }),
    );
    expect(lastPanelProps().panelLabels).not.toHaveProperty(
      'createFolderFailedMessage',
    );
  });

  describe('folder creation failure', () => {
    const defaultMessage = 'Failed to create the folder. Please try again.';

    it('announces the default message and tells the host', () => {
      const onCreateFolderError = vi.fn();
      renderPanel({ onCreateFolderError });
      const error = new Error('boom');

      act(() => lastPanelProps().onCreateFolderError?.(error));

      expect(screen.getByText(defaultMessage)).toBeTruthy();
      expect(onCreateFolderError).toHaveBeenCalledWith(error);
    });

    it('announces the translated message', () => {
      renderPanel({
        panelLabels: { createFolderFailedMessage: 'Ordner fehlgeschlagen' },
      });
      act(() => lastPanelProps().onCreateFolderError?.(new Error('boom')));
      expect(screen.getByText('Ordner fehlgeschlagen')).toBeTruthy();
    });

    it('keeps the save error ahead of the folder error', () => {
      renderPanel({ submitError: 'Could not save' });
      act(() => lastPanelProps().onCreateFolderError?.(new Error('boom')));
      expect(screen.getByText('Could not save')).toBeTruthy();
      expect(screen.queryByText(defaultMessage)).toBeNull();
    });

    it('clears the message on the next creation attempt and on the next pick', async () => {
      const onCreateFolder = vi.fn().mockResolvedValue(undefined);
      const onDestinationChange = vi.fn();
      renderPanel({ onCreateFolder, onDestinationChange });

      act(() => lastPanelProps().onCreateFolderError?.(new Error('boom')));
      await act(async () => {
        await lastPanelProps().onCreateFolder('personal', [], 'new');
      });
      expect(onCreateFolder).toHaveBeenCalledWith('personal', [], 'new');
      expect(screen.queryByText(defaultMessage)).toBeNull();

      act(() => lastPanelProps().onCreateFolderError?.(new Error('boom')));
      const next = { rootKey: 'personal', path: ['a'] };
      act(() => lastPanelProps().onDestinationChange(next));
      expect(onDestinationChange).toHaveBeenCalledWith(next);
      expect(screen.queryByText(defaultMessage)).toBeNull();
    });
  });
});

describe('StandaloneSaveToFolderPanel — locked in-place mode', () => {
  beforeEach(() => {
    panelProps.mockClear();
  });

  const unitRoots: FolderDestinationRoot[] = [
    { key: 'personal', label: 'Personal', items: [] },
    { key: 'organization', label: 'Organization', items: [] },
  ];
  const renderLocked = (
    props: Partial<StandaloneSaveToFolderPanelProps> = {},
  ) =>
    renderPanel({
      isLockedInPlace: true,
      roots: unitRoots,
      destination: { rootKey: 'organization', path: ['Delivery', 'Teams'] },
      resource: { title: 'Summarize', version: '1.0.0' },
      version: {
        versionMode: SaveVersionMode.Keep,
        onVersionModeChange: vi.fn(),
        currentVersion: '1.0.0',
        newVersion: '',
        onNewVersionChange: vi.fn(),
      },
      dependencies: [
        { id: 'p', name: 'Dep', type: 'prompt', location: '' } as never,
      ],
      dependenciesNote: 'Dependencies note',
      destinationNote: 'Destination note',
      accessRules,
      versionHistory: { versions: [] } as never,
      ...props,
    });

  it('shows the entity own folder with its root and no way to change it', () => {
    renderLocked();

    const destination = screen.getByRole('group', {
      name: 'Destination folder',
    });
    expect(destination.textContent).toBe('Organization / Delivery / Teams');
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
  });

  it('renders no version, dependencies, history, notes, rules or tabs', () => {
    renderLocked();

    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByText('Version')).toBeNull();
    expect(screen.queryByText('Dependencies note')).toBeNull();
    expect(screen.queryByText('Destination note')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Access rules' })).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(panelProps).not.toHaveBeenCalled();
  });

  it('keeps the dialog, entity summary, title and footer', () => {
    renderLocked({ labels: { title: 'Save prompt' } });

    expect(screen.getByRole('dialog', { name: 'Save prompt' })).toBeTruthy();
    expect(screen.getByText('Summarize')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });

  it('describes Save by a plain visible statement, not a live region', () => {
    renderLocked({
      panelLabels: { appliesAtOnceLabel: 'Applies at once to everyone.' },
    });

    const statement = screen.getByText('Applies at once to everyone.');
    expect(statement.getAttribute('role')).toBeNull();
    expect(statement.getAttribute('aria-live')).toBeNull();
    expect(
      screen
        .getByRole('button', { name: 'Save' })
        .getAttribute('aria-describedby'),
    ).toBe(statement.id);
  });

  it('has an English default for the statement', () => {
    renderLocked();

    expect(
      screen.getByText('The change applies at once to everyone who uses this.'),
    ).toBeTruthy();
  });

  it('calls onSubmit when Save is pressed and onClose when Cancel is pressed', async () => {
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    renderLocked({ onSubmit, onClose });

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('disables Save while the host says so', () => {
    renderLocked({ isSubmitDisabled: true });

    expect(
      (screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('shows the saving state and disables every control while saving', () => {
    renderLocked({ isSubmitting: true });

    expect(
      (screen.getByRole('button', { name: 'Saving…' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Close' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('announces a failure assertively through a region that was already mounted', () => {
    const { rerender } = renderLocked();
    const region = screen.getByRole('alert');
    expect(region.textContent).toBe('');

    rerender(
      <StandaloneSaveToFolderPanel
        isOpen
        isLockedInPlace
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        resource={{ title: 'Summarize', version: '1.0.0' }}
        roots={unitRoots}
        destination={{ rootKey: 'organization', path: ['Delivery', 'Teams'] }}
        onDestinationChange={vi.fn()}
        onCreateFolder={vi.fn()}
        submitError="Forbidden"
      />,
    );

    expect(screen.getByRole('alert')).toBe(region);
    expect(region.textContent).toBe('Forbidden');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('keeps the regular mode untouched when the prop is off', () => {
    renderPanel();

    expect(panelProps).toHaveBeenCalled();
  });
});
