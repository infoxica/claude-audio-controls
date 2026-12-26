import base from '../playwright.config.mjs';

// Exercise system browsers in separate temporary profiles.
export default {
  ...base,
  testDir: '../tests/browser',
  testMatch: 'audio.spec.mjs',
  outputDir: '../build/desktop-matrix',
  workers: 2,
  projects: ['chrome', 'msedge'].map(channel => ({
    name: channel, use: { ...base.use, channel }
  }))
};
