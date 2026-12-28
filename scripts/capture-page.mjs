// Capture the isolated Playwright page, never the desktop or a browser-control overlay.
export function capturePage(page, options) {
  return page.screenshot({
    ...options,
    animations: 'disabled',
    caret: 'hide',
    style: '*, *::before, *::after { cursor: none !important; }',
  });
}
