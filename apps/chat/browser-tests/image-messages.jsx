import {
  AttachmentCanvasProvider,
  AttachmentContentType,
  useAttachmentCanvas,
} from '@epam/ai-dial-attachment-canvas';
import { MessageRole } from '@epam/ai-dial-chat-shared';
import i18n from 'i18next';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { initReactI18next } from 'react-i18next';
import ConversationMessageItem from '../src/components/ConversationView/ConversationMessageItem';
import McpAppCanvasContainer from '../src/components/McpAppCanvasContainer/McpAppCanvasContainer';
import { AppConfigContext } from '../src/context/AppConfigContext';
import { MarkdownImagePolicyHost } from '../src/context/MarkdownImagePolicyHost';
import { ThemeContext } from '../src/context/ThemeContext';
import { UiFeaturesContext } from '../src/context/UiFeaturesContext';
import { getThemeAssetUrl } from '../src/server-api/themes.api';

await i18n.use(initReactI18next).init({
  lng: 'de',
  resources: {
    de: { translation: { chat: { blockedExternalImage: 'Bild blockiert' } } },
  },
});
const root = createRoot(document.getElementById('root'));
const CanvasProbe = ({ url }) => {
  const { openCanvas, isOpen } = useAttachmentCanvas();
  return (
    <>
      <button
        data-canvas-open={isOpen}
        onClick={() =>
          openCanvas({ type: AttachmentContentType.Image, url }, 'Canvas image')
        }
      >
        Open canvas image
      </button>
      <McpAppCanvasContainer />
    </>
  );
};

const common = {
  index: 0,
  totalCount: 1,
  deploymentLookup: {},
  tooltips: {},
  ariaLabels: {},
  mcpAppTools: [],
  stepsLabel: String,
  formatStatusModelChangedBody: () => '',
};
const image = (url) => ({ title: 'chart.png', type: 'image/png', url });

/*
 * Streaming and restored messages, including the read-only view used by
 * shared and published conversations, all reach this same message item.
 */
window.renderMessage = ({
  allowed,
  ui,
  denied,
  streaming,
  readOnly,
  revoke,
  id,
  inline,
}) => {
  const editing = id === 'edit';
  const msg = {
    role: editing ? MessageRole.User : MessageRole.Assistant,
    content: `![chart](${allowed}/chart-${id}.png) ![blocked](${denied}/markdown-${id}.png)`,
    custom_content: {
      attachments: [
        image(`${allowed}/attachment-${id}.png`),
        image(`${denied}/attachment-${id}.png`),
        image(`${ui}/only-ui-${id}.png`),
        {
          ...image(`${denied}/link-${id}.png`),
          reference_url: denied + '/ref.png',
        },
        {
          ...image('files/bucket/local.png'),
          reference_type: 'text/html',
          reference_url: denied + '/article',
        },
        {
          title: 'report.pdf',
          type: 'application/pdf',
          url: 'files/bucket/report.pdf',
          reference_url: denied + '/fig.png',
        },
        image('files//missing-bucket.png'),
        { ...image(undefined), title: 'local.png', data: inline },
        image(getThemeAssetUrl('logo.png')),
        image('projects/bucket/project/files/artifacts/plot.png'),
      ],
    },
  };
  const config = {
    contentImageAllowedOrigins: revoke ? [] : [allowed],
    uiImageAllowedOrigins: [ui],
    applicationVisualizers: {},
  };
  root.render(
    <AppConfigContext.Provider value={{ status: 'ready', config }}>
      <UiFeaturesContext.Provider value={{ isEnabled: () => false }}>
        <ThemeContext.Provider
          value={{ colorScheme: 'light', currentTheme: 'light' }}
        >
          <MarkdownImagePolicyHost>
            <AttachmentCanvasProvider>
              {id === 'read-only' && (
                <CanvasProbe url={allowed + '/canvas.png'} />
              )}
              <ConversationMessageItem
                key={id}
                {...common}
                msg={msg}
                editMessageAriaLabel="Edit message"
                editMessage="Hello"
                isAttachmentsEnabled
                editingMessageIndexes={editing ? new Set([0]) : undefined}
                isAssistantTyping={streaming}
                isStarterSelectionDisabled={readOnly}
                onRegenerateMessage={readOnly ? undefined : () => undefined}
              />
            </AttachmentCanvasProvider>
          </MarkdownImagePolicyHost>
        </ThemeContext.Provider>
      </UiFeaturesContext.Provider>
    </AppConfigContext.Provider>,
  );
};
