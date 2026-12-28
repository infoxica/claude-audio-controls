// Storelit inputs use the production player and fictional replies in a fresh test browser.
import { capturePage } from './capture-page.mjs';
import { chromium, expect } from '@playwright/test';
import { readFileSync, mkdirSync, copyFileSync } from 'node:fs';
const output = 'build/store-captures';
mkdirSync(output, {recursive:true});
copyFileSync('public/icons/brand.svg',output+'/logo.svg');
const shots = [
  ['01-listen','Phases of the Moon','Why does the Moon change shape?',
    'The Sun always lights half of the Moon. As the Moon travels around Earth, we see different amounts of that sunlit half.',
    'At a new moon, the bright side faces away from us. About two weeks later, we see the entire bright side as a full moon.'],
  ['02-speed','How memories form','Why does repetition help me remember?',
    'Each time you recall an idea, you practice finding it again. Spacing those attempts over several days makes recall more durable.',
    'Try closing the book after a chapter and explaining the main idea in your own words.'],
  ['03-position','A guide to the night sky','Where should I start with stargazing?',
    'Choose a clear evening and find a spot away from bright lights. Give your eyes a little time to adjust to the dark.',
    'Start with one familiar pattern, then use it to find a nearby star.'],
  ['04-save','The water cycle','How do clouds form?',
    'Water from oceans and lakes evaporates and rises into the air. As the air rises it cools, and water vapor condenses into tiny droplets.',
    'Together, millions of these droplets scatter sunlight and make a cloud visible.'],
  ['05-shortcuts','Language learning','How can I practice listening every day?',
    'Pick a short conversation. Listen through once for the main idea, then return to the phrases you missed.',
    'Repeat a sentence aloud, matching the rhythm of the speaker.'],
];
const browser = await chromium.launch();
try {
  const page = await browser.newPage({viewport:{width:900,height:562}, deviceScaleFactor:3, reducedMotion:'reduce'});
  await page.route('**/*',route => route.request().resourceType() === 'document'
    ? route.fulfill({contentType:'text/html', body:readFileSync('scripts/layout-demo.html','utf8')}) : route.abort());
  for (const [index,[file,title,prompt,first,last]] of shots.entries()) {
    await page.goto('https://claude.ai/chat/layout-preview');
    await page.evaluate(({title,prompt,first,last,light})=>{
      document.querySelector('header span').textContent=title;
      document.querySelector('.prompt').textContent=prompt;
      const reply=document.querySelector('.reply');
      reply.replaceChildren(...[first,last].map(text=>Object.assign(document.createElement('p'),{textContent:text})));
      document.querySelector('.model').textContent='';
      document.querySelector('main').dataset.turnKey='demo';
      if (light) document.documentElement.dataset.mode='light';
      window.WebSocket = class extends EventTarget {};
      const button=document.querySelector('[data-testid="action-bar-read-aloud"]');
      button.onclick=()=>{
        const playing=button.dataset.state==='playing';
        button.dataset.state=playing?'paused':'playing';
        button.querySelector('path').setAttribute('d',playing?'m8 5 11 7-11 7z':'M8 5v14M16 5v14');
        if (playing) return;
        const ws=new WebSocket('wss://claude.ai/api/ws/text_to_speech/text_stream?output_format=opus_48000_32');
        for(let n=0;n<1500;n++) ws.dispatchEvent(new MessageEvent('message',{data:new Uint8Array([248,255,254]).buffer}));
        ws.dispatchEvent(new MessageEvent('message',{data:'{"type":"SpeechComplete"}'}));
      };
    },{title,prompt,first,last,light:index===1||index===3});
    await page.addStyleTag({content:`
      main{margin-top:22px;width:700px}.prompt{margin-bottom:24px}.footer{padding-top:9px}.actions{margin-top:8px}
      html[data-mode="light"]{color-scheme:light;--cds-page-bg:#faf9f5;--cds-fill-control:#ebe9e2;--cds-text-primary:#252522;--cds-text-secondary:#66645f;--cds-border-line:#c1beb8}
      [data-mode=light] body {background:#faf9f5;color:#252522}
      [data-mode=light] .prompt{background:#efede5}[data-mode=light] .composer{background:white;border-color:#d9d7d0}
      [data-mode=light] :is(.actions,.footer,.composer button,[contenteditable]){color:#66645f}
    `});
    await page.addStyleTag({path:'dist/content/player.css'});
    await page.addScriptTag({path:'dist/content/content.js'});
    await page.evaluate(()=>window.postMessage({source:'claude-audio-controls-settings-bridge',type:'CLAUDE_RA_SETTINGS_UPDATE',settings:{notifyDownloadReady:false}},location.origin));
    await page.getByTestId('action-bar-read-aloud').click();
    await expect(page.locator('.claude-ra-download')).toBeEnabled();
    await page.locator('.claude-ra-play').click();
    await page.locator('.claude-ra-seek-slider').fill(String(9+index*3));
    if (index===1) {
      await page.locator('.claude-ra-speed-btn').click();
      await page.locator('.claude-ra-rate-adjust input').fill('1.5');
    }
    if (index===2) {
      await page.evaluate(()=>window.postMessage({source:'claude-audio-controls-settings-bridge',type:'CLAUDE_RA_LAYOUT_UPDATE',layout:{version:3,desktop:{preset:'free',seekFirst:true,position:{x:.78,y:.73}},narrow:{preset:'composer',seekFirst:true}}},location.origin));
      await expect(page.locator('.claude-ra-free-surface')).toBeVisible();
    }
    if (index===3) {
      await page.locator('.claude-ra-download').click();
      await expect(page.locator('.claude-ra-download-menu')).toBeVisible();
    }
    if (index===4) {
      await page.locator('.claude-ra-help-wrap .claude-ra-icon-btn').click();
      await expect(page.locator('.claude-ra-help')).toBeVisible();
    }
    if (index===0) await page.locator('.claude-ra-play').click();
    await page.mouse.move(0,0);
    await expect(page.locator('#claude-ra-ready-toast')).toBeHidden();
    await capturePage(page,{path:output+'/'+file+'.png'});
    console.log(file);
  }
} finally { await browser.close(); }
