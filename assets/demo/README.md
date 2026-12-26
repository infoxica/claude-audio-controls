# Screenshot sources

Use an isolated Playwright page and the shared helper in [capture-page.mjs](../../scripts/capture-page.mjs) for published screenshots. It suppresses the caret, pointer and animations. Desktop screenshots and browser-control overlays must stay out of marketing images.

After building the player and site, run the following from the repository root.

1. Run `bun run test:browser` for the popup, settings, product and website fixtures.
2. Run `bun scripts/capture-layouts.mjs` for the website gallery, mobile preview and speed panel.
3. Run `bun scripts/capture-layouts.mjs --store` and `bun scripts/build-store-assets.mjs` for the store images.
4. Rebuild the site to include the refreshed screenshots.

The built player runs over a fictional conversation in [layout-demo.html](../../scripts/layout-demo.html). The gallery shows ten desktop layouts in both bar orders. The settings screen uses the actual built extension. These illustrations do not establish live platform acceptance.

The historical native-player.jpg and native-controls.jpg files show Claude in Edge. They are excluded from the current website and store builds.
