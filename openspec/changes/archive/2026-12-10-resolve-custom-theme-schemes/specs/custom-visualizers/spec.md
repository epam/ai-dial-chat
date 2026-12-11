## MODIFIED Requirements

### Requirement: `SEND_VISUALIZE_DATA` payload shape

The `SEND_VISUALIZE_DATA` request payload SHALL match the `AttachmentData` type:

```ts
interface AttachmentData {
  mimeType: string;
  visualizerData: CustomVisualizerData;
}

interface CustomVisualizerData {
  layout: CustomVisualizerDataLayout;
  // opaque attachment payload consumed by the third-party visualizer
  [key: string]: unknown;
}

interface CustomVisualizerDataLayout {
  width?: number;
  height?: number;
  mobileHeight?: number;
  themeId: string;
  colorScheme?: VisualizerColorScheme;
}

enum VisualizerColorScheme {
  Light = 'light',
  Dark = 'dark',
}
```

`CustomVisualizerDataLayout` MUST NOT carry any authentication or identity fields — specifically `logInHint`, `providerId`, and `accessToken` MUST NOT be present in the type. The layout describes presentation only. `colorScheme` is the resolved scheme of the host's theme, so a visualizer that does not know a custom `themeId` can still pick its light or dark look; it is optional so existing hosts stay valid.

#### Scenario: layout carries theme id

- **WHEN** the host sends `SEND_VISUALIZE_DATA`
- **THEN** `payload.visualizerData.layout.themeId` equals the current theme id from the host's theme context

#### Scenario: layout carries the colour scheme

- **WHEN** the host sends `SEND_VISUALIZE_DATA` while the resolved theme is `acme-night` with `colorScheme: "dark"`
- **THEN** `payload.visualizerData.layout.themeId` is `acme-night` and `payload.visualizerData.layout.colorScheme` is `dark`
