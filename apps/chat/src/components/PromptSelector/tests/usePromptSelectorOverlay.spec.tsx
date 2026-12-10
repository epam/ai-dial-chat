import type { PromptResponseDto } from '@epam/ai-dial-chat-api-client';
import { SKELETON_DELAY_MS } from '@epam/ai-dial-ui-kit';
import { act, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PromptSelectorI18nKeys } from '../../../constants/translation-keys';
import { useFavoriteApplications } from '../../../context/FavoriteApplicationsContext';
import { usePrompts } from '../../../context/PromptsContext';
import { useUiFeature } from '../../../hooks/useUiFeature';
import {
  usePromptSelectorOverlay,
  type PendingParametersPrompt,
} from '../usePromptSelectorOverlay';

vi.mock('../../../context/PromptsContext', () => ({
  usePrompts: vi.fn(),
}));

vi.mock('../../../context/FavoriteApplicationsContext', () => ({
  useFavoriteApplications: vi.fn(),
}));

vi.mock('../../../hooks/useUiFeature', () => ({
  useUiFeature: vi.fn(),
}));

const PROMPT: PromptResponseDto = {
  id: 'summarize',
  name: 'Summarizer',
  content: 'Rewrite {{text}}',
  folderId: '',
  createdAt: 0,
  updatedAt: 0,
};

const mockUsePrompts = vi.mocked(usePrompts);
const mockUseFavoriteApplications = vi.mocked(useFavoriteApplications);
const mockUseUiFeature = vi.mocked(useUiFeature);

const setupContexts = ({
  isPromptsLoading = false,
  isFavoritesLoading = false,
} = {}) => {
  mockUsePrompts.mockReturnValue({
    prompts: [PROMPT],
    folders: [],
    sharedWithMe: [],
    publicPrompts: [],
    publicFolders: [],
    isLoading: isPromptsLoading,
    error: null,
    refetchPrompts: vi.fn(),
    refetchPublicPrompts: vi.fn(),
  });
  mockUseFavoriteApplications.mockReturnValue({
    favoriteIds: new Set(),
    isLoading: isFavoritesLoading,
    toggleFavorite: vi.fn(),
  });
};

/* Exercises the adapter's returned pieces the way ConversationView/ConversationRoute do. */
const Harness = ({
  directPrompt,
  isOverlayShown = false,
}: {
  directPrompt?: PendingParametersPrompt;
  /** Renders the favorites overlay, as the open Add-menu Prompts entry does. */
  isOverlayShown?: boolean;
}) => {
  const [opened, setOpened] = useState(false);
  const {
    renderOverlay,
    promptCatalogModal,
    parametersPopup,
    openParametersPopup,
  } = usePromptSelectorOverlay({ onInsertText: vi.fn() });

  return (
    <div>
      {renderOverlay ? <span>menu enabled</span> : <span>menu disabled</span>}
      {isOverlayShown && renderOverlay?.(vi.fn())}
      {promptCatalogModal}
      {parametersPopup}
      {directPrompt && (
        <button
          type="button"
          onClick={() => {
            openParametersPopup(directPrompt);
            setOpened(true);
          }}
        >
          Open direct
        </button>
      )}
      {opened && <span>direct-open invoked</span>}
    </div>
  );
};

describe('usePromptSelectorOverlay (host adapter)', () => {
  it('exposes no menu renderer or surfaces while OverlayFeature.Prompts is disabled', () => {
    setupContexts();
    mockUseUiFeature.mockReturnValue(false);

    render(<Harness />);

    expect(screen.getByText('menu disabled')).toBeTruthy();
  });

  it('enables the menu renderer once OverlayFeature.Prompts resolves true', () => {
    setupContexts();
    mockUseUiFeature.mockReturnValue(true);

    render(<Harness />);

    expect(screen.getByText('menu enabled')).toBeTruthy();
  });

  it('a no-op direct-open handler does not throw while disabled', async () => {
    setupContexts();
    mockUseUiFeature.mockReturnValue(false);

    render(<Harness directPrompt={PROMPT} />);

    await userEvent.click(screen.getByRole('button', { name: 'Open direct' }));

    expect(screen.queryByText('Summarizer')).toBeNull();
  });

  it('opens the parameters popup directly for a route-level Catalog entry, with no Back action', async () => {
    setupContexts();
    mockUseUiFeature.mockReturnValue(true);

    render(<Harness directPrompt={PROMPT} />);

    await userEvent.click(screen.getByRole('button', { name: 'Open direct' }));

    expect(await screen.findByText('Summarizer')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  describe('while prompts or favorites load', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it.each([
      { source: 'prompts', options: { isPromptsLoading: true } },
      { source: 'favorites', options: { isFavoritesLoading: true } },
    ])(
      'announces the translated loading label instead of the empty hint while $source load',
      ({ options }) => {
        vi.useFakeTimers();
        setupContexts(options);
        mockUseUiFeature.mockReturnValue(true);

        render(<Harness isOverlayShown />);
        act(() => {
          vi.advanceTimersByTime(SKELETON_DELAY_MS);
        });

        expect(screen.getByRole('status').textContent).toBe(
          PromptSelectorI18nKeys.Loading,
        );
        expect(screen.queryByText(PromptSelectorI18nKeys.EmptyHint)).toBeNull();
      },
    );

    it('shows the empty hint once both have loaded with no favorites', () => {
      setupContexts();
      mockUseUiFeature.mockReturnValue(true);

      render(<Harness isOverlayShown />);

      expect(screen.getByText(PromptSelectorI18nKeys.EmptyHint)).toBeTruthy();
    });
  });
});
