import { DialFileManagerTabs } from '@epam/ai-dial-react-file-manager';
import type { FilterChipItem } from '@epam/ai-dial-ui-kit';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useDialFileManagerTabConfig } from '../useDialFileManagerTabConfig';

const ALL_TABS: FilterChipItem<DialFileManagerTabs>[] = [
  { value: DialFileManagerTabs.MyFiles, label: 'My files' },
  { value: DialFileManagerTabs.Shared, label: 'Shared' },
  { value: DialFileManagerTabs.Organization, label: 'Organization' },
];

const TABS_WITH_ALL: FilterChipItem<DialFileManagerTabs>[] = [
  { value: DialFileManagerTabs.All, label: 'All' },
  ...ALL_TABS,
];

describe('useDialFileManagerTabConfig', () => {
  it('preserves the default 3-tab set and never fires the reset', () => {
    const onTabChange = vi.fn();

    const { result } = renderHook(() =>
      useDialFileManagerTabConfig(
        DialFileManagerTabs.MyFiles,
        onTabChange,
        ALL_TABS,
        ['my_files', 'shared', 'organization'],
      ),
    );

    expect(result.current.tabs?.map((tab) => tab.value)).toEqual([
      'my_files',
      'shared',
      'organization',
    ]);
    expect(onTabChange).not.toHaveBeenCalled();
  });

  /*
   * The configured list decides which tabs show, never their order: a list
   * published in Config Studio in any order keeps the fixed tab order.
   */
  it('keeps the fixed tab order whatever order the config lists', () => {
    const onTabChange = vi.fn();

    const { result } = renderHook(() =>
      useDialFileManagerTabConfig(
        DialFileManagerTabs.All,
        onTabChange,
        TABS_WITH_ALL,
        ['organization', 'shared', 'my_files', 'all'],
      ),
    );

    expect(result.current.tabs?.map((tab) => tab.value)).toEqual([
      'all',
      'my_files',
      'shared',
      'organization',
    ]);
    expect(onTabChange).not.toHaveBeenCalled();
  });

  it('hides a tab excluded by a narrowed config', () => {
    const onTabChange = vi.fn();

    const { result } = renderHook(() =>
      useDialFileManagerTabConfig(
        DialFileManagerTabs.MyFiles,
        onTabChange,
        ALL_TABS,
        ['my_files', 'organization'],
      ),
    );

    expect(result.current.tabs?.map((tab) => tab.value)).toEqual([
      'my_files',
      'organization',
    ]);
    expect(onTabChange).not.toHaveBeenCalled();
  });

  it('resets the active tab on mount when my_files is excluded', () => {
    const onTabChange = vi.fn();

    renderHook(() =>
      useDialFileManagerTabConfig(
        DialFileManagerTabs.MyFiles,
        onTabChange,
        ALL_TABS,
        ['shared', 'organization'],
      ),
    );

    expect(onTabChange).toHaveBeenCalledWith(DialFileManagerTabs.Shared);
  });

  it('resets the active tab when config arrives after mount with a narrower set', () => {
    const onTabChange = vi.fn();

    const { rerender } = renderHook(
      ({ fileManagerTabs }: { fileManagerTabs: string[] | undefined }) =>
        useDialFileManagerTabConfig(
          DialFileManagerTabs.Shared,
          onTabChange,
          ALL_TABS,
          fileManagerTabs,
        ),
      {
        initialProps: {
          fileManagerTabs: ['my_files', 'shared', 'organization'],
        },
      },
    );

    expect(onTabChange).not.toHaveBeenCalled();

    rerender({ fileManagerTabs: ['my_files', 'organization'] });

    expect(onTabChange).toHaveBeenCalledWith(DialFileManagerTabs.MyFiles);
  });

  it('ignores unrecognized ids from config when intersected against allTabs', () => {
    const onTabChange = vi.fn();

    const { result } = renderHook(() =>
      useDialFileManagerTabConfig(
        DialFileManagerTabs.MyFiles,
        onTabChange,
        ALL_TABS,
        ['my_files', 'review', 'bogus'],
      ),
    );

    expect(result.current.tabs?.map((tab) => tab.value)).toEqual(['my_files']);
    expect(onTabChange).not.toHaveBeenCalled();
  });

  it('treats an undefined fileManagerTabs as unrestricted and never resets', () => {
    const onTabChange = vi.fn();

    const { result } = renderHook(() =>
      useDialFileManagerTabConfig(
        DialFileManagerTabs.Shared,
        onTabChange,
        ALL_TABS,
        undefined,
      ),
    );

    expect(result.current.tabs?.map((tab) => tab.value)).toEqual([
      'my_files',
      'shared',
      'organization',
    ]);
    expect(onTabChange).not.toHaveBeenCalled();
  });

  describe('All tab', () => {
    it('renders All first with the default four-tab config', () => {
      const onTabChange = vi.fn();

      const { result } = renderHook(() =>
        useDialFileManagerTabConfig(
          DialFileManagerTabs.All,
          onTabChange,
          TABS_WITH_ALL,
          ['all', 'my_files', 'shared', 'organization'],
        ),
      );

      expect(result.current.tabs?.map((tab) => tab.value)).toEqual([
        'all',
        'my_files',
        'shared',
        'organization',
      ]);
      expect(onTabChange).not.toHaveBeenCalled();
    });

    it('omits All when the config does not list it', () => {
      const onTabChange = vi.fn();

      const { result } = renderHook(() =>
        useDialFileManagerTabConfig(
          DialFileManagerTabs.MyFiles,
          onTabChange,
          TABS_WITH_ALL,
          ['my_files', 'shared', 'organization'],
        ),
      );

      expect(result.current.tabs?.map((tab) => tab.value)).toEqual([
        'my_files',
        'shared',
        'organization',
      ]);
    });

    it('hides All and corrects to the only source tab when one source is enabled', () => {
      const onTabChange = vi.fn();

      const { result } = renderHook(() =>
        useDialFileManagerTabConfig(
          DialFileManagerTabs.All,
          onTabChange,
          TABS_WITH_ALL,
          ['all', 'organization'],
        ),
      );

      expect(result.current.tabs?.map((tab) => tab.value)).toEqual([
        'organization',
      ]);
      expect(onTabChange).toHaveBeenCalledWith(
        DialFileManagerTabs.Organization,
      );
    });

    it('keeps All while two sources stay enabled and corrects once only one remains', () => {
      const onTabChange = vi.fn();

      const { rerender } = renderHook(
        ({ fileManagerTabs }: { fileManagerTabs: string[] }) =>
          useDialFileManagerTabConfig(
            DialFileManagerTabs.All,
            onTabChange,
            TABS_WITH_ALL,
            fileManagerTabs,
          ),
        {
          initialProps: {
            fileManagerTabs: ['all', 'my_files', 'shared', 'organization'],
          },
        },
      );

      rerender({ fileManagerTabs: ['all', 'my_files', 'organization'] });
      expect(onTabChange).not.toHaveBeenCalled();

      rerender({ fileManagerTabs: ['all', 'my_files'] });
      expect(onTabChange).toHaveBeenCalledWith(DialFileManagerTabs.MyFiles);
    });

    it('falls back to All first when the active tab is excluded', () => {
      const onTabChange = vi.fn();

      renderHook(() =>
        useDialFileManagerTabConfig(
          DialFileManagerTabs.Organization,
          onTabChange,
          TABS_WITH_ALL,
          ['all', 'my_files', 'shared'],
        ),
      );

      expect(onTabChange).toHaveBeenCalledWith(DialFileManagerTabs.All);
    });
  });
});
