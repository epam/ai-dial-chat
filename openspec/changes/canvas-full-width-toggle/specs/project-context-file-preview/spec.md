## MODIFIED Requirements

### Requirement: The canvas is mounted and laid out on every project page

`AttachmentCanvasContainer` in `apps/chat/src/app/app.tsx` SHALL also be mounted on the New project, edit and view routes (`ROUTES.ProjectCreate`, `ROUTES.ProjectEdit`, `ROUTES.ProjectView`), in addition to the file-manager and conversation routes. It is not gated by the attachments-manager overlay feature, which gates only the conversation route. The project chat route keeps its conversation behavior.

- **Desktop.** The canvas takes the inline-end side and the page content shrinks beside it, as the conversation page does. Its default and resizable width are the conversation route's (`resolveCanvasWidth`), not a fixed split.
- **View page.** While the canvas holds a file of this project, `ProjectView` renders the Details panel stacked below the main column at every width (`isDetailsStacked`), so the page is the mockup's three columns: navigation, content, canvas. The Details panel and its context cards stay on the page, because the cards are how the user switches files. When the canvas closes, the panel returns to the inline-end column.
- **New project and edit pages.** The form column shrinks beside the canvas.
- **Full width (desktop).** The exception to the three rules above: while the user has expanded the canvas to full width (capability `canvas`, "The canvas can switch to full width on desktop"), the canvas fills the area beside the navigation sidebar and the project page, including the Details panel and its context cards, is hidden but stays mounted. To switch files the user exits full width or closes the canvas; either shows the page again in the state it was left in, with the layout described above.
- **Mobile.** The canvas fills the viewport with a reachable Close. On project routes its header offers no sources-panel toggle, because those routes have no sources panel.
- No horizontal page scroll at any breakpoint.

#### Scenario: Canvas mounts on the project routes

- **WHEN** the router is at `/projects/new`, `/projects/edit/{bucket}/{path}` or `/projects/view/{bucket}/{path}`
- **THEN** the canvas container is mounted, and it is not mounted at `/projects`

#### Scenario: View page stacks Details beside the canvas

- **GIVEN** the view page on a desktop viewport
- **WHEN** a context file is open in the canvas
- **THEN** the Details panel renders below the Chats column instead of beside it, and the canvas is on the inline end

#### Scenario: Details return when the canvas closes

- **GIVEN** the Details panel is stacked because a file is open
- **WHEN** the canvas closes
- **THEN** the Details panel renders as the inline-end column again

#### Scenario: Full width hides the project page until the user leaves it

- **GIVEN** the view page on a desktop viewport with a context file open in the canvas
- **WHEN** the user expands the canvas to full width
- **THEN** the project page, including the Details panel and its context cards, is not displayed and stays mounted
- **AND WHEN** the user exits full width or closes the canvas
- **THEN** the project page is displayed again with the Details panel laid out as above

#### Scenario: Mobile canvas is full screen

- **GIVEN** a mobile viewport
- **WHEN** the user opens a context file
- **THEN** the canvas fills the viewport, Close is reachable, and the page has no horizontal scroll
