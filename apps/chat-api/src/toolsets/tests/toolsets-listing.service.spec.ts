import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ToolsetsListingService } from '../listing/toolsets-listing.service';

const okResponse = (data: unknown) =>
  ({ data, response: { status: 200 } as Response }) as never;

const makeService = () => {
  const client = {
    getToolset: vi.fn().mockResolvedValue(okResponse({ name: 'x' })),
    getCustomToolSet: vi.fn().mockResolvedValue(okResponse({ name: 'x' })),
    getSharedResources: vi
      .fn()
      .mockResolvedValue(okResponse({ resources: [] })),
  };
  const cache = {
    get: vi.fn().mockResolvedValue(undefined),
    set: vi.fn().mockResolvedValue(undefined),
  };
  const userConfig = {
    getInstalledIds: vi.fn().mockResolvedValue({ toolsets: [] }),
  };
  const service = new ToolsetsListingService(
    { client } as never,
    cache as never,
    userConfig as never,
    {} as never,
    { get: vi.fn() } as never,
  );
  return { service, client };
};

const getToolset = async (
  service: ToolsetsListingService,
  toolsetName: string,
) => {
  try {
    await service.getToolset('sub', 'token', 'bucket-1', toolsetName);
  } catch {
    /* only the Core call arguments matter here */
  }
};

describe('ToolsetsListingService — toolset name reaching Core', () => {
  it.each(['toolsets/b?x=1/t', 'toolsets/b#/t'])(
    'refuses %s before any Core call, because the bucket would rewrite the URL',
    async (badName) => {
      const { service, client } = makeService();

      await expect(
        service.getToolset('sub', 'token', 'bucket-1', badName),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(client.getCustomToolSet).not.toHaveBeenCalled();
      expect(client.getToolset).not.toHaveBeenCalled();
    },
  );

  it('percent-encodes a plain toolset name before the OpenAI toolset call', async () => {
    const { service, client } = makeService();

    await getToolset(service, 'x?foo=bar#frag');

    expect(client.getToolset).toHaveBeenCalledWith(
      'x%3Ffoo%3Dbar%23frag',
      expect.anything(),
    );
  });

  it('percent-encodes the extended-details call of a custom toolset', async () => {
    const { service, client } = makeService();

    await getToolset(service, 'toolsets/bucket-1/C# Tools');

    expect(client.getToolset).toHaveBeenCalledWith(
      'toolsets/bucket-1/C%23%20Tools',
      expect.anything(),
    );
  });
});
