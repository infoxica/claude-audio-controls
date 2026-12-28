import { expect, test } from 'bun:test';
import { LOCALES } from '../src/shared/i18n/core';
import { nextCopy, nextEnglish } from '../src/shared/i18n/next';
import { playbackFaq } from '../src/shared/i18n/playback-faq';
import labels from '../src/shared/i18n/next.json';
import faq from '../src/shared/i18n/playback-faq.json';
import tour from '../src/shared/i18n/tour.json';
import split from '../src/shared/i18n/split-layout.json';
import { isClaudeChatRoute, nativeState } from '../src/shared/claude-route';

test('every runtime locale has complete playback, help, split layout and tour strings', () => {
  const languages = Object.keys(LOCALES).sort();
  expect(languages).toHaveLength(67);
  for (const catalog of [labels, faq, tour, split]) {
    expect(Object.keys(catalog).sort()).toEqual(languages);
    for (const entry of Object.values(catalog)) {
      expect(Object.keys(entry).sort()).toEqual(Object.keys(catalog.en).sort());
      expect(Object.values(entry).every(v => typeof v === 'string' && v.trim())).toBe(true);
    }
  }
  expect(Object.keys(labels.en).sort()).toEqual(Object.keys(nextEnglish).sort());
  for (const code of languages) {
    expect(playbackFaq(code).flat().every(v => v && !/undefined|\{\w+\}/.test(v))).toBe(true);
    expect(nextCopy(code)).toEqual(labels[code as keyof typeof labels]);
  }
  expect(nextCopy('no-NO')).toEqual(nextCopy('nb'));
  expect(nextCopy('zz-XX')).toEqual(nextCopy('auto'));
});

test('Code routes and localized native state require recognized controls', () => {
  for (const url of ['/','/new','/chat/example','/code/session_abc-DEF_1/']) expect(isClaudeChatRoute(url,'')).toBe(true);
  for (const url of ['/code','/code/session_','/code/session_foo/edit','/settings','/artifacts']) expect(isClaudeChatRoute(url,'')).toBe(false);
  expect(isClaudeChatRoute('/chat/example','#settings')).toBe(false);
  const state = (label:string, testid='epitaxy-read-aloud') => nativeState({dataset:{testid},getAttribute:()=>label} as unknown as HTMLButtonElement);
  expect(state('Pausar')).toBe('playing');
  expect(state('Reanudar')).toBe('paused');
  expect(state('Voice mode')).toBe('unknown');
  expect(state('Pause','action-bar-read-aloud')).toBe('unknown');
});
