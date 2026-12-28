import { expect, test } from 'bun:test';
import { chromeLocales, manifestLocale } from '../src/shared/locale-registry';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

import { shouldPublish, versionIncreased } from '../scripts/release-policy.mjs';
const workflow = Bun.YAML.parse(readFileSync('.github/workflows/release.yml', 'utf8')) as any;
test('release workflow matches reference triggers and requires verification', () => {
  expect(workflow.on.push.branches).toEqual(['main', 'develop']);
  expect(workflow.on.push.tags).toEqual(['v*']);
  expect(workflow.on.workflow_dispatch.inputs.publish_to_stores.default).toBe('no');
  expect(workflow.jobs.verify.steps.some((s: any) => s.run === 'bun run release:check')).toBe(true);
  for (const store of ['chrome', 'edge']) {
    expect(workflow.jobs['publish-' + store].needs).toBe('verify');
    expect(workflow.jobs['publish-' + store].if).toContain("needs.verify.outputs.publish == 'true'");
    expect(workflow.jobs['publish-' + store].environment).toBe('store-publishing');
  }
});
test('only version increases on main or explicit manual retries submit to stores', () => {
  const base = {event:'push',ref:'refs/heads/main',previous:'1.0.0',current:'1.0.1',manual:'no'};
  expect(shouldPublish(base)).toBe(true);
  for (const current of ['1.0.0','0.9.9']) expect(shouldPublish({...base,current})).toBe(false);
  for (const ref of ['refs/heads/develop','refs/heads/feature/test','refs/tags/v1.0.1']) expect(shouldPublish({...base,ref})).toBe(false);
  expect(shouldPublish({...base,event:'pull_request'})).toBe(false);
  expect(shouldPublish({...base,event:'workflow_dispatch',manual:'no'})).toBe(false);
  expect(shouldPublish({...base,event:'workflow_dispatch',manual:'yes'})).toBe(true);
  expect(versionIncreased('1.9.9','1.10.0')).toBe(true);
  expect(()=>versionIncreased('invalid','1.0.0')).toThrow();
});
test('publishing scripts refuse direct calls without opt-in, before credentials or network', () => {
  const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
  for (const store of ['chrome', 'edge']) {
    const result = spawnSync(bash, [`scripts/publish-${store}.sh`], {encoding:'utf8',env:{...process.env,PUBLISH_TO_STORES:'false'}});
    expect(result.status).toBe(1);
    expect(result.stderr.trim()).toBe('Publishing is disabled.');
    const wrongBranch = spawnSync(bash, [`scripts/publish-${store}.sh`], {encoding:'utf8',env:{...process.env,PUBLISH_TO_STORES:'true',GITHUB_REF:'refs/heads/feature/test'}});
    expect(wrongBranch.status).toBe(1);
    expect(wrongBranch.stderr.trim()).toBe('Publishing requires main.');
  }
});

test('Chrome and Edge share the English listing and all catalogs include playback answers', () => {
  const text = (file: string) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n').trim();
  const { extensionName, extensionDescription } = JSON.parse(text('public/_locales/en/messages.json'));
  const [title, ...paragraphs] = text('docs/STORE-LISTING-EN.txt').split('\n\n');
  expect(title).toBe(extensionName.message);
  const summary = extensionDescription.message;
  expect(summary.length).toBeLessThanOrEqual(132);
  expect(text('docs/STORE-FIELDS.md')).toContain(summary);
  const faq = JSON.parse(text('src/shared/i18n/playback-faq.json'));
  const sections = text('docs/STORE-LISTINGS.md').split(/^## /m).slice(1);
  expect(chromeLocales.size).toBe(55);
  expect(readdirSync('public/_locales').sort()).toEqual([...chromeLocales].sort());
  const names = sections.map(section => manifestLocale(section.split('\n')[0]));
  expect(names.sort()).toEqual([...chromeLocales].sort());
  for (const section of sections) {
    const code = section.split('\n')[0];
    const body = section.split('### Description\n\n')[1].trim();
    const catalog = JSON.parse(text('public/_locales/' + manifestLocale(code) + '/messages.json'));
    expect(section.split('### Title\n\n')[1].split('\n')[0]).toBe(catalog.extensionName.message);
    expect(section.split('### Summary\n\n')[1].split('\n')[0]).toBe(catalog.extensionDescription.message);
    expect(catalog.extensionDescription.message.length).toBeLessThanOrEqual(132);
    expect(body).not.toMatch(/\b(?:Chrome|Edge|ChatGPT|OpenAI)\b|workers\.dev/i);
    expect(body).not.toContain('undefined');
    if (code === 'en' || code.startsWith('en-')) {
      expect(section).toContain(summary);
      expect(body).toBe(paragraphs.join('\n\n'));
    } else {
      expect(body).toContain(faq[code].autoplayAnswer);
      expect(body).toContain(faq[code].stopAnswer);
    }
  }
});
