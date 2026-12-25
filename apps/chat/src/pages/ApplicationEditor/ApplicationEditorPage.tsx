import type { FC, ReactNode } from 'react';
import { memo, useState } from 'react';
import { useSearchParams } from 'react-router';
import RequireCatalogCreation from '../../components/RequireCatalogCreation/RequireCatalogCreation';
import { useDeployments } from '../../context/DeploymentsContext';
import { ApplicationEditorKind } from '../../types/application-editor';
import { AppsEditorQuery } from '../../types/apps-editor';
import {
  isApplicationEditorPageDefinition,
  resolveApplicationCreationCheck,
  resolveSchemaEditorKind,
} from '../../utils/application-editor';
import ApplicationFormEditor from './ApplicationFormEditor';
import { APPLICATION_EDITOR_DEFINITIONS } from './definitions';

interface Props {
  kind: ApplicationEditorKind;
}

/** An open editor session, and the key that remounts the editor for a new one. */
interface EditorSession {
  /** The route kind and schema the session was opened for. */
  target: string;
  /** The kind it edits; `undefined` while the schema list that decides it is still loading. */
  kind: ApplicationEditorKind | undefined;
  key: number;
}

const ApplicationEditorPage: FC<Props> = ({ kind }) => {
  const [searchParams] = useSearchParams();
  const { schemas, isLoading } = useDeployments();
  const isSchemaRoute = kind === ApplicationEditorKind.QuickApp;
  const schemaId = searchParams.get(AppsEditorQuery.Schema);
  // The apps editor route serves every schema; its schema decides between the embedded editor and the schema form.
  const resolvedKind = isSchemaRoute
    ? resolveSchemaEditorKind(schemas, schemaId)
    : kind;

  /*
   * Waits for the schema list, so a schema-form app does not flash the
   * embedded-editor layout first; meanwhile the editor header shows over skeletons.
   */
  const isSchemaListLoading =
    isSchemaRoute && isLoading && schemas.length === 0;

  /*
   * While the schema list loads, the session has no kind yet and the editor
   * shows a provisional one over its loading skeleton. The kind the list
   * resolves to takes over that same mount, so the header, its focus and the
   * skeleton carry on. Another route kind or schema, or a later change of
   * kind, is a new session.
   */
  const target = `${kind}:${schemaId ?? ''}`;
  const [session, setSession] = useState<EditorSession>(() => ({
    target,
    kind: isSchemaListLoading ? undefined : resolvedKind,
    key: 0,
  }));
  const isNewTarget = session.target !== target;
  if (isNewTarget || (!isSchemaListLoading && session.kind !== resolvedKind)) {
    setSession({
      target,
      kind: isSchemaListLoading ? undefined : resolvedKind,
      key:
        isNewTarget || session.kind !== undefined
          ? session.key + 1
          : session.key,
    });
  }
  const isKindPending = session.kind === undefined;
  const definition =
    APPLICATION_EDITOR_DEFINITIONS[session.kind ?? resolvedKind];

  // Guards an unknown kind at runtime, e.g. a stale route.
  if (!definition) return null;

  const creationCheck = resolveApplicationCreationCheck(
    definition.creationType,
    searchParams,
    schemas,
    isLoading,
  );
  /* An id is what puts every editor in edit mode; without one it creates. */
  const isCreateMode = !searchParams.get(definition.idQueryParam);

  let content: ReactNode;
  if (isApplicationEditorPageDefinition(definition)) {
    content = definition.renderPage();
  } else {
    content = (
      <ApplicationFormEditor
        definition={definition}
        creationCheck={creationCheck}
        isKindPending={isKindPending}
      />
    );
  }

  return (
    <RequireCatalogCreation
      // A new session starts a fresh form, its creation checked afresh.
      key={session.key}
      isCreateMode={isCreateMode}
      {...creationCheck}
    >
      {content}
    </RequireCatalogCreation>
  );
};

export default memo(ApplicationEditorPage);
