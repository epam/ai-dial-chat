import { ProjectCreateErrorCode } from '@epam/ai-dial-chat-api-client';
import { ProjectFormErrorField } from '@epam/ai-dial-chat-hooks/project';
import { ContextFileRejection } from '@epam/ai-dial-projects';
import { describe, expect, it } from 'vitest';
import { ProjectsI18nKeys } from '../../constants/translation-keys';
import {
  buildProjectFormErrors,
  mapProjectCreateError,
} from '../project-create-errors';

describe('mapProjectCreateError', () => {
  it('puts a taken name on the Name field', () => {
    expect(mapProjectCreateError(ProjectCreateErrorCode.NameTaken)).toEqual({
      field: 'name',
      key: ProjectsI18nKeys.CreateErrorNameTaken,
    });
  });

  it('puts an unknown removed file under Context', () => {
    expect(mapProjectCreateError(ProjectCreateErrorCode.UnknownFile)).toEqual({
      field: 'context',
      key: ProjectsI18nKeys.EditErrorUnknownFile,
    });
  });

  it('leaves a concurrent change and other codes to a toast', () => {
    expect(
      mapProjectCreateError(ProjectCreateErrorCode.ProjectChanged),
    ).toBeNull();
    expect(mapProjectCreateError(undefined)).toBeNull();
  });
});

describe('mapProjectCreateError with a named file', () => {
  it('names the file and why it was rejected', () => {
    expect(
      mapProjectCreateError(ProjectCreateErrorCode.UnsupportedFileType, {
        field: 'bad.pdf',
        allowedExtensions: ['csv', 'pdf', 'xlsx'],
      }),
    ).toEqual({
      field: 'context',
      key: ProjectsI18nKeys.CreateErrorFilesRejected,
      fileName: 'bad.pdf',
      fileRejection: ContextFileRejection.InvalidContent,
    });
  });
});

describe('buildProjectFormErrors', () => {
  const fileRejections = {
    [ContextFileRejection.UnsupportedType]: (name: string) => `${name}: type`,
    [ContextFileRejection.TooLarge]: (name: string) => `${name}: large`,
    [ContextFileRejection.CapacityExceeded]: (name: string) => `${name}: full`,
    [ContextFileRejection.Duplicate]: (name: string) => `${name}: duplicate`,
    [ContextFileRejection.InvalidName]: (name: string) => `${name}: name`,
    [ContextFileRejection.InvalidContent]: (name: string) => `${name}: content`,
  };
  const translate = (key: ProjectsI18nKeys) => `t:${key}`;

  it('shows the per-file message and names the file', () => {
    expect(
      buildProjectFormErrors(
        {
          field: ProjectFormErrorField.Context,
          key: ProjectsI18nKeys.CreateErrorFilesRejected,
          fileName: 'big.pdf',
          fileRejection: ContextFileRejection.TooLarge,
        },
        fileRejections,
        translate,
      ),
    ).toEqual({ context: 'big.pdf: large', contextFileName: 'big.pdf' });
  });

  it('falls back to the generic message and names no file', () => {
    expect(
      buildProjectFormErrors(
        {
          field: ProjectFormErrorField.Context,
          key: ProjectsI18nKeys.CreateErrorFilesRejected,
        },
        fileRejections,
        translate,
      ),
    ).toEqual({
      context: `t:${ProjectsI18nKeys.CreateErrorFilesRejected}`,
      contextFileName: undefined,
    });
  });

  it('puts a name error on the Name field', () => {
    expect(
      buildProjectFormErrors(
        {
          field: ProjectFormErrorField.Name,
          key: ProjectsI18nKeys.CreateErrorNameTaken,
        },
        fileRejections,
        translate,
      ),
    ).toEqual({ name: `t:${ProjectsI18nKeys.CreateErrorNameTaken}` });
  });
});
