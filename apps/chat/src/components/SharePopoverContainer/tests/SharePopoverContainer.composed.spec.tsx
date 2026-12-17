import {
  ResponseError,
  ShareLinkResponseDtoAccessEnum,
} from '@epam/ai-dial-chat-api-client';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18next from 'i18next';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { queryBusyRegion } from '../../../../../../tools/testing/skeleton.mjs';
import en from '../../../i18n/locales/en.json';
import { shareApi } from '../../../server-api/api-client';
import SharePopoverContainer from '../SharePopoverContainer';

/*
 * This file composes the real SharePopover, ShareDependenciesSection and
 * useShareLink; `SharePopoverContainer.spec.tsx` mocks the popover module for
 * the whole file, so the two cannot share it.
 */
const i18n = i18next.createInstance();

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: i18n.t.bind(i18n) }),
}));
vi.mock('../../../hooks/publish/usePublishDependencyIconResolver', () => ({
  usePublishDependencyIconResolver: () => () => undefined,
}));
vi.mock('../../../server-api/api-client', () => ({
  shareApi: { createShareLink: vi.fn() },
}));

const createShareLink = vi.mocked(shareApi.createShareLink);

const APPLICATION_ID = 'applications/bucket-1/Helper__1.0.0';
const INCLUDED_DESCRIPTION =
  'People who open the link can also view these items, so this application works for them.';
const GENERIC_ERROR = "Couldn't create the share link. Please try again.";

const toolset = {
  id: 'toolsets/bucket-1/Search__1.0.0',
  name: 'Search',
  version: '1.0.0',
  type: 'toolset' as const,
  location: '',
};
const answer = (access: ShareLinkResponseDtoAccessEnum[]) => ({
  url: '/catalog/shared/abc?item=applications%2Fbucket-1%2FHelper__1.0.0',
  expiresInDays: 3,
  access,
  dependencies: { isComplete: true, shared: [toolset], notShared: [] },
});

const refusal = (body: object) =>
  new ResponseError(new Response(JSON.stringify(body), { status: 422 }));

describe('SharePopoverContainer with the real popover and dependency lists', () => {
  const user = userEvent.setup({ delay: null });

  beforeAll(async () => {
    await i18n.init({
      lng: 'en',
      resources: { en: { translation: en } },
      interpolation: { escapeValue: false },
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const renderLoaded = async () => {
    createShareLink.mockResolvedValueOnce(
      answer([ShareLinkResponseDtoAccessEnum.View]),
    );
    render(
      <SharePopoverContainer
        itemId={APPLICATION_ID}
        canEditAccess
        onClose={vi.fn()}
      />,
    );
    await screen.findByText('Search');
  };

  const chooseEdit = async () => {
    await user.click(screen.getByRole('button', { name: 'Can view' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Can edit' }));
  };

  it('keeps the same view-only description and the lists while the link for edit access loads', async () => {
    await renderLoaded();
    expect(screen.getByText(INCLUDED_DESCRIPTION)).toBeTruthy();

    createShareLink.mockReturnValueOnce(new Promise(() => undefined));
    await chooseEdit();

    expect(screen.getByText(INCLUDED_DESCRIPTION)).toBeTruthy();
    expect(screen.getByText('Search')).toBeTruthy();
    /* The link itself is loading and draws its own busy region; the dependency block must not. */
    const included = screen.getByRole('region', {
      name: 'Included in the link',
    });
    expect(queryBusyRegion(included)).toBeNull();
    expect(screen.queryByText('Checking what is included…')).toBeNull();
  });

  it('drops the old lists and their description when the access change fails', async () => {
    await renderLoaded();

    createShareLink.mockRejectedValueOnce(new Error('network down'));
    await chooseEdit();

    expect(await screen.findByText(GENERIC_ERROR)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Can view' })).toBeTruthy();
    expect(screen.queryByText(INCLUDED_DESCRIPTION)).toBeNull();
    expect(screen.queryByText('Search')).toBeNull();
    expect(
      screen.queryByRole('region', { name: 'Included in the link' }),
    ).toBeNull();
  });

  it('never shows the dependency lists beside the error text', async () => {
    await renderLoaded();

    createShareLink.mockRejectedValueOnce(
      refusal({
        code: 'shareDependencyNotFound',
        resourceUrl: 'applications/bucket-1/Agent__1.0.0',
      }),
    );
    await chooseEdit();

    expect(
      await screen.findByText(
        "Can't create the link: Agent, which this application uses, no longer exists. Remove it from the application and try again.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByText(INCLUDED_DESCRIPTION)).toBeNull();
  });

  it('shows the lists and their description again after a successful retry', async () => {
    await renderLoaded();
    createShareLink.mockRejectedValueOnce(new Error('network down'));
    await chooseEdit();
    await screen.findByText(GENERIC_ERROR);

    createShareLink.mockResolvedValueOnce(
      answer([
        ShareLinkResponseDtoAccessEnum.View,
        ShareLinkResponseDtoAccessEnum.Edit,
      ]),
    );
    await chooseEdit();

    expect(await screen.findByText(INCLUDED_DESCRIPTION)).toBeTruthy();
    expect(screen.getByText('Search')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(GENERIC_ERROR)).toBeNull());
  });
});
