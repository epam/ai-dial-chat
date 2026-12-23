import { DialFileManagerTabs } from '@epam/ai-dial-react-file-manager';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileManagerController } from '../../file-manager-controller';
import {
  DialFileManagerActionProfile,
  DialFileManagerVariant,
} from '../../file-manager-variant';
import type { DialFileManagerShellLabels } from '../../labels';
import { DialFileManagerShell } from '../DialFileManagerShell';

/* The grid itself is out of scope here; only the shell's own states are asserted. */
vi.mock('@epam/ai-dial-react-file-manager', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-react-file-manager')>();
  return { ...actual, DialFileManager: () => null };
});

/*
 * Every label the cases do not assert resolves to a stub that works both as a
 * formatter (`getUploadQueueTitle(...)`) and a per-tab map.
 */
const stubLabel = new Proxy(() => '', { get: () => '' });
const labels = new Proxy(
  {
    errorMessage: 'Could not load files.',
    retryLabel: 'Retry',
    deletingLabel: 'Deleting files',
  },
  {
    get: (target, key) =>
      key in target ? target[key as keyof typeof target] : stubLabel,
  },
) as unknown as DialFileManagerShellLabels;

const makeController = (
  overrides: Partial<FileManagerController> = {},
): FileManagerController =>
  ({
    items: [],
    isLoading: false,
    error: null,
    path: '/My files',
    retry: vi.fn(),
    expandedPaths: new Set<string>(),
    loadedPaths: new Set<string>(),
    folderPopupLoadingPaths: new Set<string>(),
    sharedByMePaths: new Set<string>(),
    visibleColumns: [],
    actionLabels: {},
    dateOptions: {},
    ...overrides,
  }) as unknown as FileManagerController;

const shell = (controller: FileManagerController) => (
  <DialFileManagerShell
    controller={controller}
    labels={labels}
    activeTab={DialFileManagerTabs.MyFiles}
    tabs={[] as never}
    onTabChange={vi.fn()}
    selectedPaths={new Set()}
    onSelectedPathsChange={vi.fn()}
    variant={DialFileManagerVariant.Attach}
    actionProfile={DialFileManagerActionProfile.Attach}
  />
);

describe('DialFileManagerShell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('load error', () => {
    it('announces the load error assertively through role="alert"', () => {
      render(shell(makeController({ error: 'boom' })));

      expect(screen.getByRole('alert').textContent).toContain(
        'Could not load files.',
      );
    });

    it('calls retry when Retry is clicked', async () => {
      const retry = vi.fn();
      render(shell(makeController({ error: 'boom', retry })));

      await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

      expect(retry).toHaveBeenCalledOnce();
    });
  });

  describe('operation overlay', () => {
    it('keeps the overlay status region mounted and fills it when an operation starts', () => {
      const { rerender } = render(shell(makeController({ isDeleting: false })));
      const status = screen
        .getAllByRole('status')
        .find((element) => element.getAttribute('aria-live') === 'polite');
      expect(status?.textContent).toBe('');

      rerender(shell(makeController({ isDeleting: true })));

      expect(status?.textContent).toBe('Deleting files');
    });
  });
});
