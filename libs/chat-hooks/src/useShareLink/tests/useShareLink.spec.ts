import type {
  ResourceDependencyDto,
  ShareApi,
} from '@epam/ai-dial-chat-api-client';
import {
  ResponseError,
  ShareLinkResponseDtoAccessEnum,
} from '@epam/ai-dial-chat-api-client';
import { ShareLinkAccess } from '@epam/ai-dial-share';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useShareLink } from '../useShareLink';

const createShareLink = vi.fn();
const fakeShareApi = { createShareLink } as unknown as Pick<
  ShareApi,
  'createShareLink'
>;

const ORIGIN = 'https://example.com';

describe('useShareLink', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('resolves share-link data after loading', async () => {
    createShareLink.mockResolvedValue({
      url: '/marketplace/share/gpt-4o',
      expiresInDays: 3,
      access: [ShareLinkResponseDtoAccessEnum.View],
    });

    const { result } = renderHook(() =>
      useShareLink(fakeShareApi, 'gpt-4o', ORIGIN),
    );

    expect(result.current.isLoading).toBe(true);
    expect(result.current.data).toBeUndefined();

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.data).toEqual({
      url: 'https://example.com/marketplace/share/gpt-4o',
      expiresInDays: 3,
      access: [ShareLinkAccess.View],
    });
    expect(result.current.error).toBeNull();
  });

  it('leaves expiresInDays undefined when the response omits it', async () => {
    createShareLink.mockResolvedValue({
      url: '/marketplace/share/gpt-4o',
      access: [ShareLinkResponseDtoAccessEnum.View],
    });

    const { result } = renderHook(() =>
      useShareLink(fakeShareApi, 'gpt-4o', ORIGIN),
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.data?.url).toBe(
      'https://example.com/marketplace/share/gpt-4o',
    );
    expect(result.current.data?.expiresInDays).toBeUndefined();
  });

  it('passes through the expiresInDays and expiresInHours reported by the API', async () => {
    createShareLink.mockResolvedValue({
      url: '/marketplace/share/gpt-4o',
      expiresInDays: 7,
      expiresInHours: 168,
      access: [ShareLinkResponseDtoAccessEnum.View],
    });

    const { result } = renderHook(() =>
      useShareLink(fakeShareApi, 'gpt-4o', ORIGIN),
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.data?.expiresInDays).toBe(7);
    expect(result.current.data?.expiresInHours).toBe(168);
  });

  it('sets an error when the share link could not be created', async () => {
    createShareLink.mockRejectedValue(new Error('network down'));

    const { result } = renderHook(() =>
      useShareLink(fakeShareApi, 'gpt-4o', ORIGIN),
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.data).toBeUndefined();
    expect(result.current.error?.message).toBe('network down');
  });

  it('requests a new share link with the new access via setAccess', async () => {
    createShareLink.mockResolvedValue({
      url: '/marketplace/share/gpt-4o?access=view',
      expiresInDays: 3,
      access: [ShareLinkResponseDtoAccessEnum.View],
    });

    const { result } = renderHook(() =>
      useShareLink(fakeShareApi, 'gpt-4o', ORIGIN),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    createShareLink.mockResolvedValue({
      url: '/marketplace/share/gpt-4o?access=edit',
      expiresInDays: 3,
      access: [
        ShareLinkResponseDtoAccessEnum.View,
        ShareLinkResponseDtoAccessEnum.Edit,
      ],
    });

    act(() => {
      result.current.setAccess([ShareLinkAccess.View, ShareLinkAccess.Edit]);
    });

    expect(result.current.isLoading).toBe(true);
    expect(createShareLink).toHaveBeenCalledWith({
      createShareLinkDto: {
        itemId: 'gpt-4o',
        access: [ShareLinkAccess.View, ShareLinkAccess.Edit],
      },
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.data?.url).toBe(
      'https://example.com/marketplace/share/gpt-4o?access=edit',
    );
    expect(result.current.data?.access).toEqual([
      ShareLinkAccess.View,
      ShareLinkAccess.Edit,
    ]);
  });

  describe('includeDependencies', () => {
    const answer = {
      url: '/chat/share/abc',
      access: [ShareLinkResponseDtoAccessEnum.View],
    };

    it('sends no includeDependencies by default', async () => {
      createShareLink.mockResolvedValue(answer);

      const { result } = renderHook(() =>
        useShareLink(fakeShareApi, 'conversations/b/c', ORIGIN),
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(createShareLink).toHaveBeenCalledOnce();
      expect(createShareLink).toHaveBeenCalledWith({
        createShareLinkDto: {
          itemId: 'conversations/b/c',
          access: [ShareLinkAccess.View],
        },
      });
    });

    it('sends includeDependencies false from the first request when the host starts with it off', async () => {
      createShareLink.mockResolvedValue(answer);

      const { result } = renderHook(() =>
        useShareLink(fakeShareApi, 'conversations/b/c', ORIGIN, {
          includeDependencies: false,
        }),
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(createShareLink).toHaveBeenCalledOnce();
      expect(createShareLink).toHaveBeenCalledWith({
        createShareLinkDto: {
          itemId: 'conversations/b/c',
          access: [ShareLinkAccess.View],
          includeDependencies: false,
        },
      });
    });

    it('requests a new link with the access last asked for when the option changes, and again when it changes back', async () => {
      createShareLink.mockResolvedValue(answer);
      const { result, rerender } = renderHook(
        ({ includeDependencies }) =>
          useShareLink(fakeShareApi, 'conversations/b/c', ORIGIN, {
            includeDependencies,
          }),
        { initialProps: { includeDependencies: true } },
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      act(() => {
        result.current.setAccess([ShareLinkAccess.View, ShareLinkAccess.Edit]);
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      createShareLink.mockClear();

      rerender({ includeDependencies: false });

      expect(result.current.isLoading).toBe(true);
      expect(createShareLink).toHaveBeenCalledOnce();
      expect(createShareLink).toHaveBeenLastCalledWith({
        createShareLinkDto: {
          itemId: 'conversations/b/c',
          access: [ShareLinkAccess.View, ShareLinkAccess.Edit],
          includeDependencies: false,
        },
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      rerender({ includeDependencies: true });

      await waitFor(() => expect(createShareLink).toHaveBeenCalledTimes(2));
      expect(createShareLink).toHaveBeenLastCalledWith({
        createShareLinkDto: {
          itemId: 'conversations/b/c',
          access: [ShareLinkAccess.View, ShareLinkAccess.Edit],
        },
      });
    });

    it('keeps the lists while the new request runs and does not request again for a rerender with the same value', async () => {
      createShareLink.mockResolvedValue({
        ...answer,
        dependencies: {
          isComplete: true,
          shared: [
            {
              id: 'toolsets/b/Search__1.0.0',
              name: 'Search',
              type: 'toolset',
              location: '',
            },
          ],
          notShared: [],
        },
      });
      const { result, rerender } = renderHook(
        ({ includeDependencies }) =>
          useShareLink(fakeShareApi, 'conversations/b/c', ORIGIN, {
            includeDependencies,
          }),
        { initialProps: { includeDependencies: true } },
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      rerender({ includeDependencies: true });
      expect(createShareLink).toHaveBeenCalledOnce();

      rerender({ includeDependencies: false });

      expect(result.current.isLoading).toBe(true);
      expect(result.current.dependencies?.shared).toHaveLength(1);
    });
  });

  it('refetches when itemId changes', async () => {
    createShareLink.mockResolvedValue({
      url: '/marketplace/share/gpt-4o',
      expiresInDays: 3,
      access: [ShareLinkResponseDtoAccessEnum.View],
    });

    const { result, rerender } = renderHook(
      ({ itemId }) => useShareLink(fakeShareApi, itemId, ORIGIN),
      { initialProps: { itemId: 'gpt-4o' } },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    createShareLink.mockResolvedValue({
      url: '/marketplace/share/claude',
      expiresInDays: 3,
      access: [ShareLinkResponseDtoAccessEnum.View],
    });
    rerender({ itemId: 'claude' });

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data?.url).toBe(
      'https://example.com/marketplace/share/claude',
    );
  });

  describe('dependencies', () => {
    const toolset: ResourceDependencyDto = {
      id: 'toolsets/bucket-1/Search__1.0.0',
      name: 'Search',
      version: '1.0.0',
      type: 'toolset',
      location: '',
    };
    const skill: ResourceDependencyDto = {
      id: 'skills/bucket-2/Docs',
      name: 'Docs',
      type: 'skill',
      location: '',
    };
    const folder: ResourceDependencyDto = {
      id: 'files/bucket-1/Docs/',
      name: 'Docs',
      type: 'file',
      location: '',
    };
    const response = (dependencies?: unknown) => ({
      url: '/catalog/shared/abc?item=applications%2Fb%2Fa',
      access: [ShareLinkResponseDtoAccessEnum.View],
      ...(dependencies === undefined ? {} : { dependencies }),
    });
    const answer = {
      isComplete: true,
      shared: [toolset, folder],
      notShared: [{ dependency: skill, reason: 'notOwned' }],
    };
    const resolveIcon = (dto: ResourceDependencyDto) =>
      dto.type === 'toolset' ? `/icons/${dto.name}.png` : undefined;

    const renderLink = (
      options?: Parameters<typeof useShareLink>[3],
      itemId = 'applications/b/a',
    ) =>
      renderHook(
        (props: { options?: Parameters<typeof useShareLink>[3] }) =>
          useShareLink(fakeShareApi, itemId, ORIGIN, props.options),
        { initialProps: { options } },
      );

    it('maps shared and not shared entries to the panel model, dropping the reason', async () => {
      createShareLink.mockResolvedValue(response(answer));

      const { result } = renderLink();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.dependencies).toEqual({
        isComplete: true,
        hasUnexpandedApplications: false,
        shared: [toolset, { ...folder, isFolder: true }],
        notShared: [skill],
      });
      expect(result.current.dependencies?.notShared[0]).not.toHaveProperty(
        'reason',
      );
    });

    it('adds the icon url given by resolveDependencyIconUrl', async () => {
      createShareLink.mockResolvedValue(response(answer));

      const { result } = renderLink({ resolveDependencyIconUrl: resolveIcon });
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.dependencies?.shared[0].iconUrl).toBe(
        '/icons/Search.png',
      );
      expect(result.current.dependencies?.shared[1]).not.toHaveProperty(
        'iconUrl',
      );
    });

    it('leaves dependencies undefined when the response has none', async () => {
      createShareLink.mockResolvedValue(response());

      const { result } = renderLink();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.dependencies).toBeUndefined();
    });

    it('maps hasUnexpandedApplications and treats an absent field as false', async () => {
      createShareLink.mockResolvedValueOnce(
        response({ ...answer, hasUnexpandedApplications: true }),
      );
      const { result } = renderLink();
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.dependencies?.hasUnexpandedApplications).toBe(true);

      createShareLink.mockResolvedValueOnce(response(answer));
      act(() => {
        result.current.setAccess([ShareLinkAccess.View, ShareLinkAccess.Edit]);
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.dependencies?.hasUnexpandedApplications).toBe(
        false,
      );
    });

    it('keeps isComplete false from the response', async () => {
      createShareLink.mockResolvedValue(
        response({ isComplete: false, shared: [], notShared: [] }),
      );

      const { result } = renderLink();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.dependencies).toEqual({
        isComplete: false,
        hasUnexpandedApplications: false,
        shared: [],
        notShared: [],
      });
    });

    it('re-maps with a new icon lookup without calling the share-link operation again', async () => {
      createShareLink.mockResolvedValue(response(answer));

      const { result, rerender } = renderLink({
        resolveDependencyIconUrl: () => '/icons/old.png',
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.dependencies?.shared[0].iconUrl).toBe(
        '/icons/old.png',
      );

      rerender({
        options: { resolveDependencyIconUrl: () => '/icons/new.png' },
      });

      expect(result.current.dependencies?.shared[0].iconUrl).toBe(
        '/icons/new.png',
      );
      expect(createShareLink).toHaveBeenCalledOnce();
      expect(result.current.isLoading).toBe(false);
    });

    it('keeps the lists while a new access level loads and replaces them with the new answer', async () => {
      createShareLink.mockResolvedValueOnce(response(answer));
      const { result } = renderLink();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      let resolveSecond: (value: unknown) => void = () => undefined;
      createShareLink.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSecond = resolve;
        }),
      );
      act(() => {
        result.current.setAccess([ShareLinkAccess.View, ShareLinkAccess.Edit]);
      });

      expect(result.current.isLoading).toBe(true);
      expect(result.current.dependencies?.shared).toHaveLength(2);

      await act(async () => {
        resolveSecond(
          response({ isComplete: true, shared: [toolset], notShared: [] }),
        );
      });

      expect(result.current.dependencies?.shared).toHaveLength(1);
      expect(result.current.dependencies?.notShared).toEqual([]);
    });

    it('clears the lists when a request fails, keeps the previous link, and a successful retry restores them', async () => {
      createShareLink.mockResolvedValueOnce(response(answer));
      const { result } = renderLink();
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.dependencies?.shared).toHaveLength(2);

      createShareLink.mockRejectedValueOnce(new Error('network down'));
      act(() => {
        result.current.setAccess([ShareLinkAccess.View, ShareLinkAccess.Edit]);
      });
      await waitFor(() => expect(result.current.error).not.toBeNull());

      expect(result.current.dependencies).toBeUndefined();
      expect(result.current.data?.url).toContain('/catalog/shared/abc');

      createShareLink.mockResolvedValueOnce(response(answer));
      act(() => {
        result.current.setAccess([ShareLinkAccess.View, ShareLinkAccess.Edit]);
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.error).toBeNull();
      expect(result.current.dependencies?.shared).toHaveLength(2);
    });

    it('clears the lists when the failure is the 422 that names a dependency application', async () => {
      createShareLink.mockResolvedValueOnce(response(answer));
      const { result } = renderLink();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      createShareLink.mockRejectedValueOnce(
        new ResponseError(
          new Response(JSON.stringify({ code: 'shareDependencyNotFound' }), {
            status: 422,
          }),
        ),
      );
      act(() => {
        result.current.setAccess([ShareLinkAccess.View, ShareLinkAccess.Edit]);
      });
      await waitFor(() => expect(result.current.dependencyError).toBeDefined());

      expect(result.current.dependencies).toBeUndefined();
    });

    it('does not let a stale failure clear the lists of a newer successful request', async () => {
      createShareLink.mockResolvedValueOnce(response(answer));
      const { result } = renderLink();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      let rejectStale: (reason: Error) => void = () => undefined;
      createShareLink.mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          rejectStale = reject;
        }),
      );
      createShareLink.mockResolvedValueOnce(response(answer));
      act(() => {
        result.current.setAccess([ShareLinkAccess.View, ShareLinkAccess.Edit]);
      });
      act(() => {
        result.current.setAccess([ShareLinkAccess.View]);
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      await act(async () => {
        rejectStale(new Error('late failure'));
      });

      expect(result.current.error).toBeNull();
      expect(result.current.dependencies?.shared).toHaveLength(2);
    });

    it('discards the dependencies of a stale response', async () => {
      createShareLink.mockResolvedValueOnce(response(answer));
      const { result } = renderLink();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      let resolveStale: (value: unknown) => void = () => undefined;
      createShareLink.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveStale = resolve;
        }),
      );
      createShareLink.mockResolvedValueOnce(
        response({ isComplete: true, shared: [skill], notShared: [] }),
      );
      act(() => {
        result.current.setAccess([ShareLinkAccess.View, ShareLinkAccess.Edit]);
      });
      act(() => {
        result.current.setAccess([ShareLinkAccess.View]);
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      await act(async () => {
        resolveStale(
          response({ isComplete: true, shared: [toolset], notShared: [] }),
        );
      });

      expect(result.current.dependencies?.shared).toEqual([skill]);
    });

    it('clears the lists when the item changes', async () => {
      createShareLink.mockResolvedValue(response(answer));
      const { result, rerender } = renderHook(
        ({ itemId }) => useShareLink(fakeShareApi, itemId, ORIGIN),
        { initialProps: { itemId: 'applications/b/a' } },
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      createShareLink.mockResolvedValue(response());
      rerender({ itemId: 'toolsets/b/t' });
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.dependencies).toBeUndefined();
    });
  });

  describe('dependencyError', () => {
    const refusal = (status: number, body: unknown) =>
      new ResponseError(
        new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        }),
        'Response returned an error code',
      );

    it('holds the code and resourceUrl of the 422 answer next to the error', async () => {
      createShareLink.mockRejectedValue(
        refusal(422, {
          statusCode: 422,
          code: 'shareDependencyNotFound',
          resourceUrl: 'applications/bucket-1/Helper__1.0.0',
        }),
      );

      const { result } = renderHook(() =>
        useShareLink(fakeShareApi, 'applications/b/a', ORIGIN),
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.error).toBeInstanceOf(ResponseError);
      expect(result.current.dependencyError).toEqual({
        code: 'shareDependencyNotFound',
        resourceUrl: 'applications/bucket-1/Helper__1.0.0',
      });
    });

    it('holds the code of a refusal of the shared application itself', async () => {
      createShareLink.mockRejectedValue(
        refusal(422, {
          statusCode: 422,
          code: 'shareApplicationFileRejected',
          resourceUrl: 'applications/bucket-1/Helper__1.0.0',
        }),
      );

      const { result } = renderHook(() =>
        useShareLink(fakeShareApi, 'applications/b/a', ORIGIN),
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.dependencyError).toEqual({
        code: 'shareApplicationFileRejected',
        resourceUrl: 'applications/bucket-1/Helper__1.0.0',
      });
    });

    it('omits resourceUrl when the answer has none', async () => {
      createShareLink.mockRejectedValue(
        refusal(422, { code: 'shareDependencyRejected' }),
      );

      const { result } = renderHook(() =>
        useShareLink(fakeShareApi, 'applications/b/a', ORIGIN),
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.dependencyError).toEqual({
        code: 'shareDependencyRejected',
      });
    });

    it.each([
      ['a 422 with an unknown code', refusal(422, { code: 'other' })],
      [
        'a 422 whose body is not json',
        new ResponseError(new Response('nope', { status: 422 })),
      ],
      ['a 502', refusal(502, { code: 'shareDependencyNotFound' })],
      ['a plain error', new Error('network down')],
    ])('is undefined for %s', async (_name, rejection) => {
      createShareLink.mockRejectedValue(rejection);

      const { result } = renderHook(() =>
        useShareLink(fakeShareApi, 'applications/b/a', ORIGIN),
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.error).not.toBeNull();
      expect(result.current.dependencyError).toBeUndefined();
    });

    it('is cleared when a later request succeeds', async () => {
      createShareLink.mockRejectedValueOnce(
        refusal(422, { code: 'shareDependencyNotFound' }),
      );
      const { result } = renderHook(() =>
        useShareLink(fakeShareApi, 'applications/b/a', ORIGIN),
      );
      await waitFor(() => expect(result.current.dependencyError).toBeDefined());

      createShareLink.mockResolvedValue({
        url: '/catalog/shared/abc',
        access: [ShareLinkResponseDtoAccessEnum.View],
      });
      act(() => {
        result.current.setAccess([ShareLinkAccess.View, ShareLinkAccess.Edit]);
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.dependencyError).toBeUndefined();
      expect(result.current.error).toBeNull();
    });
  });
});
