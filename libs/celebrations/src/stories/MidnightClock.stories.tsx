import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState, type FC } from 'react';
import { LottieScene } from '../components/LottieScene/LottieScene';
import { CelebrationProvider } from '../context/CelebrationContext';
import type {
  CelebrationAssetLoaders,
  CelebrationSceneDescriptor,
  CelebrationTextDirection,
} from '../models/celebration-pack';
import {
  CelebrationAnchor,
  CelebrationAnchorEdge,
  CelebrationAnchorFallback,
  CelebrationCapability,
  CelebrationColorScheme,
  CelebrationDirectionMode,
  CelebrationLayout,
  CelebrationPlacementTemplate,
} from '../types/celebration-pack';
import {
  CONVERSATION_INPUT_ANCHORS,
  ConversationInputHostPage,
} from './ConversationInputHostPage';
import desktop from './fixtures/external/midnight-clock/midnight-clock.desktop.lottie.json';
import mobile from './fixtures/external/midnight-clock/midnight-clock.mobile.lottie.json';
import poster from './fixtures/external/midnight-clock/midnight-clock.poster.svg';

const scene: CelebrationSceneDescriptor = {
  id: 'midnight-clock',
  labelId: 'midnightClockToastMessage',
  renderer: CelebrationCapability.LottieLightSvgV1,
  requiredCapabilities: [
    CelebrationCapability.LottieLightSvgV1,
    CelebrationCapability.ComposerAnchorV1,
    CelebrationCapability.InteractionButtonPropsV1,
    CelebrationCapability.StaticPosterV1,
  ],
  direction: CelebrationDirectionMode.None,
  placement: {
    template: CelebrationPlacementTemplate.ComposerAnchorV1,
    anchor: CelebrationAnchor.Composer,
    anchorRect: { x: 0, y: 320, width: 520, height: 72 },
    edge: CelebrationAnchorEdge.Top,
    scale: { min: 0.53, max: 0.9 },
    fallback: CelebrationAnchorFallback.StageAnchor,
  },
  timing: {
    playbackDurationMs: 17000,
    loadTimeoutMs: 2000,
    readyTimeoutMs: 250,
    maxLifetimeMs: 19250,
  },
  posterAssetId: 'midnight-clock-poster',
  posterDurationMs: 3000,
  variants: [
    {
      when: { layout: CelebrationLayout.Desktop },
      animationAssetId: 'midnight-clock-desktop',
    },
    {
      when: { layout: CelebrationLayout.Mobile },
      animationAssetId: 'midnight-clock-mobile',
    },
  ],
};

const assets: CelebrationAssetLoaders = {
  loadAnimationData: async (id, signal) => {
    signal.throwIfAborted();
    return id === 'midnight-clock-mobile' ? mobile : desktop;
  },
  resolveImageUrl: () => poster,
};

interface MidnightClockPlayerProps {
  dir: CelebrationTextDirection;
  isMobile: boolean;
  hasComposer: boolean;
}

const MidnightClockPlayer: FC<MidnightClockPlayerProps> = ({
  dir,
  isMobile,
  hasComposer,
}) => {
  const [run, setRun] = useState(0);
  const anchors = useMemo(
    () => ({
      ...CONVERSATION_INPUT_ANCHORS,
      composer: hasComposer ? CONVERSATION_INPUT_ANCHORS.composer : undefined,
    }),
    [hasComposer],
  );

  return (
    <CelebrationProvider
      events={{}}
      activeEventId={null}
      anchors={anchors}
      isMobile={isMobile}
    >
      <div dir={dir}>
        <ConversationInputHostPage
          isMobile={isMobile}
          draft="My draft stays here"
        >
          <button
            type="button"
            className="absolute inset-s-4 top-4 min-h-11 rounded border px-3 py-1"
            onClick={() => setRun((value) => value + 1)}
          >
            Replay Midnight Clock
          </button>
        </ConversationInputHostPage>
      </div>
      <div
        aria-hidden="true"
        data-story-scene-layer
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <LottieScene
          key={`${run}-${dir}-${hasComposer}-${isMobile}`}
          scene={scene}
          loaders={assets}
          context={{
            direction: dir,
            colorScheme: CelebrationColorScheme.Light,
          }}
        />
      </div>
    </CelebrationProvider>
  );
};

const meta = {
  title: 'New Year/Midnight Clock',
  parameters: { layout: 'fullscreen' },
  component: MidnightClockPlayer,
  args: { dir: 'ltr', isMobile: false, hasComposer: true },
} satisfies Meta<typeof MidnightClockPlayer>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Desktop: Story = {};
export const Mobile: Story = { args: { isMobile: true } };
export const Rtl: Story = { args: { dir: 'rtl' } };
export const MissingTargets: Story = { args: { hasComposer: false } };
