import { createHash } from 'node:crypto';

export const SVG_LOGO = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
);
export const PNG_FAVICON = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01,
]);

const sha256 = (bytes: Buffer): string =>
  createHash('sha256').update(bytes).digest('hex');

export interface RegisteredAsset {
  assetId: string;
  path: string;
  mediaType: string;
  bytes: Buffer;
}

const register = (
  name: string,
  bytes: Buffer,
  mediaType: string,
  extension: string,
): RegisteredAsset => {
  const hash = sha256(bytes);
  return {
    assetId: `acme-${name}-${hash.slice(0, 16)}`,
    path: `brands/acme/1.0.0/${name}.${hash.slice(0, 16)}.${extension}`,
    mediaType,
    bytes,
  };
};

export const LOGO = register('logo', SVG_LOGO, 'image/svg+xml', 'svg');
export const FAVICON = register('favicon', PNG_FAVICON, 'image/png', 'png');

/** A `config.json` whose `assets` registry lists the given assets with their real hashes. */
export const configWithAssets = (
  ...assets: readonly RegisteredAsset[]
): Record<string, unknown> => ({
  schemaVersion: 1,
  themes: [
    {
      id: 'acme-night',
      displayName: 'Acme Night',
      colors: {},
      colorScheme: 'dark',
      branding: { logoAssetId: LOGO.assetId },
    },
  ],
  images: {},
  assets: Object.fromEntries(
    assets.map(({ assetId, path, mediaType, bytes }) => [
      assetId,
      { path, mediaType, bytes: bytes.length, sha256: sha256(bytes) },
    ]),
  ),
});
