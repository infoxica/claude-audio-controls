import { chromium, test, expect } from '@playwright/test';
import { resolve } from 'node:path';

test('unpacked MV3 extension starts its worker and shares saved speeds with the Code page', async () => {
  const dir = resolve('dist');
  const context = await chromium.launchPersistentContext('', {
    headless: true, channel: 'chromium',
    args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
  });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 8000 });
    const base = 'chrome-extension://' + new URL(worker.url()).host;
    await expect.poll(() => context.pages().filter(p => p.url().endsWith('/src/tour/index.html')).length).toBe(1);
    const popup = await context.newPage();
    await popup.goto(base + '/src/popup/index.html');
    const slider = popup.locator('.default-speed input[type=range]');
    await slider.fill('0.7');
    await expect.poll(() => worker.evaluate(async () => (await chrome.storage.sync.get('claude-ra-settings.defaultSpeed'))['claude-ra-settings.defaultSpeed'])).toBe(.7);
    const page = await context.newPage();
    await page.route('https://claude.ai/**',r => r.fulfill({contentType:'text/html',body:'<article data-message-id="test"><button data-testid="epitaxy-read-aloud">Read aloud</button></article>'}));
    await page.goto('https://claude.ai/code/session_fixture');
    await page.locator('#claude-ra-floating-toggle').click();
    await expect(page.locator('.claude-ra-speed-btn')).toHaveText(/^0\.7/);
    await worker.evaluate(()=>chrome.storage.sync.set({'claude-ra-settings.defaultSpeed':3.95}));
    await expect(page.locator('.claude-ra-speed-btn')).toHaveText(/^3\.95/);
    await expect(page.locator('.claude-ra-play')).toBeEnabled();
    await page.goto('https://claude.ai/code');
    await expect(page.locator('#claude-ra-floating-toggle')).toHaveCount(0);
  } finally { await context.close(); }
});
