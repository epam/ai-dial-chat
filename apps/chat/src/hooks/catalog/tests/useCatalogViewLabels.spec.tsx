import { ToolsetAuthenticationType } from '@epam/ai-dial-catalog';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BasicI18nKeys,
  CatalogI18nKeys,
} from '../../../constants/translation-keys';
import { ROUTES } from '../../../types/routes';
import {
  useCatalogViewLabels,
  type UseCatalogViewLabelsParams,
} from '../useCatalogViewLabels';

/*
 * A local i18n mock: `t` can be swapped to simulate a language change, it
 * appends the `entities` interpolation so the search placeholder is
 * observable, and `Trans` translates with the `t` it is given and renders its
 * `link` component so the footer's link can be found by role.
 */
const i18n = vi.hoisted(() => ({
  t: (key: string, params?: { entities?: string }) =>
    params?.entities ? `${key}:${params.entities}` : key,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: i18n.t }),
  Trans: ({
    t,
    i18nKey,
    components,
  }: {
    t?: (key: string) => string;
    i18nKey: string;
    components?: { link?: ReactNode };
  }) => (
    <>
      {t ? t(i18nKey) : i18nKey}
      {components?.link}
    </>
  ),
}));

const PARAMS: UseCatalogViewLabelsParams = {
  availableTabIds: [CatalogEntityType.Model, CatalogEntityType.Agent],
  isUsagePageHidden: false,
};

const renderLabels = (overrides: Partial<UseCatalogViewLabelsParams> = {}) =>
  renderHook(
    (params: UseCatalogViewLabelsParams) => useCatalogViewLabels(params),
    { initialProps: { ...PARAMS, ...overrides } },
  );

describe('useCatalogViewLabels', () => {
  const originalT = i18n.t;

  beforeEach(() => {
    i18n.t = originalT;
  });

  it('keeps the same objects across a re-render with unchanged inputs', () => {
    const { result, rerender } = renderLabels();
    const first = result.current;

    rerender({ ...PARAMS });

    expect(result.current.titles).toBe(first.titles);
    expect(result.current.detailsTexts).toBe(first.detailsTexts);
    expect(result.current.detailsLimitsFooterNote).toBe(
      first.detailsLimitsFooterNote,
    );
  });

  it('returns new objects with the new strings when the language changes', () => {
    const { result, rerender } = renderLabels();
    const first = result.current;

    i18n.t = (key: string) => `fr:${key}`;
    rerender({ ...PARAMS });

    expect(result.current.titles).not.toBe(first.titles);
    expect(result.current.detailsTexts).not.toBe(first.detailsTexts);
    expect(result.current.detailsTexts?.shareLabel).toMatch(/^fr:/);
    expect(result.current.detailsLimitsFooterNote).not.toBe(
      first.detailsLimitsFooterNote,
    );
    render(
      <MemoryRouter>{result.current.detailsLimitsFooterNote}</MemoryRouter>,
    );
    expect(
      screen.getByText(`fr:${CatalogI18nKeys.DetailsLimitsFooterNote}`),
    ).toBeTruthy();
  });

  it('names only the available tabs in the search placeholder', () => {
    const { result } = renderLabels({
      availableTabIds: [CatalogEntityType.Agent],
    });

    expect(result.current.titles?.searchPlaceholder).toMatch(
      new RegExp(`^${CatalogI18nKeys.SearchPlaceholder}:`),
    );
    expect(result.current.titles?.searchPlaceholder?.split(',')).toHaveLength(
      1,
    );
  });

  it('falls back to the generic placeholder while no tab is on offer', () => {
    const { result } = renderLabels({ availableTabIds: [] });

    expect(result.current.titles?.searchPlaceholder).toBe(
      BasicI18nKeys.SearchPlaceholder,
    );
  });

  it('rebuilds only the titles when the tabs change', () => {
    const { result, rerender } = renderLabels();
    const first = result.current;

    rerender({ ...PARAMS, availableTabIds: [CatalogEntityType.Skill] });

    expect(result.current.titles).not.toBe(first.titles);
    expect(result.current.detailsTexts).toBe(first.detailsTexts);
  });

  it('has no Limits footer while the usage page is hidden', () => {
    const { result } = renderLabels({ isUsagePageHidden: true });

    expect(result.current.detailsLimitsFooterNote).toBeUndefined();
  });

  it('links the Limits footer to the usage page', () => {
    const { result } = renderLabels();

    render(
      <MemoryRouter>{result.current.detailsLimitsFooterNote}</MemoryRouter>,
    );

    expect(screen.getByRole('link').getAttribute('href')).toBe(ROUTES.Usage);
  });

  it('picks the API-key text for an API-key toolset', () => {
    const { result } = renderLabels();
    const label = result.current.detailsTexts?.manageCredentialsActionLabel;

    expect(
      typeof label === 'function' && label(ToolsetAuthenticationType.ApiKey),
    ).toBe(CatalogI18nKeys.CredentialsManageApiKeysLabel);
    expect(
      typeof label === 'function' && label(ToolsetAuthenticationType.OAuth),
    ).toBe(CatalogI18nKeys.CredentialsManageLabel);
  });
});
