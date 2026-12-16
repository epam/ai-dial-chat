# Check a story in the real Storybook

1. `npm exec nx storybook @epam/ai-dial-chat-storybook -- --ci` (port 6010).
2. Open `http://localhost:6010/?path=/story/<id>`, or the bare story at
   `http://localhost:6010/iframe.html?id=<id>&viewMode=story`.
3. Flip the toolbar with URL globals, for example
   `&globals=theme:dark;direction:rtl` and `&globals=viewport.value:mobile`
   (ignored by stories that pin a viewport). Dark needs
   `VITE_THEME_COLORS_API_URL` (see `apps/storybook/README.md`); without it
   dark logs one warning and stays light.
4. With the Playwright MCP (`browser_navigate`, `browser_take_screenshot`,
   `browser_console_messages`) expect no console errors, correct mirroring in
   RTL, no clipped content on mobile, and a themed portal (open a menu or
   tooltip in dark).
5. Stop the dev server you started, by its process id.
