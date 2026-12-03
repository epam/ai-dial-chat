import { CatalogCreationType } from '@epam/ai-dial-chat-api-client';
import type { ApplicationEditorPageDefinition } from '../../../models/application-editor';
import { ApplicationEditorKind } from '../../../types/application-editor';
import { EditorQuery } from '../../../types/editor-query';
import ToolsetApplicationEditor from '../toolset/ToolsetApplicationEditor';

/* The toolset's post-save login and OAuth flow live in its own library container, so it renders its own page body. */
export const toolsetDefinition: ApplicationEditorPageDefinition = {
  kind: ApplicationEditorKind.Toolset,
  creationType: CatalogCreationType.Toolset,
  idQueryParam: EditorQuery.Id,
  renderPage: () => <ToolsetApplicationEditor />,
};
