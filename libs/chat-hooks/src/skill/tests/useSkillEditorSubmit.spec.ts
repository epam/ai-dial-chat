import {
  SkillFileNodeKind,
  type SkillEditorValues,
} from '@epam/ai-dial-skill-editor';
import { act, renderHook } from '@testing-library/react';
import { createRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isResourceCreateAdapter,
  ResourceSaveError,
} from '../../catalog/resource-save-adapter';
import type { SkillFileContent } from '../skill-file-preview';
import type {
  SkillEditorSubmitClient,
  SkillEditorSubmitMessages,
  UseSkillEditorSubmitParams,
} from '../useSkillEditorSubmit';
import { useSkillEditorSubmit } from '../useSkillEditorSubmit';

const PASTED_MANIFEST = [
  '---',
  'name: pdf',
  'display_name: PDF Tools',
  'description: Work with PDF files',
  '---',
  '',
  '# PDF Tools',
].join('\n');

const messages: SkillEditorSubmitMessages = {
  required: 'This field is required',
  tooLong: (maxLength) => `Use ${maxLength} characters or fewer.`,
  instructionsFrontmatter: 'Front matter belongs in the fields above',
  nameInvalid: 'Invalid name',
  nameConflict: 'Name already taken',
  archiveTooLarge: 'Too large',
  serviceUnavailable: 'Unavailable',
  pathInvalid: 'Invalid path',
  saveError: 'Save failed',
  saveSuccessTitle: 'Created',
  createSuccess: (name) => `Created ${name}`,
  updateSuccessTitle: 'Updated',
  updateSuccess: (name) => `Updated ${name}`,
  conflictMessage: 'Changed elsewhere',
};

const makeClient = (): SkillEditorSubmitClient => ({
  createSkill: vi.fn().mockResolvedValue({ etag: 'etag-2' }),
  updateSkill: vi.fn().mockResolvedValue({ etag: 'etag-2' }),
});

const makeValues = (
  overrides: Partial<SkillEditorValues> = {},
): SkillEditorValues => ({
  name: 'my-copy',
  description: 'My own description',
  instructions: '# My instructions',
  ...overrides,
});

interface Harness {
  client: SkillEditorSubmitClient;
  frontmatterRef: React.MutableRefObject<Record<string, unknown>>;
  params: UseSkillEditorSubmitParams;
}

const makeHarness = (isEditMode: boolean): Harness => {
  const client = makeClient();
  const frontmatterRef = createRef<
    Record<string, unknown>
  >() as React.MutableRefObject<Record<string, unknown>>;
  frontmatterRef.current = isEditMode
    ? { name: 'my-copy', description: 'Stored description', version: '1.2' }
    : {};

  const filesContentRef = createRef<
    Map<string, SkillFileContent>
  >() as React.MutableRefObject<Map<string, SkillFileContent>>;
  filesContentRef.current = new Map();

  const loadedPathRef = createRef<
    string | undefined
  >() as React.MutableRefObject<string | undefined>;
  loadedPathRef.current = isEditMode ? 'my-copy' : undefined;

  const etagRef = createRef<string | undefined>() as React.MutableRefObject<
    string | undefined
  >;
  etagRef.current = isEditMode ? 'etag-1' : undefined;

  return {
    client,
    frontmatterRef,
    params: {
      bucket: 'bucket-1',
      isEditMode,
      files: [],
      filesContentRef,
      frontmatterRef,
      loadedPathRef,
      etagRef,
      returnUrl: '/catalog',
      refetchSkills: vi.fn().mockResolvedValue(undefined),
      client,
      messages,
      onNavigate: vi.fn(),
      onNotify: vi.fn(),
    },
  };
};

describe('useSkillEditorSubmit length limits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('blocks a submit whose name, description and instructions are over their limits', async () => {
    const { client, params } = makeHarness(false);
    const { result } = renderHook(() => useSkillEditorSubmit(params));

    await act(async () => {
      await result.current.handleSubmit(
        makeValues({
          name: 'a'.repeat(257),
          description: 'a'.repeat(2001),
          instructions: 'a'.repeat(50001),
        }),
      );
    });

    expect(result.current.errors).toEqual({
      name: 'Use 256 characters or fewer.',
      description: 'Use 2000 characters or fewer.',
      instructions: 'Use 50000 characters or fewer.',
    });
    expect(client.createSkill).not.toHaveBeenCalled();
  });

  it('shows the too-long message while typing and clears it once back under the limit', () => {
    const { params } = makeHarness(false);
    const { result } = renderHook(() => useSkillEditorSubmit(params));

    act(() => {
      result.current.handleValuesChange(makeValues({ name: 'a'.repeat(257) }));
    });
    expect(result.current.errors.name).toBe('Use 256 characters or fewer.');

    act(() => {
      result.current.handleValuesChange(makeValues({ name: 'a'.repeat(256) }));
    });
    expect(result.current.errors.name).toBeUndefined();
  });
});

describe('useSkillEditorSubmit front-matter guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('blocks a create whose instructions open with a front-matter block', async () => {
    const { client, params } = makeHarness(false);
    const { result } = renderHook(() => useSkillEditorSubmit(params));

    await act(async () => {
      await result.current.handleSubmit(
        makeValues({ instructions: PASTED_MANIFEST }),
      );
    });

    expect(result.current.errors.instructions).toBe(
      messages.instructionsFrontmatter,
    );
    expect(client.createSkill).not.toHaveBeenCalled();
  });

  it('blocks an edit save and leaves the loaded frontmatter untouched', async () => {
    const { client, frontmatterRef, params } = makeHarness(true);
    const { result } = renderHook(() => useSkillEditorSubmit(params));

    await act(async () => {
      await result.current.handleSubmit(
        makeValues({ instructions: PASTED_MANIFEST }),
      );
    });

    expect(result.current.errors.instructions).toBe(
      messages.instructionsFrontmatter,
    );
    expect(client.updateSkill).not.toHaveBeenCalled();
    expect(frontmatterRef.current).toEqual({
      name: 'my-copy',
      description: 'Stored description',
      version: '1.2',
    });
  });

  it('builds a manifest with exactly one front-matter block for a clean body', async () => {
    const { client, params } = makeHarness(false);
    const { result } = renderHook(() => useSkillEditorSubmit(params));

    await act(async () => {
      await result.current.handleSubmit(makeValues());
    });

    expect(client.createSkill).toHaveBeenCalledOnce();
    const manifest = vi.mocked(client.createSkill).mock.calls[0][2];
    expect(manifest.indexOf('---')).toBe(0);
    expect(manifest.split(/^---[ \t]*$/m)).toHaveLength(3);
  });

  it('prefers the required-field message over the front-matter message', async () => {
    const { client, params } = makeHarness(false);
    const { result } = renderHook(() => useSkillEditorSubmit(params));

    await act(async () => {
      await result.current.handleSubmit(makeValues({ instructions: '   ' }));
    });

    expect(result.current.errors.instructions).toBe(messages.required);
    expect(client.createSkill).not.toHaveBeenCalled();
  });

  it('lets a body containing a later horizontal rule through', async () => {
    const { client, params } = makeHarness(false);
    const { result } = renderHook(() => useSkillEditorSubmit(params));

    await act(async () => {
      await result.current.handleSubmit(
        makeValues({ instructions: '# Heading\n\nProse.\n\n---\n\nMore.' }),
      );
    });

    expect(result.current.errors.instructions).toBeUndefined();
    expect(client.createSkill).toHaveBeenCalledOnce();
  });
});

describe('useSkillEditorSubmit navigation', () => {
  it('uses the host-provided destination for a created skill', async () => {
    const { params } = makeHarness(false);
    params.getCreateReturnUrl = (path) =>
      `/catalog?itemId=skills%2Fbucket-1%2F${path}`;

    const { result } = renderHook(() => useSkillEditorSubmit(params));

    await act(async () => {
      await result.current.handleSubmit(makeValues({ name: 'New skill' }));
    });

    expect(params.onNavigate).toHaveBeenCalledWith(
      '/catalog?itemId=skills%2Fbucket-1%2Fnew-skill',
    );
  });
});

describe('useSkillEditorSubmit retryable failures', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /*  reads , and only when it looks like a Response. */
  /* `getApiErrorStatus` reads `error.response`, and only when it looks like a Response. */
  const rejectWith = (status: number) =>
    Object.assign(new Error(`HTTP ${status}`), {
      response: { status, json: () => Promise.resolve({}) },
    });

  it('offers a retry when the service is unavailable', async () => {
    const { client, params } = makeHarness(false);
    vi.mocked(client.createSkill).mockRejectedValueOnce(rejectWith(503));
    const { result } = renderHook(() => useSkillEditorSubmit(params));

    await act(async () => {
      await result.current.handleSubmit(makeValues());
    });

    expect(result.current.submitError).toBe(messages.serviceUnavailable);
    expect(result.current.isSubmitErrorRetryable).toBe(true);
  });

  it('re-sends the failed attempt and clears the error once it succeeds', async () => {
    const { client, params } = makeHarness(false);
    vi.mocked(client.createSkill).mockRejectedValueOnce(rejectWith(503));
    const { result } = renderHook(() => useSkillEditorSubmit(params));

    await act(async () => {
      await result.current.handleSubmit(makeValues());
    });

    await act(async () => {
      result.current.retrySubmit();
    });

    expect(client.createSkill).toHaveBeenCalledTimes(2);
    expect(client.createSkill).toHaveBeenLastCalledWith(
      'bucket-1',
      'my-copy',
      expect.stringContaining('name: my-copy'),
      [],
      [],
    );
    expect(result.current.submitError).toBeUndefined();
    expect(result.current.isSubmitErrorRetryable).toBe(false);
  });

  it('rebuilds the payload on retry when a file was replaced after the failure', async () => {
    const { client, params } = makeHarness(false);
    const encode = (text: string) => new TextEncoder().encode(text);
    params.filesContentRef.current.set('notes.md', { bytes: encode('old') });
    const files = [
      { path: 'notes.md', name: 'notes.md', kind: SkillFileNodeKind.File },
    ];
    vi.mocked(client.createSkill).mockRejectedValueOnce(rejectWith(503));
    const { result, rerender } = renderHook(
      (props: { contentRevisions: Record<string, number> }) =>
        useSkillEditorSubmit({ ...params, files, ...props }),
      { initialProps: { contentRevisions: {} } },
    );

    await act(async () => {
      await result.current.handleSubmit(makeValues());
    });
    params.filesContentRef.current.set('notes.md', { bytes: encode('new') });
    rerender({ contentRevisions: { 'notes.md': 1 } });
    await act(async () => {
      result.current.retrySubmit();
    });

    const [, , , , sentFiles] = vi.mocked(client.createSkill).mock.calls[1];
    expect(await sentFiles[0].text()).toBe('new');
  });

  it('offers no retry for a failure a re-send cannot clear', async () => {
    const { client, params } = makeHarness(false);
    vi.mocked(client.createSkill).mockRejectedValueOnce(rejectWith(413));
    const { result } = renderHook(() => useSkillEditorSubmit(params));

    await act(async () => {
      await result.current.handleSubmit(makeValues());
    });

    expect(result.current.submitError).toBe(messages.archiveTooLarge);
    expect(result.current.isSubmitErrorRetryable).toBe(false);
  });

  it('does nothing when retried before any submit', async () => {
    const { client, params } = makeHarness(false);
    const { result } = renderHook(() => useSkillEditorSubmit(params));

    await act(async () => {
      result.current.retrySubmit();
    });

    expect(client.createSkill).not.toHaveBeenCalled();
  });
});

describe('useSkillEditorSubmit empty folders', () => {
  it('sends an empty folder as a zero-byte marker on an edit save', async () => {
    const { client, params } = makeHarness(true);
    params.files = [
      { path: 'docs', name: 'docs', kind: SkillFileNodeKind.Folder },
    ];
    const { result } = renderHook(() => useSkillEditorSubmit(params));

    await act(async () => {
      await result.current.handleSubmit(makeValues());
    });

    expect(client.updateSkill).toHaveBeenCalledOnce();
    const [, , , filePaths, blobs] = vi.mocked(client.updateSkill).mock
      .calls[0];
    expect(filePaths).toEqual(['docs/.dial_folder']);
    expect(blobs.map((blob) => blob.size)).toEqual([0]);
  });
});

describe('useSkillEditorSubmit with the Save panel', () => {
  const statusError = (status: number) =>
    Object.assign(new Error(`status ${status}`), {
      response: new Response(null, { status }),
    });

  it('hands a validated create to the panel instead of writing it', async () => {
    const { client, params } = makeHarness(false);
    params.onSaveRequest = vi.fn();
    const { result } = renderHook(() => useSkillEditorSubmit(params));

    await act(async () => {
      await result.current.handleSubmit(makeValues({ name: 'New skill' }));
    });

    expect(client.createSkill).not.toHaveBeenCalled();
    expect(params.onNavigate).not.toHaveBeenCalled();
    expect(params.onSaveRequest).toHaveBeenCalledOnce();
    const adapter = vi.mocked(params.onSaveRequest!).mock.lastCall?.[0];
    if (!adapter || !isResourceCreateAdapter(adapter)) {
      throw new Error('Expected a create adapter');
    }

    await expect(adapter.createIn(['team-a'])).resolves.toEqual({
      id: 'skills/bucket-1/team-a/new-skill',
    });
    expect(client.createSkill).toHaveBeenCalledWith(
      'bucket-1',
      'team-a/new-skill',
      expect.any(String),
      [],
      [],
    );
    expect(params.refetchSkills).toHaveBeenCalledOnce();
    expect(params.onNotify).not.toHaveBeenCalled();
  });

  it('offers a direct write into an org unit on both adapters when a publish client is given', async () => {
    const publishClient = {
      copyCatalogEntityToOrgUnit: vi
        .fn()
        .mockResolvedValue({ id: 'skills/public/Acme/new-skill' }),
    };
    const create = makeHarness(false);
    create.params.publishClient = publishClient;
    create.params.onSaveRequest = vi.fn();
    const { result } = renderHook(() => useSkillEditorSubmit(create.params));
    await act(async () => {
      await result.current.handleSubmit(makeValues({ name: 'New skill' }));
    });
    const adapter = vi.mocked(create.params.onSaveRequest!).mock.lastCall?.[0];

    await adapter?.saveIntoOrgUnit?.('skills/bucket-1/new-skill', ['Acme']);

    expect(publishClient.copyCatalogEntityToOrgUnit).toHaveBeenCalledWith(
      'skill',
      'skills/bucket-1/new-skill',
      { folderPath: 'Acme' },
    );

    const edit = makeHarness(true);
    edit.params.publishClient = publishClient;
    edit.params.onSaveRequest = vi.fn();
    const { result: editResult } = renderHook(() =>
      useSkillEditorSubmit(edit.params),
    );
    await act(async () => {
      await editResult.current.handleSubmit(makeValues());
    });
    expect(
      vi.mocked(edit.params.onSaveRequest!).mock.lastCall?.[0].saveIntoOrgUnit,
    ).toBeTypeOf('function');
  });

  it('offers no direct write without a publish client', async () => {
    const { params } = makeHarness(false);
    params.onSaveRequest = vi.fn();
    const { result } = renderHook(() => useSkillEditorSubmit(params));
    await act(async () => {
      await result.current.handleSubmit(makeValues());
    });

    expect(
      vi.mocked(params.onSaveRequest!).mock.lastCall?.[0].saveIntoOrgUnit,
    ).toBeUndefined();
  });

  it('turns a 409 on create into the name-conflict message', async () => {
    const { client, params } = makeHarness(false);
    vi.mocked(client.createSkill).mockRejectedValue(statusError(409));
    params.onSaveRequest = vi.fn();
    const { result } = renderHook(() => useSkillEditorSubmit(params));
    await act(async () => {
      await result.current.handleSubmit(makeValues());
    });
    const adapter = vi.mocked(params.onSaveRequest!).mock.lastCall?.[0];
    if (!adapter || !isResourceCreateAdapter(adapter)) {
      throw new Error('Expected a create adapter');
    }

    const promise = adapter.createIn([]);
    await expect(promise).rejects.toBeInstanceOf(ResourceSaveError);
    await expect(promise).rejects.toThrow(messages.nameConflict);
  });

  it('saves in place with the loaded ETag and moves through the client', async () => {
    const { client, params } = makeHarness(true);
    client.moveSkill = vi
      .fn()
      .mockResolvedValue({ id: 'skills/bucket-1/team-a/my-copy' });
    params.onSaveRequest = vi.fn();
    const { result } = renderHook(() => useSkillEditorSubmit(params));
    await act(async () => {
      await result.current.handleSubmit(makeValues());
    });
    const adapter = vi.mocked(params.onSaveRequest!).mock.lastCall?.[0];
    if (!adapter || isResourceCreateAdapter(adapter)) {
      throw new Error('Expected an edit adapter');
    }

    await expect(adapter.saveInPlace()).resolves.toEqual({
      id: 'skills/bucket-1/my-copy',
    });
    expect(vi.mocked(client.updateSkill).mock.lastCall?.[5]).toBe('etag-1');
    await expect(
      adapter.move('skills/bucket-1/my-copy', ['team-a']),
    ).resolves.toEqual({ id: 'skills/bucket-1/team-a/my-copy' });
    expect(client.moveSkill).toHaveBeenCalledWith('my-copy', 'team-a');
  });

  describe('in-place edit without a panel', () => {
    it('writes to the loaded bucket and path with the loaded ETag, then notifies and leaves', async () => {
      const { client, params } = makeHarness(true);
      params.bucket = 'public';
      params.loadedPathRef.current = 'Delivery/Teams/my-copy';
      const { result } = renderHook(() => useSkillEditorSubmit(params));

      await act(async () => {
        await result.current.handleSubmit(makeValues());
      });

      expect(client.updateSkill).toHaveBeenCalledOnce();
      const [bucket, path, , , , etag] = vi.mocked(client.updateSkill).mock
        .calls[0];
      expect([bucket, path, etag]).toEqual([
        'public',
        'Delivery/Teams/my-copy',
        'etag-1',
      ]);
      expect(params.etagRef.current).toBe('etag-2');
      expect(params.onNotify).toHaveBeenCalledWith(
        expect.objectContaining({ title: messages.updateSuccessTitle }),
      );
      expect(params.onNavigate).toHaveBeenCalledWith('/catalog');
    });

    it('shows the stale-edit conflict for a 412 and nothing on the Name field', async () => {
      const { client, params } = makeHarness(true);
      vi.mocked(client.updateSkill).mockRejectedValue(statusError(412));
      const { result } = renderHook(() => useSkillEditorSubmit(params));

      await act(async () => {
        await result.current.handleSubmit(makeValues());
      });

      expect(result.current.conflict).toEqual({
        message: messages.conflictMessage,
      });
      expect(result.current.errors.name).toBeUndefined();
      expect(params.onNavigate).not.toHaveBeenCalled();
    });

    it.each([403, 409])(
      'shows the generic save error for a %s and nothing on the read-only Name field',
      async (status) => {
        const { client, params } = makeHarness(true);
        vi.mocked(client.updateSkill).mockRejectedValue(statusError(status));
        const { result } = renderHook(() => useSkillEditorSubmit(params));

        await act(async () => {
          await result.current.handleSubmit(makeValues());
        });

        expect(result.current.errors.name).toBeUndefined();
        expect(result.current.submitError).toBe(messages.saveError);
        expect(result.current.conflict).toBeUndefined();
        expect(params.onNavigate).not.toHaveBeenCalled();
      },
    );
  });

  it('reports a stale edit as a conflict and as the panel error', async () => {
    const { client, params } = makeHarness(true);
    vi.mocked(client.updateSkill).mockRejectedValue(statusError(412));
    params.onSaveRequest = vi.fn();
    const { result } = renderHook(() => useSkillEditorSubmit(params));
    await act(async () => {
      await result.current.handleSubmit(makeValues());
    });
    const adapter = vi.mocked(params.onSaveRequest!).mock.lastCall?.[0];
    if (!adapter || isResourceCreateAdapter(adapter)) {
      throw new Error('Expected an edit adapter');
    }

    await act(async () => {
      await expect(adapter.saveInPlace()).rejects.toThrow(
        messages.conflictMessage,
      );
    });
    expect(result.current.conflict).toEqual({
      message: messages.conflictMessage,
    });
  });

  it('keeps validation inline and opens no panel for an invalid form', async () => {
    const { params } = makeHarness(false);
    params.onSaveRequest = vi.fn();
    const { result } = renderHook(() => useSkillEditorSubmit(params));
    await act(async () => {
      await result.current.handleSubmit(makeValues({ instructions: '' }));
    });
    expect(params.onSaveRequest).not.toHaveBeenCalled();
    expect(result.current.errors.instructions).toBe(messages.required);
  });
});
