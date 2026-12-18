import { ProjectCreateErrorCode } from '@epam/ai-dial-chat-api-client';
import { ContextFileRejection } from '@epam/ai-dial-projects';
import { describe, expect, it } from 'vitest';
import { ProjectsI18nKeys } from '../../constants/translation-keys';
import { getProjectCreateFormErrors } from '../project-create-errors';

describe('getProjectCreateFormErrors', () => {
  const fileRejections = {
    [ContextFileRejection.UnsupportedType]: (name: string) => `${name}: type`,
    [ContextFileRejection.TooLarge]: (name: string) => `${name}: large`,
    [ContextFileRejection.CapacityExceeded]: (name: string) => `${name}: full`,
    [ContextFileRejection.Duplicate]: (name: string) => `${name}: duplicate`,
    [ContextFileRejection.InvalidName]: (name: string) => `${name}: name`,
    [ContextFileRejection.InvalidContent]: (name: string) => `${name}: content`,
  };
  const translate = (key: ProjectsI18nKeys) => `t:${key}`;
  const allowedExtensions = ['csv', 'pdf', 'xlsx'];
  const getErrors = (code: string | undefined, field?: string) =>
    getProjectCreateFormErrors(
      code,
      { field, allowedExtensions },
      fileRejections,
      translate,
    );

  it('puts a taken name on the Name field', () => {
    expect(getErrors(ProjectCreateErrorCode.NameTaken, 'name')).toEqual({
      name: `t:${ProjectsI18nKeys.CreateErrorNameTaken}`,
    });
  });

  it('puts an unknown removed file under Context', () => {
    expect(getErrors(ProjectCreateErrorCode.UnknownFile)).toEqual({
      context: `t:${ProjectsI18nKeys.EditErrorUnknownFile}`,
      contextFileName: undefined,
    });
  });

  it('shows the per-file message and names the file', () => {
    expect(getErrors(ProjectCreateErrorCode.FileTooLarge, 'big.pdf')).toEqual({
      context: 'big.pdf: large',
      contextFileName: 'big.pdf',
    });
  });

  it('reads an unsupported type with an allowed extension as a content rejection', () => {
    expect(
      getErrors(ProjectCreateErrorCode.UnsupportedFileType, 'bad.pdf'),
    ).toEqual({ context: 'bad.pdf: content', contextFileName: 'bad.pdf' });
  });

  it('falls back to the generic message and names no file', () => {
    expect(
      getErrors(ProjectCreateErrorCode.CapacityExceeded, 'big.pdf'),
    ).toEqual({
      context: `t:${ProjectsI18nKeys.CreateErrorFilesRejected}`,
      contextFileName: undefined,
    });
  });

  it('leaves a concurrent change and other codes to a toast', () => {
    expect(getErrors(ProjectCreateErrorCode.ProjectChanged)).toBeNull();
    expect(getErrors(undefined)).toBeNull();
  });
});
