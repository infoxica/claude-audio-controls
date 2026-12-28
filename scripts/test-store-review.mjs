// Offline rollout helper smoke test. Never visits a store or changes the system clipboard.
import { chromium, expect } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
const version = JSON.parse(readFileSync('package.json')).version;
const file = process.argv[2] || resolve(homedir(), 'Storelit/Claude Audio Controls/Review-' + version + '.html');
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 760 }, offline: true });
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async text => { window.testCopy = text; } }
  }));
  await page.goto(pathToFileURL(file).href);
  const list = page.locator('#languages');
  const options = await list.locator('option').evaluateAll(items => items.map(o => o.value));
  expect(options).toHaveLength(55);
  for (const code of options) {
    await list.selectOption(code);
    await page.locator('#copy').click();
    const language = code === 'no' ? 'nb' : code.replaceAll('_', '-');
    const expected = readFileSync('build/edge-store-listings/' + language + '/description.txt','utf8').trim();
    expect(await page.evaluate(() => window.testCopy)).toBe(expected);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
  await page.locator('#filter').fill('Arabic');
  await expect(list).toHaveValue('ar');
  await page.locator('#done').check();
  await page.reload();
  await list.selectOption('ar');
  await expect(page.locator('#done')).toBeChecked();
  await page.locator('#store').selectOption({ index: 1 });
  await expect(page.locator('#done')).not.toBeChecked();
  await page.locator('#filter').fill('no matches');
  await expect(page.locator('#details')).toBeHidden();
  console.log('Verified all 55 descriptions, mobile fit, search, persistence and store separation.');
} finally { await browser.close(); }
