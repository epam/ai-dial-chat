import {
  CelebrationAnchor,
  CelebrationAnchorEdge,
  CelebrationAnchorFallback,
  CelebrationColorScheme,
  CelebrationDecorationTemplate,
  CelebrationDirectionMode,
  CelebrationLayout,
  CelebrationPlacementTemplate,
  CelebrationStageAlign,
  CelebrationStageFit,
  SUPPORTED_CELEBRATION_CAPABILITIES,
  type CelebrationPackDescriptor,
  type CelebrationPlacementDescriptor,
  type CelebrationSceneDescriptor,
  type CelebrationSceneVariantDescriptor,
  type CelebrationVariantConditions,
} from '@epam/ai-dial-celebrations';
import {
  CelebrationDeliveryMode,
  type CelebrationAnchor as CelebrationAnchorDto,
  type CelebrationAnchorEdge as CelebrationAnchorEdgeDto,
  type CelebrationAnchorFallback as CelebrationAnchorFallbackDto,
  type CelebrationCatalogDto,
  type CelebrationDeliveryDto,
  type CelebrationEventDto,
  type CelebrationPackDto,
  type CelebrationPackRefDto,
  type CelebrationPlacementDto,
  type CelebrationSceneDirection,
  type CelebrationSceneDto,
  type CelebrationStageAlign as CelebrationStageAlignDto,
  type CelebrationStageFit as CelebrationStageFitDto,
  type CelebrationVariantColorScheme,
  type CelebrationVariantConditionsDto,
  type CelebrationVariantLayout,
} from '@epam/ai-dial-chat-api-client';
import { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import type { CelebrationPackPlan } from '../models/celebration-pack';
import { CelebrationPackTarget } from '../types/celebration-pack';

/*
 * The generated DTO enums and the library enums share their wire values; these
 * tables make the compiler check that every DTO value has a library member.
 */
const STAGE_FIT: Record<CelebrationStageFitDto, CelebrationStageFit> = {
  contain: CelebrationStageFit.Contain,
  cover: CelebrationStageFit.Cover,
};

const STAGE_ALIGN: Record<CelebrationStageAlignDto, CelebrationStageAlign> = {
  center: CelebrationStageAlign.Center,
  top: CelebrationStageAlign.Top,
  bottom: CelebrationStageAlign.Bottom,
  'top-start': CelebrationStageAlign.TopStart,
  'top-end': CelebrationStageAlign.TopEnd,
  'bottom-start': CelebrationStageAlign.BottomStart,
  'bottom-end': CelebrationStageAlign.BottomEnd,
};

const ANCHOR: Record<CelebrationAnchorDto, CelebrationAnchor> = {
  composer: CelebrationAnchor.Composer,
};

const ANCHOR_EDGE: Record<CelebrationAnchorEdgeDto, CelebrationAnchorEdge> = {
  top: CelebrationAnchorEdge.Top,
  bottom: CelebrationAnchorEdge.Bottom,
};

const ANCHOR_FALLBACK: Record<
  CelebrationAnchorFallbackDto,
  CelebrationAnchorFallback
> = {
  'stage-anchor': CelebrationAnchorFallback.StageAnchor,
  poster: CelebrationAnchorFallback.Poster,
};

const DIRECTION_MODE: Record<
  CelebrationSceneDirection,
  CelebrationDirectionMode
> = {
  none: CelebrationDirectionMode.None,
  mirror: CelebrationDirectionMode.Mirror,
  variant: CelebrationDirectionMode.Variant,
};

const LAYOUT: Record<CelebrationVariantLayout, CelebrationLayout> = {
  mobile: CelebrationLayout.Mobile,
  desktop: CelebrationLayout.Desktop,
};

const COLOR_SCHEME: Record<
  CelebrationVariantColorScheme,
  CelebrationColorScheme
> = {
  light: CelebrationColorScheme.Light,
  dark: CelebrationColorScheme.Dark,
};

const FALLBACK_LABEL_LOCALE = 'en';

const isSupported = (capabilities: readonly string[]): boolean =>
  capabilities.every((capability) =>
    SUPPORTED_CELEBRATION_CAPABILITIES.has(capability),
  );

/** Returns the celebration variant scheme for the resolved theme's colour scheme. */
export const toCelebrationColorScheme = (
  scheme: ColorScheme,
): CelebrationColorScheme =>
  scheme === ColorScheme.Dark
    ? CelebrationColorScheme.Dark
    : CelebrationColorScheme.Light;

/**
 * Returns the pack an eligible event uses: the resolved theme's binding when
 * the celebration index lists that exact `packId@version` for the same event,
 * otherwise the index default, otherwise `undefined` (bundled).
 */
export const selectCelebrationPackRef = (
  catalog: CelebrationCatalogDto,
  eventId: string,
  binding: CelebrationPackRefDto | null,
): CelebrationPackRefDto | undefined => {
  const isListed =
    binding != null &&
    catalog.packs.some(
      (pack) =>
        pack.packId === binding.packId &&
        pack.version === binding.version &&
        pack.eventId === eventId,
    );
  return isListed ? binding : catalog.defaults[eventId];
};

/** Returns what the policy lets the app request for an eligible event, or `null` when nothing may be requested. */
export const resolveCelebrationPackPlan = (
  compiledEventIds: readonly string[],
  activeEventId: string | null,
  delivery: CelebrationDeliveryDto,
): CelebrationPackPlan | null => {
  if (!activeEventId) return null;
  if (compiledEventIds.includes(activeEventId)) {
    if (delivery.mode !== CelebrationDeliveryMode.PreferExternal) return null;
    const sceneIds = [
      ...new Set(
        delivery.externalScenes
          .filter(({ eventId }) => eventId === activeEventId)
          .map(({ sceneId }) => sceneId),
      ),
    ].sort();
    return sceneIds.length
      ? {
          target: CelebrationPackTarget.Known,
          eventId: activeEventId,
          sceneIds,
        }
      : null;
  }
  return delivery.externalEvents.includes(activeEventId)
    ? {
        target: CelebrationPackTarget.External,
        eventId: activeEventId,
        sceneIds: [],
      }
    : null;
};

/* The BFF validated every bound before answering 200; only presence is checked here. */
const toComposerAnchorPlacement = ({
  anchor,
  anchorRect,
  edge,
  scale,
  fallback,
}: CelebrationPlacementDto): CelebrationPlacementDescriptor | undefined =>
  anchor && anchorRect && edge && scale && fallback
    ? {
        template: CelebrationPlacementTemplate.ComposerAnchorV1,
        anchor: ANCHOR[anchor],
        anchorRect: { ...anchorRect },
        edge: ANCHOR_EDGE[edge],
        scale: { min: scale.min, max: scale.max },
        fallback: ANCHOR_FALLBACK[fallback],
      }
    : undefined;

const toPlacement = (
  placement: CelebrationPlacementDto,
): CelebrationPlacementDescriptor | undefined => {
  if (placement.template === CelebrationPlacementTemplate.ComposerAnchorV1)
    return toComposerAnchorPlacement(placement);
  return placement.template === CelebrationPlacementTemplate.ViewportStageV1 &&
    placement.fit &&
    placement.align
    ? {
        template: CelebrationPlacementTemplate.ViewportStageV1,
        fit: STAGE_FIT[placement.fit],
        align: STAGE_ALIGN[placement.align],
      }
    : undefined;
};

const toConditions = (
  when: CelebrationVariantConditionsDto,
): CelebrationVariantConditions => ({
  ...(when.layout && { layout: LAYOUT[when.layout] }),
  ...(when.direction && { direction: when.direction }),
  ...(when.colorScheme && { colorScheme: COLOR_SCHEME[when.colorScheme] }),
});

/* A scene this client cannot place or play maps to `undefined`. */
const toSceneDescriptor = (
  scene: CelebrationSceneDto,
): CelebrationSceneDescriptor | undefined => {
  const placement = toPlacement(scene.placement);
  if (
    !placement ||
    !SUPPORTED_CELEBRATION_CAPABILITIES.has(scene.renderer) ||
    !isSupported(scene.requiredCapabilities)
  )
    return undefined;
  const variants: CelebrationSceneVariantDescriptor[] = [];
  for (const variant of scene.variants) {
    const variantPlacement =
      variant.placement && toPlacement(variant.placement);
    /* A variant frame this client cannot read, or one that changes the template, drops the scene. */
    if (variant.placement && variantPlacement?.template !== placement.template)
      return undefined;
    variants.push({
      when: toConditions(variant.when),
      animationAssetId: variant.animationAssetId,
      ...(variantPlacement && { placement: variantPlacement }),
    });
  }
  return {
    id: scene.id,
    labelId: scene.labelId,
    renderer: scene.renderer,
    requiredCapabilities: scene.requiredCapabilities,
    placement,
    direction: DIRECTION_MODE[scene.direction],
    timing: { ...scene.timing },
    posterAssetId: scene.posterAssetId,
    posterDurationMs: scene.posterDurationMs,
    variants,
  };
};

const toExternalEvent = (
  event: CelebrationEventDto,
  sceneIds: ReadonlySet<string>,
): CelebrationPackDescriptor['event'] => {
  if (
    event.decoration.template !== CelebrationDecorationTemplate.StaticTriggerV1
  )
    return undefined;
  /* Every click scene must be playable here; a partial pool is not admitted. */
  if (!event.clickSceneIds.every((id) => sceneIds.has(id))) return undefined;
  return {
    titleLabelId: event.titleLabelId,
    clickSceneIds: event.clickSceneIds,
    ...(event.iconAssetId && { iconAssetId: event.iconAssetId }),
    decoration: {
      template: CelebrationDecorationTemplate.StaticTriggerV1,
      posterAssetId: event.decoration.posterAssetId,
      labelId: event.decoration.labelId,
    },
  };
};

/** Returns the library descriptor for the part of a pack the plan admits, or `undefined` when none of it applies. */
export const toCelebrationPackDescriptor = (
  pack: CelebrationPackDto,
  plan: CelebrationPackPlan,
): CelebrationPackDescriptor | undefined => {
  if (pack.eventId !== plan.eventId || !isSupported(pack.requiredCapabilities))
    return undefined;
  const supportedScenes = pack.scenes
    .map(toSceneDescriptor)
    .filter((scene): scene is CelebrationSceneDescriptor => scene != null);
  const base = {
    packId: pack.packId,
    version: pack.version,
    eventId: pack.eventId,
    labels: pack.labels[FALLBACK_LABEL_LOCALE] ?? {},
  };
  if (plan.target === CelebrationPackTarget.Known) {
    /* A known event takes scene replacements only, never event-level fields. */
    if (pack.event) return undefined;
    const allowlist = new Set(plan.sceneIds);
    const scenes = supportedScenes.filter(({ id }) => allowlist.has(id));
    return scenes.length ? { ...base, scenes } : undefined;
  }
  if (!pack.event) return undefined;
  const event = toExternalEvent(
    pack.event,
    new Set(supportedScenes.map(({ id }) => id)),
  );
  return event ? { ...base, scenes: supportedScenes, event } : undefined;
};

/** Returns pack labels for `language`, falling back per label to the base language and then to English. */
export const resolveCelebrationPackLabels = (
  labels: CelebrationPackDto['labels'],
  language: string,
): Record<string, string> => {
  const baseLanguage = language.split('-')[0];
  return {
    ...labels[FALLBACK_LABEL_LOCALE],
    ...labels[baseLanguage],
    ...labels[language],
  };
};

/** Returns per-event labels with host translations over pack labels, so a pack never overrides a bundled label ID. */
export const mergeCelebrationLabels = (
  packLabels: Readonly<Record<string, Readonly<Record<string, string>>>>,
  hostLabels: Readonly<Record<string, Readonly<Record<string, string>>>>,
): Record<string, Record<string, string>> =>
  Object.fromEntries(
    [...new Set([...Object.keys(packLabels), ...Object.keys(hostLabels)])].map(
      (eventId) => [
        eventId,
        { ...packLabels[eventId], ...hostLabels[eventId] },
      ],
    ),
  );
