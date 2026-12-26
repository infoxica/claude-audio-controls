// Run with node after packaging. Uses only local ZIPs and a temporary Chromium profile.
import { chromium, expect } from '@playwright/test';
import { mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';

const version = JSON.parse(readFileSync('package.json')).version;
const zip = v => resolve('dist-zip/claude-audio-controls-v' + v + '.zip');
const old = '1.0.0';
expect(createHash('sha256').update(readFileSync(zip(old))).digest('hex')).toBe(
  '3d707a07151d44fa762da071d651b06892cb92ade4dc41f68591ce3b0c65a2ad');
const profileRoot = mkdtempSync(join(tmpdir(), 'claude-upgrade-'));
const dir = join(profileRoot, 'extension');
const prefs = Object.fromEntries(Object.entries({
  defaultSpeed: 1.75, defaultVolume: 0.6, tapSeekSeconds: 15, theme: 'dark',
  language: 'fr', notifyDownloadReady: false, smoothScrubbing: false, enableShortcuts: true
}).map(([key, value]) => ['claude-ra-settings.' + key, value]));
// Startup with --load-extension can dispatch install again. This tests persistence.
// tests/browser/tour.spec.mjs separately checks the store update event.
let id;
try {
  for (const v of [old, version]) {
    if (v !== old) renameSync(dir, join(profileRoot, 'previous'));
    execFileSync('python', ['-B', '-m', 'zipfile', '-e', zip(v), dir]);
    const context = await chromium.launchPersistentContext(join(profileRoot, 'profile'), {
      channel: 'chromium', headless: true, offline: true,
      args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir]
    });
    try {
      const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 10000 });
      const ext = new URL(worker.url()).host;
      id ??= ext;
      expect(ext).toBe(id);
      expect(await worker.evaluate(() => chrome.runtime.getManifest().version)).toBe(v);
      if (v === old) await worker.evaluate(values => chrome.storage.sync.set(values), prefs);
      const popup = await context.newPage();
      await popup.goto('chrome-extension://' + id + '/src/popup/index.html');
      if (v !== old) {
        await expect(popup.locator('.default-speed input[type=range]')).toHaveValue('1.75');
        console.log('Tour tabs on command-line load:', context.pages().filter(p => p.url().endsWith('/src/tour/index.html')).length);
      }
      expect(await worker.evaluate(() => chrome.storage.sync.get(null))).toMatchObject(prefs);
      console.log(v, 'verified', Object.keys(prefs).length, 'saved preferences');
    } finally { await context.close(); }
  }
} finally { rmSync(profileRoot, { recursive: true, force: true, maxRetries: 3 }); }
