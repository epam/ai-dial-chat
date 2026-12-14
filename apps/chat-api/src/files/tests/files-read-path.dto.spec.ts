import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreateFolderDto } from '../dto/create-folder.dto';
import { DownloadArchiveDto } from '../dto/download-archive.dto';
import { DownloadFileDto } from '../dto/download-file.dto';
import { GetFileMetadataQueryDto } from '../dto/get-file-metadata.dto';
import {
  ListFilesQueryDto,
  ListPublicFilesQueryDto,
  ListSharedFilesQueryDto,
} from '../dto/list-files.dto';
import { UploadFileDto } from '../dto/upload-file.dto';

type DtoClass = new () => object;

const pathErrors = async (
  dto: DtoClass,
  plain: Record<string, unknown>,
  property = 'path',
): Promise<number> => {
  const errors = await validate(plainToInstance(dto, plain) as object);
  return errors.filter((error) => error.property === property).length;
};

const READS: [string, DtoClass, Record<string, unknown>][] = [
  ['DownloadFileDto', DownloadFileDto, { bucket: 'public' }],
  ['GetFileMetadataQueryDto', GetFileMetadataQueryDto, { bucket: 'public' }],
  ['ListFilesQueryDto', ListFilesQueryDto, { bucket: 'public' }],
  ['ListPublicFilesQueryDto', ListPublicFilesQueryDto, {}],
  ['ListSharedFilesQueryDto', ListSharedFilesQueryDto, {}],
];

describe.each(READS)('%s path (an existing resource)', (_name, dto, extra) => {
  it.each([
    'team/AI & Data/agent__1.0.0/avatar.png',
    'team/Q1: plan, v=2; draft/file.txt',
  ])('accepts %s', async (path) => {
    expect(await pathErrors(dto, { ...extra, path })).toBe(0);
  });

  it.each([
    '/team',
    'team/../secret',
    'team/%2e%2e/secret',
    'team/{x}',
    'team\\secret',
  ])('rejects %s', async (path) => {
    expect(await pathErrors(dto, { ...extra, path })).toBeGreaterThan(0);
  });
});

describe('download archive item path', () => {
  it('accepts an ampersand and rejects traversal', async () => {
    const item = (path: string) =>
      plainToInstance(DownloadArchiveDto, {
        items: [{ bucket: 'public', path, name: 'x', nodeType: 'item' }],
      });
    const run = async (path: string) =>
      (await validate(item(path), { whitelist: true })).length;
    expect(await run('team/AI & Data/file.txt')).toBe(0);
    expect(await run('team/../file.txt')).toBeGreaterThan(0);
  });
});

describe.each([
  ['UploadFileDto', UploadFileDto, 'path'],
  ['CreateFolderDto', CreateFolderDto, 'parentPath'],
])('%s %s (a path this application writes to)', (_name, dto, property) => {
  it.each(['team/AI & Data/file.txt', 'team/a;b', 'team/a,b'])(
    'still rejects %s',
    async (value) => {
      const plain = { bucket: 'my-bucket', [property]: value };
      expect(await pathErrors(dto, plain, property)).toBeGreaterThan(0);
    },
  );
});

describe('a folder path with an ampersand', () => {
  it('is accepted when listing an existing folder', async () => {
    const plain = { bucket: 'public', path: 'team/AI & Data/' };
    expect(await pathErrors(ListFilesQueryDto, plain)).toBe(0);
    expect(await pathErrors(ListPublicFilesQueryDto, plain)).toBe(0);
  });
});
