import { AttachmentType, RequestStatus } from '@epam/ai-dial-chat-shared';
import { describe, expect, it, vi } from 'vitest';
import type { StoredProjectContextFile } from '../../models/project-context-file';
import { ContextFileRejection } from '../../types/context-file-rejection';
import {
  checkContextFiles,
  filterContextFileItems,
  findInvalidContentFiles,
  findRejectedContextFile,
  getContextFilesSize,
  isStoredContextFile,
} from '../context-files';

const limits = {
  allowedExtensions: ['csv', 'pdf', 'xlsx'],
  maxFileBytes: 10,
  maxTotalBytes: 20,
};

const makeFile = (name: string, size: number, type = '') =>
  new File(['x'.repeat(size)], name, { type });

describe('checkContextFiles', () => {
  it('accepts allowed files and shapes them as staged attachments', () => {
    const file = makeFile('tickets.csv', 4, 'text/csv');

    const { accepted, rejected } = checkContextFiles([file], [], limits);

    expect(rejected).toEqual([]);
    expect(accepted).toHaveLength(1);
    expect(accepted[0]).toMatchObject({
      name: 'tickets.csv',
      contentType: 'text/csv',
      status: RequestStatus.Idle,
      file,
    });
    expect(accepted[0].id).toBeTruthy();
  });

  it('counts existing files and only accepted additions against the configured count', () => {
    const { accepted: stored } = checkContextFiles(
      [makeFile('first.csv', 1)],
      [],
      limits,
    );
    const { accepted, rejected } = checkContextFiles(
      [
        makeFile('first.csv', 1),
        makeFile('second.csv', 1),
        makeFile('third.csv', 1),
      ],
      stored,
      { ...limits, maxFiles: 2 },
    );
    expect(accepted.map((file) => file.name)).toEqual(['second.csv']);
    expect(rejected.map((file) => file.reason)).toEqual([
      ContextFileRejection.Duplicate,
      ContextFileRejection.TooManyFiles,
    ]);
  });

  it('infers the content type from the extension when the browser gives none', () => {
    const { accepted } = checkContextFiles(
      [makeFile('report.pdf', 2)],
      [],
      limits,
    );

    expect(accepted[0].contentType).toBe('application/pdf');
  });

  it('matches the extension case-insensitively', () => {
    const { accepted } = checkContextFiles(
      [makeFile('REPORT.PDF', 2)],
      [],
      limits,
    );

    expect(accepted).toHaveLength(1);
  });

  it.each([
    ['notes.docx', 2, ContextFileRejection.UnsupportedType],
    ['noextension', 2, ContextFileRejection.UnsupportedType],
    ['big.csv', 11, ContextFileRejection.TooLarge],
    ['a:b.csv', 2, ContextFileRejection.InvalidName],
    ['files', 2, ContextFileRejection.InvalidName],
    [' padded.csv', 2, ContextFileRejection.InvalidName],
  ])('rejects %s as %s', (name, size, reason) => {
    const { accepted, rejected } = checkContextFiles(
      [makeFile(name, size)],
      [],
      limits,
    );

    expect(accepted).toEqual([]);
    expect(rejected).toEqual([{ name, reason }]);
  });

  it('rejects a name already added', () => {
    const [existing] = checkContextFiles(
      [makeFile('a.csv', 2)],
      [],
      limits,
    ).accepted;

    const { rejected } = checkContextFiles(
      [makeFile('a.csv', 2)],
      [existing],
      limits,
    );

    expect(rejected).toEqual([
      { name: 'a.csv', reason: ContextFileRejection.Duplicate },
    ]);
  });

  it('rejects a duplicate within the same batch', () => {
    const { accepted, rejected } = checkContextFiles(
      [makeFile('a.csv', 2), makeFile('a.csv', 3)],
      [],
      limits,
    );

    expect(accepted).toHaveLength(1);
    expect(rejected).toEqual([
      { name: 'a.csv', reason: ContextFileRejection.Duplicate },
    ]);
  });

  it('counts the running total within one batch against the capacity', () => {
    const { accepted, rejected } = checkContextFiles(
      [makeFile('a.csv', 10), makeFile('b.csv', 10), makeFile('c.csv', 1)],
      [],
      limits,
    );

    expect(accepted.map((attachment) => attachment.name)).toEqual([
      'a.csv',
      'b.csv',
    ]);
    expect(rejected).toEqual([
      { name: 'c.csv', reason: ContextFileRejection.CapacityExceeded },
    ]);
  });

  it('counts the existing files against the capacity', () => {
    const existing = checkContextFiles(
      [makeFile('a.csv', 10), makeFile('b.csv', 9)],
      [],
      limits,
    ).accepted;

    const { rejected } = checkContextFiles(
      [makeFile('c.csv', 2)],
      existing,
      limits,
    );

    expect(getContextFilesSize(existing)).toBe(19);
    expect(rejected[0].reason).toBe(ContextFileRejection.CapacityExceeded);
  });

  it('gives every accepted file a distinct id', () => {
    const { accepted } = checkContextFiles(
      [makeFile('a.csv', 1), makeFile('b.csv', 1)],
      [],
      limits,
    );

    expect(accepted[0].id).not.toBe(accepted[1].id);
  });

  it('rejects a content failure first, in drop order, without using up the count or capacity', () => {
    const bad = makeFile('bad name.pdf', 10);

    const { accepted, rejected } = checkContextFiles(
      [bad, makeFile('a.csv', 10), makeFile('b.csv', 10), makeFile('c.csv', 1)],
      [],
      { ...limits, maxFiles: 3, invalidContent: new Set([bad]) },
    );

    expect(accepted.map((attachment) => attachment.name)).toEqual([
      'a.csv',
      'b.csv',
    ]);
    expect(rejected).toEqual([
      { name: 'bad name.pdf', reason: ContextFileRejection.InvalidContent },
      { name: 'c.csv', reason: ContextFileRejection.CapacityExceeded },
    ]);
  });
});

const stored = (name: string, size: number): StoredProjectContextFile => ({
  id: `stored:${name}`,
  name,
  size,
  contentType: 'text/csv',
  type: AttachmentType.File,
  status: RequestStatus.Idle,
  isStored: true,
});

describe('stored context files', () => {
  it('counts a stored file by its stored size', () => {
    const added = checkContextFiles(
      [makeFile('a.csv', 3)],
      [],
      limits,
    ).accepted;

    expect(getContextFilesSize([stored('s.csv', 15), ...added])).toBe(18);
  });

  it('rejects an incoming file that would exceed the capacity with stored files', () => {
    const { rejected } = checkContextFiles(
      [makeFile('more.csv', 6)],
      [stored('s.csv', 15)],
      limits,
    );

    expect(rejected).toEqual([
      { name: 'more.csv', reason: ContextFileRejection.CapacityExceeded },
    ]);
  });

  it('rejects an incoming file named like a stored one', () => {
    const { rejected } = checkContextFiles(
      [makeFile('s.csv', 1)],
      [stored('s.csv', 1)],
      limits,
    );

    expect(rejected[0].reason).toBe(ContextFileRejection.Duplicate);
  });

  it('tells stored files from newly added ones', () => {
    const [added] = checkContextFiles(
      [makeFile('a.csv', 1)],
      [],
      limits,
    ).accepted;

    expect(isStoredContextFile(stored('s.csv', 1))).toBe(true);
    expect(isStoredContextFile(added)).toBe(false);
  });
});

describe('filterContextFileItems', () => {
  const files = [{ name: 'tickets.csv' }, { name: 'Survey.xlsx' }];

  it('keeps names containing the trimmed query, ignoring case', () => {
    expect(filterContextFileItems(files, '  survey ')).toEqual([
      { name: 'Survey.xlsx' },
    ]);
  });

  it('returns every file for a blank query', () => {
    expect(filterContextFileItems(files, '  ')).toBe(files);
  });
});

/*
 * The same cases as the signature tests in
 * apps/chat-api/src/projects/tests/projects-create.service.spec.ts.
 */
describe('findInvalidContentFiles', () => {
  const bytesFile = (name: string, bytes: BlobPart) => new File([bytes], name);
  const names = (files: File[]) => files.map((file) => file.name);

  it('accepts files whose content matches their extension', async () => {
    const files = [
      bytesFile('report.pdf', '%PDF-1.7 body'),
      bytesFile('REPORT.PDF', '%PDF-1.4'),
      bytesFile('survey.xlsx', new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x01])),
      bytesFile('data.csv', 'a,b\n1,2\n'),
      bytesFile('empty.csv', ''),
      bytesFile('notes.txt', new Uint8Array([0x00, 0x01])),
    ];

    expect(await findInvalidContentFiles(files)).toEqual([]);
  });

  it('rejects files whose content does not match their extension, in input order', async () => {
    const files = [
      bytesFile('bad.pdf', 'this is not a pdf'),
      bytesFile('ok.csv', 'key,value\nk,v\n'),
      bytesFile('survey.xlsx', 'plain text'),
      bytesFile('data.csv', new Uint8Array([0x61, 0x00, 0x62])),
      bytesFile('short.pdf', '%PD'),
    ];

    expect(names(await findInvalidContentFiles(files))).toEqual([
      'bad.pdf',
      'survey.xlsx',
      'data.csv',
      'short.pdf',
    ]);
  });

  it('only looks at the first 8 KiB of a CSV', async () => {
    const late = new Uint8Array(8192 + 1).fill(0x61);
    late[8192] = 0;

    expect(
      await findInvalidContentFiles([bytesFile('late.csv', late)]),
    ).toEqual([]);
  });

  it('treats a file that cannot be read as invalid', async () => {
    const unreadable = bytesFile('broken.pdf', '%PDF-1.7');
    vi.spyOn(unreadable, 'slice').mockImplementation(() => {
      throw new Error('NotReadableError');
    });

    expect(names(await findInvalidContentFiles([unreadable]))).toEqual([
      'broken.pdf',
    ]);
  });
});

describe('findRejectedContextFile', () => {
  const added = checkContextFiles(
    [makeFile('bad.pdf', 4)],
    [],
    limits,
  ).accepted;

  it('returns the newly added file the host context error names', () => {
    expect(
      findRejectedContextFile(added, {
        context: 'Rejected',
        contextFileName: 'bad.pdf',
      }),
    ).toBe(added[0]);
  });

  it('returns nothing once the named file has left the list', () => {
    expect(
      findRejectedContextFile([], {
        context: 'Rejected',
        contextFileName: 'bad.pdf',
      }),
    ).toBeUndefined();
  });

  it('never returns a stored file with that name', () => {
    expect(
      findRejectedContextFile([stored('bad.pdf', 4)], {
        context: 'Rejected',
        contextFileName: 'bad.pdf',
      }),
    ).toBeUndefined();
  });

  it('returns nothing without a context error or a file name', () => {
    expect(
      findRejectedContextFile(added, { contextFileName: 'bad.pdf' }),
    ).toBeUndefined();
    expect(
      findRejectedContextFile(added, { context: 'Rejected' }),
    ).toBeUndefined();
  });
});
