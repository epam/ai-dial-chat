import { describe, expect, it } from 'vitest';
import { isPublishFolderPath } from './publish-folder-path.validator';

describe('isPublishFolderPath', () => {
  it.each([
    '',
    'Organization/Demo Folder/Operations/AI & Data',
    'Organization/R&D',
    'Organization/Q1: plan, v=2; draft',
    'Organization/v1..2',
    'Organization/Data Science',
    'Organization/Ünï çödé/日本語',
    'Organization/a%5cb',
    'Organization/100%',
    'Organization/%252e%252e/x',
    'Organization/\u007f',
    'Organization//double',
  ])('accepts %s', (value) => {
    expect(isPublishFolderPath(value)).toBe(true);
  });

  it.each([
    '/Organization',
    '..',
    '.',
    'Organization/../secret',
    'Organization/./secret',
    'Organization/%2e%2e/secret',
    'Organization%2F..%2Fsecret',
    'Organization/{x}',
    'Organization/"quoted"',
    'Organization\\secret',
    'Organization/tab\there',
    'Organization/a\u0000b',
    'Organization/a\u001fb',
    'Organization/new\nline',
    '%2e%2e',
    'a/%2E/b',
  ])('rejects %s', (value) => {
    expect(isPublishFolderPath(value)).toBe(false);
  });

  it.each([null, undefined, 42, {}])('rejects non-string %s', (value) => {
    expect(isPublishFolderPath(value)).toBe(false);
  });
});
